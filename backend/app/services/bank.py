"""IBANs, the QR code banking apps read (GiroCode, EPC069-12) and PayPal.me links. Pure functions."""

import re

import segno

# SEPA countries and how long their IBANs are
IBAN_LENGTHS = {
    "AD": 24, "AL": 28, "AT": 20, "BE": 16, "BG": 22, "CH": 21, "CY": 28, "CZ": 24, "DE": 22, "DK": 18,
    "EE": 20, "ES": 24, "FI": 18, "FR": 27, "GB": 22, "GI": 23, "GR": 27, "HR": 21, "HU": 28, "IE": 22,
    "IS": 26, "IT": 27, "LI": 21, "LT": 20, "LU": 20, "LV": 21, "MC": 27, "MD": 24, "ME": 22, "MK": 19,
    "MT": 31, "NL": 18, "NO": 15, "PL": 28, "PT": 25, "RO": 24, "RS": 22, "SE": 24, "SI": 19, "SK": 24,
    "SM": 27, "VA": 22,
}  # fmt: skip

MAX_HOLDER = 70
MAX_REFERENCE = 140
# What version 13 of the code holds at error correction M, the most the guideline allows
MAX_GIROCODE_BYTES = 331
MAX_HOLDER_BYTES = 2 * MAX_HOLDER
# 999 999 999.99 €, the most a transfer can carry
MAX_GIROCODE_CENTS = 99_999_999_999

PAYPAL_NAME = re.compile(r"[A-Za-z0-9]{1,20}")
_PAYPAL_PREFIX = re.compile(r"(https?://)?(www\.)?(paypal\.me|paypal\.com/paypalme)/", re.IGNORECASE)
# What PayPal can send, and what of it only in whole units
PAYPAL_CURRENCIES = frozenset(
    "AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF ILS JPY MXN MYR NOK NZD PHP PLN SEK SGD THB TWD USD".split()
)
PAYPAL_WHOLE = frozenset({"HUF", "JPY", "TWD"})


def normalize_iban(value: str) -> str | None:
    """The IBAN without spaces, or None if it cannot be right (country, length, check digits)."""
    iban = re.sub(r"\s", "", value).upper()
    if not re.fullmatch(r"[A-Z]{2}[0-9]{2}[A-Z0-9]+", iban) or IBAN_LENGTHS.get(iban[:2]) != len(iban):
        return None
    digits = "".join(str(int(char, 36)) for char in iban[4:] + iban[:4])
    return iban if int(digits) % 97 == 1 else None


def normalize_paypal(value: str) -> str | None:
    """The name of a PayPal.me link, entered as a name, with @, or as the whole link."""
    name = _PAYPAL_PREFIX.sub("", value.strip(), count=1).removeprefix("@").rstrip("/")
    return name if PAYPAL_NAME.fullmatch(name) else None


def one_line(value: str, limit: int) -> str:
    """Nothing in a name may start a new line: each line of the code is a field of the transfer."""
    printable = "".join(char if char.isprintable() else " " for char in value)
    return " ".join(printable.split())[:limit].rstrip()


def girocode_text(iban: str, holder: str, cents: int, reference: str) -> str:
    """Version 002 needs no BIC. The empty lines: BIC, purpose, reference of the creditor."""
    amount = f"EUR{cents // 100}.{cents % 100:02d}"
    # Umlauts and emoji take more than a byte each: rather shorter texts than no code
    name = _cut(one_line(holder, MAX_HOLDER), MAX_HOLDER_BYTES)
    text = "\n".join(["BCD", "002", "1", "SCT", "", name, iban, amount, "", "", ""])
    return text + _cut(one_line(reference, MAX_REFERENCE), MAX_GIROCODE_BYTES - len(text.encode()))


def _cut(text: str, size: int) -> str:
    return text.encode()[:size].decode(errors="ignore")


def girocode(iban: str, holder: str, cents: int, reference: str) -> dict | None:
    """The code as an SVG path on a square of ``size`` modules, without the quiet zone around it."""
    if not 1 <= cents <= MAX_GIROCODE_CENTS:
        return None
    # The guideline: error correction M, at most version 13
    code = segno.make(
        girocode_text(iban, holder, cents, reference), error="m", boost_error=False, micro=False, encoding="utf-8"
    )
    rows = [bytes(row) for row in code.matrix]
    path = []
    for y, row in enumerate(rows):
        x = 0
        while x < len(row):
            if not row[x]:
                x += 1
                continue
            end = x
            while end < len(row) and row[end]:
                end += 1
            path.append(f"M{x} {y}h{end - x}v1h{x - end}z")
            x = end
    return {"size": len(rows), "path": "".join(path)}


def paypal_url(name: str, cents: int, currency: str, decimals: int) -> str:
    """With the amount filled in where PayPal can take it, otherwise only the person."""
    url = f"https://paypal.me/{name}"
    if currency not in PAYPAL_CURRENCIES:
        return url
    unit = 10**decimals
    whole, rest = divmod(cents, unit)
    if rest == 0:
        return f"{url}/{whole}{currency}"
    if currency in PAYPAL_WHOLE:
        return url
    return f"{url}/{whole}.{rest:0{decimals}d}{currency}"
