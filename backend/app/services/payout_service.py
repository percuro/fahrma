"""Where people want to be paid. Stored sealed (secret_box), and shown to nobody but the person
themselves and whoever still owes them money from a settlement."""

import json

from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import AppError
from app.models.payout import PayoutDetails
from app.models.settlement import Settlement, SettlementTransfer
from app.models.user import User
from app.schemas.payout import PayoutWrite
from app.services import bank, security_log
from app.services.access import GroupContext
from app.services.auth_service import utcnow
from app.services.secret_box import seal, unseal

# Every amount is in hundredths, whatever the currency
DECIMALS = 2
EMPTY = {"iban": None, "holder": None, "paypal": None}


def _open(row: PayoutDetails) -> dict | None:
    text = unseal(row.sealed)
    return None if text is None else {**EMPTY, **json.loads(text)}


def read_own(db: Session, user: User) -> dict:
    row = db.get(PayoutDetails, user.id)
    if row is None:
        return {**EMPTY, "updated_at": None, "unreadable": False}
    details = _open(row)
    return {**(details or EMPTY), "updated_at": row.updated_at, "unreadable": details is None}


def _invalid(code: str, message: str) -> AppError:
    return AppError(status.HTTP_422_UNPROCESSABLE_CONTENT, code, message)


def _checked(data: PayoutWrite) -> dict:
    iban = holder = paypal = None
    if (data.iban or "").strip():
        if (iban := bank.normalize_iban(data.iban)) is None:
            raise _invalid("iban_invalid", "This is not a valid IBAN of a SEPA country")
        if not (holder := bank.one_line(data.holder or "", bank.MAX_HOLDER)):
            raise _invalid("holder_missing", "Enter the name of the account holder")
    if (data.paypal or "").strip() and (paypal := bank.normalize_paypal(data.paypal)) is None:
        raise _invalid("paypal_invalid", "This is not the name of a PayPal.me link")
    return {"iban": iban, "holder": holder, "paypal": paypal}


def store(db: Session, user: User, data: PayoutWrite) -> None:
    """The caller has confirmed that it is really this person: whoever can change this redirects
    other people's money."""
    details = _checked(data)
    if not any(details.values()):
        return delete(db, user)
    row = db.get(PayoutDetails, user.id)
    if row is None:
        row = PayoutDetails(user_id=user.id)
        db.add(row)
    row.sealed, row.updated_at = seal(json.dumps(details, ensure_ascii=False)), utcnow()
    security_log.record(db, "account.payout_changed", actor=user, target=user, commit=False)
    db.commit()


def delete(db: Session, user: User) -> None:
    row = db.get(PayoutDetails, user.id)
    if row is None:
        return
    db.delete(row)
    security_log.record(db, "account.payout_removed", actor=user, target=user, commit=False)
    db.commit()


def with_details(db: Session, user_ids: set[int]) -> set[int]:
    """Who of them left payment details."""
    if not user_ids:
        return set()
    return set(db.scalars(select(PayoutDetails.user_id).where(PayoutDetails.user_id.in_(user_ids))))


def pay_to(ctx: GroupContext, transfer_id: int) -> dict:
    """What I need to pay an open transfer of mine; the same 404 whether the other person left
    nothing or it is not mine to pay."""
    transfer = ctx.db.scalar(
        select(SettlementTransfer)
        .join(Settlement, Settlement.id == SettlementTransfer.settlement_id)
        .where(
            SettlementTransfer.id == transfer_id,
            Settlement.group_id == ctx.group.id,
            SettlementTransfer.from_user_id == ctx.user.id,
            SettlementTransfer.paid_at.is_(None),
        )
    )
    row = ctx.db.get(PayoutDetails, transfer.to_user_id) if transfer is not None else None
    details = _open(row) if row is not None else None
    if details is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "payout_not_found", "There are no payment details for you here")
    currency, cents = ctx.group.currency, transfer.amount_cents
    reference = bank.one_line(ctx.group.name, bank.MAX_REFERENCE)
    return {
        "amount_cents": cents,
        "currency": currency,
        "iban": details["iban"],
        "holder": details["holder"],
        "reference": reference,
        "girocode": (
            bank.girocode(details["iban"], details["holder"], cents, reference)
            if details["iban"] and currency == "EUR"
            else None
        ),
        "paypal_url": bank.paypal_url(details["paypal"], cents, currency, DECIMALS) if details["paypal"] else None,
        "updated_at": row.updated_at,
    }
