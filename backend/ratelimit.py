"""Rate limits for routes that cost money (Claude, Whisper, Google Places).

Key: the verified login's user id when a valid token is sent, else the caller's
network address (first X-Forwarded-For hop on Vercel). Requests that carry the
server's CRON_SECRET (the ops test suites and crons) are not limited.

Counters live in each serverless instance's memory, so a determined caller who
lands on many instances can exceed them; the hourly AI-spend alert
(OPS_SPEND_ALERT_USD) is the backstop. A shared store (Redis) would make them
exact; see blueprint section 56.
"""
import os
import uuid

from fastapi import Depends, Request, Security
from fastapi.security import HTTPAuthorizationCredentials
from slowapi import Limiter
from sqlmodel.ext.asyncio.session import AsyncSession

from backend.auth import get_optional_user, security_optional, verify_token
from backend.database import get_session

CRON_SECRET = os.getenv("CRON_SECRET", "")

# Per key. Signed-in shoppers and anonymous visitors share the same numbers;
# anonymous ones are keyed by address, so one address cannot burn through them.
CHAT = "20/minute;300/day"
VOICE = "10/minute;100/day"
PLACES = "30/minute;500/day"


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        return fwd.split(",")[0].strip()
    host = request.client.host if request.client else "unknown"
    return request.headers.get("x-real-ip") or host


def is_internal(request: Request) -> bool:
    return bool(CRON_SECRET) and request.headers.get("authorization", "") == f"Bearer {CRON_SECRET}"


def key(request: Request) -> str:
    if is_internal(request):
        return f"internal:{uuid.uuid4()}"   # a fresh bucket per request: never limited
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        try:
            from fastapi.security import HTTPAuthorizationCredentials
            creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=auth[7:].strip())
            payload = verify_token(creds)
            if payload and payload.get("sub"):
                return f"user:{payload['sub']}"
        except Exception:
            pass   # an invalid token is rejected by the route itself; limit by address meanwhile
    return f"ip:{client_ip(request)}"


limiter = Limiter(key_func=key, default_limits=[])


async def get_optional_user_or_internal(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Security(security_optional),
    session: AsyncSession = Depends(get_session),
):
    """Like get_optional_user, but the server's own CRON_SECRET counts as no user
    instead of being rejected as a bad login token."""
    if is_internal(request):
        return None
    return await get_optional_user(credentials, session)
