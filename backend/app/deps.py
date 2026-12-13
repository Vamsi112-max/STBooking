from datetime import datetime, timezone

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.errors import AuthError, ForbiddenError
from app.models import Role, User
from app.security import decode_token

bearer = HTTPBearer(auto_error=False)


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise AuthError("Missing authorization header")
    payload = decode_token(creds.credentials)
    user = db.get(User, int(payload["sub"]))
    if user is None:
        raise AuthError("User no longer exists")
    now = datetime.now(timezone.utc)
    prev = user.last_seen_at
    if prev is None or (now - (prev if prev.tzinfo else prev.replace(tzinfo=timezone.utc))).total_seconds() >= 30:
        user.last_seen_at = now
        db.commit()
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != Role.ADMIN:
        raise ForbiddenError("Admin access required")
    return user
