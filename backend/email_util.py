import os

import httpx

RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "").strip()
FROM_ADDRESS = "LiveKaart <noreply@livekaart.com>"


async def send_email(to: str | None, subject: str, html: str) -> None:
    """Best-effort transactional email via Resend. Never raises — email must not
    block the request that triggered it."""
    if not RESEND_API_KEY or not to:
        return
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {RESEND_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={"from": FROM_ADDRESS, "to": [to], "subject": subject, "html": html},
            )
    except Exception:
        pass
