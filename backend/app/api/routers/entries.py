from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status

from app.api.dependencies.clock import Clock, get_clock, get_group_today
from app.api.dependencies.group import require_member
from app.errors import AppError
from app.models.expense import Expense
from app.models.fuel import FuelEntry
from app.models.trip import Trip
from app.schemas.entries import (
    ExpenseRead,
    ExpenseWrite,
    FuelRead,
    FuelWrite,
    TripFinish,
    TripRead,
    TripWrite,
)
from app.services import balance_service, entry_service, idempotency, notification_service
from app.services.access import GroupContext
from app.services.idempotency import idempotency_key

trips_router = APIRouter()
fuel_router = APIRouter()
expenses_router = APIRouter()


def _replayed(ctx: GroupContext, key: str | None, kind: str, loader, response: Response):
    """The entry an earlier request with this key saved (200 and Idempotent-Replayed), or None."""
    earlier = idempotency.previous(ctx, key, kind)
    if earlier is None:
        return None
    response.status_code = status.HTTP_200_OK
    response.headers["Idempotent-Replayed"] = "true"
    return idempotency.load(ctx, earlier, loader)


class Notifier:
    """Tells the people an entry counts for, after the response. Not for a repeated request."""

    def __init__(
        self,
        background: BackgroundTasks,
        response: Response,
        ctx: GroupContext = Depends(require_member),
        clock: Clock = Depends(get_clock),
    ):
        self.background, self.response, self.ctx, self.clock = background, response, ctx, clock

    def tell(self, entry: Trip | FuelEntry | Expense, action: str) -> None:
        """Before the entry is deleted, after it is saved."""
        if "Idempotent-Replayed" in self.response.headers:
            return
        items = notification_service.entry_items(self.ctx, entry, action, self.clock.now())
        notification_service.deliver_later(self.background, self.ctx.db, items)


def _only_sets_off(request: Request, data: TripWrite) -> None:
    """With a key a trip is begun and nothing else: what passengers paid is money, which the person
    who connected did not hand over, and a trip that is already over has its km from the finish."""
    if getattr(request.state, "api_token", None) is not None and (data.end_km is not None or data.external):
        raise AppError(status.HTTP_403_FORBIDDEN, "token_not_allowed", "A key can only begin a trip")


def _trip_reads(ctx: GroupContext, trips: list[Trip], today: date) -> list[TripRead]:
    costs = balance_service.trip_costs(ctx, trips, today)
    return [
        TripRead(
            id=t.id,
            car_id=t.car_id,
            date=t.date,
            start_km=t.start_km,
            end_km=t.end_km,
            km=t.km,
            note=t.note,
            shares=[{"user_id": s.user_id, "weight": s.weight} for s in t.shares],
            external=[
                {
                    "id": e.id,
                    "payer_name": e.payer_name,
                    "amount_cents": e.amount_cents,
                    "received_by_user_id": e.received_by_user_id,
                }
                for e in t.external_payments
            ],
            created_by=t.created_by,
            settlement_id=t.settlement_id,
            cost_cents=costs[t.id][0],
            cost_is_estimate=costs[t.id][1],
        )
        for t in trips
    ]


@trips_router.get("", response_model=list[TripRead])
def list_trips(
    car_id: int | None = None,
    limit: int = Query(default=200, ge=1, le=1000),
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
):
    return _trip_reads(ctx, entry_service.list_trips(ctx, car_id, limit), today)


@trips_router.get("/{trip_id}", response_model=TripRead)
def read_trip(trip_id: int, ctx: GroupContext = Depends(require_member), today: date = Depends(get_group_today)):
    return _trip_reads(ctx, [entry_service.get_trip(ctx, trip_id)], today)[0]


@trips_router.post("", response_model=TripRead, status_code=status.HTTP_201_CREATED)
def create_trip(
    data: TripWrite,
    request: Request,
    response: Response,
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
    key: str | None = Depends(idempotency_key),
    notifier: Notifier = Depends(),
):
    _only_sets_off(request, data)
    trip = _replayed(ctx, key, "trip", entry_service.get_trip, response) or entry_service.create_trip(ctx, data, key)
    notifier.tell(trip, "create")
    return _trip_reads(ctx, [trip], today)[0]


@trips_router.put("/{trip_id}", response_model=TripRead)
def update_trip(
    trip_id: int,
    data: TripWrite,
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
    notifier: Notifier = Depends(),
):
    trip = entry_service.update_trip(ctx, trip_id, data)
    notifier.tell(trip, "update")
    return _trip_reads(ctx, [trip], today)[0]


@trips_router.post("/{trip_id}/finish", response_model=TripRead)
def finish_trip(
    trip_id: int,
    data: TripFinish,
    response: Response,
    ctx: GroupContext = Depends(require_member),
    today: date = Depends(get_group_today),
    key: str | None = Depends(idempotency_key),
    notifier: Notifier = Depends(),
):
    trip = _replayed(ctx, key, "finish", entry_service.get_trip, response) or entry_service.finish_trip(
        ctx, trip_id, data.end_km, key
    )
    notifier.tell(trip, "create")
    return _trip_reads(ctx, [trip], today)[0]


@trips_router.delete("/{trip_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trip(trip_id: int, ctx: GroupContext = Depends(require_member), notifier: Notifier = Depends()):
    trip = entry_service.get_trip(ctx, trip_id)
    # The tasks run only if the deletion goes through: an error answers without them
    notifier.tell(trip, "delete")
    entry_service.delete_trip(ctx, trip_id)


def _fuel_read(entry) -> FuelRead:
    return FuelRead.model_validate(entry, from_attributes=True)


@fuel_router.get("", response_model=list[FuelRead])
def list_fuel(limit: int = Query(default=200, ge=1, le=1000), ctx: GroupContext = Depends(require_member)):
    return [_fuel_read(e) for e in entry_service.list_fuel(ctx, limit)]


@fuel_router.get("/{fuel_id}", response_model=FuelRead)
def read_fuel(fuel_id: int, ctx: GroupContext = Depends(require_member)):
    return _fuel_read(entry_service.get_fuel(ctx, fuel_id))


@fuel_router.post("", response_model=FuelRead, status_code=status.HTTP_201_CREATED)
def create_fuel(
    data: FuelWrite,
    response: Response,
    ctx: GroupContext = Depends(require_member),
    key: str | None = Depends(idempotency_key),
    notifier: Notifier = Depends(),
):
    entry = _replayed(ctx, key, "fuel", entry_service.get_fuel, response) or entry_service.create_fuel(ctx, data, key)
    notifier.tell(entry, "create")
    return _fuel_read(entry)


@fuel_router.put("/{fuel_id}", response_model=FuelRead)
def update_fuel(
    fuel_id: int,
    data: FuelWrite,
    ctx: GroupContext = Depends(require_member),
    notifier: Notifier = Depends(),
):
    entry = entry_service.update_fuel(ctx, fuel_id, data)
    notifier.tell(entry, "update")
    return _fuel_read(entry)


@fuel_router.delete("/{fuel_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_fuel(fuel_id: int, ctx: GroupContext = Depends(require_member), notifier: Notifier = Depends()):
    notifier.tell(entry_service.get_fuel(ctx, fuel_id), "delete")
    entry_service.delete_fuel(ctx, fuel_id)


def _expense_read(entry) -> ExpenseRead:
    return ExpenseRead.model_validate(entry, from_attributes=True)


@expenses_router.get("", response_model=list[ExpenseRead])
def list_expenses(limit: int = Query(default=200, ge=1, le=1000), ctx: GroupContext = Depends(require_member)):
    return [_expense_read(e) for e in entry_service.list_expenses(ctx, limit)]


@expenses_router.get("/{expense_id}", response_model=ExpenseRead)
def read_expense(expense_id: int, ctx: GroupContext = Depends(require_member)):
    return _expense_read(entry_service.get_expense(ctx, expense_id))


@expenses_router.post("", response_model=ExpenseRead, status_code=status.HTTP_201_CREATED)
def create_expense(
    data: ExpenseWrite,
    response: Response,
    ctx: GroupContext = Depends(require_member),
    key: str | None = Depends(idempotency_key),
    notifier: Notifier = Depends(),
):
    entry = _replayed(ctx, key, "expense", entry_service.get_expense, response) or entry_service.create_expense(
        ctx, data, key
    )
    notifier.tell(entry, "create")
    return _expense_read(entry)


@expenses_router.put("/{expense_id}", response_model=ExpenseRead)
def update_expense(
    expense_id: int,
    data: ExpenseWrite,
    ctx: GroupContext = Depends(require_member),
    notifier: Notifier = Depends(),
):
    entry = entry_service.update_expense(ctx, expense_id, data)
    notifier.tell(entry, "update")
    return _expense_read(entry)


@expenses_router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(expense_id: int, ctx: GroupContext = Depends(require_member), notifier: Notifier = Depends()):
    notifier.tell(entry_service.get_expense(ctx, expense_id), "delete")
    entry_service.delete_expense(ctx, expense_id)
