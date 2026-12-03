"""
Releases, feature flags, incidents and telemetry coverage for the production
health dashboard. Everything is stored in tables that already exist:
ops_events (kind 'release' and 'flag') and ops_kv (flags, incidents).

Releases   Each API deployment, website deployment and new app version is
           recorded once as a 'release' event, so charts can draw a line where
           it shipped and compare the metric before and after.
Flags      Turn a feature on for a share of sessions (by platform and minimum
           app version). Clients ask GET /ops/flags and record which side they
           saw, so any metric can be compared flag on versus flag off.
Incidents  Rules checked every minute while the dashboard is open and by the
           hourly and daily jobs. A breach opens an incident with the affected
           platforms, versions and routes, sample traces and the latest
           release; it resolves itself when the rule is healthy again.
Coverage   Whether monitoring itself is complete: phone calls that reached the
           server, events rejected or lost, and how fresh each source is.
"""
import hashlib
import os
import re
import time
import uuid

from sqlalchemy import text

from backend.database import async_session_maker
from backend.ops import alerts, events

# ---------------------------------------------------------------- releases
_seen: set[str] = set()


def api_release_id() -> str | None:
    return (os.environ.get("VERCEL_DEPLOYMENT_ID") or os.environ.get("VERCEL_GIT_COMMIT_SHA")
            or os.environ.get("VERCEL_URL") or None)


async def note_release(source: str, rid: str | None, label: str | None = None) -> None:
    """Record a release the first time it is seen. Cheap after the first call."""
    if not rid:
        return
    key = f"{source}:{rid}"[:120]
    if key in _seen:
        return
    _seen.add(key)
    try:
        known = await alerts.kv_get("releases_seen") or []
        if key in known:
            return
        known = (known + [key])[-300:]
        await alerts.kv_set("releases_seen", known)
        events.emit("release", name=(label or rid)[:120], path=source, source=source if source in ("web", "ios", "android") else "api",
                    meta={"id": rid[:80], "what": source})
        await events.flush()
    except Exception:
        _seen.discard(key)


async def releases(window_s: int) -> list[dict]:
    async with async_session_maker() as db:
        rows = (await db.execute(text(
            "select extract(epoch from ts) as ts, source, name, path from ops_events "
            "where kind = 'release' and ts >= now() - make_interval(secs => :w) order by ts"), {"w": window_s})).mappings().all()
    return [{"ts": float(r["ts"]), "source": r["source"], "name": r["name"], "what": r["path"]} for r in rows]


# ---------------------------------------------------------------- flags
FLAG_NAME = re.compile(r"^[a-z0-9_]{2,40}$")


def _ver_tuple(v: str | None) -> tuple:
    return tuple(int(x) for x in re.findall(r"\d+", v or "")[:3]) or (0,)


def _bucket(name: str, unit: str) -> int:
    return int(hashlib.sha1(f"{name}:{unit}".encode()).hexdigest()[:8], 16) % 100


async def flags_all() -> dict:
    return await alerts.kv_get("flags") or {}


def evaluate(flags: dict, unit: str, platform: str | None, version: str | None) -> dict[str, bool]:
    out = {}
    for name, f in flags.items():
        on = bool(f.get("enabled"))
        if on and f.get("platforms") and platform not in f["platforms"]:
            on = False
        if on and f.get("min_version") and _ver_tuple(version) < _ver_tuple(f["min_version"]):
            on = False
        if on:
            on = _bucket(name, unit or "anon") < int(f.get("percent", 0))
        out[name] = on
    return out


async def flag_save(name: str, body: dict, who: str) -> dict:
    if not FLAG_NAME.match(name):
        raise ValueError("Flag names use lowercase letters, digits and underscores, 2 to 40 characters.")
    flags = await flags_all()
    old = flags.get(name, {})
    pct = max(0, min(100, int(body.get("percent", old.get("percent", 0)))))
    plats = [p for p in (body.get("platforms") if body.get("platforms") is not None else old.get("platforms", [])) if p in ("web", "ios", "android")]
    f = {"description": str(body.get("description", old.get("description", "")))[:200], "enabled": bool(body.get("enabled", old.get("enabled", False))),
         "percent": pct, "platforms": plats, "min_version": str(body.get("min_version", old.get("min_version", "")))[:20],
         "updated_at": time.time(), "updated_by": who, "created_at": old.get("created_at", time.time())}
    hist = (old.get("history") or [])[-19:] + [{"at": time.time(), "by": who, "enabled": f["enabled"], "percent": pct}]
    f["history"] = hist
    flags[name] = f
    await alerts.kv_set("flags", flags)
    events.emit("release", name=f"flag {name} {'on' if f['enabled'] else 'off'} {pct}%", path="flag", source="api", meta={"flag": name, "percent": pct})
    await events.flush()
    return f


async def flag_delete(name: str) -> None:
    flags = await flags_all()
    flags.pop(name, None)
    await alerts.kv_set("flags", flags)


async def flag_exposure(window_s: int = 7 * 86400) -> dict[str, dict]:
    async with async_session_maker() as db:
        rows = (await db.execute(text(
            "select name, coalesce(meta->>'on', 'false') as side, count(distinct session) as n from ops_events "
            "where kind = 'flag' and ts >= now() - make_interval(secs => :w) group by 1, 2"), {"w": window_s})).mappings().all()
    out: dict[str, dict] = {}
    for r in rows:
        out.setdefault(r["name"], {"on": 0, "off": 0})["on" if r["side"] == "true" else "off"] = r["n"]
    return out


# ---------------------------------------------------------------- incidents
# id, title, metric for the drill-down, window seconds, SQL returning (value, n), threshold, minimum n, compare
RULES = [
    ("api_5xx", "API errors above 2%", "api_errors", 900,
     "select 100.0 * count(*) filter (where status >= 500) / nullif(count(*), 0), count(*) from ops_events where source = 'api' and kind = 'req' and ts >= now() - interval '15 minutes'", 2.0, 20, ">="),
    ("api_slow", "API p95 above 1.5 s", "api_latency", 900,
     "select percentile_cont(0.95) within group (order by dur_ms), count(*) from ops_events where source = 'api' and kind = 'req' and ts >= now() - interval '15 minutes'", 1500, 20, ">="),
    ("ai_fail", "AI calls failing above 10%", "ai_failures", 900,
     "select 100.0 * count(*) filter (where status = 0) / nullif(count(*), 0), count(*) from ops_events where kind = 'ai' and ts >= now() - interval '15 minutes'", 10.0, 5, ">="),
    ("invented", "Assistant quoted a price that is not in the data", "ai_invented", 900,
     "select count(*) filter (where jsonb_array_length(coalesce(meta->'unsupported', '[]'::jsonb)) > 0), count(*) from ops_events where kind = 'ai' and ts >= now() - interval '15 minutes'", 1, 1, ">="),
    ("crashes", "App crashes: 3 or more in 15 minutes", "errors", 900,
     "select count(*), count(*) from ops_events where kind = 'crash' and ts >= now() - interval '15 minutes'", 3, 3, ">="),
    ("device_fail", "Calls from phones and browsers failing above 5%", "device_fail", 900,
     "select 100.0 * count(*) filter (where status = 0 or status >= 500) / nullif(count(*), 0), count(*) from ops_events where kind = 'fetch' and ts >= now() - interval '15 minutes'", 5.0, 20, ">="),
    ("traffic_drop", "API traffic below 30% of the usual for this hour", "api_calls", 3600,
     """select 100.0 * (select count(*) from ops_events where source = 'api' and kind = 'req' and ts >= now() - interval '1 hour')
          / nullif((select count(*) / 7.0 from ops_events where source = 'api' and kind = 'req' and ts >= now() - interval '7 days' and ts < now() - interval '1 hour'
                    and extract(hour from ts) = extract(hour from now())), 0),
          (select count(*) / 7 from ops_events where source = 'api' and kind = 'req' and ts >= now() - interval '7 days' and ts < now() - interval '1 hour'
                    and extract(hour from ts) = extract(hour from now()))""", 30.0, 30, "<="),
]
_last_eval = 0.0


async def _affected(metric: str, window: int) -> dict:
    from backend.ops import explore
    out: dict = {}
    for dim in ("platform", "version", "route", "device"):
        try:
            d = await explore.explore(metric, "1h" if window <= 3600 else "24h", None, dim)
            out[dim] = [{"key": b["key"], "n": b.get("n")} for b in d["breakdown"][:4]]
        except Exception:
            pass
    return out


async def _sample_traces(metric: str) -> list[str]:
    cond = {"api_errors": "source = 'api' and kind = 'req' and status >= 500", "api_latency": "source = 'api' and kind = 'req' and dur_ms > 1500",
            "ai_failures": "kind = 'ai' and status = 0", "ai_invented": "kind = 'ai' and jsonb_array_length(coalesce(meta->'unsupported', '[]'::jsonb)) > 0",
            "device_fail": "kind = 'fetch' and (status = 0 or status >= 500)"}.get(metric)
    if not cond:
        return []
    async with async_session_maker() as db:
        rows = (await db.execute(text(f"select distinct trace from ops_events where {cond} and trace is not null and trace <> '' "
                                      "and ts >= now() - interval '1 hour' limit 6"))).all()
    return [r[0] for r in rows]


async def evaluate_incidents(force: bool = False) -> list[dict]:
    """Check every rule; open, update or resolve incidents. At most once a minute per instance."""
    global _last_eval
    if not force and time.time() - _last_eval < 60:
        return []
    _last_eval = time.time()
    incs = await alerts.kv_get("incidents") or []
    open_by_rule = {i["rule"]: i for i in incs if i.get("status") == "open"}
    changed = False
    async with async_session_maker() as db:
        results = {}
        for rid, title, metric, window, sql, thr, min_n, cmp in RULES:
            try:
                row = (await db.execute(text(sql))).first()
                results[rid] = (float(row[0]) if row and row[0] is not None else None, int(row[1] or 0) if row else 0)
            except Exception:
                results[rid] = (None, 0)
    now = time.time()
    for rid, title, metric, window, sql, thr, min_n, cmp in RULES:
        v, n = results[rid]
        breached = v is not None and n >= min_n and (v >= thr if cmp == ">=" else v <= thr)
        cur = open_by_rule.get(rid)
        if breached and not cur:
            rel = [r for r in await releases(4 * 3600)]
            inc = {"id": uuid.uuid4().hex[:10], "rule": rid, "title": title, "metric": metric, "status": "open",
                   "started": now - window, "detected": now, "last_seen": now, "value": round(v, 3), "threshold": thr, "events": n,
                   "worst": round(v, 3), "affected": await _affected(metric, window), "traces": await _sample_traces(metric),
                   "release": rel[-1] if rel else None, "timeline": [{"at": now, "what": f"Opened: {title} ({round(v, 2)}, {n} events)"}],
                   "postmortem": {}}
            incs.append(inc)
            changed = True
            await alerts.send(f"incident:{rid}", f"LiveKaart incident: {title}",
                              [f"Value {round(v, 2)} against threshold {thr}, {n} events.",
                               f"Affected: {', '.join(b['key'] for b in inc['affected'].get('platform', []))}",
                               "Open https://livekaart.com/admin/ops, Incidents tab."], every_s=1800)
        elif breached and cur:
            cur["last_seen"], cur["value"], cur["events"] = now, round(v, 3), n
            worse = (v > cur.get("worst", v)) if cmp == ">=" else (v < cur.get("worst", v))
            if worse:
                cur["worst"] = round(v, 3)
            changed = True
        elif cur and not breached:
            cur["status"], cur["ended"] = "resolved", now
            cur["timeline"].append({"at": now, "what": "Resolved: back within the threshold"})
            changed = True
    if changed:
        await alerts.kv_set("incidents", incs[-200:])
    return [i for i in incs if i.get("status") == "open"]


async def incident_update(iid: str, body: dict, who: str) -> dict:
    incs = await alerts.kv_get("incidents") or []
    for i in incs:
        if i["id"] == iid:
            pm = i.setdefault("postmortem", {})
            for k in ("what", "why", "detection", "impact", "fix", "prevent", "owner"):
                if k in body:
                    pm[k] = str(body[k])[:2000]
            if body.get("status") in ("open", "resolved", "acknowledged"):
                i["status"] = body["status"]
                i["timeline"].append({"at": time.time(), "what": f"Marked {body['status']} by {who}"})
                if body["status"] == "resolved":
                    i["ended"] = time.time()
            await alerts.kv_set("incidents", incs)
            return i
    raise KeyError(iid)


# ---------------------------------------------------------------- coverage
beacon_stats = {"accepted": 0, "rejected_size": 0, "rejected_json": 0, "rejected_shape": 0, "rejected_rate": 0,
                "unknown_kind": 0, "late_or_future": 0, "since": time.time()}


async def coverage() -> dict:
    async with async_session_maker() as db:
        m = (await db.execute(text("""
          with f as (select trace from ops_events where kind = 'fetch' and name = 'fastapi' and trace is not null and trace <> ''
                     and ts >= now() - interval '1 hour' and ts < now() - interval '30 seconds'),
               r as (select distinct trace from ops_events where source = 'api' and kind = 'req' and ts >= now() - interval '70 minutes')
          select (select count(*) from f) as device_calls,
                 (select count(*) from f where trace in (select trace from r)) as matched,
                 (select count(*) from ops_events where source = 'api' and kind = 'req' and meta->>'plat' in ('ios', 'android')
                    and ts >= now() - interval '1 hour') as server_app_reqs,
                 (select count(*) from ops_events where source = 'api' and kind = 'req' and meta->>'plat' = 'web'
                    and ts >= now() - interval '1 hour') as server_web_reqs,
                 (select count(*) from ops_events where kind = 'fetch' and name = 'fastapi' and source = 'web'
                    and ts >= now() - interval '1 hour') as web_calls
        """))).mappings().first() or {}
        fresh = (await db.execute(text(
            "select source, extract(epoch from now() - max(ts)) as age, count(*) filter (where ts >= now() - interval '1 hour') as last_hour "
            "from ops_events where ts >= now() - interval '7 days' group by 1 order by 1"))).mappings().all()
        kinds = (await db.execute(text(
            "select kind, count(*) as n from ops_events where ts >= now() - interval '1 hour' group by 1 order by 2 desc"))).mappings().all()
    dc, mt = m.get("device_calls") or 0, m.get("matched") or 0
    return {
        "trace_match_pct": round(100 * mt / dc, 1) if dc else None, "device_calls": dc, "matched": mt,
        "server_app_reqs": m.get("server_app_reqs") or 0, "server_web_reqs": m.get("server_web_reqs") or 0, "web_calls": m.get("web_calls") or 0,
        "sources": [{"source": r["source"], "age_s": round(float(r["age"] or 0), 1), "last_hour": r["last_hour"]} for r in fresh],
        "kinds": [{"kind": r["kind"], "n": r["n"]} for r in kinds],
        "beacon": dict(beacon_stats), "dropped_in_instance": events.dropped,
        "last_write_error": getattr(events, "last_error", None),
    }


# ---------------------------------------------------------------- user agents
def parse_ua(ua: str) -> dict:
    ua = ua or ""
    os_ = ("iOS" if re.search(r"iPhone|iPad|iOS|CFNetwork|Darwin", ua) else "Android" if "Android" in ua
           else "macOS" if "Mac OS X" in ua else "Windows" if "Windows" in ua else "Linux" if "Linux" in ua else None)
    br = ("Edge" if "Edg/" in ua else "Chrome" if "Chrome/" in ua and "Chromium" not in ua else "Safari" if "Safari/" in ua and "Chrome" not in ua
          else "Firefox" if "Firefox/" in ua else "App" if re.search(r"okhttp|CFNetwork|Expo|Darwin", ua) else None)
    out = {}
    if os_:
        out["os"] = os_
    if br:
        out["br"] = br
    return out
