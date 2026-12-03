"""
Store Onboarding Agent
Triggered via POST /agents/onboarding when admin approves a new store.
- Sends personalised welcome email to store owner
- Uses Claude to write a warm, personalised intro based on store name
- Notifies Varun (admin) of the new approval
"""
import os
import uuid

import anthropic
from sqlmodel import select

from backend.agents.email import send_email
from backend.database import async_session_maker
from backend.models import Business, User

_claude = anthropic.AsyncAnthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@example.com")


async def run(business_id: uuid.UUID) -> dict:
    async with async_session_maker() as session:
        biz = await session.get(Business, business_id)
        if not biz:
            return {"error": "business not found"}

        owner = await session.get(User, biz.owner_user_id)
        if not owner:
            return {"error": "owner not found"}

        welcome_body = await _generate_welcome(biz.name, owner.name)

        await send_email(
            to=owner.email,
            subject=f"Welcome to LiveKaart, {biz.name}! 🎉",
            html=f"""
            <div style="font-family:sans-serif;max-width:600px;margin:0 auto">
              <h2 style="color:#4a0f20">Welcome to LiveKaart!</h2>
              <p>{welcome_body}</p>
              <h3>Here's how to get started:</h3>
              <ol>
                <li>Log in at <a href="https://livekaart.com/store">livekaart.com/store</a></li>
                <li>Upload your store logo and cover photo</li>
                <li>Post your first weekly deals with prices and photos</li>
                <li>Customers in your area will see them immediately</li>
              </ol>
              <p>It takes less than 5 minutes to post your first deal.</p>
              <a href="https://livekaart.com/store"
                 style="background:#4a0f20;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;display:inline-block;margin-top:8px">
                Go to your store dashboard →
              </a>
              <p style="color:#888;font-size:0.85rem;margin-top:24px">
                Questions? Reply to this email — we're here to help.
              </p>
            </div>
            """,
        )

        # Notify admin
        await send_email(
            to=ADMIN_EMAIL,
            subject=f"New store approved: {biz.name}",
            html=f"<p><strong>{biz.name}</strong> ({owner.email}) has been approved and onboarded.</p>",
        )

    print(f"[onboarding] sent welcome to {owner.email} for {biz.name}")
    return {"status": "sent", "store": biz.name, "owner": owner.email}


async def _generate_welcome(store_name: str, owner_name: str | None) -> str:
    greeting = owner_name or "there"
    if not os.getenv("ANTHROPIC_API_KEY"):
        return (
            f"Hi {greeting}, we're thrilled to have {store_name} on LiveKaart. "
            "Thousands of shoppers in your area will now be able to find your deals, "
            "compare prices, and choose your store over the competition."
        )
    response = await _claude.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=150,
        messages=[{
            "role": "user",
            "content": (
                f"Write a warm 2-sentence welcome email body for '{greeting}', the owner of '{store_name}', "
                f"a store that just joined LiveKaart — a grocery price comparison app. "
                f"Make them feel excited and valued. No greeting or sign-off."
            ),
        }],
    )
    return response.content[0].text.strip()
