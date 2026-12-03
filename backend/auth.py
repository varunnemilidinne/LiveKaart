import os
import uuid

import jwt
from fastapi import Depends, HTTPException, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from backend.database import get_session
from backend.models import User

security = HTTPBearer()
security_optional = HTTPBearer(auto_error=False)

SUPABASE_JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET", "your-jwt-secret").strip()
# .strip() guards against stray whitespace/newlines pasted into the env var
SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://your-project.supabase.co").strip()

# Supabase projects migrated to asymmetric JWT signing keys (ES256/RS256) publish
# them at this JWKS endpoint; older HS256 tokens still verify with the JWT secret.
_jwks_client = jwt.PyJWKClient(
    f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json", cache_keys=True, lifespan=3600
)


def verify_token(credentials: HTTPAuthorizationCredentials | None) -> dict | None:
    if not credentials:
        return None
    token = credentials.credentials
    try:
        alg = jwt.get_unverified_header(token).get("alg", "HS256")
        if alg == "HS256":
            key = SUPABASE_JWT_SECRET
        else:
            key = _jwks_client.get_signing_key_from_jwt(token).key
        payload = jwt.decode(
            token, key, algorithms=["HS256", "ES256", "RS256"], audience="authenticated"
        )
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.PyJWTError as e:
        raise HTTPException(status_code=401, detail=f"Invalid token: {str(e)}")


# Signup metadata uses "customer"; the users table uses "user" for shoppers.
_META_ROLE_MAP = {"customer": "user", "user": "user", "owner": "owner", "admin": "admin"}


async def _get_user_from_token(payload: dict | None, session: AsyncSession) -> User | None:
    if not payload:
        return None

    sub = payload.get("sub")
    if not sub:
        raise HTTPException(status_code=401, detail="Invalid token payload: no sub")

    user_id = uuid.UUID(sub)
    user = await session.get(User, user_id)

    if not user:
        email = payload.get("email", f"{user_id}@placeholder.com")
        meta = payload.get("user_metadata") or {}
        role = _META_ROLE_MAP.get(str(meta.get("role", "")).lower(), "user")
        # A row may already exist under this email with a different id (auth/db
        # drift). Reuse it rather than inserting a duplicate, which violates the
        # unique email constraint and crashes the whole request.
        existing = (await session.exec(select(User).where(User.email == email))).first()
        if existing:
            return existing
        user = User(id=user_id, email=email, role=role, name=meta.get("name"))
        session.add(user)
        try:
            await session.commit()
            await session.refresh(user)
        except Exception:
            await session.rollback()
            user = (await session.exec(select(User).where(User.email == email))).first()

    return user


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Security(security),
    session: AsyncSession = Depends(get_session),
) -> User:
    payload = verify_token(credentials)
    user = await _get_user_from_token(payload, session)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


async def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Security(security_optional),
    session: AsyncSession = Depends(get_session),
) -> User | None:
    payload = verify_token(credentials)
    return await _get_user_from_token(payload, session)


async def get_admin_user(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    return user


async def get_owner_user(user: User = Depends(get_current_user)) -> User:
    if user.role != "owner":
        raise HTTPException(status_code=403, detail="Owner role required")
    return user
