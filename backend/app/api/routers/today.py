from datetime import date

from fastapi import APIRouter, Depends, Query

from app.api.dependencies.clock import get_group_today
from app.api.dependencies.group import require_member
from app.schemas.today import Today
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
