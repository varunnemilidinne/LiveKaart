"""
Seed the database from real store PDF price lists using Claude AI.

Usage:
  export DATABASE_URL="..."
  export SUPABASE_URL="..."
  export SUPABASE_SERVICE_KEY="..."
  export ANTHROPIC_API_KEY="..."

  python -m scripts.seed_from_pdfs

Edit STORE and PDF_FILES below to match your store.
"""

import asyncio
import base64
import json
import os
import re
import uuid
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

from sqlmodel import select

from backend.database import async_session_maker
from backend.models import Business, Deal, User

# ── Configure your store + PDFs here ─────────────────────────────────────────

STORE = {
    "email":   "indiabazaar@desideals.com",
    "name":    "India Bazaar",
    "address": "10604 Kitty Pozer Dr",
    "city":    "Manassas, VA",
    "lat":     38.6852,
    "lng":     -77.3761,
}

PDF_FILES = [
    "/Users/varunreddy/Downloads/India Bazaar Sales.pdf",
    "/Users/varunreddy/Downloads/India Bazaar Instant Food.pdf",
    "/Users/varunreddy/Downloads/India Bazaar Meat & Seafood.pdf",
    "/Users/varunreddy/Downloads/India Bazaar Baby.pdf",
    "/Users/varunreddy/Downloads/India Bazaar Seasoning & Sauces.pdf",
]

VALID_CATEGORIES = {
    "rice_grains", "lentils_dal", "produce", "spices",
    "halal_meat", "frozen", "dairy", "snacks", "beverages", "other",
}

# Deals valid for 14 days from today
EXPIRY = date.today() + timedelta(days=14)


# ── AI extraction ─────────────────────────────────────────────────────────────

def extract_from_pdf(pdf_path: str) -> list[dict]:
    import anthropic

    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        raise RuntimeError("ANTHROPIC_API_KEY not set")

    path = Path(pdf_path)
    if not path.exists():
        print(f"  WARNING: file not found — {pdf_path}")
        return []

    print(f"  Reading {path.name} ...")
    content = path.read_bytes()

    # Try text extraction first (fast + cheap)
    text = ""
    try:
        import pdfplumber
        with pdfplumber.open(path) as pdf:
            pages = [p.extract_text() or "" for p in pdf.pages[:15]]
            text = "\n".join(pages).strip()
    except Exception:
        pass

    client = anthropic.Anthropic(api_key=api_key)

    if text and len(text) > 100:
        msg_content = [{"type": "text", "text": f"Grocery store price list text:\n\n{text}"}]
    else:
        b64 = base64.standard_b64encode(content).decode()
        msg_content = [
            {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": b64}}
        ]

    msg_content.append({
        "type": "text",
        "text": (
            "Extract every product and its price from this grocery/desi store price list. "
            "Return ONLY valid JSON — no markdown:\n"
            '[{"title":"...","price":1.99,"category":"...","description":"..."}]\n\n'
            "- title: include brand + size/weight if shown\n"
            "- price: number only, null if missing\n"
            "- description: sale info or null\n"
            "- category: one of: rice_grains, lentils_dal, produce, spices, "
            "halal_meat, frozen, dairy, snacks, beverages, other"
        ),
    })

    message = client.messages.create(
        model="claude-opus-4-5",
        max_tokens=4096,
        messages=[{"role": "user", "content": msg_content}],
    )

    raw = message.content[0].text.strip()
    raw = re.sub(r"^```[a-z]*\n?", "", raw)
    raw = re.sub(r"\n?```$", "", raw)

    items = json.loads(raw)
    print(f"    → {len(items)} items extracted")
    return items


# ── DB helpers ────────────────────────────────────────────────────────────────

async def get_or_create_owner(session) -> User:
    result = await session.exec(select(User).where(User.email == STORE["email"]))
    user = result.first()
    if user:
        print(f"Owner exists: {STORE['email']}")
        return user

    # Create Supabase Auth user
    from supabase import create_client
    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
    try:
        res = sb.auth.admin.create_user({
            "email": STORE["email"],
            "password": "DemoPass2024!",
            "email_confirm": True,
        })
        uid = uuid.UUID(res.user.id)
        print(f"Created auth user: {STORE['email']}")
    except Exception as e:
        if "already" in str(e).lower():
            print(f"Auth user exists, using random UUID (won't be able to log in as owner)")
            uid = uuid.uuid4()
        else:
            raise

    user = User(id=uid, email=STORE["email"], name=STORE["name"], role="owner")
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def get_or_create_business(session, owner: User) -> Business:
    result = await session.exec(select(Business).where(Business.owner_user_id == owner.id))
    biz = result.first()
    if biz:
        print(f"Business exists: {biz.name}")
        return biz

    biz = Business(
        owner_user_id=owner.id,
        name=STORE["name"],
        address=STORE["address"],
        city=STORE["city"],
        latitude=STORE["lat"],
        longitude=STORE["lng"],
        verified=True,
    )
    session.add(biz)
    await session.commit()
    await session.refresh(biz)
    print(f"Created business: {biz.name}")
    return biz


# ── Main ──────────────────────────────────────────────────────────────────────

async def seed():
    async with async_session_maker() as session:
        print("\n=== Setting up store ===")
        owner = await get_or_create_owner(session)
        biz = await get_or_create_business(session, owner)

        # Load existing deal titles to avoid exact duplicates
        existing_result = await session.exec(select(Deal).where(Deal.business_id == biz.id))
        existing = {d.title.strip().lower(): d for d in existing_result.all()}
        print(f"Existing deals: {len(existing)}")

        total_created = 0
        total_updated = 0

        for pdf_path in PDF_FILES:
            print(f"\n=== Processing {Path(pdf_path).name} ===")
            try:
                items = extract_from_pdf(pdf_path)
            except Exception as e:
                print(f"  ERROR: {e}")
                continue

            for item in items:
                title = str(item.get("title", "")).strip()
                if not title:
                    continue
                cat = item.get("category", "other")
                if cat not in VALID_CATEGORIES:
                    cat = "other"
                price = item.get("price")
                key = title.lower()

                if key in existing:
                    deal = existing[key]
                    if price is not None:
                        deal.price = Decimal(str(price))
                    deal.expiry_date = EXPIRY
                    deal.status = "approved"
                    session.add(deal)
                    total_updated += 1
                else:
                    deal = Deal(
                        title=title,
                        price=Decimal(str(price)) if price is not None else None,
                        category=cat,
                        description=item.get("description"),
                        expiry_date=EXPIRY,
                        city=biz.city,
                        latitude=biz.latitude,
                        longitude=biz.longitude,
                        business_id=biz.id,
                        store_name=biz.name,
                        submitted_by=owner.id,
                        source="owner_posted",
                        status="approved",
                    )
                    session.add(deal)
                    existing[key] = deal
                    total_created += 1

            await session.commit()
            print(f"  Saved to database")

        print(f"\n✓ Done — {total_created} new deals, {total_updated} updated")
        print(f"  Store: {biz.name} ({biz.city})")
        print(f"  Login: {STORE['email']} / DemoPass2024!")


if __name__ == "__main__":
    asyncio.run(seed())
