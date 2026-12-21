"""The day of a group for other apps, such as a household's start page: read only, a key with
"read" reaches it (token_service.TOKEN_ROUTES).

It is about the person the key belongs to: the reservations and running trips of the group (every
member sees those in the app as well), and that person's own balance, never anyone else's.
"""

from datetime import date, timedelta

from fastapi import status
from sqlalchemy import select

from app.errors import AppError
from app.models.car import Car
from app.models.trip import Trip
from app.models.user import User
from app.services import balance_service, reservation_service
from app.services.access import GroupContext

# Enough for a card
LIMIT = 10


def check_day(day: date | None, today: date) -> date:
    """The asked day: today (the default) or tomorrow in the group's time zone."""
    if day is None:
        return today
    if day not in (today, today + timedelta(days=1)):
        raise AppError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "date_out_of_range",
            "Only today or tomorrow",
            today=today.isoformat(),
        )
    return day


def _balance(ctx: GroupContext, day: date) -> dict | None:
    try:
        preview = balance_service.preview(ctx, day)
    except AppError:
        # The calculation refuses (e.g. inconsistent km); the app itself says why
        return None
    own = next((m["balance_cents"] for m in preview["members"] if m["user_id"] == ctx.user.id), 0)
    return {"cents": own, "currency": ctx.group.currency}


def day_of(ctx: GroupContext, day: date, today: date) -> dict:
    cars = dict(ctx.db.execute(select(Car.id, Car.name).where(Car.group_id == ctx.group.id)).all())
    reservations = reservation_service.list_reservations(ctx, day, today + timedelta(days=1))[:LIMIT]
    trips = ctx.db.scalars(
        select(Trip)
        .where(Trip.group_id == ctx.group.id, Trip.end_km.is_(None))
        .order_by(Trip.date, Trip.id)
        .limit(LIMIT)
    ).all()
    people = {r["user_id"] for r in reservations} | {trip.created_by for trip in trips}
    names = dict(ctx.db.execute(select(User.id, User.display_name).where(User.id.in_(people))).all()) if people else {}
    return {
        "date": day,
        "reservations": [
            {
                "id": r["id"],
                "car": cars.get(r["car_id"], "?"),
                "starts_at": r["starts_at"],
                "ends_at": r["ends_at"],
                "name": names.get(r["user_id"], "?"),
                "mine": r["user_id"] == ctx.user.id,
            }
            for r in reservations
        ],
        "open_trips": [
            {
                "id": trip.id,
                "car": cars.get(trip.car_id, "?"),
                "date": trip.date,
                "start_km": trip.start_km,
                "name": names.get(trip.created_by, "?"),
                "mine": trip.created_by == ctx.user.id,
            }
            for trip in trips
        ],
        "balance": _balance(ctx, day),
    }
