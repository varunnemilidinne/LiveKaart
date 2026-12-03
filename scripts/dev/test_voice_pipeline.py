"""
LiveKaart Voice Pipeline — End-to-End Test
Inserts fake store + deals → tests /chat/speak → deletes everything automatically.
Run: python3 scripts/dev/test_voice_pipeline.py
"""
import os
import json
import uuid
import urllib.request
import urllib.error
from datetime import date, datetime, timedelta, timezone

SUPABASE_URL = "https://kgyeftgpyjrlsgwndglt.supabase.co"
SERVICE_KEY  = os.environ["SUPABASE_SERVICE_ROLE_KEY"]  # never hard-code; export it before running
API_URL      = "https://api.livekaart.com"

HEADERS = {
    "apikey":        SERVICE_KEY,
    "Authorization": f"Bearer {SERVICE_KEY}",
    "Content-Type":  "application/json",
    "Prefer":        "return=representation",
}

NOW          = datetime.now(timezone.utc).isoformat()
TEST_USER_ID = str(uuid.uuid4())
TEST_BIZ_ID  = str(uuid.uuid4())
TEST_DEAL_IDS: list[str] = []


def sb(method: str, path: str, data: dict | None = None) -> list | dict:
    url  = f"{SUPABASE_URL}/rest/v1/{path}"
    body = json.dumps(data).encode() if data else None
    req  = urllib.request.Request(url, data=body, headers=HEADERS, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            text = r.read().decode()
            return json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        print(f"  [SB ERROR {e.code}] {e.read().decode()[:200]}")
        return {}


def api(path: str, data: dict) -> dict:
    url  = f"{API_URL}{path}"
    body = json.dumps(data).encode()
    req  = urllib.request.Request(url, data=body,
                                   headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        print(f"  [API ERROR {e.code}] {e.read().decode()[:200]}")
        return {}
    except Exception as e:
        print(f"  [API ERROR] {e}")
        return {}


# ── STEP 1: Insert ────────────────────────────────────────────────────────────
def insert():
    print("\n=== STEP 1: Inserting test data ===")

    sb("POST", "users", {
        "id":         TEST_USER_ID,
        "email":      "testowner_temp_lk@example.com",
        "role":       "owner",
        "name":       "Test Owner",
        "created_at": NOW,
    })
    print(f"  User:     TEST_USER_ID={TEST_USER_ID}")

    sb("POST", "businesses", {
        "id":            TEST_BIZ_ID,
        "owner_user_id": TEST_USER_ID,
        "name":          "Test Desi Mart",
        "address":       "123 Main Street",
        "city":          "Sterling",
        "phone":         "703-555-0199",
        "website":       "https://testdesimart.com",
        "verified":      True,
        "created_at":    NOW,
    })
    print(f"  Business: Test Desi Mart, Sterling VA")

    expiry = (date.today() + timedelta(days=7)).isoformat()
    deals = [
        ("Basmati Rice 20lb",     "12.99", "rice_grains", "Extra long grain sella basmati"),
        ("Toor Dal 4lb",          "5.49",  "lentils_dal", "Yellow split pigeon peas"),
        ("Pure Cow Ghee 32oz",    "8.99",  "dairy",       "A2 grass-fed cow ghee"),
        ("Mango Alphonso 12-pack","19.99", "produce",     "Sweet Alphonso mangoes from India"),
        ("Diwali Mela 2026",      "0.00",  "event",       "Community Diwali celebration. Free entry. Food stalls, music, rangoli. October 19."),
    ]
    for title, price, cat, desc in deals:
        deal_id = str(uuid.uuid4())
        res = sb("POST", "deals", {
            "id":           deal_id,
            "business_id":  TEST_BIZ_ID,
            "store_name":   "Test Desi Mart",
            "title":        title,
            "price":        price,
            "category":     cat,
            "description":  desc,
            "city":         "Sterling",
            "expiry_date":  expiry,
            "status":       "approved",
            "source":       "owner_posted",
            "submitted_by": TEST_USER_ID,
            "created_at":   NOW,
        })
        TEST_DEAL_IDS.append(deal_id)
        print(f"  Deal:     {title} — ${price}")

    print(f"\n  Inserted {len(TEST_DEAL_IDS)} deals. Waiting 2s for data to propagate...")
    import time; time.sleep(2)


# ── STEP 2: Test ──────────────────────────────────────────────────────────────
def run_tests():
    print("\n=== STEP 2: Testing voice pipeline ===\n")

    tests = [
        ("Deal search",      "What deals are available right now?"),
        ("Price search",     "Where can I find the cheapest basmati rice?"),
        ("Store address",    "What is the address for Test Desi Mart?"),
        ("Item search",      "Do you have any ghee deals?"),
        ("Event query",      "Any events coming up?"),
        ("Not in app",       "Do you have any Costco deals?"),
        ("Price comparison", "Compare basmati rice prices across stores"),
    ]

    passed = 0
    for label, question in tests:
        print(f"[{label}]")
        print(f"  Q: {question}")

        res     = api("/chat/speak", {"message": question, "limit": 50})
        spoken  = res.get("spoken", "")
        deals   = res.get("deals", [])

        if not spoken:
            print("  FAIL — no spoken response\n")
            continue

        print(f"  Spoken: {spoken[:150]}{'...' if len(spoken) > 150 else ''}")
        print(f"  Deals:  {len(deals)} returned" + (f" — first: {deals[0].get('title')} {deals[0].get('price')}" if deals else ""))

        issues = []
        if "$" in spoken:
            issues.append("dollar sign in spoken text (should say words)")
        if spoken.strip().lower().startswith("i "):
            issues.append("starts with 'I '")
        if spoken.strip().lower().startswith(("great question", "absolutely", "certainly")):
            issues.append("hollow filler opener")

        if issues:
            print(f"  PARTIAL — {', '.join(issues)}")
        else:
            print(f"  PASS")
            passed += 1
        print()

    print(f"=== RESULT: {passed}/{len(tests)} PASS ===")
    return passed


# ── STEP 3: Delete ────────────────────────────────────────────────────────────
def delete():
    print("\n=== STEP 3: Deleting all test data ===")

    for did in TEST_DEAL_IDS:
        sb("DELETE", f"deals?id=eq.{did}")
    print(f"  Deleted {len(TEST_DEAL_IDS)} deals")

    sb("DELETE", f"businesses?id=eq.{TEST_BIZ_ID}")
    print(f"  Deleted business")

    sb("DELETE", f"users?id=eq.{TEST_USER_ID}")
    print(f"  Deleted user")

    print("  Database is clean.")


# ── Main ──────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    try:
        insert()
        run_tests()
    finally:
        delete()
        print("\nDone.")
