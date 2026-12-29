from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base
from app.models.group import Group
from app.models.user import User

SCOPE_READ = "read"
# Reserving a car, setting off and coming back. Only a connection with the household's overview gets
# it (connect_service), no key made by hand
SCOPE_DRIVE = "drive"
# Making a one-time link into the group for somebody the overview invites (connect_service.invite).
# Also only for a connection, and only from somebody who may invite here themselves
SCOPE_INVITE = "invite"
SCOPES = (SCOPE_READ, SCOPE_DRIVE, SCOPE_INVITE)


class ApiToken(Base):
    """A key for another app (a start page, a shortcut): reads the day of one group for its owner
    and, with "drive", reserves the cars and records trips, with "invite" lets somebody into the
    group; nothing else (see token_service). Only its hash is stored."""

    __tablename__ = "api_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    # A key reaches one group; leaving it makes the key useless
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    # Comma-separated
    scopes: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.now())
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # None: does not expire
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    user: Mapped[User] = relationship()
    group: Mapped[Group] = relationship()

    @property
    def scope_set(self) -> frozenset[str]:
        return frozenset(scope for scope in self.scopes.split(",") if scope)
