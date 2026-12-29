import datetime as dt
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.models.car_date import DATE_KINDS

DateKind = Literal[DATE_KINDS]  # type: ignore[valid-type]


class CarDateWrite(BaseModel):
    """By a day, by a number of kilometres, or both: then whichever comes first."""

    kind: DateKind
    label: str | None = Field(default=None, max_length=80)
    due_on: dt.date | None = Field(default=None, ge=dt.date(1900, 1, 1), le=dt.date(2200, 12, 31))
    due_km: int | None = Field(default=None, ge=0, le=5_000_000)
    repeat_months: int | None = Field(default=None, ge=1, le=120)
    repeat_km: int | None = Field(default=None, ge=100, le=1_000_000)

    @model_validator(mode="after")
    def complete(self) -> "CarDateWrite":
        self.label = (self.label or "").strip() or None
        if self.due_on is None and self.due_km is None:
            raise ValueError("due_on or due_km is needed")
        if self.kind == "other" and self.label is None:
            raise ValueError("label is needed for other")
        if self.due_on is None:
            self.repeat_months = None
        if self.due_km is None:
            self.repeat_km = None
        return self


class CarDateDone(BaseModel):
    # When it was done; service counts from there
    on: dt.date | None = Field(default=None, ge=dt.date(1900, 1, 1), le=dt.date(2200, 12, 31))
    km: int | None = Field(default=None, ge=0, le=5_000_000)


class CarDateRead(BaseModel):
    id: int
    car_id: int
    kind: str
    label: str | None
    due_on: dt.date | None
    due_km: int | None
    repeat_months: int | None
    repeat_km: int | None
    # Until it is due, as of today and the car's last known kilometres; negative: over
    days_left: int | None
    km_left: int | None
    # soon: within 30 days or 1000 km; due: today or over
    state: Literal["ok", "soon", "due"]
