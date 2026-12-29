"""What a car needs and when: inspection, service, tyres, insurance, toll sticker.

Every member may enter and tick these off, like trips: whoever sat in the garage knows. A date is
by a day, by kilometres, or by whichever comes first. The web app shows it on the first page only
from "soon" on, and the reminder goes out then and once more when it is due (notification_service).
"""

import calendar
from collections.abc import Iterable
from datetime import date

from fastapi import status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models.car import Car
from app.models.car_date import CarDate
from app.models.push import SentNotification
from app.models.trip import Trip
from app.schemas.car_date import CarDateDone, CarDateWrite
from app.services.access import GroupContext
from app.services.audit_service import record
from app.services.car_service import get_car

SOON_DAYS = 30
SOON_KM = 1000
MAX_PER_CAR = 20
# What was announced for a date, by state (see notification_service.run_due)
SENT_KINDS = {"soon": "car_soon", "due": "car_due"}


def add_months(day: date, months: int) -> date:
    """31 January and one month is the last day of February."""
    index = day.year * 12 + day.month - 1 + months
    year, month = index // 12, index % 12 + 1
    return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


def last_kilometres(db: Session, at_least: dict[int, int]) -> dict[int, int]:
    """The last number each odometer is known to have shown, also at the start of a running trip.
    ``at_least``: car id -> where it started."""
    driven = dict(
        db.execute(
            select(Trip.car_id, func.max(func.coalesce(Trip.end_km, Trip.start_km)))
            .where(Trip.car_id.in_(at_least))
            .group_by(Trip.car_id)
        ).all()
    )
    return {car_id: max(driven.get(car_id) or 0, start) for car_id, start in at_least.items()}


def standing(row: CarDate, today: date, last_km: int) -> dict:
    days_left = (row.due_on - today).days if row.due_on is not None else None
    km_left = row.due_km - last_km if row.due_km is not None else None
    if (days_left is not None and days_left <= 0) or (km_left is not None and km_left <= 0):
        state = "due"
    elif (days_left is not None and days_left <= SOON_DAYS) or (km_left is not None and km_left <= SOON_KM):
        state = "soon"
    else:
        state = "ok"
    return {"days_left": days_left, "km_left": km_left, "state": state}


def _read(row: CarDate, today: date, last_km: int) -> dict:
    return {
        "id": row.id,
        "car_id": row.car_id,
        "kind": row.kind,
        "label": row.label,
        "due_on": row.due_on,
        "due_km": row.due_km,
        "repeat_months": row.repeat_months,
        "repeat_km": row.repeat_km,
        **standing(row, today, last_km),
    }


def with_dates(ctx: GroupContext, cars: list[dict], today: date) -> list[dict]:
    """The cars as car_service reads them, each with what it needs, the most urgent first."""
    kilometres = last_kilometres(ctx.db, {car["id"]: car["last_km"] for car in cars})
    found: dict[int, list[dict]] = {car_id: [] for car_id in kilometres}
    for row in ctx.db.scalars(select(CarDate).where(CarDate.group_id == ctx.group.id).order_by(CarDate.id)):
        if row.car_id in found:
            found[row.car_id].append(_read(row, today, kilometres[row.car_id]))
    urgency = {"due": 0, "soon": 1, "ok": 2}
    for dates in found.values():
        dates.sort(key=lambda d: (urgency[d["state"]], d["due_on"] or date.max, d["due_km"] or 0, d["id"]))
    return [{**car, "dates": found[car["id"]]} for car in cars]


def _get(ctx: GroupContext, car_id: int, date_id: int) -> CarDate:
    row = ctx.db.scalar(
        select(CarDate).where(CarDate.id == date_id, CarDate.car_id == car_id, CarDate.group_id == ctx.group.id)
    )
    if row is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "car_date_not_found", "This date does not exist")
    return row


def _shown(ctx: GroupContext, row: CarDate, today: date) -> dict:
    car = ctx.db.get(Car, row.car_id)
    return _read(row, today, last_kilometres(ctx.db, {car.id: car.start_odometer_km})[car.id])


def _log(row: CarDate) -> dict:
    return {
        "car_id": row.car_id,
        "kind": row.kind,
        "label": row.label,
        "due_on": row.due_on.isoformat() if row.due_on else None,
        "due_km": row.due_km,
    }


def forget_reminders(db: Session, date_ids: Iterable[int]) -> None:
    """A date that moved is announced again (the caller commits)."""
    db.execute(
        delete(SentNotification).where(
            SentNotification.kind.in_(SENT_KINDS.values()), SentNotification.ref_id.in_(list(date_ids))
        )
    )


def create(ctx: GroupContext, car_id: int, data: CarDateWrite, today: date) -> dict:
    car = get_car(ctx, car_id)
    count = ctx.db.scalar(select(func.count()).select_from(CarDate).where(CarDate.car_id == car.id))
    if count >= MAX_PER_CAR:
        raise AppError(
            status.HTTP_409_CONFLICT, "car_dates_full", f"A car can have {MAX_PER_CAR} dates", max=MAX_PER_CAR
        )
    row = CarDate(group_id=ctx.group.id, car_id=car.id, **data.model_dump())
    ctx.db.add(row)
    ctx.db.flush()
    record(ctx, "car_date", row.id, "create", _log(row))
    ctx.db.commit()
    return _shown(ctx, row, today)


def update(ctx: GroupContext, car_id: int, date_id: int, data: CarDateWrite, today: date) -> dict:
    row = _get(ctx, car_id, date_id)
    moved = (row.due_on, row.due_km) != (data.due_on, data.due_km)
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    if moved:
        forget_reminders(ctx.db, [row.id])
    record(ctx, "car_date", row.id, "update", _log(row))
    ctx.db.commit()
    return _shown(ctx, row, today)


def remove(ctx: GroupContext, car_id: int, date_id: int) -> None:
    row = _get(ctx, car_id, date_id)
    record(ctx, "car_date", row.id, "delete", _log(row))
    forget_reminders(ctx.db, [row.id])
    ctx.db.delete(row)
    ctx.db.commit()


def _next_day(row: CarDate, done_on: date) -> date | None:
    if row.repeat_months is None:
        return None
    # A service counts from the day it was done; the others keep their month, however late one was
    base = done_on if row.kind == "service" else row.due_on
    months = row.repeat_months
    while (following := add_months(base, months)) <= done_on:
        months += row.repeat_months
    return following


def done(ctx: GroupContext, car_id: int, date_id: int, data: CarDateDone, today: date) -> dict | None:
    """Moves it on to the next time; None (and gone) if it does not repeat."""
    row = _get(ctx, car_id, date_id)
    car = ctx.db.get(Car, row.car_id)
    done_on = data.on or today
    done_km = data.km if data.km is not None else last_kilometres(ctx.db, {car.id: car.start_odometer_km})[car.id]
    next_day = _next_day(row, done_on)
    next_km = done_km + row.repeat_km if row.repeat_km is not None else None
    diff = {**_log(row), "done_on": done_on.isoformat(), "done_km": done_km}
    forget_reminders(ctx.db, [row.id])
    record(ctx, "car_date", row.id, "done", diff)
    if next_day is None and next_km is None:
        ctx.db.delete(row)
        ctx.db.commit()
        return None
    row.due_on, row.due_km = next_day, next_km
    if next_day is None:
        row.repeat_months = None
    if next_km is None:
        row.repeat_km = None
    ctx.db.commit()
    return _shown(ctx, row, today)
