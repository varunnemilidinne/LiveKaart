"""
Price Monitor Agent
Runs every Monday via APScheduler or POST /agents/price-monitor.
- Finds stores that haven't posted a deal in 7+ days
- Emails store owner to update their prices
- Uses Claude to generate a personalised nudge message
"""
import os
from datetime import datetime, timedelta, timezone

import anthropic
from sqlmodel import select

from backend.agents.email import send_email
from backend.database import async_session_maker
from backend.models import Business, Deal, User

_claude = anthropic.AsyncAnthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
STALE_DAYS = 7


async def run() -> dict:
    nudged = 0
    cutoff = datetime.now(timezone.utc) - timedelta(days=STALE_DAYS)

    async with async_session_maker() as session:
        businesses_result = await session.exec(select(Business).where(Business.verified == True))
        businesses = businesses_result.all()

        for biz in businesses:
            latest_result = await session.exec(
                select(Deal)
                .where(Deal.business_id == biz.id, Deal.status == "approved")
                .order_by(Deal.created_at.desc())
                .limit(1)
            )
            latest_deal = latest_result.first()

            is_stale = (
                latest_deal is None
                or latest_deal.created_at.replace(tzinfo=timezone.utc) < cutoff
            )
            if not is_stale:
                continue

            owner = await session.get(User, biz.owner_user_id)
            if not owner:
                continue

            days_since = (
                (datetime.now(timezone.utc) - latest_deal.created_at.replace(tzinfo=timezone.utc)).days
                if latest_deal else STALE_DAYS
            )
            message = await _generate_nudge(biz.name, days_since)

            await send_email(
                to=owner.email,
                subject=f"Your customers are looking for deals at {biz.name}",
                html=f"""
                <p>Hi,</p>
                <p>{message}</p>
                <p>Log in to <a href="https://livekaart.com/store">livekaart.com/store</a>
                and post today's specials — it only takes 2 minutes.</p>
                <p>— LiveKaart Team</p>
                """,
            )
            nudged += 1

    print(f"[price_monitor] nudged={nudged} stores")
    return {"nudged": nudged}


async def _generate_nudge(store_name: str, days_since: int) -> str:
    if not os.getenv("ANTHROPIC_API_KEY"):
        return (
            f"It's been {days_since} days since {store_name} posted a deal on LiveKaart. "
            "Customers are checking daily — don't miss the traffic!"
        )
    response = await _claude.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=120,
        messages=[{
            "role": "user",
            "content": (
                f"Write a short, friendly 2-sentence nudge email body for a grocery store "
                f"called '{store_name}' that hasn't posted deals in {days_since} days on LiveKaart, "
                f"a price comparison app. Be warm and motivating. No greeting or sign-off."
            ),
        }],
    )
    return response.content[0].text.strip()
