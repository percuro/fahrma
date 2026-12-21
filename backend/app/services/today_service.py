"""The day of a group for other apps, such as a household's start page: read only, a key with
"read" reaches it (token_service.TOKEN_ROUTES).

It is about the person the key belongs to: the reservations and running trips of the group (every
member sees those in the app as well), and that person's own balance, never anyone else's.
"""

from datetime import date, timedelta

from fastapi import status
from sqlalchemy import func, select

from app.errors import AppError
from app.models.car import Car
from app.models.trip import Trip
from app.models.user import User
from app.services import balance_service, reservation_service
from app.services.access import GroupContext
from app.services.reservation_service import MAX_RANGE_DAYS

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


def check_range(start: date | None, end: date | None, today: date) -> tuple[date, date]:
    """The asked days (both included): this week, Monday to Sunday, unless told otherwise."""
    start = start or today - timedelta(days=today.weekday())
    end = end or start + timedelta(days=6)
    if end < start:
        raise AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, "invalid_range", "The range ends before it starts")
    if (end - start).days >= MAX_RANGE_DAYS:
        raise AppError(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "range_too_long", "Range too long", max_days=MAX_RANGE_DAYS
        )
    return start, end


def _balance(ctx: GroupContext, day: date) -> dict | None:
    try:
        preview = balance_service.preview(ctx, day)
    except AppError:
        # The calculation refuses (e.g. inconsistent km); the app itself says why
        return None
    own = next((m["balance_cents"] for m in preview["members"] if m["user_id"] == ctx.user.id), 0)
    return {"cents": own, "currency": ctx.group.currency}


def _cars(ctx: GroupContext) -> dict[int, str]:
    return dict(ctx.db.execute(select(Car.id, Car.name).where(Car.group_id == ctx.group.id)).all())


def _names(ctx: GroupContext, people: set[int]) -> dict[int, str]:
    if not people:
        return {}
    return dict(ctx.db.execute(select(User.id, User.display_name).where(User.id.in_(people))).all())


def _reservation(ctx: GroupContext, found: dict, cars: dict[int, str], names: dict[int, str]) -> dict:
    return {
        "id": found["id"],
        "car": cars.get(found["car_id"], "?"),
        "starts_at": found["starts_at"],
        "ends_at": found["ends_at"],
        "name": names.get(found["user_id"], "?"),
        "mine": found["user_id"] == ctx.user.id,
    }


def days_of(ctx: GroupContext, start: date, end: date, today: date) -> dict:
    """The reservations that touch the asked days, and how many trips were recorded in them. No money."""
    cars = _cars(ctx)
    reservations = reservation_service.list_reservations(ctx, start, end)
    names = _names(ctx, {found["user_id"] for found in reservations})
    trips = ctx.db.scalar(
        select(func.count()).select_from(Trip).where(Trip.group_id == ctx.group.id, Trip.date.between(start, end))
    )
    return {
        "today": today,
        "start": start,
        "end": end,
        "reservations": [_reservation(ctx, found, cars, names) for found in reservations],
        "trips": trips,
    }


def day_of(ctx: GroupContext, day: date, today: date) -> dict:
    cars = _cars(ctx)
    reservations = reservation_service.list_reservations(ctx, day, today + timedelta(days=1))[:LIMIT]
    trips = ctx.db.scalars(
        select(Trip)
        .where(Trip.group_id == ctx.group.id, Trip.end_km.is_(None))
        .order_by(Trip.date, Trip.id)
        .limit(LIMIT)
    ).all()
    names = _names(ctx, {r["user_id"] for r in reservations} | {trip.created_by for trip in trips})
    return {
        "date": day,
        "reservations": [_reservation(ctx, r, cars, names) for r in reservations],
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
