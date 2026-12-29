"""Encrypts payment details and the group link before they are stored (Fernet: AES-128-CBC with
HMAC-SHA256).

The key comes from SECRETS_KEY, or from a file the server makes itself next to the database
(app.config.get_secrets_key); it is never stored in the database. If it changes, what is stored
can no longer be read: `unseal` returns None, and the person enters it again.
"""

from cryptography.fernet import Fernet, InvalidToken

from app.config import get_secrets_key


def _fernet() -> Fernet:
    return Fernet(get_secrets_key())


def seal(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("ascii")


def unseal(value: str) -> str | None:
    try:
        return _fernet().decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        return None
