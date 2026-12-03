"""
Seed script — 20 stores, 50+ products, same items at multiple stores with
different prices so cart comparison shows real differences.
"""

import os
import uuid
import random
from datetime import date, timedelta, datetime, timezone
from supabase import create_client

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_SERVICE_KEY = os.environ["SUPABASE_SERVICE_KEY"]

sb = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)

random.seed(42)

# ── Stores ────────────────────────────────────────────────────────────────────

STORES = [
    {"email": "patel.brothers@demo.livekaart.com",      "name": "Patel Brothers",            "store": "Patel Brothers",               "address": "9813 Liberia Ave",          "city": "Manassas, VA",    "lat": 38.7509, "lng": -77.4753},
    {"email": "lotte.plaza@demo.livekaart.com",          "name": "Lotte Plaza",                "store": "Lotte Plaza Market",           "address": "10200 Fairfax Blvd",        "city": "Fairfax, VA",     "lat": 38.8512, "lng": -77.2985},
    {"email": "subzi.mandi@demo.livekaart.com",          "name": "Subzi Mandi",                "store": "Subzi Mandi",                  "address": "2720 Columbia Pike",        "city": "Arlington, VA",   "lat": 38.8584, "lng": -77.0897},
    {"email": "india.bazaar@demo.livekaart.com",         "name": "India Bazaar",               "store": "India Bazaar",                 "address": "6838 Old Dominion Dr",      "city": "McLean, VA",      "lat": 38.9323, "lng": -77.1958},
    {"email": "apna.bazar@demo.livekaart.com",           "name": "Apna Bazar",                 "store": "Apna Bazar",                   "address": "13058 Lee Jackson Hwy",     "city": "Chantilly, VA",   "lat": 38.8757, "lng": -77.4234},
    {"email": "mirchi.masala@demo.livekaart.com",        "name": "Mirchi Masala",              "store": "Mirchi Masala Grocery",        "address": "44055 Pipeline Plaza",      "city": "Ashburn, VA",     "lat": 39.0437, "lng": -77.4875},
    {"email": "desi.fresh@demo.livekaart.com",           "name": "Desi Fresh",                 "store": "Desi Fresh Market",            "address": "7316 Little River Tpke",    "city": "Annandale, VA",   "lat": 38.8307, "lng": -77.2048},
    {"email": "spice.route@demo.livekaart.com",          "name": "Spice Route",                "store": "Spice Route Grocers",          "address": "1831 Wiehle Ave",           "city": "Reston, VA",      "lat": 38.9586, "lng": -77.3578},
    {"email": "heritage.foods@demo.livekaart.com",       "name": "Heritage Foods",             "store": "Heritage Foods & Spices",      "address": "2800 Eisenhower Ave",       "city": "Alexandria, VA",  "lat": 38.8089, "lng": -77.0737},
    {"email": "royal.supermarket@demo.livekaart.com",    "name": "Royal Supermarket",          "store": "Royal Indian Supermarket",     "address": "20937 Ashburn Rd",          "city": "Ashburn, VA",     "lat": 39.0568, "lng": -77.4647},
    {"email": "green.chili@demo.livekaart.com",          "name": "Green Chili Grocery",        "store": "Green Chili Grocery",          "address": "3210 Duke St",              "city": "Alexandria, VA",  "lat": 38.8194, "lng": -77.0988},
    {"email": "bombay.bazaar@demo.livekaart.com",        "name": "Bombay Bazaar",              "store": "Bombay Bazaar",                "address": "5765 Burke Centre Pkwy",    "city": "Burke, VA",       "lat": 38.7897, "lng": -77.2763},
    {"email": "taste.india@demo.livekaart.com",          "name": "Taste of India Market",      "store": "Taste of India Market",        "address": "8027 Leesburg Pike",        "city": "Vienna, VA",      "lat": 38.9013, "lng": -77.2360},
    {"email": "golden.farm@demo.livekaart.com",          "name": "Golden Farm Fresh",          "store": "Golden Farm Fresh",            "address": "2421 Centreville Rd",       "city": "Herndon, VA",     "lat": 38.9696, "lng": -77.3860},
    {"email": "curry.leaf@demo.livekaart.com",           "name": "Curry Leaf Superstore",      "store": "Curry Leaf Superstore",        "address": "14150 Sullyfield Cir",      "city": "Chantilly, VA",   "lat": 38.8823, "lng": -77.4110},
    {"email": "masala.hub@demo.livekaart.com",           "name": "Masala Hub",                 "store": "Masala Hub",                   "address": "6201 Leesburg Pike",        "city": "Falls Church, VA", "lat": 38.8790, "lng": -77.1710},
    {"email": "punjabi.store@demo.livekaart.com",        "name": "Punjabi Store",              "store": "Punjabi Store & Sweets",       "address": "11130 Lee Hwy",             "city": "Fairfax, VA",     "lat": 38.8601, "lng": -77.3241},
    {"email": "south.indian@demo.livekaart.com",         "name": "South Indian Grocers",       "store": "South Indian Grocers",         "address": "3610 Chain Bridge Rd",      "city": "Fairfax, VA",     "lat": 38.8492, "lng": -77.3012},
    {"email": "dilli.mart@demo.livekaart.com",           "name": "Dilli Mart",                 "store": "Dilli Mart",                   "address": "45650 Dulles Eastern Plz",  "city": "Sterling, VA",    "lat": 39.0021, "lng": -77.4298},
    {"email": "gujarat.sweets@demo.livekaart.com",       "name": "Gujarat Sweets & Grocery",   "store": "Gujarat Sweets & Grocery",     "address": "1560 Wilson Blvd",          "city": "Arlington, VA",   "lat": 38.8929, "lng": -77.0741},
]

# ── Product catalog ────────────────────────────────────────────────────────────
# base_price is the "market" price; each store gets a random ±15% variation
# availability = fraction of stores that carry this item (1.0 = all stores)

PRODUCTS = [
    # Rice & Grains — available everywhere, good for comparison
    {"title": "Basmati Rice Extra Long 20lb",         "category": "rice_grains",  "base": 21.99, "avail": 1.0},
    {"title": "Aashirvaad Atta Whole Wheat 10lb",     "category": "rice_grains",  "base": 13.99, "avail": 1.0},
    {"title": "Idli Rice 10lb",                       "category": "rice_grains",  "base": 9.99,  "avail": 0.8},
    {"title": "Sona Masoori Rice 20lb",               "category": "rice_grains",  "base": 18.99, "avail": 0.7},
    {"title": "Besan Chickpea Flour 4lb",             "category": "rice_grains",  "base": 5.49,  "avail": 0.9},
    {"title": "Semolina Rava 4lb",                    "category": "rice_grains",  "base": 3.99,  "avail": 0.75},

    # Lentils & Dal
    {"title": "Toor Dal 4lb",                         "category": "lentils_dal",  "base": 5.99,  "avail": 1.0},
    {"title": "Chana Dal 4lb",                        "category": "lentils_dal",  "base": 5.49,  "avail": 0.9},
    {"title": "Moong Dal Split 4lb",                  "category": "lentils_dal",  "base": 5.99,  "avail": 0.9},
    {"title": "Urad Dal Whole 4lb",                   "category": "lentils_dal",  "base": 6.49,  "avail": 0.8},
    {"title": "Masoor Dal Red 4lb",                   "category": "lentils_dal",  "base": 4.99,  "avail": 0.85},
    {"title": "Rajma Red Kidney Beans 4lb",           "category": "lentils_dal",  "base": 5.29,  "avail": 0.7},
    {"title": "Chhole Chickpeas 4lb",                 "category": "lentils_dal",  "base": 4.79,  "avail": 0.75},

    # Produce — mostly available, good for comparison
    {"title": "Fresh Okra Bhindi 1lb",                "category": "produce",      "base": 1.79,  "avail": 0.9},
    {"title": "Fresh Bitter Gourd Karela 1lb",        "category": "produce",      "base": 1.99,  "avail": 0.8},
    {"title": "Fresh Bottle Gourd Lauki 1 unit",      "category": "produce",      "base": 2.49,  "avail": 0.75},
    {"title": "Fresh Green Chilies 1lb",              "category": "produce",      "base": 1.49,  "avail": 0.95},
    {"title": "Fresh Curry Leaves 1 bunch",           "category": "produce",      "base": 0.99,  "avail": 0.85},
    {"title": "Fresh Fenugreek Methi 1 bunch",        "category": "produce",      "base": 1.29,  "avail": 0.7},
    {"title": "Raw Banana Plantain 3pk",              "category": "produce",      "base": 2.99,  "avail": 0.65},
    {"title": "Drumstick Moringa 1lb",                "category": "produce",      "base": 2.99,  "avail": 0.6},
    {"title": "Taro Root Arbi 2lb",                   "category": "produce",      "base": 2.49,  "avail": 0.65},

    # Spices — widely available
    {"title": "MDH Garam Masala 100g",                "category": "spices",       "base": 2.99,  "avail": 1.0},
    {"title": "Everest Turmeric Powder 200g",         "category": "spices",       "base": 2.49,  "avail": 1.0},
    {"title": "Everest Biryani Masala 100g",          "category": "spices",       "base": 2.29,  "avail": 0.9},
    {"title": "MDH Chana Masala 100g",                "category": "spices",       "base": 2.49,  "avail": 0.85},
    {"title": "Kashmiri Red Chili Powder 200g",       "category": "spices",       "base": 2.99,  "avail": 0.9},
    {"title": "Cumin Seeds Jeera 200g",               "category": "spices",       "base": 2.79,  "avail": 0.95},
    {"title": "Mustard Seeds 200g",                   "category": "spices",       "base": 1.99,  "avail": 0.9},
    {"title": "Cardamom Elaichi 50g",                 "category": "spices",       "base": 3.99,  "avail": 0.85},
    {"title": "Coriander Powder 200g",                "category": "spices",       "base": 1.99,  "avail": 0.9},

    # Dairy
    {"title": "Amul Butter 500g",                     "category": "dairy",        "base": 5.49,  "avail": 1.0},
    {"title": "Fresh Paneer 400g",                    "category": "dairy",        "base": 6.99,  "avail": 0.9},
    {"title": "Desi Ghee 32oz",                       "category": "dairy",        "base": 14.99, "avail": 0.85},
    {"title": "Mango Lassi 1L",                       "category": "dairy",        "base": 3.49,  "avail": 0.8},
    {"title": "Plain Yogurt 32oz",                    "category": "dairy",        "base": 3.99,  "avail": 0.9},
    {"title": "Condensed Milk 400g",                  "category": "dairy",        "base": 2.49,  "avail": 0.75},

    # Halal Meat
    {"title": "Halal Chicken Breast 2lb",             "category": "halal_meat",   "base": 7.99,  "avail": 0.7},
    {"title": "Halal Goat Curry Cut 2lb",             "category": "halal_meat",   "base": 12.99, "avail": 0.6},
    {"title": "Halal Ground Beef 1lb",                "category": "halal_meat",   "base": 5.99,  "avail": 0.65},

    # Frozen
    {"title": "Deep Samosas Veg 24pk",                "category": "frozen",       "base": 9.99,  "avail": 0.9},
    {"title": "Deep Paratha Whole Wheat 20pk",        "category": "frozen",       "base": 7.49,  "avail": 0.85},
    {"title": "MTR Palak Paneer Ready to Eat",        "category": "frozen",       "base": 4.49,  "avail": 0.8},
    {"title": "Frozen Green Peas 2lb",                "category": "frozen",       "base": 3.29,  "avail": 0.85},
    {"title": "Gits Gulab Jamun Mix 500g",            "category": "frozen",       "base": 3.99,  "avail": 0.75},

    # Snacks
    {"title": "Haldiram Bhujia Sev 400g",             "category": "snacks",       "base": 3.99,  "avail": 0.9},
    {"title": "Haldiram Aloo Bhujia 400g",            "category": "snacks",       "base": 3.79,  "avail": 0.85},
    {"title": "Britannia Marie Biscuits 800g",        "category": "snacks",       "base": 4.49,  "avail": 0.75},
    {"title": "Parle-G Biscuits 800g",                "category": "snacks",       "base": 3.49,  "avail": 0.8},
    {"title": "Kurkure Masala Munch 4pk",             "category": "snacks",       "base": 5.99,  "avail": 0.7},

    # Other
    {"title": "Alphonso Mango Pulp 850g",             "category": "other",        "base": 5.49,  "avail": 0.85},
    {"title": "Tamarind Block 400g",                  "category": "other",        "base": 2.99,  "avail": 0.85},
    {"title": "Jaggery Gur 2lb",                      "category": "other",        "base": 3.49,  "avail": 0.8},
    {"title": "Rose Water 200ml",                     "category": "other",        "base": 2.49,  "avail": 0.7},
    {"title": "Coconut Oil 1L",                       "category": "other",        "base": 6.99,  "avail": 0.75},
    {"title": "Mustard Oil 1L",                       "category": "other",        "base": 5.99,  "avail": 0.8},
    {"title": "MDH Tea Masala 100g",                  "category": "other",        "base": 2.99,  "avail": 0.85},
]

# ── Customer accounts ─────────────────────────────────────────────────────────

CUSTOMERS = [
    {"email": "priya.customer@demo.livekaart.com",   "name": "Priya Sharma"},
    {"email": "raj.customer@demo.livekaart.com",     "name": "Raj Patel"},
    {"email": "anita.customer@demo.livekaart.com",   "name": "Anita Reddy"},
    {"email": "vikram.customer@demo.livekaart.com",  "name": "Vikram Nair"},
    {"email": "sunita.customer@demo.livekaart.com",  "name": "Sunita Gupta"},
    {"email": "arjun.customer@demo.livekaart.com",   "name": "Arjun Mehta"},
    {"email": "divya.customer@demo.livekaart.com",   "name": "Divya Krishnan"},
    {"email": "rohit.customer@demo.livekaart.com",   "name": "Rohit Verma"},
    {"email": "meena.customer@demo.livekaart.com",   "name": "Meena Iyer"},
    {"email": "kiran.customer@demo.livekaart.com",   "name": "Kiran Desai"},
]


def get_or_create_auth_user(email, name, role):
    try:
        res = sb.auth.admin.create_user({
            "email": email,
            "password": "DemoPass2024!",
            "email_confirm": True,
            "user_metadata": {"name": name, "role": role},
        })
        print(f"  ✔ Created: {email}")
        return res.user.id
    except Exception as e:
        if "already" in str(e).lower():
            users = sb.auth.admin.list_users()
            for u in users:
                if u.email == email:
                    print(f"  - Exists: {email}")
                    return u.id
        raise


def upsert_user_row(uid, email, name, role):
    try:
        sb.table("users").insert({
            "id": uid, "email": email, "name": name, "role": role,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }).execute()
    except Exception:
        pass  # already exists


def get_or_create_business(uid, store):
    try:
        res = sb.table("businesses").insert({
            "id": str(uuid.uuid4()),
            "owner_user_id": uid,
            "name": store["store"],
            "address": store["address"],
            "city": store["city"],
            "latitude": store["lat"],
            "longitude": store["lng"],
            "verified": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }).execute()
        biz_id = res.data[0]["id"]
        print(f"  ✔ Store created: {store['store']}")
        return biz_id
    except Exception as e:
        if "duplicate" in str(e).lower() or "unique" in str(e).lower():
            res = sb.table("businesses").select("id").eq("owner_user_id", uid).execute()
            if res.data:
                print(f"  - Store exists: {store['store']}")
                return res.data[0]["id"]
        print(f"  ✖ Store error: {e}")
        return None


def varied_price(base: float) -> float:
    """Apply ±18% random variation and round to .xx9 or .xx9 pricing."""
    variation = random.uniform(-0.18, 0.18)
    raw = base * (1 + variation)
    # Round to nearest .49, .79, .99, .29
    endings = [0.29, 0.49, 0.79, 0.99]
    floor = int(raw)
    closest = min(endings, key=lambda e: abs((floor + e) - raw))
    return round(floor + closest, 2)


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def seed():
    week = (date.today() + timedelta(days=7)).isoformat()
    two_weeks = (date.today() + timedelta(days=14)).isoformat()
    three_weeks = (date.today() + timedelta(days=21)).isoformat()
    expiry_cycle = [week, two_weeks, three_weeks, week, two_weeks]

    # ── Customers ────────────────────────────────────────────────────────────
    print("\n=== Creating 10 customer accounts ===")
    for c in CUSTOMERS:
        uid = get_or_create_auth_user(c["email"], c["name"], "user")
        if uid:
            upsert_user_row(uid, c["email"], c["name"], "user")

    # ── Stores + deals ────────────────────────────────────────────────────────
    print("\n=== Creating 20 stores with varied inventory ===")
    for i, store in enumerate(STORES):
        uid = get_or_create_auth_user(store["email"], store["name"], "owner")
        if not uid:
            continue
        upsert_user_row(uid, store["email"], store["name"], "owner")

        biz_id = get_or_create_business(uid, store)
        if not biz_id:
            continue

        # Check if deals already exist for this store
        existing = sb.table("deals").select("id").eq("business_id", biz_id).limit(1).execute()
        if existing.data:
            print(f"    - Deals exist, skipping")
            continue

        # Pick products for this store based on availability probability
        store_products = [p for p in PRODUCTS if random.random() < p["avail"]]
        # Ensure every store has at least 15 products
        if len(store_products) < 15:
            extras = [p for p in PRODUCTS if p not in store_products]
            store_products += random.sample(extras, min(15 - len(store_products), len(extras)))

        deals = []
        for j, product in enumerate(store_products):
            price = varied_price(product["base"])
            expiry = expiry_cycle[j % len(expiry_cycle)]
            deals.append({
                "id": str(uuid.uuid4()),
                "business_id": biz_id,
                "store_name": store["store"],
                "city": store["city"],
                "latitude": store["lat"],
                "longitude": store["lng"],
                "submitted_by": uid,
                "status": "approved",
                "source": "owner",
                "title": product["title"],
                "category": product["category"],
                "price": price,
                "expiry_date": expiry,
                "created_at": now_iso(),
            })

        # Insert in batches of 20
        for k in range(0, len(deals), 20):
            batch = deals[k:k+20]
            try:
                sb.table("deals").insert(batch).execute()
            except Exception as e:
                print(f"    ✖ Batch error: {e}")

        print(f"    ✔ Added {len(deals)} deals ({len(store_products)} products)")

    # ── Summary ──────────────────────────────────────────────────────────────
    print("\n✓ Seed complete!")
    print(f"\n{len(STORES)} stores · {len(PRODUCTS)} unique products · same items at multiple stores with varied prices")
    print("\nPassword for all accounts: DemoPass2024!")
    print("\nSample owner logins:")
    for s in STORES[:4]:
        print(f"  {s['email']}")
    print("\nSample customer logins:")
    for c in CUSTOMERS[:4]:
        print(f"  {c['email']}")


if __name__ == "__main__":
    seed()
