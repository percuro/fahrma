import datetime as dt

from pydantic import BaseModel, Field


class PayoutWrite(BaseModel):
    # Empty: not that way
    iban: str | None = Field(default=None, max_length=60)
    # Needed with an IBAN: banks compare the name
    holder: str | None = Field(default=None, max_length=70)
    # The name of a PayPal.me link, or the link
    paypal: str | None = Field(default=None, max_length=80)
    # Accounts without a password confirm at the provider instead (reauth)
    password: str | None = Field(default=None, min_length=1, max_length=256)


class PayoutRead(BaseModel):
    iban: str | None
    holder: str | None
    paypal: str | None
    updated_at: dt.datetime | None
    # Stored, but the server's SECRETS_KEY has changed since: enter it again
    unreadable: bool


class GirocodeRead(BaseModel):
    # Modules per side, without the quiet zone (4 modules)
    size: int
    # SVG path of the dark modules
    path: str


class PayToRead(BaseModel):
    """How to pay one transfer of a settlement that is mine to pay."""

    amount_cents: int
    currency: str
    iban: str | None
    holder: str | None
    reference: str
    # Only for euros
    girocode: GirocodeRead | None
    paypal_url: str | None
    # A change shortly before a payment is worth a question to the person
    updated_at: dt.datetime
