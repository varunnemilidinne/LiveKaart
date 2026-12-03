"""
Deal Match Agent
================
Trigger  → POST /agents/match-deal  (fired from deals router after create)
Orch     → run(deal_id): fetches deal, runs both sub-agents, deduplicates, emails
Sub-A 1  → _find_by_searches: Claude extracts keywords → scans user_searches (last 30 days)
Sub-A 2  → _find_by_favorites: users who saved deals in same category
Privacy  → respects email_opt_out; every email includes a signed one-click unsubscribe link
Output   → Resend email per matched user
"""
import base64
import hashlib
import hmac
import json
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

import anthropic
from sqlalchemy import text
from sqlmodel import select

from backend.agents.email import send_email
from backend.database import async_session_maker
from backend.models import Deal, Favorite, User, UserSearch

LOOKBACK_DAYS = 30
MAX_NOTIFY = 100
API_BASE = os.getenv("API_BASE_URL", "https://api.livekaart.com")

_claude = anthropic.AsyncAnthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
_SECRET = os.getenv("CRON_SECRET", "LiveKaart2026cron!")


# ── Orchestrator ─────────────────────────────────────────────────────────────

async def run(deal_id: str | uuid.UUID) -> dict:
    async with async_session_maker() as session:
        deal = await session.get(Deal, uuid.UUID(str(deal_id)))
        if not deal:
            return {"error": "deal not found", "deal_id": str(deal_id)}

        # Sub-Agent 1: Claude keyword extraction → search history match
        keywords = await _extract_keywords(deal.title, deal.category)
        search_users = await _find_by_searches(session, keywords)

        # Sub-Agent 2: category-based favorites match
        fav_users = await _find_by_favorites(session, deal.category)

        all_user_ids = (search_users | fav_users) - {deal.submitted_by}
        if not all_user_ids:
            return {"matched": 0, "notified": 0, "deal": deal.title, "keywords": keywords}

        users_result = await session.exec(
            select(User).where(
                User.id.in_(list(all_user_ids)[:MAX_NOTIFY]),
                User.email_opt_out == False,  # noqa: E712
            )
        )
        users = users_result.all()

        notified = 0
        for user in users:
            if user.email:
                ok = await _notify_user(user, deal)
                if ok:
                    notified += 1

        return {
            "matched": len(all_user_ids),
            "notified": notified,
            "deal": deal.title,
            "keywords": keywords,
        }


# ── Sub-Agent 1: keyword extraction (Claude) ─────────────────────────────────

async def _extract_keywords(title: str, category: str) -> list[str]:
    """Ask Claude which words someone would type to search for this deal."""
    prompt = (
        f'Deal: "{title}" (category: {category.replace("_", " ")})\n\n'
        "List the key product words a customer might search to find this. "
        "Return ONLY a JSON array of lowercase strings, max 6 items. No markdown.\n"
        'Example: ["basmati", "rice", "basmati rice", "long grain rice"]'
    )
    try:
        resp = await _claude.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=120,
            messages=[{"role": "user", "content": prompt}],
        )
        raw = resp.content[0].text.strip()
        raw = re.sub(r"^```[a-z]*\s*", "", raw)
        raw = re.sub(r"\s*```$", "", raw).strip()
        keywords = json.loads(raw)
        # Sanitize — prevent SQL injection in LIKE clauses
        return [re.sub(r"[^a-z0-9 ]", "", str(k).lower()).strip() for k in keywords if k][:6]
    except Exception:
        return list({w.lower() for w in re.findall(r"\b[a-zA-Z]{4,}\b", title)})[:6]


# ── Sub-Agent 1b: scan user_searches ─────────────────────────────────────────

async def _find_by_searches(session, keywords: list[str]) -> set[uuid.UUID]:
    if not keywords:
        return set()
    cutoff = datetime.now(timezone.utc) - timedelta(days=LOOKBACK_DAYS)
    conditions = " OR ".join(f"LOWER(query) LIKE :kw{i}" for i, _ in enumerate(keywords))
    params: dict = {f"kw{i}": f"%{kw}%" for i, kw in enumerate(keywords)}
    params["cutoff"] = cutoff
    try:
        result = await session.execute(
            text(f"SELECT DISTINCT user_id FROM user_searches WHERE ({conditions}) AND created_at > :cutoff AND user_id IS NOT NULL"),
            params,
        )
        return {uuid.UUID(str(row[0])) for row in result.all()}
    except Exception as e:
        print(f"[deal_matcher] search_history error: {e}")
        return set()


# ── Sub-Agent 2: category favorites ──────────────────────────────────────────

async def _find_by_favorites(session, category: str) -> set[uuid.UUID]:
    try:
        result = await session.exec(
            select(Favorite.user_id)
            .join(Deal, Favorite.deal_id == Deal.id)
            .where(Deal.category == category)
            .distinct()
        )
        return {uid for uid in result.all() if uid}
    except Exception as e:
        print(f"[deal_matcher] favorites error: {e}")
        return set()


# ── Unsubscribe token (HMAC-SHA256) ──────────────────────────────────────────

def _unsub_token(user_id: str) -> str:
    sig = hmac.new(_SECRET.encode(), user_id.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(sig).decode()


def _unsub_url(user_id: str) -> str:
    return f"{API_BASE}/users/unsubscribe?uid={user_id}&token={_unsub_token(user_id)}"


# ── Email notification ────────────────────────────────────────────────────────

async def _notify_user(user: User, deal: Deal) -> bool:
    price_str = f"${float(deal.price):.2f}" if deal.price else "Special price"
    store = deal.store_name or "a local store"
    category_label = deal.category.replace("_", " ").title() if deal.category else "Grocery"
    expiry_note = f" · Expires {deal.expiry_date}" if deal.expiry_date else ""
    unsub = _unsub_url(str(user.id))

    html = f"""
<div style="font-family:Georgia,serif;max-width:480px;margin:0 auto;border:1px solid #e8d9c3;border-radius:12px;overflow:hidden;">
  <div style="background:linear-gradient(135deg,#4a0f20 0%,#6b1a32 100%);padding:28px 24px;text-align:center;">
    <p style="color:#c8a882;font-size:11px;letter-spacing:2px;margin:0 0 6px;text-transform:uppercase;">LiveKaart &middot; Deal Alert</p>
    <h1 style="color:#f0e6d6;font-size:19px;margin:0;font-weight:900;">A deal you searched for just went live</h1>
  </div>
  <div style="padding:28px 24px;background:#fffdf9;">
    <h2 style="color:#2c1810;font-size:22px;font-weight:900;margin:0 0 4px;">{deal.title}</h2>
    <p style="color:#8b6e58;font-size:13px;margin:0 0 20px;">
      at <strong style="color:#4a0f20;">{store}</strong> &nbsp;&middot;&nbsp; {category_label}{expiry_note}
    </p>
    <div style="background:#f7f0e8;border-radius:10px;padding:16px 20px;text-align:center;margin-bottom:24px;">
      <p style="color:#8b6e58;font-size:12px;margin:0 0 4px;">Deal price</p>
      <p style="color:#6b1a32;font-size:38px;font-weight:900;margin:0;line-height:1;">{price_str}</p>
    </div>
    <a href="https://livekaart.com"
       style="display:block;background:#6b1a32;color:#f0e6d6;padding:14px 0;
              border-radius:10px;text-decoration:none;font-weight:700;
              font-size:15px;text-align:center;">
      See All Deals &rarr;
    </a>
  </div>
  <div style="padding:16px 24px;background:#fdfaf6;text-align:center;border-top:1px solid #e8d9c3;">
    <p style="color:#b09880;font-size:11px;margin:0;">
      You searched for {category_label.lower()} deals on LiveKaart.<br>
      <a href="{unsub}" style="color:#6b1a32;">Unsubscribe from deal alerts</a>
    </p>
  </div>
</div>
"""
    return await send_email(
        to=user.email,
        subject=f"New deal: {deal.title} — {price_str} at {store}",
        html=html,
    )
