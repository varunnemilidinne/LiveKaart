"""
Demo seed script — creates 10 owner accounts + stores + deals, and 5 customer accounts.

Usage:
  export DATABASE_URL="..."          # Your Supabase Postgres URL
  export SUPABASE_URL="..."          # https://xxx.supabase.co
  export SUPABASE_SERVICE_KEY="..."  # Service role key (Settings > API > service_role)
  python -m scripts.seed_demo

The service role key is required to create Supabase Auth users programmatically.
Find it at: Supabase Dashboard > Project Settings > API > service_role (secret).

Running a second time is safe — skips existing emails.
"""

import asyncio
import os
import uuid
from datetime import date, timedelta

from sqlmodel import select
from supabase import create_client

from backend.database import async_session_maker
from backend.models import Business, Deal, User

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_SERVICE_KEY = os.environ["SUPABASE_SERVICE_KEY"]

supabase_admin = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)

# ── Demo store owners ────────────────────────────────────────────────────────

OWNERS = [
    {"email": "patel.brothers@demo.desideals.com", "name": "Patel Brothers", "store": "Patel Brothers", "address": "9813 Liberia Ave", "city": "Manassas, VA", "lat": 38.7509, "lng": -77.4753},
    {"email": "lotte.plaza@demo.desideals.com",    "name": "Lotte Plaza",    "store": "Lotte Plaza Market", "address": "10200 Fairfax Blvd", "city": "Fairfax, VA", "lat": 38.8512, "lng": -77.2985},
    {"email": "subzi.mandi@demo.desideals.com",    "name": "Subzi Mandi",    "store": "Subzi Mandi", "address": "2720 Columbia Pike", "city": "Arlington, VA", "lat": 38.8584, "lng": -77.0897},
    {"email": "india.bazaar@demo.desideals.com",   "name": "India Bazaar",   "store": "India Bazaar", "address": "6838 Old Dominion Dr", "city": "McLean, VA", "lat": 38.9323, "lng": -77.1958},
    {"email": "apna.bazar@demo.desideals.com",     "name": "Apna Bazar",     "store": "Apna Bazar", "address": "13058 Lee Jackson Hwy", "city": "Chantilly, VA", "lat": 38.8757, "lng": -77.4234},
    {"email": "mirchi.masala@demo.desideals.com",  "name": "Mirchi Masala",  "store": "Mirchi Masala Grocery", "address": "44055 Pipeline Plaza", "city": "Ashburn, VA", "lat": 39.0437, "lng": -77.4875},
    {"email": "desi.fresh@demo.desideals.com",     "name": "Desi Fresh",     "store": "Desi Fresh Market", "address": "7316 Little River Tpke", "city": "Annandale, VA", "lat": 38.8307, "lng": -77.2048},
    {"email": "spice.route@demo.desideals.com",    "name": "Spice Route",    "store": "Spice Route Grocers", "address": "1831 Wiehle Ave", "city": "Reston, VA", "lat": 38.9586, "lng": -77.3578},
    {"email": "heritage.foods@demo.desideals.com", "name": "Heritage Foods", "store": "Heritage Foods & Spices", "address": "2800 Eisenhower Ave", "city": "Alexandria, VA", "lat": 38.8089, "lng": -77.0737},
    {"email": "royal.supermarket@demo.desideals.com", "name": "Royal Supermarket", "store": "Royal Indian Supermarket", "address": "20937 Ashburn Rd", "city": "Ashburn, VA", "lat": 39.0568, "lng": -77.4647},
]

# ── Demo customer accounts ───────────────────────────────────────────────────

CUSTOMERS = [
    {"email": "priya.customer@demo.desideals.com",   "name": "Priya Sharma"},
    {"email": "raj.customer@demo.desideals.com",     "name": "Raj Patel"},
    {"email": "anita.customer@demo.desideals.com",   "name": "Anita Reddy"},
    {"email": "vikram.customer@demo.desideals.com",  "name": "Vikram Nair"},
    {"email": "sunita.customer@demo.desideals.com",  "name": "Sunita Gupta"},
]

# ── Deals per store (varies by store type) ──────────────────────────────────

def build_deals(biz: Business, owner_id: uuid.UUID) -> list[Deal]:
    base = dict(
        business_id=biz.id,
        store_name=biz.name,
        city=biz.city,
        latitude=biz.latitude,
        longitude=biz.longitude,
        submitted_by=owner_id,
        status="approved",
    )
    week = date.today() + timedelta(days=7)
    two_weeks = date.today() + timedelta(days=14)

    return [
        Deal(title="Basmati Rice Extra Long 20lb", category="rice_grains",    price=19.99, expiry_date=week,      **base),
        Deal(title="Toor Dal 4lb",                 category="lentils_dal",    price=5.49,  expiry_date=week,      **base),
        Deal(title="Fresh Okra (Bhindi) 1lb",      category="produce",        price=1.49,  expiry_date=week,      **base),
        Deal(title="MDH Garam Masala 100g",        category="spices",         price=2.49,  expiry_date=two_weeks, **base),
        Deal(title="Halal Chicken Breast 2lb",     category="halal_meat",     price=6.99,  expiry_date=week,      **base),
        Deal(title="Deep Frozen Samosas 24pk",     category="frozen",         price=8.99,  expiry_date=two_weeks, **base),
        Deal(title="Amul Butter 500g",             category="dairy",          price=4.49,  expiry_date=week,      **base),
        Deal(title="Haldiram's Bhujia Sev 400g",   category="snacks",         price=3.49,  expiry_date=two_weeks, **base),
        Deal(title="Aashirvaad Atta Whole Wheat 10lb", category="rice_grains",price=12.99, expiry_date=two_weeks, **base),
        Deal(title="Fresh Paneer 400g",            category="dairy",          price=6.49,  expiry_date=week,      **base),
        Deal(title="Chana Dal 2lb",                category="lentils_dal",    price=3.29,  expiry_date=week,      **base),
        Deal(title="Everest Biryani Masala 100g",  category="spices",         price=1.99,  expiry_date=two_weeks, **base),
        Deal(title="MTR Ready to Eat Dal Makhni",  category="frozen",         price=3.99,  expiry_date=two_weeks, **base),
        Deal(title="Lassi Mango 1L",               category="dairy",          price=2.99,  expiry_date=week,      **base),
        Deal(title="Besan (Chickpea Flour) 2lb",   category="rice_grains",    price=2.49,  expiry_date=two_weeks, **base),
    ]


# ── Helper: create or fetch Supabase Auth user ───────────────────────────────

def create_auth_user(email: str, name: str, role: str) -> uuid.UUID:
    """Creates a Supabase Auth user with a fixed demo password. Returns the UUID."""
    try:
        res = supabase_admin.auth.admin.create_user({
            "email": email,
            "password": "DemoPass2024!",
            "email_confirm": True,
            "user_metadata": {"name": name, "role": role},
        })
        print(f"  Created auth user: {email}")
        return uuid.UUID(res.user.id)
    except Exception as e:
        msg = str(e)
        if "already been registered" in msg or "already exists" in msg:
            # Fetch existing user ID via admin list
            # Supabase Python SDK doesn't expose get_user_by_email directly on admin,
            # so we rely on the DB upsert below to handle this case
            print(f"  Auth user exists, skipping: {email}")
            return None
        raise


# ── Main ─────────────────────────────────────────────────────────────────────

async def seed():
    async with async_session_maker() as session:

        # ── Customer accounts ────────────────────────────────────────────────
        print("\n=== Creating customer accounts ===")
        for c in CUSTOMERS:
            existing = await session.exec(select(User).where(User.email == c["email"]))
            if existing.first():
                print(f"  Skip existing: {c['email']}")
                continue
            uid = create_auth_user(c["email"], c["name"], "user")
            if uid is None:
                print(f"  WARNING: could not get UID for {c['email']}, skipping DB row")
                continue
            session.add(User(id=uid, email=c["email"], name=c["name"], role="user"))
        await session.commit()

        # ── Owner accounts + businesses + deals ──────────────────────────────
        print("\n=== Creating owner accounts, stores, and deals ===")
        for o in OWNERS:
            existing_user = await session.exec(select(User).where(User.email == o["email"]))
            owner_row = existing_user.first()

            if owner_row is None:
                uid = create_auth_user(o["email"], o["name"], "owner")
                if uid is None:
                    print(f"  WARNING: could not get UID for {o['email']}, skipping")
                    continue
                owner_row = User(id=uid, email=o["email"], name=o["name"], role="owner")
                session.add(owner_row)
                await session.commit()
                await session.refresh(owner_row)
            else:
                print(f"  User exists: {o['email']}")

            existing_biz = await session.exec(
                select(Business).where(Business.owner_user_id == owner_row.id)
            )
            biz = existing_biz.first()

            if biz is None:
                biz = Business(
                    owner_user_id=owner_row.id,
                    name=o["store"],
                    address=o["address"],
                    city=o["city"],
                    latitude=o["lat"],
                    longitude=o["lng"],
                    verified=True,
                )
                session.add(biz)
                await session.commit()
                await session.refresh(biz)
                print(f"  Created store: {biz.name}")
            else:
                print(f"  Store exists: {biz.name}")

            existing_deals = await session.exec(
                select(Deal).where(Deal.business_id == biz.id)
            )
            if existing_deals.first():
                print(f"  Deals exist for {biz.name}, skipping")
                continue

            for deal in build_deals(biz, owner_row.id):
                session.add(deal)
            await session.commit()
            print(f"  Added 15 deals for {biz.name}")

    print("\n✓ Seed complete.")
    print("\nDemo credentials (all accounts use password: DemoPass2024!)")
    print("\nOwner logins:")
    for o in OWNERS:
        print(f"  {o['email']}")
    print("\nCustomer logins:")
    for c in CUSTOMERS:
        print(f"  {c['email']}")


if __name__ == "__main__":
    asyncio.run(seed())
