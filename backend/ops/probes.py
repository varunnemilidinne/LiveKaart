"""
Synthetic checks: availability probes and read-only security checks.

Nothing here writes data. Security checks use GET requests without a login,
or with the public Supabase key, and report what an anonymous visitor can see.
"""
import asyncio
import inspect
import os
import socket
import ssl
import time
from datetime import datetime, timezone

import httpx

from backend.ops import events

UA = {"User-Agent": "LiveKaart-Ops-Probe/1.0"}
WEB = os.environ.get("OPS_WEB_URL", "https://livekaart.com").rstrip("/")
API = os.environ.get("OPS_API_URL", "https://api.livekaart.com").rstrip("/")


def targets() -> list[tuple[str, str, dict]]:
    sb = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    anon = (os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("SUPABASE_ANON_KEY") or "").strip()
    t = [
        ("website", f"{WEB}/", {}),
        ("api_health", f"{API}/health", {}),
        ("api_deals", f"{API}/deals?limit=1", {}),
        ("api_search", f"{API}/search/suggest?q=rice", {}),
        ("next_api", f"{WEB}/api/businesses", {}),
    ]
    if sb and anon:
        t.append(("supabase", f"{sb}/auth/v1/health", {"apikey": anon}))
    return t


async def probe_all(emit_events: bool = True) -> list[dict]:
    async def one(c, name, url, h):
        t = time.perf_counter()
        try:
            r = await c.get(url, headers={**UA, **h})
            status, err = r.status_code, None
        except Exception as e:
            status, err = 0, type(e).__name__
        ms = (time.perf_counter() - t) * 1000
        if emit_events:
            events.emit("probe", name=name, path=url.split("?")[0][:200], status=status, dur_ms=ms, source="probe",
                        meta={"err": err} if err else None)
        return {"name": name, "url": url, "status": status, "ms": round(ms), "ok": 200 <= status < 400, "error": err}

    async with httpx.AsyncClient(timeout=12, follow_redirects=True) as c:
        return await asyncio.gather(*(one(c, *x) for x in targets()))


_last_probe = 0.0


def maybe_probe(every_s: float = 15) -> None:
    """Called from /ops/live: while someone watches, probe every 15 s."""
    global _last_probe
    if time.time() - _last_probe < every_s:
        return
    _last_probe = time.time()
    try:
        asyncio.get_running_loop().create_task(probe_all())
    except RuntimeError:
        pass


def tls_days_left(host: str) -> int | None:
    try:
        ctx = ssl.create_default_context()
        with socket.create_connection((host, 443), timeout=6) as s:
            with ctx.wrap_socket(s, server_hostname=host) as ss:
                exp = ss.getpeercert()["notAfter"]
        dt = datetime.strptime(exp, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
        return (dt - datetime.now(timezone.utc)).days
    except Exception:
        return None


HEADERS = ["strict-transport-security", "content-security-policy", "x-frame-options",
           "x-content-type-options", "referrer-policy"]
PRIVATE_TABLES = ["agent_logs", "error_logs", "users", "user_searches", "chat_sessions", "shopping_list",
                  "favorites", "user_cart_items", "user_grocery_lists", "user_savings_history",
                  "store_requests", "ops_events", "ops_snapshots", "ops_test_results"]


def chat_trusts_body_user_id() -> bool | None:
    """True if /chat/speak runs list and save actions for a user_id taken from
    the request body with no login check. Read from the running code, so this
    clears itself once the route requires a login."""
    try:
        from backend.routers import chat
        sig = inspect.signature(chat.chat_speak)
        has_auth = any("get_current_user" in repr(p.default) or "get_optional_user" in repr(p.default)
                       for p in sig.parameters.values())
        uses_body_id = "req.user_id" in inspect.getsource(chat.chat_speak)
        return (not has_auth) and uses_body_id
    except Exception:
        return None


def rate_limit_enforced(app) -> bool:
    try:
        names = [getattr(m.cls, "__name__", "") for m in app.user_middleware]
        if any("SlowAPI" in n for n in names):
            return True
        for r in app.routes:
            ep = getattr(r, "endpoint", None)
            if ep is not None and getattr(ep, "__wrapped__", None) is not None and "limit" in repr(ep):
                return True
    except Exception:
        pass
    return False


async def security(app=None) -> dict:
    out: dict = {"checks": []}
    sb = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    anon = (os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("SUPABASE_ANON_KEY") or "").strip()
    legacy_anon = os.environ.get("SUPABASE_ANON_KEY", "").strip()
    async with httpx.AsyncClient(timeout=12, follow_redirects=False) as c:
        async def get(url, h=None):
            try:
                return await c.get(url, headers={**UA, **(h or {})})
            except Exception:
                return None

        # Security headers
        web = await get(f"{WEB}/")
        out["web_headers"] = {h: h in web.headers for h in HEADERS} if web is not None else {}
        api = await get(f"{API}/health")
        out["api_headers"] = {h: h in api.headers for h in HEADERS} if api is not None else {}

        # Anonymous access to admin and account routes must be refused
        anon_routes = {
            "website /api/admin/users": f"{WEB}/api/admin/users",
            "website /api/admin/errors": f"{WEB}/api/admin/errors",
            "api /users/me": f"{API}/users/me",
            "api /deals/mine": f"{API}/deals/mine",
            "api /ops/report": f"{API}/ops/report",
        }
        res = {}
        for label, url in anon_routes.items():
            r = await get(url)
            res[label] = r.status_code if r is not None else 0
        out["anon_routes"] = res

        # CORS: does the website API answer any origin?
        r = await get(f"{WEB}/api/businesses", {"Origin": "https://example.org"})
        if r is not None:
            out["cors_any_origin"] = r.headers.get("access-control-allow-origin") == "*"

        # Tables readable with the public key (read-only GET, one row)
        if sb and anon:
            exposed, checked = [], 0
            for t in PRIVATE_TABLES:
                r = await get(f"{sb}/rest/v1/{t}?select=*&limit=1", {"apikey": anon, "Authorization": f"Bearer {anon}"})
                if r is None:
                    continue
                checked += 1
                if r.status_code == 200 and r.text.strip() not in ("[]", ""):
                    exposed.append(t)
            out["anon_tables"] = {"checked": checked, "exposed": exposed}

        # Old shared-password admin login: POST /api/admin/auth answered 401/200 before; 405 once removed
        try:
            r = await c.post(f"{WEB}/api/admin/auth", json={"password": "ops-probe-not-a-password"}, headers=UA)
        except Exception:
            r = None
        out["admin_password_login"] = None if r is None else r.status_code not in (404, 405)

        # Legacy JWT API keys: if the old public key still works, the leaked old service-role key
        # (same signing secret) still works too. Turning legacy keys off needs the website and app
        # on the new publishable key first.
        if sb and legacy_anon.startswith("eyJ"):
            r = await get(f"{sb}/rest/v1/deals?select=id&limit=1", {"apikey": legacy_anon, "Authorization": f"Bearer {legacy_anon}"})
            out["legacy_keys_enabled"] = None if r is None else r.status_code in (200, 206)

    out["tls_days"] = {h: tls_days_left(h) for h in (WEB.split("//")[-1], API.split("//")[-1])}
    out["chat_trusts_body_user_id"] = chat_trusts_body_user_id()
    if app is not None:
        out["rate_limit_enforced"] = rate_limit_enforced(app)
    return out
