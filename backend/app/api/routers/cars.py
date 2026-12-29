from datetime import date

from fastapi import APIRouter, Depends, Query, status

from app.api.dependencies.clock import get_group_today
from app.api.dependencies.group import require_member
from app.schemas.car import CarCreate, CarRead, CarUpdate
from app.schemas.car_date import CarDateDone, CarDateRead, CarDateWrite
from app.schemas.stats import CarStats
from app.services import car_date_service, car_service, stats_service
from app.services.access import GroupContext

router = APIRouter()


@router.get("", response_model=list[CarRead])
def list_cars(ctx: GroupContext = Depends(require_member), today: date = Depends(get_group_today)):
    return car_date_service.with_dates(ctx, car_service.list_cars(ctx), today)


@router.post("", response_model=CarRead, status_code=status.HTTP_201_CREATED)
def create_car(data: CarCreate, ctx: GroupContext = Depends(require_member)):
    return car_service.create_car(ctx, data)


@router.put("/{car_id}", response_model=CarRead)
def update_car(
    car_id: int,
    data: CarUpdate,
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
):
    return car_date_service.with_dates(ctx, [car_service.update_car(ctx, car_id, data)], today)[0]


@router.post("/{car_id}/dates", response_model=CarDateRead, status_code=status.HTTP_201_CREATED)
def create_car_date(
    car_id: int,
    data: CarDateWrite,
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
):
    """Something the car needs by a day, by kilometres, or by whichever comes first."""
    return car_date_service.create(ctx, car_id, data, today)


@router.put("/{car_id}/dates/{date_id}", response_model=CarDateRead)
def update_car_date(
    car_id: int,
    date_id: int,
    data: CarDateWrite,
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
):
    return car_date_service.update(ctx, car_id, date_id, data, today)


@router.delete("/{car_id}/dates/{date_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_car_date(car_id: int, date_id: int, ctx: GroupContext = Depends(require_member)):
    car_date_service.remove(ctx, car_id, date_id)


@router.post("/{car_id}/dates/{date_id}/done", response_model=CarDateRead | None)
def finish_car_date(
    car_id: int,
    date_id: int,
    data: CarDateDone,
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
):
    """Done: moves on to the next time, or answers null when it does not repeat."""
    return car_date_service.done(ctx, car_id, date_id, data, today)


@router.get("/{car_id}/stats", response_model=CarStats)
def car_stats(
    car_id: int,
    year: int | None = Query(default=None, ge=1900, le=2200),
    ctx: GroupContext = Depends(require_member),
):
    return stats_service.car_stats(ctx, car_id, year)
