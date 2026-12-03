"""
/ops endpoints for the production health dashboard.

  POST /ops/beacon        public: events from the website and the app tracker
  GET  /ops/me            admin: who is signed in (the page's access check)
  GET  /ops/live          admin: per-second numbers, polled every second
  GET  /ops/report        admin: every tab, the checklist and history
  GET  /ops/explore       admin: one metric's series, breakdown and newest events (drill-down)
  GET  /ops/trace/{id}    admin: every event in one request, for a waterfall
  GET  /ops/session/{id}  admin: every event in one app launch or browser tab
  GET  /ops/flags         public: which feature flags are on for this session
  GET/PUT/DELETE /ops/admin/flags[/{name}]  admin: manage flags and staged rollouts
  GET  /ops/incidents     admin: open and past incidents;  PUT /ops/incidents/{id}: postmortem
  GET  /ops/coverage      admin: is monitoring itself complete (telemetry health)
  GET  /ops/cron/hourly   cron secret: probes, AI spend and invented-price alerts
  GET  /ops/cron/daily    cron secret: snapshot, store data, alerts, cleanup
  POST /ops/tests         cron secret: results from the daily GitHub test job
  POST /ops/ai            cron secret: model calls made by the website's own server routes
  GET  /ops/catalog       cron secret: product ids and names, the ground truth for search evals
"""
import json
import os
import time
from collections import defaultdict
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from sqlalchemy import text

from backend.database import async_session_maker
from backend.ops import ai, alerts, events, explore, intel, live, probes, report, stores
from backend.ops.auth import require_admin

router = APIRouter(prefix="/ops", tags=["ops"])

KINDS = {"page", "screen", "vital", "error", "beat", "fetch", "search", "voice", "action", "start", "crash", "flag"}
PLATFORMS = {"web", "ios", "android"}
BACKENDS = {"fastapi", "next", "supabase", "other"}
_ip_hits: dict[str, list] = defaultdict(lambda: [0.0, 0])


def require_cron(authorization: Annotated[str | None, Header()] = None):
    secret = os.environ.get("CRON_SECRET", "")
    if not secret or authorization != f"Bearer {secret}":
        raise HTTPException(status_code=401, detail="Unauthorized")


def _allow(ip: str, n: int, per_min: int = 600) -> bool:
    now = time.time()
    w = _ip_hits[ip]
    if now - w[0] > 60:
        w[0], w[1] = now, 0
    w[1] += n
    if len(_ip_hits) > 5000:
        _ip_hits.clear()
    return w[1] <= per_min


def _clean_meta(m) -> dict | None:
    if not isinstance(m, dict):
        return None
    out = {}
    for k, v in list(m.items())[:12]:
        if isinstance(v, (str, int, float, bool)) or v is None:
            out[str(k)[:24]] = v[:200] if isinstance(v, str) else v
    return out or None


@router.post("/beacon", status_code=204)
async def beacon(request: Request):
    """Accepts {s: session, p: platform, v: app version, e: [events]}.
    Sent with navigator.sendBeacon (text/plain) from the website and with
    fetch from the app. No personal data: a random session id per app launch
    or browser tab, page paths, timings, error messages."""
    raw = await request.body()
    if len(raw) > 64 * 1024:
        intel.beacon_stats["rejected_size"] += 1
        return Response(status_code=413)
    try:
        body = json.loads(raw)
    except Exception:
        intel.beacon_stats["rejected_json"] += 1
        return Response(status_code=400)
    plat = str(body.get("p", "")).lower()
    evs = body.get("e") or []
    if plat not in PLATFORMS or not isinstance(evs, list):
        intel.beacon_stats["rejected_shape"] += 1
        return Response(status_code=400)
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "?")).split(",")[0].strip()
    if not _allow(ip, len(evs)):
        intel.beacon_stats["rejected_rate"] += 1
        return Response(status_code=429)
    intel.beacon_stats["accepted"] += 1
    # Device model and OS from the app; OS and browser from the user agent for the website.
    client = {k: str(body[k2])[:40] for k, k2 in (("dev", "dv"), ("os", "os")) if body.get(k2)}
    if plat == "web":
        client = {**intel.parse_ua(request.headers.get("user-agent", "")), **client}
    try:
        if plat == "web" and body.get("d"):
            await intel.note_release("web", str(body["d"])[:80], f"website {str(body['d'])[:12]}")
        elif plat in ("ios", "android") and body.get("v"):
            await intel.note_release(plat, str(body["v"])[:24], f"{'iOS' if plat == 'ios' else 'Android'} app {str(body['v'])[:24]}")
    except Exception:
        pass
    session = str(body.get("s") or "")[:64] or None
    ver = str(body.get("v") or "")[:24] or None
    now = time.time()
    for e in evs[:60]:
        if not isinstance(e, dict):
            continue
        kind = str(e.get("k", ""))
        if kind not in KINDS:
            intel.beacon_stats["unknown_kind"] += 1
            continue
        name = e.get("n")
        if kind == "fetch" and name not in BACKENDS:
            name = "other"
        try:
            ts = float(e.get("t", now * 1000)) / 1000
        except Exception:
            ts = now
        # Native crash reports arrive after the fact (next launch, or days later on iOS).
        oldest = now - (3 * 86400 if kind == "crash" else 900)
        if not (oldest <= ts <= now + 60):
            intel.beacon_stats["late_or_future"] += 1
            ts = now
        meta = _clean_meta(e.get("m")) or {}
        if ver:
            meta["ver"] = ver
        meta.update(client)
        num = lambda x: float(x) if isinstance(x, (int, float)) else None  # noqa: E731
        events.emit(kind, name=name, path=str(e.get("p") or "")[:200] or None,
                    status=int(e["st"]) if isinstance(e.get("st"), (int, float)) else None,
                    dur_ms=num(e.get("d")), value=num(e.get("v")), source=plat, session=session,
                    trace=str(e.get("tr"))[:32] if e.get("tr") else "", meta=meta or None, ts=ts)
    await events.flush()
    return Response(status_code=204)


@router.get("/me")
async def me(admin=Depends(require_admin)):
    return admin


@router.get("/live")
async def live_numbers(since: float | None = None, platform: str | None = None, admin=Depends(require_admin)):
    probes.maybe_probe()
    open_inc = None
    try:
        await intel.note_release("api", intel.api_release_id(), f"api {str(intel.api_release_id() or '')[:12]}")
        open_inc = await intel.evaluate_incidents()
    except Exception:
        pass
    try:
        out = await live.live(since, platform)
        if open_inc is not None:
            out["incidents_open"] = len(open_inc)
        return out
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Live data unavailable: {type(e).__name__}. "
                            "Run database/sql/2026-09-25_ops_monitoring.sql in Supabase first.")


@router.get("/explore")
async def explore_metric(metric: str, range: str = "5m", platform: str | None = None, by: str = "platform",
                         filters: str | None = None, since: float | None = None, admin=Depends(require_admin)):
    try:
        return await explore.explore(metric, range, platform, by, filters, since)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/trace/{trace_id}")
async def trace_view(trace_id: str, admin=Depends(require_admin)):
    return await explore.trace(trace_id)


@router.get("/session/{session_id}")
async def session_view(session_id: str, admin=Depends(require_admin)):
    return await explore.session(session_id)


@router.get("/flags")
async def flags_public(u: str = "", p: str = "", v: str = ""):
    """Which flags are on for this session. Deterministic: the same session
    always lands on the same side of a percentage rollout."""
    try:
        return {"flags": intel.evaluate(await intel.flags_all(), u[:64], p if p in PLATFORMS else None, v[:24])}
    except Exception:
        return {"flags": {}}


@router.get("/admin/flags")
async def flags_admin(admin=Depends(require_admin)):
    return {"flags": await intel.flags_all(), "exposure": await intel.flag_exposure()}


@router.put("/admin/flags/{name}")
async def flag_put(name: str, request: Request, admin=Depends(require_admin)):
    try:
        return await intel.flag_save(name, await request.json(), str(admin.get("email") or "admin"))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/admin/flags/{name}", status_code=204)
async def flag_del(name: str, admin=Depends(require_admin)):
    await intel.flag_delete(name)
    return Response(status_code=204)


@router.get("/incidents")
async def incidents_list(admin=Depends(require_admin)):
    await intel.evaluate_incidents()
    incs = await alerts.kv_get("incidents") or []
    return {"incidents": sorted(incs, key=lambda i: (i.get("status") != "open", -i.get("detected", 0))),
            "rules": [{"id": r[0], "title": r[1], "metric": r[2], "threshold": r[5], "min_events": r[6]} for r in intel.RULES]}


@router.put("/incidents/{iid}")
async def incident_put(iid: str, request: Request, admin=Depends(require_admin)):
    try:
        return await intel.incident_update(iid, await request.json(), str(admin.get("email") or "admin"))
    except KeyError:
        raise HTTPException(status_code=404, detail="No incident with that id")


@router.get("/coverage")
async def coverage_view(admin=Depends(require_admin)):
    return await intel.coverage()


@router.get("/report")
async def full_report(request: Request, platform: str | None = None, admin=Depends(require_admin)):
    return await report.build(request.app, platform=platform)


def _summary(rep: dict) -> dict:
    get = {(t["id"], i["label"]): i for t in rep["tabs"] for i in t["items"]}
    val = lambda tab, label: (get.get((tab, label)) or {}).get("value")  # noqa: E731
    avail = val("api", "Availability, real users (7 d)") or val("api", "Availability, synthetic probes (7 d)")
    return {"counts": rep["counts"], "availability": avail, "api_p95": val("api", "API p95"),
            "invented_prices": val("ai", "Invented prices"), "searches_7d": val("search", "Searches (7 d)"),
            "zero_result_pct": val("search", "Zero-result rate")}


@router.api_route("/cron/hourly", methods=["GET", "POST"], dependencies=[Depends(require_cron)])
async def cron_hourly():
    out: dict = {}
    try:
        await intel.note_release("api", intel.api_release_id(), f"api {str(intel.api_release_id() or '')[:12]}")
        out["incidents_open"] = len(await intel.evaluate_incidents(force=True))
    except Exception as e:
        out["incidents_error"] = type(e).__name__
    rows = await probes.probe_all()
    await events.flush()
    failed = [p for p in rows if not p["ok"]]
    out["probes_failed"] = [p["name"] for p in failed]
    prev = await alerts.kv_get("probe_failed") or []
    twice = [p for p in failed if p["name"] in prev]
    await alerts.kv_set("probe_failed", [p["name"] for p in failed])
    if twice:
        await alerts.send("probe", "Site or API not answering",
                          [f'{p["name"]}: {p["status"] or p["error"]} at {p["url"]}' for p in twice], every_s=3000)
    async with async_session_maker() as db:
        r = (await db.execute(text(
            "select coalesce(sum(value), 0) spend, count(*) filter (where jsonb_array_length("
            "coalesce(meta->'unsupported', '[]'::jsonb)) > 0) invented from ops_events "
            "where kind = 'ai' and ts > now() - interval '1 hour'"))).mappings().first()
    out.update({"spend_last_hour": float(r["spend"]), "invented_last_hour": r["invented"]})
    if float(r["spend"]) > float(os.environ.get("OPS_SPEND_ALERT_USD", "5")):
        await alerts.send("spend", f'AI spend ${float(r["spend"]):.2f} in the last hour', ["Check the AI tab for which feature."])
    if r["invented"]:
        await alerts.send("invented", f'{r["invented"]} assistant answers had a price not in their deals',
                          ["The model stated prices that were not in the deals it was given.", "See the AI tab for examples."])
    return out


@router.api_route("/cron/daily", methods=["GET", "POST"], dependencies=[Depends(require_cron)])
async def cron_daily(request: Request):
    out: dict = {}
    try:
        out["incidents_open"] = len(await intel.evaluate_incidents(force=True))
    except Exception as e:
        out["incidents_error"] = type(e).__name__
    try:
        data = await stores.refresh()
        await alerts.kv_set("stores", data)
        out["stores"] = {k: bool((data.get(k) or {}).get("configured")) for k in ("apple", "google")}
    except Exception as e:
        out["stores_error"] = type(e).__name__
    rep = await report.build(request.app)
    async with async_session_maker() as db:
        await db.execute(text("insert into ops_snapshots (summary, report) values (cast(:s as jsonb), cast(:r as jsonb))"),
                         {"s": json.dumps(_summary(rep), default=str), "r": json.dumps(rep, default=str)})
        deleted = (await db.execute(text("delete from ops_events where ts < now() - interval '8 days'"))).rowcount
        await db.execute(text("delete from ops_snapshots where created_at < now() - interval '180 days'"))
        await db.commit()
    out["pruned_events"] = deleted
    bad = [a for a in rep["overview"]["attention"] if a["status"] == "bad"]
    if bad:
        await alerts.send("daily_block", f"{len(bad)} items at Block",
                          [f'{a["tab_title"]}: {a["label"]} ({a["value"]}{a["unit"] and " " + a["unit"]})' for a in bad], every_s=20 * 3600)
    out["counts"] = rep["counts"]
    return out


@router.post("/tests", dependencies=[Depends(require_cron)])
async def post_tests(request: Request):
    """Body: {"results": [{"suite", "passed", "failed", "total", "data"}]}"""
    body = await request.json()
    rows = body.get("results") or []
    async with async_session_maker() as db:
        for r in rows[:50]:
            await db.execute(text(
                "insert into ops_test_results (suite, passed, failed, total, data) "
                "values (:s, :p, :f, :t, cast(:d as jsonb))"),
                {"s": str(r.get("suite"))[:40], "p": int(r.get("passed") or 0), "f": int(r.get("failed") or 0),
                 "t": int(r.get("total") or 0), "d": json.dumps(r.get("data") or {}, default=str)[:200000]})
        await db.commit()
    return {"stored": len(rows[:50])}


@router.post("/search", status_code=204, dependencies=[Depends(require_cron)])
async def website_searches(request: Request):
    """Search suggestions served by the website's Next.js route /api/search-suggest
    (the website search box and the app's suggestions both call it). Sent by
    website/app/lib/ops-search.ts. Body: {"searches": [{ms, results, pf, df,
    products_ms, deals_ms, stores_ms, q, source, session}]}. Recorded as kind
    'search', name '/search/suggest', so the Suggestions p50/p95/p99 cards read it."""
    try:
        body = await request.json()
    except Exception:
        return Response(status_code=400)
    rows = body.get("searches") if isinstance(body, dict) else None
    if not isinstance(rows, list):
        return Response(status_code=400)
    num = lambda x: x if isinstance(x, (int, float)) and not isinstance(x, bool) else None  # noqa: E731
    for r in rows[:20]:
        if not isinstance(r, dict) or num(r.get("ms")) is None:
            continue
        src = str(r.get("source") or "web").lower()
        meta = {"pf": num(r.get("pf")), "df": num(r.get("df")), "results": num(r.get("results"))}
        for k in ("products_ms", "deals_ms", "stores_ms"):
            if num(r.get(k)) is not None:
                meta["st_" + k[:-3]] = r[k]
        if isinstance(r.get("q"), str) and r["q"].strip():
            meta["q"] = r["q"].strip()[:120]  # the shopper's words, never with a user id
        events.emit("search", name="/search/suggest", path="/api/search-suggest", status=200, dur_ms=r["ms"],
                    value=meta["results"], source=src if src in ("web", "ios", "android") else "web",
                    session=str(r["session"])[:64] if r.get("session") else None,
                    meta={k: v for k, v in meta.items() if v is not None})
    return Response(status_code=204)


@router.post("/ai", status_code=204, dependencies=[Depends(require_cron)])
async def website_ai_calls(request: Request):
    """Model calls made by the website's own server routes (store owners' price
    scans and file parsing, admin catalog tools, text to speech). Sent by
    website/app/lib/ops-ai.ts. Body: {"calls": [{model, route, ms, in, out,
    error, provider, stop}]}. Model, timing and token counts only: no prompts
    or answers. Recorded like the API's own calls, with source 'website'."""
    try:
        body = await request.json()
    except Exception:
        return Response(status_code=400)
    calls = body.get("calls") if isinstance(body, dict) else None
    if not isinstance(calls, list):
        return Response(status_code=400)
    num = lambda x: int(x) if isinstance(x, (int, float)) else None  # noqa: E731
    t_src = events.current_source.set("website")
    t_cli = events.current_client.set({"plat": "web"})
    try:
        for c in calls[:20]:
            if not isinstance(c, dict):
                continue
            ms = c.get("ms") if isinstance(c.get("ms"), (int, float)) else 0
            usage = type("U", (), {"input_tokens": num(c.get("in")), "output_tokens": num(c.get("out"))})()
            ai.record(str(c.get("model") or "")[:80] or None, usage, time.perf_counter() - float(ms) / 1000,
                      route=str(c.get("route") or "")[:200] or None,
                      error=str(c["error"])[:200] if c.get("error") else None,
                      provider=str(c.get("provider") or "")[:20] or "openai",
                      stop=str(c["stop"])[:40] if c.get("stop") else None)
    finally:
        events.current_source.reset(t_src)
        events.current_client.reset(t_cli)
    await events.flush()
    return Response(status_code=204)


@router.get("/catalog", dependencies=[Depends(require_cron)])
async def catalog():
    """Every product the search engine can return (id, name, brand, category,
    in stock, store). The daily search-quality eval judges relevance against
    this list. Read only; no prices, no user data."""
    async with async_session_maker() as db:
        rows = (await db.execute(text(
            "select p.id::text id, p.name, p.brand, p.category, p.in_stock, p.business_id::text store_id "
            "from products p where p.name != '__cover__' order by p.name"))).mappings().all()
    return {"products": [dict(r) for r in rows]}
