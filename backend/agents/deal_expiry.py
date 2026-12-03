"""
Deal Expiry Agent
Runs daily at midnight via APScheduler (Railway) or POST /agents/expire-deals (Vercel cron).
- Marks deals expired when expiry_date < today
- Emails store owner 2 days before expiry as a warning
- Emails store owner on day of expiry
"""
from datetime import date, timedelta

from sqlmodel import select

from backend.agents.email import send_email
from backend.database import async_session_maker
from backend.models import Business, Deal, User


async def run() -> dict:
    expired_count = 0
    warned_count = 0
    warning_date = date.today() + timedelta(days=2)

    async with async_session_maker() as session:
        # --- Expire overdue deals ---
        expired_result = await session.exec(
            select(Deal).where(Deal.status == "approved", Deal.expiry_date < date.today())
        )
        expired_deals = expired_result.all()

        for deal in expired_deals:
            deal.status = "expired"
            session.add(deal)
            expired_count += 1

            owner_email = await _get_owner_email(session, deal)
            if owner_email:
                await send_email(
                    to=owner_email,
                    subject=f"Your deal '{deal.title}' has expired",
                    html=f"""
                    <p>Hi,</p>
                    <p>Your deal <strong>{deal.title}</strong> expired on {deal.expiry_date}.
                    It has been removed from LiveKaart.</p>
                    <p>Log in to <a href="https://livekaart.com/store">livekaart.com/store</a>
                    to post a new deal and keep customers coming in.</p>
                    <p>— LiveKaart Team</p>
                    """,
                )

        # --- Warn about deals expiring in 2 days ---
        warning_result = await session.exec(
            select(Deal).where(Deal.status == "approved", Deal.expiry_date == warning_date)
        )
        warning_deals = warning_result.all()

        for deal in warning_deals:
            warned_count += 1
            owner_email = await _get_owner_email(session, deal)
            if owner_email:
                await send_email(
                    to=owner_email,
                    subject=f"Reminder: '{deal.title}' expires in 2 days",
                    html=f"""
                    <p>Hi,</p>
                    <p>Your deal <strong>{deal.title}</strong> expires on {deal.expiry_date} (2 days from now).</p>
                    <p>Log in to <a href="https://livekaart.com/store">livekaart.com/store</a>
                    to renew or update it before it disappears.</p>
                    <p>— LiveKaart Team</p>
                    """,
                )

        if expired_deals:
            await session.commit()

    print(f"[deal_expiry] expired={expired_count} warned={warned_count}")
    return {"expired": expired_count, "warned": warned_count}


async def _get_owner_email(session, deal: Deal) -> str | None:
    if not deal.business_id:
        return None
    biz = await session.get(Business, deal.business_id)
    if not biz:
        return None
    user = await session.get(User, biz.owner_user_id)
    return user.email if user else None
