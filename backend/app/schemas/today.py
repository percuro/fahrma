"""The day of a group for other apps (GET /groups/{id}/today, /days): stable, see app/api/contract.py."""

from datetime import date, datetime

from pydantic import BaseModel


class TodayReservation(BaseModel):
    # Its page in the app: /g/{group}/reservation/{id}
    id: int
    car: str
    # Wall-clock times in the group's time zone, to the minute
    starts_at: datetime
    ends_at: datetime
    # Who reserved it
    name: str
    # Reserved by the owner of the key (or the logged-in person)
    mine: bool


class TodayTrip(BaseModel):
    """A trip that is still running: it has a start but no end km yet."""

    # Its page in the app: /g/{group}/trip/{id}
    id: int
    car: str
    date: date
    start_km: int
    name: str
    mine: bool


class TodayBalance(BaseModel):
    # What is not settled yet, as of the asked day: > 0 receives money, < 0 has to pay
    cents: int
    currency: str


class Today(BaseModel):
    date: date
    # Reservations from the asked day to the end of tomorrow, the earliest first
    reservations: list[TodayReservation]
    open_trips: list[TodayTrip]
    # Only the person's own balance, never anyone else's; None when it cannot be worked out now
    balance: TodayBalance | None


class DriveTrip(BaseModel):
    id: int
    date: date
    start_km: int
    # Who recorded it
    name: str
    mine: bool


class DriveCar(BaseModel):
    id: int
    name: str
    # The odometer after the last finished trip: the proposal for setting off
    last_km: int
    open_trip: DriveTrip | None


class DrivePerson(BaseModel):
    id: int
    name: str
    me: bool


class Drive(BaseModel):
    """What a form for reserving, setting off and coming back needs (GET /groups/{id}/drive)."""

    # The group's today
    today: date
    # Not the archived ones
    cars: list[DriveCar]
    # Active members, whom a reservation or a trip can be for
    people: list[DrivePerson]


class Days(BaseModel):
    """Several days of the group (GET /groups/{id}/days). No money, not even the person's own."""

    # The group's today
    today: date
    # The asked days, both included
    start: date
    end: date
    # Every reservation that touches one of the days, the earliest first
    reservations: list[TodayReservation]
    # How many trips were recorded in these days, running ones included
    trips: int
