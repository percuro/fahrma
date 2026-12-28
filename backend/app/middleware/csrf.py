from urllib.parse import urlparse

from fastapi import Request
from fastapi.responses import JSONResponse

from app.config import csrf_enabled, get_allowed_origins
from app.errors import error_body
from app.services.auth_service import SESSION_COOKIE_NAME

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
CSRF_HEADER = "X-Carshare-CSRF"
# Authenticated by a bearer token only, never by cookies: a cross-site request cannot use it
EXEMPT_PREFIX = "/v1/operator/"
CODE_EXCHANGE = "/v1/connect/token"


def _is_key_request(request: Request) -> bool:
    """A key for another app comes without the session cookie. A browser never adds a bearer key on its
    own, so another site cannot forge such a request; what a key may do is limited in token_service.
    With the session cookie the request belongs to the session (require_user decides the same way)."""
    return (
        request.headers.get("Authorization", "").lower().startswith("bearer ")
        and SESSION_COOKIE_NAME not in request.cookies
    )


def _is_code_exchange(request: Request, path: str) -> bool:
    """The overview's server collects its key (connect_service). It has no session a foreign site
    could misuse; the one-time code and the secret in the body are what counts."""
    return request.method == "POST" and path == CODE_EXCHANGE and SESSION_COOKIE_NAME not in request.cookies


def _rejected() -> JSONResponse:
    return JSONResponse(status_code=403, content=error_body("csrf_rejected", "Request origin not allowed"))


async def enforce_csrf(request: Request, call_next):
    """Changes need the custom header (not sendable cross-site without CORS) and a trusted origin."""
    if not csrf_enabled() or request.method not in UNSAFE_METHODS:
        return await call_next(request)
    path = request.scope["path"]
    root = request.scope.get("root_path", "")
    if root and path.startswith(root):
        path = path[len(root) :]
    if path.startswith(EXEMPT_PREFIX) or _is_key_request(request) or _is_code_exchange(request, path):
        return await call_next(request)

    if request.headers.get(CSRF_HEADER) != "1":
        return _rejected()

    origin = request.headers.get("Origin")
    if not origin:
        referer = request.headers.get("Referer")
        if referer:
            parsed = urlparse(referer)
            origin = f"{parsed.scheme}://{parsed.netloc}"
    if not origin or origin.rstrip("/") not in set(get_allowed_origins()):
        return _rejected()

    return await call_next(request)
