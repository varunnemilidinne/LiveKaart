"""
Admin gate for the ops endpoints.

Rules (same as the creaivelabs dashboard):
  1. A valid Supabase login token (verified by backend.auth.verify_token).
  2. The user row has role 'admin'.
  3. If the user has enrolled two-factor login, the token must be aal2
     (the second factor was completed in this session).
"""
import os

import httpx
from fastapi import Depends, HTTPException, Security
from fastapi.security import HTTPAuthorizationCredentials
from sqlmodel.ext.asyncio.session import AsyncSession

from backend.auth import _get_user_from_token, security, verify_token
from backend.database import get_session


async def _has_verified_factor(token: str) -> bool | None:
    url = os.environ.get("SUPABASE_URL", "").strip()
    key = (os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("SUPABASE_ANON_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not url or not key:
        return None
    try:
        async with httpx.AsyncClient(timeout=8) as c:
            r = await c.get(f"{url}/auth/v1/user", headers={"apikey": key, "Authorization": f"Bearer {token}"})
        if r.status_code != 200:
            return None
        return any(f.get("status") == "verified" for f in (r.json().get("factors") or []))
    except Exception:
        return None


async def require_admin(
    credentials: HTTPAuthorizationCredentials = Security(security),
    session: AsyncSession = Depends(get_session),
):
    payload = verify_token(credentials)
    user = await _get_user_from_token(payload, session)
    if not user or user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    if payload.get("aal") != "aal2":
        enrolled = await _has_verified_factor(credentials.credentials)
        if enrolled:
            raise HTTPException(status_code=403, detail="Finish two-factor sign-in to view this page")
    return {"id": str(user.id), "email": user.email, "aal": payload.get("aal"),
            "two_factor": payload.get("aal") == "aal2"}
