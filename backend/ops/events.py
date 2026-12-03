"""
Event recorder for the production health dashboard (/admin/ops).

Every API request, AI call, and beacon event from the website and the app
becomes one row in ops_events. Rows are buffered in memory and written in the
background, so recording never slows a request down or makes it fail.

The API runs on Vercel serverless functions, so there is no shared memory
between instances: the database is the single source of truth, and the live
dashboard reads per-second totals from it.
"""
import asyncio
import contextvars
import json
import time
import uuid

from sqlalchemy import text

# Set by the middleware for the duration of one request, so AI calls made deep
# inside a route are attributed to that route and trace.
current_trace: contextvars.ContextVar[str | None] = contextvars.ContextVar("ops_trace", default=None)
current_route: contextvars.ContextVar[str | None] = contextvars.ContextVar("ops_route", default=None)
current_source: contextvars.ContextVar[str] = contextvars.ContextVar("ops_source", default="api")
# Platform and app version of the caller, so AI calls can be sliced like requests.
current_client: contextvars.ContextVar[dict | None] = contextvars.ContextVar("ops_client", default=None)

_BUF: list[dict] = []
_MAX_BUF = 5000          # drop oldest beyond this so a DB outage can't eat memory
_flushing: asyncio.Task | None = None
dropped = 0              # events lost because the buffer was full or a write failed
last_error: str | None = None
generated = 0            # events created in this instance
_last_write_ms: float | None = None
_dropped_reported = 0    # part of `dropped` already written to the pipeline record

INSERT = text(
    "insert into ops_events (ts, source, kind, name, path, status, dur_ms, value, session, trace, meta) "
    "values (to_timestamp(:ts), :source, :kind, :name, :path, :status, :dur_ms, :value, :session, :trace, "
    "cast(:meta as jsonb))"
)


def new_trace() -> str:
    return uuid.uuid4().hex[:16]


def emit(kind: str, *, name=None, path=None, status=None, dur_ms=None, value=None,
         source=None, session=None, trace=None, meta=None, ts=None) -> None:
    """Queue one event. Never raises."""
    global dropped, generated
    generated += 1
    try:
        if len(_BUF) >= _MAX_BUF:
            del _BUF[: len(_BUF) - _MAX_BUF + 1]
            dropped += 1
        _BUF.append({
            "ts": ts if ts is not None else time.time(),
            "source": (source or current_source.get() or "api")[:16],
            "kind": kind[:16],
            "name": str(name)[:120] if name is not None else None,
            "path": str(path)[:200] if path is not None else None,
            "status": int(status) if status is not None else None,
            "dur_ms": float(dur_ms) if dur_ms is not None else None,
            "value": float(value) if value is not None else None,
            "session": str(session)[:64] if session else None,
            "trace": trace or current_trace.get(),
            "meta": json.dumps(meta, default=str)[:4000] if meta else None,
        })
        schedule_flush()
    except Exception:
        dropped += 1


def schedule_flush() -> None:
    """Start one background writer if none is running."""
    global _flushing
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    if _flushing is None or _flushing.done():
        _flushing = loop.create_task(_flush_loop())


async def _flush_loop() -> None:
    while _BUF:
        await flush()


async def drain(timeout: float = 3.0) -> None:
    """Finish writing everything buffered before the request ends. Never raises.

    On Vercel the function is frozen once the response completes, so a write
    left to the background task is often lost. The middleware awaits this at
    the end of every request (capped, so a slow database can't hold a request).
    """
    async def _all():
        t = _flushing
        if t is not None and not t.done():
            await asyncio.shield(t)
        while _BUF:
            await flush()
    try:
        await asyncio.wait_for(_all(), timeout)
    except Exception:
        pass


async def flush() -> int:
    """Write everything buffered. Returns rows written. Never raises."""
    global dropped, last_error, _last_write_ms, _dropped_reported
    if not _BUF:
        return 0
    batch = _BUF[:500]
    del _BUF[:500]
    # One pipeline-health row rides along with every write: rows in this
    # batch, the previous write's latency and events dropped since the last
    # report. The dashboard turns these into event loss rate and write latency.
    new_drops = dropped - _dropped_reported
    batch.append({"ts": time.time(), "source": "api", "kind": "pipe", "name": "write", "path": None, "status": None,
                  "dur_ms": _last_write_ms, "value": float(len(batch)), "session": None, "trace": None,
                  "meta": json.dumps({"dropped": new_drops, "buffered": len(_BUF), "generated": generated})})
    t = time.perf_counter()
    try:
        from backend.database import async_session_maker
        async with async_session_maker() as db:
            await db.execute(INSERT, batch)
            await db.commit()
        _last_write_ms = (time.perf_counter() - t) * 1000
        _dropped_reported += new_drops
        return len(batch) - 1
    except Exception as e:  # table missing, DB down: count the loss, keep serving
        dropped += len(batch) - 1  # the pipeline row itself is not a lost event
        last_error = f"{type(e).__name__}: {str(e)[:200]}"
        return 0
