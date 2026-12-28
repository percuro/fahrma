from datetime import date

from fastapi import APIRouter, Depends, Query

from app.api.dependencies.clock import get_group_today
from app.api.dependencies.group import require_member
from app.schemas.today import Days, Drive, Today
from app.services import today_service
from app.services.access import GroupContext

router = APIRouter()


@router.get("/today", response_model=Today)
def read_today(
    day: date | None = Query(default=None, alias="date", description="Today (default) or tomorrow"),
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
):
    """The group's day for other apps: reservations until the end of tomorrow, running trips and
    the person's own balance. Stable; a key with the scope "read" reaches it."""
    return today_service.day_of(ctx, today_service.check_day(day, today), today)


@router.get("/drive", response_model=Drive)
def read_drive(ctx: GroupContext = Depends(require_member), today: date = Depends(get_group_today)):
    """The cars with their odometer and running trip, and the people: what the household's overview
    needs to reserve, set off and come back."""
    return today_service.drive_of(ctx, today)


@router.get("/days", response_model=Days)
def read_days(
    start: date | None = Query(default=None, alias="from", description="Monday of this week by default"),
    end: date | None = Query(default=None, alias="to", description="Included; six days after `from` by default"),
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
):
    """Several days of the group (at most 62) for other apps: who has reserved a car when, and how many
    trips were recorded. Stable; a key with the scope "read" reaches it."""
    start, end = today_service.check_range(start, end, today)
    return today_service.days_of(ctx, start, end, today)
