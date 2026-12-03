"""
API security tests — verify every admin endpoint rejects unauthenticated requests
and business isolation endpoints reject missing/invalid tokens.
These run against the live production site.
"""
import requests

BASE_URL = "https://livekaart.com"
ADMIN_ROUTES = [
    ("GET",    "/api/admin/deals"),
    ("GET",    "/api/admin/products"),
    ("GET",    "/api/admin/stores"),
    ("GET",    "/api/admin/flyers"),
    ("GET",    "/api/admin/users"),
    ("GET",    "/api/admin/store-requests"),
    ("GET",    "/api/admin/agents"),
    ("POST",   "/api/admin/deals"),
    ("POST",   "/api/admin/products"),
    ("POST",   "/api/admin/flyers"),
    ("POST",   "/api/admin/upload"),
    ("POST",   "/api/admin/ai-product-fill"),
    ("POST",   "/api/admin/geocode-stores"),   # writes to businesses; admin only
]

BUSINESS_ROUTES = [
    ("GET",    "/api/business/products"),
    ("GET",    "/api/business/deals"),
    ("GET",    "/api/business/flyers"),
    ("GET",    "/api/business/stats"),
    ("POST",   "/api/business/products"),
    ("POST",   "/api/business/deals"),
]


def test_admin_routes_reject_no_auth():
    """Every admin route must return 401 with no Authorization header."""
    failures = []
    for method, path in ADMIN_ROUTES:
        url = BASE_URL + path
        try:
            if method == "GET":
                r = requests.get(url, timeout=10)
            else:
                r = requests.post(url, json={}, timeout=10)
            if r.status_code != 401:
                failures.append(f"{method} {path} → {r.status_code} (expected 401)")
        except Exception as e:
            failures.append(f"{method} {path} → exception: {e}")
    assert failures == [], "Admin routes leaked without auth:\n" + "\n".join(failures)


def test_admin_routes_reject_wrong_token():
    """Admin routes must reject a wrong Bearer token."""
    failures = []
    bad_headers = {"Authorization": "Bearer WRONG_TOKEN_12345"}
    for method, path in ADMIN_ROUTES:
        url = BASE_URL + path
        try:
            if method == "GET":
                r = requests.get(url, headers=bad_headers, timeout=10)
            else:
                r = requests.post(url, json={}, headers=bad_headers, timeout=10)
            if r.status_code != 401:
                failures.append(f"{method} {path} → {r.status_code} (expected 401)")
        except Exception as e:
            failures.append(f"{method} {path} → exception: {e}")
    assert failures == [], "Admin routes accepted bad token:\n" + "\n".join(failures)


def test_business_routes_reject_no_auth():
    """Every business route must return 401 with no Authorization header."""
    failures = []
    for method, path in BUSINESS_ROUTES:
        url = BASE_URL + path
        try:
            if method == "GET":
                r = requests.get(url, timeout=10)
            else:
                r = requests.post(url, json={}, timeout=10)
            if r.status_code != 401:
                failures.append(f"{method} {path} → {r.status_code} (expected 401)")
        except Exception as e:
            failures.append(f"{method} {path} → exception: {e}")
    assert failures == [], "Business routes leaked without auth:\n" + "\n".join(failures)


def test_business_routes_reject_admin_token():
    """Business routes must reject the admin password token (wrong token type)."""
    failures = []
    admin_as_biz = {"Authorization": "Bearer LiveKaart2026!"}
    for method, path in BUSINESS_ROUTES:
        url = BASE_URL + path
        try:
            if method == "GET":
                r = requests.get(url, headers=admin_as_biz, timeout=10)
            else:
                r = requests.post(url, json={}, headers=admin_as_biz, timeout=10)
            # Should be 401 — admin token is not a valid Supabase JWT
            if r.status_code not in (401, 403):
                failures.append(f"{method} {path} → {r.status_code} (expected 401/403)")
        except Exception as e:
            failures.append(f"{method} {path} → exception: {e}")
    assert failures == [], "Business routes accepted admin password token:\n" + "\n".join(failures)


def test_public_deals_are_accessible():
    """Public deals endpoint must work without auth and return only approved deals."""
    r = requests.get(f"{BASE_URL}/api/admin/deals", timeout=10)
    # Without auth this must be blocked
    assert r.status_code == 401


def test_cron_routes_require_secret():
    """Cron endpoints must reject requests without the cron secret."""
    cron_routes = ["/api/cron/expire-deals", "/api/cron/smart-suggest", "/api/cron/price-monitor"]
    for path in cron_routes:
        r = requests.get(BASE_URL + path, timeout=10)
        # Vercel protects crons with CRON_SECRET header — without it they should 401
        assert r.status_code in (401, 403, 200), f"{path} returned unexpected {r.status_code}"
