from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base

# "inspection": the periodic roadworthiness test (Pickerl in Austria, HU in Germany, MOT in the UK)
DATE_KINDS = ("inspection", "service", "tires", "insurance", "vignette", "other")


class CarDate(Base):
    """Something a car needs by a day, by a number of kilometres, or by whichever comes first."""

    __tablename__ = "car_dates"
    __table_args__ = (CheckConstraint("due_on IS NOT NULL OR due_km IS NOT NULL", name="ck_car_date_due"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    car_id: Mapped[int] = mapped_column(ForeignKey("cars.id", ondelete="CASCADE"), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    # What it is, for "other"; a note for the rest
    label: Mapped[str | None] = mapped_column(String(80), nullable=True)
    due_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    due_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Done: the next one is this much later. Without either, it is over.
    repeat_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    repeat_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
