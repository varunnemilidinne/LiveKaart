"""
Per-second live numbers for the dashboard's charts.

GET /ops/live?since=<unix seconds> returns one row per second since `since`
(at most 180 s back) plus rolling one-minute figures for the cards. The page
calls it every second and appends the new seconds, like a stock chart.
"""
import time

from sqlalchemy import text

from backend.database import async_session_maker

SECONDS_SQL = ("""
select extract(epoch from date_trunc('second', ts))::bigint as t,
  count(*) filter (where source = 'api' and kind = 'req')                                   as api,
  count(*) filter (where source = 'api' and kind = 'req' and status >= 500)                 as api_5xx,
  percentile_cont(0.95) within group (order by dur_ms) filter (where source = 'api' and kind = 'req') as api_p95,
  count(*) filter (where kind = 'fetch' and name = 'fastapi')                               as c_fastapi,
  count(*) filter (where kind = 'fetch' and name = 'next')                                  as c_next,
  count(*) filter (where kind = 'fetch' and name = 'supabase')                              as c_supabase,
  count(*) filter (where kind = 'fetch' and (status = 0 or status >= 500))                  as c_fail,
  count(*) filter (where kind = 'fetch')                                                    as c_all,
  count(*) filter (where kind = 'search')                                                   as searches,
  count(*) filter (where kind = 'ai')                                                       as ai,
  coalesce(sum(value) filter (where kind = 'ai'), 0)                                        as ai_cost,
  count(*) filter (where kind in ('page', 'screen'))                                        as views,
  count(*) filter (where kind in ('error', 'crash'))                                        as errors,
  percentile_cont(0.5) within group (order by value) filter (where kind = 'voice' and name = 'speech_to_audio') as voice_ms
from ops_events
where ts >= to_timestamp(:since) {pf}
group by 1 order by 1
""")

NOW_SQL = ("""
select
  count(*) filter (where source = 'api' and kind = 'req')                                   as api,
  count(*) filter (where source = 'api' and kind = 'req' and status >= 500)                 as api_5xx,
  percentile_cont(0.5)  within group (order by dur_ms) filter (where source = 'api' and kind = 'req') as api_p50,
  percentile_cont(0.95) within group (order by dur_ms) filter (where source = 'api' and kind = 'req') as api_p95,
  count(distinct session) filter (where source in ('web', 'ios', 'android') and session is not null) as online,
  count(distinct session) filter (where source = 'web' and session is not null)             as online_web,
  count(distinct session) filter (where source = 'ios' and session is not null)             as online_ios,
  count(distinct session) filter (where source = 'android' and session is not null)         as online_android,
  count(*) filter (where kind = 'search')                                                   as searches,
  count(*) filter (where kind = 'search' and value = 0)                                     as zero_results,
  count(*) filter (where kind = 'ai')                                                       as ai,
  count(*) filter (where kind = 'ai' and status = 0)                                        as ai_failed,
  percentile_cont(0.95) within group (order by dur_ms) filter (where kind = 'ai')           as ai_p95,
  coalesce(sum(value) filter (where kind = 'ai'), 0)                                        as ai_cost,
  count(*) filter (where kind = 'ai' and jsonb_array_length(coalesce(meta->'unsupported', '[]'::jsonb)) > 0) as ai_invented,
  percentile_cont(0.95) within group (order by (meta->>'fb')::float) filter (where kind = 'req' and meta ? 'fb') as ttft_p95,
  percentile_cont(0.5) within group (order by value) filter (where kind = 'voice' and name = 'speech_to_audio') as voice_p50,
  count(*) filter (where kind = 'voice' and name = 'speech_to_audio')                       as voice,
  count(*) filter (where kind = 'fetch')                                                    as fetches,
  count(*) filter (where kind = 'fetch' and (status = 0 or status >= 500))                  as fetch_fail,
  count(*) filter (where kind = 'fetch' and name = 'fastapi')                               as f_fastapi,
  count(*) filter (where kind = 'fetch' and name = 'next')                                  as f_next,
  count(*) filter (where kind = 'fetch' and name = 'supabase')                              as f_supabase,
  count(*) filter (where kind = 'error')                                                    as errors,
  count(*) filter (where kind in ('page', 'screen'))                                        as views,
  count(*) filter (where kind = 'probe')                                                    as probes,
  count(*) filter (where kind = 'probe' and status between 200 and 399)                     as probes_ok
from ops_events
where ts >= now() - interval '60 seconds' {pf}
""")


def _num(v, nd=1):
    if v is None:
        return None
    try:
        return round(float(v), nd)
    except Exception:
        return None


async def live(since: float | None, platform: str | None = None) -> dict:
    from backend.ops.data import platform_clause
    pf = platform_clause(platform)
    now = time.time()
    since = max(now - 180, since or 0)
    async with async_session_maker() as db:
        rows = (await db.execute(text(SECONDS_SQL.replace("{pf}", pf)), {"since": since})).mappings().all()
        n = (await db.execute(text(NOW_SQL.replace("{pf}", pf)))).mappings().first() or {}
    seconds = []
    for r in rows:
        api = r["api"] or 0
        seconds.append({
            "t": int(r["t"]),
            "api": api,
            "api_err": round(100 * (r["api_5xx"] or 0) / api, 2) if api else 0,
            "api_p95": _num(r["api_p95"], 0),
            "fastapi": r["c_fastapi"], "next": r["c_next"], "supabase": r["c_supabase"],
            "fetch_fail": r["c_fail"], "fetches": r["c_all"],
            "searches": r["searches"], "ai": r["ai"], "ai_cost": _num(r["ai_cost"], 5),
            "views": r["views"], "errors": r["errors"], "voice_ms": _num(r["voice_ms"], 0),
        })
    api = n.get("api") or 0
    fetches = n.get("fetches") or 0
    probes = n.get("probes") or 0
    now_vals = {
        "api_rps": round(api / 60, 2),
        "api_err_pct": round(100 * (n.get("api_5xx") or 0) / api, 2) if api else None,
        "api_p50": _num(n.get("api_p50"), 0), "api_p95": _num(n.get("api_p95"), 0),
        "online": n.get("online") or 0,
        "online_web": n.get("online_web") or 0, "online_ios": n.get("online_ios") or 0,
        "online_android": n.get("online_android") or 0,
        "searches_min": n.get("searches") or 0,
        "zero_result_pct": round(100 * (n.get("zero_results") or 0) / n["searches"], 1) if n.get("searches") else None,
        "ai_min": n.get("ai") or 0, "ai_failed": n.get("ai_failed") or 0,
        "ai_p95": _num(n.get("ai_p95"), 0), "ai_cost_min": _num(n.get("ai_cost"), 5),
        "ai_invented": n.get("ai_invented") or 0,
        "ttft_p95": _num(n.get("ttft_p95"), 0),
        "voice_min": n.get("voice") or 0, "voice_p50": _num(n.get("voice_p50"), 0),
        "fetch_success_pct": round(100 * (1 - (n.get("fetch_fail") or 0) / fetches), 2) if fetches else None,
        "rps_fastapi_clients": round((n.get("f_fastapi") or 0) / 60, 2),
        "rps_next": round((n.get("f_next") or 0) / 60, 2),
        "rps_supabase": round((n.get("f_supabase") or 0) / 60, 2),
        "js_errors_min": n.get("errors") or 0,
        "views_min": n.get("views") or 0,
        "availability_pct": round(100 * (n.get("probes_ok") or 0) / probes, 2) if probes else None,
    }
    return {"server_time": now, "seconds": seconds, "now": now_vals}
