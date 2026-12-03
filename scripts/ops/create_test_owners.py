"""
Creates the two test store owners used by the daily isolation and flyer tests.
Safe to run more than once.

What it creates, and why shoppers never see it:
  - two login accounts, ops-test-owner-a@livekaart.com and ops-test-owner-b@livekaart.com
  - a users row for each with role 'owner' and email_opt_out = true (no marketing email)
  - one store each, named "[ops test] Store A/B", verified = false, so it is not listed
  - one deal for owner B with status 'rejected', so it is not shown or queued for review

Usage:
  SUPABASE_URL=https://kgyeftgpyjrlsgwndglt.supabase.co SUPABASE_SERVICE_ROLE_KEY=... python scripts/ops/create_test_owners.py
It prints the two GitHub secrets to add: OPS_TEST_OWNER_A and OPS_TEST_OWNER_B.
"""
import os
import secrets
import sys
from datetime import date, timedelta

import httpx

URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}


def ensure_user(c: httpx.Client, email: str, password: str) -> str:
    r = c.post(f"{URL}/auth/v1/admin/users", headers=H,
               json={"email": email, "password": password, "email_confirm": True, "user_metadata": {"role": "owner"}})
    if r.status_code in (200, 201):
        return r.json()["id"]
    # Already exists: find it and reset the password so the printed secret works.
    page = c.get(f"{URL}/auth/v1/admin/users", headers=H, params={"per_page": 1000}).json()
    uid = next(u["id"] for u in page.get("users", []) if u.get("email") == email)
    c.put(f"{URL}/auth/v1/admin/users/{uid}", headers=H, json={"password": password}).raise_for_status()
    return uid


def rest(c, method, table, **kw):
    r = c.request(method, f"{URL}/rest/v1/{table}", headers={**H, "Prefer": "resolution=merge-duplicates,return=representation"}, **kw)
    r.raise_for_status()
    return r.json()


def main():
    if not (URL and KEY):
        sys.exit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")
    out = {}
    with httpx.Client(timeout=30) as c:
        for tag in ("a", "b"):
            email = f"ops-test-owner-{tag}@livekaart.com"
            pw = secrets.token_urlsafe(18)
            uid = ensure_user(c, email, pw)
            rest(c, "POST", "users", json={"id": uid, "email": email, "role": "owner", "name": f"Ops test owner {tag.upper()}",
                                           "email_opt_out": True})
            biz = rest(c, "GET", f"businesses?owner_user_id=eq.{uid}&select=id")
            if not biz:
                biz = rest(c, "POST", "businesses", json={"owner_user_id": uid, "name": f"[ops test] Store {tag.upper()}",
                                                         "city": "Test", "verified": False, "deletion_requested": False})
            bid = biz[0]["id"]
            if tag == "b" and not rest(c, "GET", f"deals?business_id=eq.{bid}&select=id"):
                rest(c, "POST", "deals", json={"title": "[ops test] Isolation check", "category": "other", "price": 1.00,
                                              "business_id": bid, "store_name": "[ops test] Store B",
                                              "expiry_date": str(date.today() + timedelta(days=3650)),
                                              "submitted_by": uid, "source": "owner_posted", "status": "rejected"})
            out[f"OPS_TEST_OWNER_{tag.upper()}"] = f"{email}:{pw}"
    print("Add these as GitHub secrets (Settings > Secrets and variables > Actions):")
    for k, v in out.items():
        print(f"  {k} = {v}")


if __name__ == "__main__":
    main()
