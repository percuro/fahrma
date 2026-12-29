"""Where the logged-in person wants to be paid."""

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_user
from app.db.database import get_db
from app.models.user import User
from app.schemas.payout import PayoutRead, PayoutWrite
from app.services import payout_service
from app.services.account_service import AccountService

router = APIRouter()


@router.get("/payout", response_model=PayoutRead)
def show_own_payout(response: Response, user: User = Depends(require_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return payout_service.read_own(db, user)


@router.put("/payout", response_model=PayoutRead)
def update_own_payout(
    data: PayoutWrite,
    request: Request,
    response: Response,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    """Needs the password (or a fresh login at the provider): this is where others send money."""
    AccountService(db).confirm(user, data.password, request, request.state.session_id)
    payout_service.store(db, user, data)
    response.headers["Cache-Control"] = "no-store"
    return payout_service.read_own(db, user)


@router.delete("/payout", status_code=status.HTTP_204_NO_CONTENT)
def delete_own_payout(user: User = Depends(require_user), db: Session = Depends(get_db)):
    payout_service.delete(db, user)
