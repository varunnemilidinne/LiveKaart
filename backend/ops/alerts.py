"""
Alert emails for the ops dashboard, sent through the existing Resend helper.
Each alert kind is throttled (default once per hour) using ops_kv, so a bad
hour sends one email, not hundreds.
"""
import json
import os
import time

from sqlalchemy import text

from backend.database import async_session_maker

ALERT_TO = os.environ.get("OPS_ALERT_EMAIL", "admin@example.com")
DASH = os.environ.get("OPS_WEB_URL", "https://livekaart.com").rstrip("/") + "/admin/ops"


async def kv_get(key: str):
    async with async_session_maker() as db:
        row = (await db.execute(text("select value from ops_kv where key = :k"), {"k": key})).first()
        return row[0] if row else None


async def kv_set(key: str, value) -> None:
    async with async_session_maker() as db:
        await db.execute(text(
            "insert into ops_kv (key, value, updated_at) values (:k, cast(:v as jsonb), now()) "
            "on conflict (key) do update set value = excluded.value, updated_at = now()"),
            {"k": key, "v": json.dumps(value, default=str)})
        await db.commit()


async def send(kind: str, subject: str, lines: list[str], every_s: int = 3600) -> bool:
    """Send one alert email unless the same kind went out within every_s."""
    try:
        last = await kv_get(f"alert:{kind}") or {}
        if time.time() - float(last.get("at", 0)) < every_s:
            return False
        from backend.agents.email import send_email
        html = ("<div style='font-family:system-ui,sans-serif;font-size:14px;color:#1f2328'>"
                f"<p style='font-size:16px;font-weight:700'>{subject}</p><ul>"
                + "".join(f"<li>{line}</li>" for line in lines[:20])
                + f"</ul><p><a href='{DASH}'>Open production health</a></p></div>")
        ok = await send_email(ALERT_TO, f"[LiveKaart ops] {subject}", html)
        await kv_set(f"alert:{kind}", {"at": time.time(), "subject": subject})
        await kv_set("last_alert", {"at": time.time(), "kind": kind, "subject": subject, "lines": lines[:10]})
        return bool(ok)
    except Exception:
        return False
