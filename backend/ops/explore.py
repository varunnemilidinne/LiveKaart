"""
Drill-down data for the production health dashboard.

GET /ops/explore  one metric over a time range: the series (per second when
                  live), a breakdown by any dimension, and the newest events.
                  Filters narrow it step by step (platform -> version -> route).
GET /ops/trace/{id}    every event recorded for one request, for a waterfall.
GET /ops/session/{id}  every event in one app launch or browser tab, in order.

Metric names, dimensions and ranges come from fixed lists below, so they are
safe to place in SQL. Filter values are always bound parameters.
"""
import json
import time

from sqlalchemy import text

from backend.database import async_session_maker

# metric id -> (type, base filter, measured column, bad-row condition, unit, label)
METRICS: dict[str, tuple] = {
    "api_calls":    ("rate",    "source = 'api' and kind = 'req'", None, None, "/min", "API calls"),
    "api_latency":  ("latency", "source = 'api' and kind = 'req'", "dur_ms", None, "ms", "API latency"),
    "api_errors":   ("pct",     "source = 'api' and kind = 'req'", None, "status >= 500", "%", "API 5xx rate"),
    "first_token":  ("latency", "kind = 'req' and meta ? 'fb'", "(meta->>'fb')::float", None, "ms", "Time to first streamed word"),
    "searches":     ("rate",    "kind = 'search'", None, None, "/min", "Searches"),
    "zero_results": ("pct",     "kind = 'search'", None, "value = 0", "%", "Searches with no results"),
    "ai_calls":     ("rate",    "kind = 'ai'", None, None, "/min", "AI calls"),
    "ai_latency":   ("latency", "kind = 'ai'", "dur_ms", None, "ms", "AI latency"),
    "ai_failures":  ("pct",     "kind = 'ai'", None, "status = 0", "%", "AI calls failed"),
    "ai_cost":      ("money",   "kind = 'ai'", "value", None, "$", "AI spend"),
    "ai_invented":  ("pct",     "kind = 'ai'", None, "jsonb_array_length(coalesce(meta->'unsupported', '[]'::jsonb)) > 0", "%", "Answers with an invented price"),
    "voice_latency": ("latency", "kind = 'voice' and name = 'speech_to_audio'", "value", None, "ms", "Voice: speech to audio"),
    "views":        ("rate",    "kind in ('page', 'screen')", None, None, "/min", "Page and screen views"),
    "errors":       ("rate",    "kind in ('error', 'crash')", None, None, "/min", "Errors and crashes"),
    "device_fail":  ("pct",     "kind = 'fetch'", None, "(status = 0 or status >= 500)", "%", "Device calls failed"),
    "online":       ("people",  "source in ('web', 'ios', 'android') and session is not null", None, None, "", "People using LiveKaart"),
    "store_actions": ("rate",   "kind = 'action' and name in ('directions', 'call_store')", None, None, "/min", "Store clicks (directions and calls)"),
    "search_to_store": ("conv", "kind in ('search', 'action') and session is not null", None, None, "%", "Searching sessions that went on to a store"),
}

DIMS: dict[str, tuple[str, str]] = {
    "platform": ("case when source = 'api' then coalesce(meta->>'plat', 'unknown') else source end", "Platform"),
    "route":    ("coalesce(path, '(none)')", "Route or page"),
    "version":  ("coalesce(meta->>'ver', 'unknown')", "App version"),
    "model":    ("coalesce(name, '(none)')", "Model or name"),
    "status":   ("coalesce(status::text, '(none)')", "Status code"),
    "feature":  ("coalesce(meta->>'feature', '(none)')", "Feature"),
    "backend":  ("coalesce(name, '(none)')", "Backend"),
    "device":   ("coalesce(meta->>'dev', 'not recorded')", "Device model"),
    "os":       ("coalesce(meta->>'os', 'unknown')", "Operating system"),
    "browser":  ("coalesce(meta->>'br', 'unknown')", "Browser or app"),
}

# range -> (window seconds, bucket seconds)
RANGES: dict[str, tuple[int, int]] = {
    "5m": (300, 1), "1h": (3600, 10), "24h": (86400, 300), "7d": (7 * 86400, 3600), "30d": (30 * 86400, 86400),
}


def _agg(mtype: str, col: str | None, bad: str | None) -> str:
    if mtype == "latency":
        return (f"percentile_cont(0.5) within group (order by {col}) as p50, "
                f"percentile_cont(0.95) within group (order by {col}) as p95, "
                f"percentile_cont(0.99) within group (order by {col}) as p99, count(*) as n")
    if mtype == "pct":
        return f"100.0 * count(*) filter (where {bad}) / nullif(count(*), 0) as v, count(*) as n"
    if mtype == "money":
        return f"coalesce(sum({col}), 0) as v, count(*) as n"
    if mtype == "conv":
        return ("100.0 * count(distinct session) filter (where kind = 'action' and name in ('directions', 'call_store')) "
                "/ nullif(count(distinct session) filter (where kind = 'search'), 0) as v, count(*) as n")
    if mtype == "people":
        return "count(distinct session) as v, count(*) as n"
    return "count(*) as v, count(*) as n"


def _where(base: str, platform: str | None, filters: dict, params: dict) -> str:
    from backend.ops.data import platform_clause
    parts = [base]
    pf = platform_clause(platform)
    if pf:
        parts.append(pf.removeprefix("and "))
    for i, (dim, val) in enumerate(filters.items()):
        if dim == "flag" and isinstance(val, str) and "=" in val:
            # Sessions that saw flag NAME on (or off): flag=NAME=on
            name, side = val.split("=", 1)
            params[f"f{i}n"], params[f"f{i}s"] = name[:40], "true" if side == "on" else "false"
            parts.append(f"session in (select session from ops_events where kind = 'flag' and name = :f{i}n "
                         f"and coalesce(meta->>'on', 'false') = :f{i}s and ts >= now() - make_interval(secs => :win))")
            continue
        if dim in DIMS and isinstance(val, str):
            params[f"f{i}"] = val[:200]
            parts.append(f"{DIMS[dim][0]} = :f{i}")
    return " and ".join(f"({p})" for p in parts)


def _f(v, nd=2):
    try:
        return None if v is None else round(float(v), nd)
    except Exception:
        return None


def _event(r) -> dict:
    return {"ts": float(r["ts"]), "source": r["source"], "kind": r["kind"], "name": r["name"], "path": r["path"],
            "status": r["status"], "dur": _f(r["dur_ms"], 1), "value": _f(r["value"], 5),
            "session": r["session"], "trace": r["trace"], "meta": r["meta"] or {}}


EVENT_COLS = "extract(epoch from ts) as ts, source, kind, name, path, status, dur_ms, value, session, trace, meta"


async def explore(metric: str, rng: str = "5m", platform: str | None = None, by: str = "platform",
                  filters: str | None = None, since: float | None = None) -> dict:
    if metric not in METRICS:
        raise ValueError(f"Unknown metric. Use one of: {', '.join(METRICS)}")
    mtype, base, col, bad, unit, label = METRICS[metric]
    window, step = RANGES.get(rng, RANGES["5m"])
    by = by if by in DIMS else "platform"
    try:
        flt = json.loads(filters) if filters else {}
        flt = flt if isinstance(flt, dict) else {}
    except Exception:
        flt = {}
    params: dict = {"win": window, "step": step}
    where = _where(base, platform, flt, params)
    agg = _agg(mtype, col, bad)
    series_sql = (f"select floor(extract(epoch from ts) / :step) * :step as t, {agg} from ops_events "
                  f"where ts >= now() - make_interval(secs => :win) and {where} group by 1 order by 1")
    total_sql = f"select {agg} from ops_events where ts >= now() - make_interval(secs => :win) and {where}"
    dim_expr = DIMS[by][0]
    order = "p95" if mtype == "latency" else "n"
    bd_sql = (f"select {dim_expr} as k, {agg} from ops_events where ts >= now() - make_interval(secs => :win) "
              f"and {where} group by 1 order by {order} desc nulls last limit 12")
    ev_params = dict(params)
    ev_where = where
    if since:
        ev_params["since"] = since
        ev_where += " and ts > to_timestamp(:since)"
    ev_sql = (f"select {EVENT_COLS} from ops_events where ts >= now() - make_interval(secs => :win) "
              f"and {ev_where} order by ts desc limit 40")
    async with async_session_maker() as db:
        rows = (await db.execute(text(series_sql), params)).mappings().all()
        tot = (await db.execute(text(total_sql), params)).mappings().first() or {}
        bd = (await db.execute(text(bd_sql), params)).mappings().all()
        evs = (await db.execute(text(ev_sql), ev_params)).mappings().all()

    def pack(r, per: int = step) -> dict:
        if mtype == "latency":
            return {"p50": _f(r["p50"], 0), "p95": _f(r["p95"], 0), "p99": _f(r["p99"], 0), "n": r["n"]}
        v = r["v"]
        if mtype == "rate" and v is not None:
            v = float(v) * 60 / per           # per minute, whatever the bucket size
        return {"v": _f(v, 5 if mtype == "money" else 2), "n": r["n"]}

    series = [{"t": int(r["t"]), **pack(r)} for r in rows]
    # Release lines in this window, and the metric before and after the latest one.
    from backend.ops import intel
    rels = []
    compare = None
    try:
        rels = await intel.releases(window)
        if rels:
            last = rels[-1]
            span = max(60, min(3600, int(time.time() - last["ts"])))
            cp = dict(params)
            cp.update({"rt": last["ts"], "span": span})
            csql = (f"select {agg} from ops_events where ts >= to_timestamp(:rt) - make_interval(secs => :span) "
                    f"and ts < to_timestamp(:rt) and {where}")
            asql = (f"select {agg} from ops_events where ts >= to_timestamp(:rt) "
                    f"and ts < to_timestamp(:rt) + make_interval(secs => :span) and {where}")
            async with async_session_maker() as db:
                b = (await db.execute(text(csql), cp)).mappings().first()
                a = (await db.execute(text(asql), cp)).mappings().first()
            compare = {"release": last, "span": span, "before": pack(b, span) if b else {}, "after": pack(a, span) if a else {}}
    except Exception:
        pass
    total = pack(tot, window) if tot else {}
    return {
        "metric": metric, "label": label, "type": mtype, "unit": unit, "range": rng, "step": step,
        "window": window, "server_time": time.time(), "by": by, "by_label": DIMS[by][1],
        "filters": flt, "series": series, "total": total,
        "breakdown": [{"key": str(r["k"]), **pack(r, window)} for r in bd],
        "events": [_event(r) for r in evs],
        "dims": {k: v[1] for k, v in DIMS.items()},
        "releases": rels, "compare": compare,
    }


async def trace(trace_id: str) -> dict:
    async with async_session_maker() as db:
        rows = (await db.execute(text(f"select {EVENT_COLS} from ops_events where trace = :t order by ts limit 300"),
                                 {"t": trace_id[:64]})).mappings().all()
    evs = [_event(r) for r in rows]
    spans = []
    for e in evs:
        dur = e["dur"] or 0
        spans.append({**e, "start": e["ts"] - dur / 1000, "end": e["ts"]})
    spans.sort(key=lambda s: (s["start"], -(s["end"] - s["start"])))
    t0 = min((s["start"] for s in spans), default=0)
    t1 = max((s["end"] for s in spans), default=0)
    return {"trace": trace_id, "start": t0, "total_ms": round((t1 - t0) * 1000, 1), "spans": spans,
            "session": next((s["session"] for s in spans if s["session"]), None)}


async def session(session_id: str) -> dict:
    async with async_session_maker() as db:
        rows = (await db.execute(text(f"select {EVENT_COLS} from ops_events where session = :s order by ts limit 500"),
                                 {"s": session_id[:64]})).mappings().all()
    evs = [_event(r) for r in rows]
    plat = next((e["source"] for e in evs if e["source"] in ("web", "ios", "android")), None)
    ver = next((e["meta"].get("ver") for e in evs if e["meta"].get("ver")), None)
    return {"session": session_id, "platform": plat, "version": ver, "events": evs,
            "errors": sum(1 for e in evs if e["kind"] in ("error", "crash") or (e["status"] or 0) >= 500)}
