"""Central error capture: every caught-and-swallowed exception lands in the
error_logs table (visible at /admin/errors) and emails an alert, throttled to
one email per hour so a crash loop cannot flood the inbox.

capture() must never raise — it is called from except blocks.
"""
import json
import traceback as tb

from sqlalchemy import text

from backend.database import async_session_maker

ALERT_TO = "admin@example.com"


async def capture(source: str, exc: Exception | None = None,
                  message: str | None = None, context: dict | None = None,
                  email_alert: bool = True) -> None:
    msg = message or (f"{type(exc).__name__}: {exc}" if exc else "unknown error")
    trace = "".join(tb.format_exception(exc)) if exc else None
    print(f"[error_log] {source}: {msg}")
    try:
        async with async_session_maker() as db:
            await db.exec(text(
                "insert into error_logs (source, message, traceback, context, emailed) "
                "values (:source, :message, :traceback, cast(:context as jsonb), :emailed)"
            ).bindparams(
                source=source,
                message=msg[:2000],
                traceback=trace[:8000] if trace else None,
                context=json.dumps(context) if context else None,
                emailed=False,
            ))
            await db.commit()

            if email_alert:
                recent = await db.exec(text(
                    "select count(*) from error_logs "
                    "where emailed and created_at > now() - interval '1 hour'"
                ))
                if recent.scalar() == 0:
                    from backend.agents.email import send_email
                    sent = await send_email(
                        to=ALERT_TO,
                        subject=f"LiveKaart backend error: {source}",
                        html=(
                            f"<p><strong>{source}</strong></p><p>{msg[:500]}</p>"
                            "<p>Full details: <a href='https://livekaart.com/admin/errors'>"
                            "admin &rarr; Errors</a>. Alerts are throttled to one per hour.</p>"
                        ),
                    )
                    if sent:
                        await db.exec(text(
                            "update error_logs set emailed = true where id = "
                            "(select id from error_logs order by created_at desc limit 1)"
                        ))
                        await db.commit()
    except Exception as log_err:  # noqa: BLE001 — last resort, never propagate
        print(f"[error_log] capture itself failed: {log_err}")
