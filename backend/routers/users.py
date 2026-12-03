import base64
import hashlib
import hmac
import os
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy import text
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from backend.auth import get_current_user
from backend.database import get_session
from backend.models import (
    Business,
    ChatSession,
    Deal,
    Favorite,
    ShoppingListItem,
    User,
    UserSearch,
)
from backend.supabase_client import supabase_admin

router = APIRouter(prefix="/users", tags=["Users"])

_SECRET = os.getenv("CRON_SECRET", "LiveKaart2026cron!")


def _unsub_token(user_id: str) -> str:
    sig = hmac.new(_SECRET.encode(), user_id.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(sig).decode()


# ── Profile ───────────────────────────────────────────────────────────────────

@router.get("/me")
async def get_me(
    user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)
):
    try:
        business = None
        if user.role == "owner":
            result = await session.exec(select(Business).where(Business.owner_user_id == user.id))
            business = result.first()
        return {"user": user, "business": business}
    except Exception:
        raise HTTPException(status_code=500, detail="Internal server error")


# ── Login help: does this email have an account? ─────────────────────────────
# Lets the login screens say "no account found" vs "wrong password".

@router.get("/exists")
async def email_exists(email: str, session: AsyncSession = Depends(get_session)):
    result = await session.exec(
        text("select 1 from auth.users where lower(email) = lower(:e) limit 1").bindparams(e=email.strip())
    )
    return {"exists": result.first() is not None}


# ── GDPR / CCPA data export ───────────────────────────────────────────────────

@router.get("/me/data")
async def export_my_data(
    user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)
):
    """Returns everything LiveKaart holds about this user."""
    try:
        business = None
        deals = []
        favorites_list = []

        if user.role == "owner":
            biz_result = await session.exec(
                select(Business).where(Business.owner_user_id == user.id)
            )
            business = biz_result.first()
            if business:
                deal_result = await session.exec(
                    select(Deal).where(Deal.business_id == business.id)
                )
                deals = deal_result.all()

        fav_result = await session.exec(select(Favorite).where(Favorite.user_id == user.id))
        favorites_list = fav_result.all()

        search_result = await session.exec(
            select(UserSearch).where(UserSearch.user_id == user.id).order_by(UserSearch.created_at.desc())
        )
        searches = search_result.all()

        return {
            "export_info": {
                "requested_by": str(user.id),
                "note": "This is all data LiveKaart holds about you.",
            },
            "account": {
                "id": str(user.id),
                "email": user.email,
                "name": user.name,
                "role": user.role,
                "email_opt_out": user.email_opt_out,
                "created_at": user.created_at.isoformat(),
            },
            "business": {
                "id": str(business.id),
                "name": business.name,
                "city": business.city,
                "address": business.address,
                "verified": business.verified,
                "created_at": business.created_at.isoformat(),
            } if business else None,
            "deals_posted": [
                {
                    "id": str(d.id),
                    "title": d.title,
                    "price": str(d.price) if d.price else None,
                    "category": d.category,
                    "city": d.city,
                    "status": d.status,
                    "created_at": d.created_at.isoformat(),
                }
                for d in deals
            ],
            "favorites": [
                {"deal_id": str(f.deal_id), "saved_at": f.created_at.isoformat()}
                for f in favorites_list
            ],
            "search_history": [
                {"query": s.query, "searched_at": s.created_at.isoformat()}
                for s in searches
            ],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── One-click unsubscribe (no login required — called from email link) ────────

@router.get("/unsubscribe", response_class=HTMLResponse)
async def unsubscribe(uid: str, token: str, session: AsyncSession = Depends(get_session)):
    expected = _unsub_token(uid)
    if not hmac.compare_digest(token, expected):
        return HTMLResponse(_unsub_page("Invalid or expired unsubscribe link.", success=False), status_code=400)

    try:
        user = await session.get(User, uuid.UUID(uid))
        if not user:
            return HTMLResponse(_unsub_page("Account not found.", success=False), status_code=404)

        if not user.email_opt_out:
            user.email_opt_out = True
            session.add(user)
            await session.commit()

        return HTMLResponse(_unsub_page(user.email, success=True))
    except Exception as e:
        return HTMLResponse(_unsub_page(f"Something went wrong: {e}", success=False), status_code=500)


def _unsub_page(detail: str, success: bool) -> str:
    icon = "✓" if success else "✗"
    heading = "Unsubscribed" if success else "Unsubscribe failed"
    body = f"{detail} will no longer receive deal alert emails." if success else detail
    color = "#6b1a32" if success else "#b71c1c"
    return f"""<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{heading} · LiveKaart</title></head>
<body style="font-family:Georgia,serif;background:#fdfaf6;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;">
  <div style="text-align:center;padding:48px 32px;max-width:400px;">
    <div style="width:72px;height:72px;border-radius:50%;background:{color};color:#f0e6d6;font-size:32px;line-height:72px;margin:0 auto 24px;">{icon}</div>
    <h1 style="color:#2c1810;font-size:22px;margin:0 0 12px;">{heading}</h1>
    <p style="color:#8b6e58;font-size:15px;line-height:1.6;margin:0 0 28px;">{body}</p>
    <a href="https://livekaart.com" style="display:inline-block;background:{color};color:#f0e6d6;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px;">Back to LiveKaart</a>
  </div>
</body></html>"""


# ── Delete my search history ──────────────────────────────────────────────────

@router.delete("/me/searches")
async def clear_search_history(
    user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)
):
    """User can wipe their own AI search history."""
    try:
        result = await session.exec(select(UserSearch).where(UserSearch.user_id == user.id))
        for row in result.all():
            await session.delete(row)
        await session.commit()
        return {"deleted": True}
    except Exception as e:
        await session.rollback()
        raise HTTPException(status_code=500, detail=str(e))


# ── Delete account ────────────────────────────────────────────────────────────

@router.delete("/me")
async def delete_my_account(
    user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)
):
    """Permanently delete account + all associated data. Irreversible."""
    uid = user.id
    try:
        # Every table that references users.id must be cleared first, or deleting
        # the users row (and the auth user) fails on a foreign-key constraint.
        for model, col in (
            (UserSearch, UserSearch.user_id),
            (Favorite, Favorite.user_id),
            (ChatSession, ChatSession.user_id),
            (ShoppingListItem, ShoppingListItem.user_id),
        ):
            for row in (await session.exec(select(model).where(col == uid))).all():
                await session.delete(row)

        # Deals submitted by the user + their business's deals, plus favorites
        # that point at those deals (favorites.deal_id blocks the deal delete).
        deal_ids: set[uuid.UUID] = set()
        deals_to_delete = list((await session.exec(select(Deal).where(Deal.submitted_by == uid))).all())
        deal_ids.update(d.id for d in deals_to_delete)
        business = (await session.exec(select(Business).where(Business.owner_user_id == uid))).first()
        if business:
            for deal in (await session.exec(select(Deal).where(Deal.business_id == business.id))).all():
                if deal.id not in deal_ids:
                    deal_ids.add(deal.id)
                    deals_to_delete.append(deal)
        if deal_ids:
            for fav in (await session.exec(select(Favorite).where(Favorite.deal_id.in_(deal_ids)))).all():
                await session.delete(fav)
        for deal in deals_to_delete:
            await session.delete(deal)
        if business:
            await session.delete(business)

        # Tables without an ORM model that reference the user — clear by raw SQL
        # (same transaction). These would otherwise block the users-row delete.
        for tbl in ("user_savings_history", "user_grocery_lists"):
            await session.exec(text(f"delete from {tbl} where user_id = :uid").bindparams(uid=uid))

        await session.delete(user)
        await session.commit()

        # Remove the Supabase auth login via the service-role admin API.
        try:
            supabase_admin.auth.admin.delete_user(str(uid))
        except Exception as e_admin:
            # If the auth login is already gone, deletion is effectively complete.
            if "not found" not in str(e_admin).lower():
                try:
                    await session.exec(
                        text("delete from auth.users where id = cast(:uid as uuid)").bindparams(uid=str(uid))
                    )
                    await session.commit()
                except Exception as e_sql:
                    raise HTTPException(status_code=500, detail=f"auth-delete failed: {e_admin} | {e_sql}")

        return {"deleted": True, "message": "Account and all associated data permanently deleted."}
    except HTTPException:
        raise
    except Exception as e:
        msg = f"{type(e).__name__}: {str(e)[:400]}"
        try:
            await session.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=msg)
