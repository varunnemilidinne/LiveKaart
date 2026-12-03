import os
import httpx

RESEND_API_KEY = os.getenv("RESEND_API_KEY")
FROM_EMAIL = "LiveKaart <noreply@livekaart.com>"


async def send_email(to: str, subject: str, html: str) -> bool:
    if not RESEND_API_KEY:
        print(f"[email] no RESEND_API_KEY — skipping to={to} subject={subject}")
        return True
    async with httpx.AsyncClient() as client:
        r = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {RESEND_API_KEY}"},
            json={"from": FROM_EMAIL, "to": to, "subject": subject, "html": html},
        )
    if r.status_code >= 400:
        print(f"[email] failed {r.status_code}: {r.text}")
        return False
    return True
