"""
Smart Suggest Agent — LiveKaart's proactive intelligence layer.

Like Apple Intelligence "Suggestions", this agent analyses each user's behaviour
and proactively surfaces the most relevant deals before they even ask.

Runs daily via Vercel cron: POST /agents/smart-suggest
Also callable per-user: POST /agents/smart-suggest { "user_id": "..." }

Logic:
  1. For each user (or one user if user_id provided):
     a. Load their search history (last 30 days)
     b. Load their saved favorites (categories + stores)
     c. Find deals posted in the last 24 hours matching their patterns
     d. Score each deal (recency × relevance × price value)
     e. Send a personalised morning email with top 3 picks
"""
import hashlib
import hmac
import json
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

import anthropic
import httpx
from sqlalchemy import text
from sqlmodel import select

from backend.database import async_session_maker
from backend.models import Business, Deal, Favorite, User, UserSearch

_claude = anthropic.AsyncAnthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
_resend_key = os.getenv("RESEND_API_KEY", "")
_SECRET = os.getenv("CRON_SECRET", "LiveKaart2026cron!")
_APP_URL = os.getenv("NEXT_PUBLIC_APP_URL", "https://livekaart.com")


async def run(user_id: uuid.UUID | None = None) -> dict:
    """
    Main entry point. Processes one user if user_id given, else all opted-in users.
    Returns summary stats for the cron log.
    """
    async with async_session_maker() as session:
        if user_id:
            result = await session.exec(
                select(User).where(User.id == user_id, User.email_opt_out == False)  # noqa: E712
            )
            users = [u for u in [result.first()] if u]
        else:
            result = await session.exec(
                select(User).where(User.email_opt_out == False)  # noqa: E712
            )
            users = result.all()

    sent = 0
    skipped = 0
    errors = 0

    for user in users:
        try:
            notified = await _process_user(user)
            if notified:
                sent += 1
            else:
                skipped += 1
        except Exception as e:
            print(f"[smart_suggest] error for user {user.id}: {e}")
            errors += 1

    return {"sent": sent, "skipped": skipped, "errors": errors, "total": len(users)}


async def _process_user(user: User) -> bool:
    """Find personalised deals for one user and send the email. Returns True if email sent."""
    async with async_session_maker() as session:
        # 1. Recent searches (last 30 days)
        cutoff = datetime.now(timezone.utc) - timedelta(days=30)
        search_result = await session.exec(
            select(UserSearch.query)
            .where(UserSearch.user_id == user.id, UserSearch.created_at >= cutoff)
            .order_by(UserSearch.created_at.desc())
            .limit(20)
        )
        searches = search_result.all()

        # 2. Favourite categories + stores
        fav_result = await session.exec(
            select(Deal.category, Business.name.label("store"))
            .join(Favorite, Deal.id == Favorite.deal_id)
            .join(Business, Deal.business_id == Business.id, isouter=True)
            .where(Favorite.user_id == user.id)
            .limit(20)
        )
        favs = fav_result.all()

        if not searches and not favs:
            return False  # new user with no history — skip

        # 3. Deals posted in the last 24 hours
        since = datetime.now(timezone.utc) - timedelta(hours=24)
        new_deals_result = await session.exec(
            select(Deal, Business)
            .join(Business, Deal.business_id == Business.id, isouter=True)
            .where(Deal.status == "approved", Deal.created_at >= since)
            .order_by(Deal.created_at.desc())
            .limit(50)
        )
        new_deals = new_deals_result.all()

    if not new_deals:
        return False

    # 4. Ask Claude to pick the top 3 most relevant deals for this user
    user_profile = _build_profile_text(searches, favs)
    deals_text = "\n".join(
        f"• {d.title} — ${d.price} at {b.name if b else d.store_name} | {d.category}"
        + (f" | expires {d.expiry_date}" if d.expiry_date else "")
        for d, b in new_deals
    )

    prompt = f"""User profile:
{user_profile}

New deals posted in the last 24 hours:
{deals_text}

Pick the TOP 3 most relevant deals for this specific user based on their history.
Return ONLY valid JSON (no prose):
[
  {{"title":"...","price":"$X.XX","store":"...","reason":"one-sentence why this matches them"}}
]
If nothing is relevant, return: []"""

    response = await _claude.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=400,
        messages=[{"role": "user", "content": prompt}],
    )
    raw = response.content[0].text.strip()
    raw = re.sub(r"^```[a-z]*\s*", "", raw)
    raw = re.sub(r"\s*```$", "", raw).strip()

    try:
        picks = json.loads(raw)
    except Exception:
        return False

    if not picks or not isinstance(picks, list):
        return False

    # 5. Send personalised email
    await _send_suggestion_email(user, picks)
    return True


def _build_profile_text(searches: list[str], favs: list) -> str:
    lines = []
    if searches:
        lines.append(f"Recent searches: {', '.join(set(searches[:10]))}")
    if favs:
        cats = list({f.category for f in favs if f.category})
        stores = list({f.store for f in favs if f.store})
        if cats:
            lines.append(f"Favourite categories: {', '.join(cats[:5])}")
        if stores:
            lines.append(f"Shops at: {', '.join(stores[:4])}")
    return "\n".join(lines) or "No history available."


async def _send_suggestion_email(user: User, picks: list[dict]) -> None:
    name = user.name or "there"
    unsub = _unsub_token(str(user.id))
    unsub_url = f"{_APP_URL}/api/users/unsubscribe?uid={user.id}&token={unsub}"

    deals_html = "".join(
        f"""<tr>
          <td style="padding:12px 0;border-bottom:1px solid #f0e6d6">
            <strong style="color:#1a1a1a;font-size:15px">{p['title']}</strong><br>
            <span style="color:#FF6B35;font-size:20px;font-weight:700">{p['price']}</span>
            <span style="color:#9e9e9e;margin-left:8px">at {p['store']}</span><br>
            <span style="color:#757575;font-size:13px;margin-top:4px;display:block">{p.get('reason','')}</span>
          </td>
        </tr>"""
        for p in picks[:3]
    )

    html = f"""<!DOCTYPE html>
<html>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8f8f8;margin:0;padding:20px">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
  <div style="background:linear-gradient(135deg,#FF6B35,#e85d2c);padding:28px 24px">
    <div style="font-size:22px;font-weight:800;color:#fff">
      Live<span style="opacity:.85">Kaart</span>
    </div>
    <div style="color:rgba(255,255,255,.9);margin-top:4px;font-size:14px">
      Your personalised deal picks for today
    </div>
  </div>
  <div style="padding:24px">
    <p style="color:#1a1a1a;font-size:16px;margin:0 0 20px">
      Good morning, {name}! Based on what you love, here are today's best picks just for you:
    </p>
    <table style="width:100%;border-collapse:collapse">
      {deals_html}
    </table>
    <a href="{_APP_URL}" style="display:block;margin:24px 0;background:#FF6B35;color:#fff;text-align:center;padding:14px;border-radius:10px;font-weight:700;font-size:15px;text-decoration:none">
      View all deals →
    </a>
  </div>
  <div style="background:#f8f8f8;padding:16px 24px;text-align:center">
    <p style="color:#bdbdbd;font-size:12px;margin:0">
      <a href="{unsub_url}" style="color:#bdbdbd">Unsubscribe</a> · LiveKaart, USA
    </p>
  </div>
</div>
</body>
</html>"""

    async with httpx.AsyncClient() as client:
        await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {_resend_key}", "Content-Type": "application/json"},
            json={
                "from": "LiveKaart <deals@livekaart.com>",
                "to": [user.email],
                "subject": f"🛒 {len(picks)} new deals picked for you today",
                "html": html,
            },
            timeout=15,
        )


def _unsub_token(user_id: str) -> str:
    return hmac.new(_SECRET.encode(), user_id.encode(), hashlib.sha256).hexdigest()
