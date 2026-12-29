from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class PayoutDetails(Base):
    """Where someone wants to be paid: IBAN, account holder and PayPal name, sealed together
    (app.services.secret_box). A copy of the database alone does not give them away."""

    __tablename__ = "payout_details"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    sealed: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
