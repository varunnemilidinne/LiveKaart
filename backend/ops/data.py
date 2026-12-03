"""
Queries behind /ops/report. Each query runs in its own session and its own
try block: a missing table or column shows up in `errors` and as
"Not measured" on the page instead of breaking the whole report.
"""
import asyncio
import json

from sqlalchemy import text

from backend.database import async_session_maker

Q: dict[str, str] = {}

# ─── Monitoring events (ops_events) ───────────────────────────────────────
Q["api_24h"] = """
select count(*) n, count(*) filter (where status >= 500) e5, count(*) filter (where status between 400 and 499) e4,
  percentile_cont(0.5) within group (order by dur_ms) p50, percentile_cont(0.95) within group (order by dur_ms) p95,
  percentile_cont(0.99) within group (order by dur_ms) p99,
  count(*) filter (where dur_ms > 30000) timeouts
from ops_events where true {pf} and source = 'api' and kind = 'req' and ts > now() - interval '24 hours'"""
Q["api_7d_daily"] = """
select date_trunc('day', ts)::date d, count(*) n, count(*) filter (where status >= 500) e5,
  percentile_cont(0.95) within group (order by dur_ms) p95
from ops_events where true {pf} and source = 'api' and kind = 'req' and ts > now() - interval '7 days' group by 1 order by 1"""
Q["peak_rps"] = """
select coalesce(max(c), 0) peak from (select count(*) c from ops_events
  where source = 'api' and kind = 'req' and ts > now() - interval '24 hours' group by date_trunc('second', ts)) x"""
Q["endpoints"] = """
select path, count(*) n, count(*) filter (where status >= 500) e5,
  percentile_cont(0.5) within group (order by dur_ms) p50, percentile_cont(0.95) within group (order by dur_ms) p95,
  percentile_cont(0.99) within group (order by dur_ms) p99
from ops_events where true {pf} and source = 'api' and kind = 'req' and ts > now() - interval '24 hours'
group by path order by n desc limit 60"""
Q["platforms"] = """
select coalesce(meta->>'plat', 'other') plat, count(*) n from ops_events
where source = 'api' and kind = 'req' and ts > now() - interval '24 hours' group by 1"""
Q["fetch_by_backend"] = """
select name backend, source, count(*) n, count(*) filter (where status = 0 or status >= 500) fail,
  percentile_cont(0.5) within group (order by dur_ms) p50, percentile_cont(0.95) within group (order by dur_ms) p95
from ops_events where true {pf} and kind = 'fetch' and ts > now() - interval '24 hours' group by 1, 2 order by 1, 2"""
Q["fetch_paths"] = """
select name backend, path, count(*) n, count(*) filter (where status = 0 or status >= 500) fail,
  percentile_cont(0.95) within group (order by dur_ms) p95
from ops_events where true {pf} and kind = 'fetch' and name in ('next', 'supabase') and ts > now() - interval '24 hours'
group by 1, 2 order by n desc limit 40"""
Q["sessions"] = """
select source, count(distinct session) filter (where ts > now() - interval '24 hours') s24,
  count(distinct session) s7
from ops_events where true {pf} and source in ('web', 'ios', 'android') and session is not null and ts > now() - interval '7 days'
group by 1"""
Q["session_len"] = """
select source, percentile_cont(0.5) within group (order by secs) med from (
  select source, session, extract(epoch from max(ts) - min(ts)) secs from ops_events
  where source in ('web', 'ios', 'android') and session is not null and ts > now() - interval '7 days'
  group by 1, 2) x group by 1"""
Q["vitals"] = """
select name, percentile_cont(0.75) within group (order by value) p75, count(*) n
from ops_events where true {pf} and kind = 'vital' and ts > now() - interval '7 days' group by 1"""
Q["vitals_by_page"] = """
select path, count(*) filter (where name = 'LCP') n,
  percentile_cont(0.75) within group (order by value) filter (where name = 'LCP') lcp,
  percentile_cont(0.75) within group (order by value) filter (where name = 'INP') inp,
  percentile_cont(0.75) within group (order by value) filter (where name = 'CLS') cls
from ops_events where true {pf} and kind = 'vital' and ts > now() - interval '7 days' group by 1 order by 2 desc limit 15"""
Q["views"] = """
select source, regexp_replace(path, '[0-9a-fA-F-]{32,36}', '[id]', 'g') p, count(*) n,
  percentile_cont(0.75) within group (order by dur_ms) load_p75
from ops_events where true {pf} and kind in ('page', 'screen') and ts > now() - interval '7 days' group by 1, 2 order by n desc limit 40"""
Q["errors"] = """
select source, case when kind = 'crash' then name || ': ' || coalesce(meta->>'reason', '') else name end msg,
  count(*) n, count(distinct session) sessions, max(coalesce(meta->>'app', meta->>'ver')) ver,
  bool_or((kind = 'crash' and name in ('crash', 'crash_native')) or coalesce((meta->>'fatal')::boolean, false)) fatal
from ops_events where true {pf} and kind in ('error', 'crash') and ts > now() - interval '7 days' group by 1, 2 order by n desc limit 25"""
Q["errors_24h"] = """
select source, count(*) n from ops_events where true {pf} and kind = 'error' and ts > now() - interval '24 hours' group by 1"""
Q["releases"] = """
select source, coalesce(meta->>'ver', '?') ver, count(distinct session) sessions,
  count(distinct session) filter (where kind = 'error' and coalesce((meta->>'fatal')::boolean, false)) crashed,
  percentile_cont(0.75) within group (order by value) filter (where kind = 'start') cold_p75,
  count(*) filter (where kind = 'crash' and name in ('crash', 'crash_native')) native_crashes,
  count(*) filter (where kind = 'crash' and name in ('anr', 'hang')) freezes
from ops_events where true {pf} and source in ('ios', 'android', 'web') and session is not null and ts > now() - interval '7 days'
group by 1, 2 order by 1, 3 desc"""
Q["search"] = """
select count(*) n, count(*) filter (where value = 0) zero, count(*) filter (where source = 'web') web,
  count(*) filter (where source = 'ios') ios, count(*) filter (where source = 'android') android,
  count(*) filter (where name = '/voice' or name = '/chat/speak') voice,
  percentile_cont(0.95) within group (order by dur_ms) filter (where name = '/search/suggest') suggest_p95
from ops_events where true {pf} and kind = 'search' and ts > now() - interval '7 days'"""
Q["search_by_platform"] = """
select source, count(*) n, count(*) filter (where value = 0) zero, percentile_cont(0.95) within group (order by dur_ms) p95
from ops_events where true {pf} and kind = 'search' and ts > now() - interval '7 days' group by 1 order by n desc"""
Q["zero_queries"] = """
select lower(meta->>'q') q, count(*) n from ops_events
where kind = 'search' and value = 0 and meta ? 'q' and ts > now() - interval '7 days' group by 1 order by n desc limit 15"""
Q["ai_models"] = """
select name model, meta->>'feature' feature, count(*) n, count(*) filter (where status = 0) failed,
  percentile_cont(0.95) within group (order by dur_ms) p95, coalesce(sum(value), 0) cost,
  avg((meta->>'in')::float) tin, avg((meta->>'out')::float) tout
from ops_events where true {pf} and kind = 'ai' and ts > now() - interval '7 days' group by 1, 2 order by n desc"""
Q["ai_models_real"] = """
select name model, meta->>'feature' feature, count(*) n, coalesce(sum(value), 0) cost,
  avg((meta->>'in')::float) tin, avg((meta->>'out')::float) tout
from ops_events where true {pf} and kind = 'ai' and source <> 'test' and ts > now() - interval '7 days' group by 1, 2"""
Q["ai_quality"] = """
select count(*) filter (where (meta->>'prices')::int > 0) checked,
  count(*) filter (where jsonb_array_length(coalesce(meta->'unsupported', '[]'::jsonb)) > 0) invented,
  count(*) filter (where meta->>'feature' in ('assistant', 'voice')) answers,
  count(*) filter (where meta->>'feature' in ('assistant', 'voice') and status = 0) answer_failed,
  count(*) filter (where meta->>'stop' = 'max_tokens') truncated,
  count(*) filter (where meta->>'stop' = 'refusal') refused
from ops_events where true {pf} and kind = 'ai' and ts > now() - interval '7 days'"""
Q["ai_invented_examples"] = """
select ts, path, meta->'unsupported' bad from ops_events
where kind = 'ai' and jsonb_array_length(coalesce(meta->'unsupported', '[]'::jsonb)) > 0
order by ts desc limit 5"""
Q["chat_outcomes"] = """
select path, count(*) n, count(*) filter (where status >= 500 or meta ? 'app_error') failed,
  count(*) filter (where (meta->>'results')::int = 0) empty,
  count(*) filter (where meta ? 'action') actions,
  percentile_cont(0.95) within group (order by dur_ms) p95,
  percentile_cont(0.95) within group (order by (meta->>'fb')::float) filter (where meta ? 'fb') ttft_p95
from ops_events where true {pf} and source = 'api' and kind = 'req' and path in ('/chat', '/chat/speak', '/chat/stream', '/voice')
  and ts > now() - interval '7 days' group by 1"""
Q["ai_retrieval"] = """
select count(*) n,
  percentile_cont(0.5) within group (order by (meta->>'db_ms')::float) filter (where meta ? 'db_ms') db_p50,
  percentile_cont(0.95) within group (order by (meta->>'db_ms')::float) filter (where meta ? 'db_ms') db_p95,
  percentile_cont(0.5) within group (order by (meta->>'llm_ms')::float) filter (where meta ? 'llm_ms') llm_p50,
  percentile_cont(0.95) within group (order by (meta->>'llm_ms')::float) filter (where meta ? 'llm_ms') llm_p95,
  count(*) filter (where meta ? 'pf') traced,
  count(*) filter (where (meta->>'pf')::int > 0 and coalesce((meta->>'df')::int, 0) = 0) from_catalog,
  count(*) filter (where coalesce((meta->>'df')::int, 0) > 0) from_deals,
  count(*) filter (where coalesce((meta->>'pf')::int, 0) = 0 and coalesce((meta->>'df')::int, 0) = 0) from_nothing
from ops_events where true {pf} and kind = 'search' and name = '/chat' and ts > now() - interval '7 days'"""
Q["ai_intents"] = """
select coalesce(meta->>'intent', 'unknown') intent, count(*) n from ops_events
where true {pf} and kind = 'search' and name = '/chat' and ts > now() - interval '7 days' group by 1 order by n desc"""
Q["ai_by_source"] = """
select source, count(*) n, count(*) filter (where status = 0) failed, coalesce(sum(value), 0) cost,
  percentile_cont(0.95) within group (order by dur_ms) p95
from ops_events where true {pf} and kind = 'ai' and ts > now() - interval '7 days' group by 1 order by n desc"""
Q["voice"] = """
select name, count(*) n, percentile_cont(0.5) within group (order by value) p50,
  percentile_cont(0.95) within group (order by value) p95, source
from ops_events where true {pf} and kind = 'voice' and ts > now() - interval '7 days' group by name, source order by name, source"""
Q["actions"] = """
select name, count(*) n, count(distinct session) sessions from ops_events
where kind = 'action' and ts > now() - interval '7 days' group by 1 order by n desc"""
Q["funnel"] = """
with s as (
  select session,
    bool_or(kind in ('page', 'screen', 'beat', 'start')) opened,
    bool_or(kind = 'search' or (kind = 'fetch' and path like '%search%') or (kind = 'fetch' and path like '/chat%')) searched,
    bool_or((kind in ('page', 'screen') and (path like '%/deal%' or path like '/store/%')) or (kind = 'action' and name = 'deal_open')) viewed,
    bool_or((kind = 'fetch' and status < 400 and meta->>'m' in ('POST', 'PUT') and
             (path like '/favorites%' or path like '%compare-list%' or path like '%grocery%' or path like '%cart%'))
            or (kind = 'action' and name in ('save', 'add_to_list'))) saved,
    bool_or(kind = 'action' and name in ('directions', 'call_store', 'open_store_site')) went
  from ops_events where true {pf} and session is not null and source in ('web', 'ios', 'android') and ts > now() - interval '7 days'
  group by session)
select count(*) filter (where opened) opened, count(*) filter (where searched) searched,
  count(*) filter (where viewed) viewed, count(*) filter (where saved) saved, count(*) filter (where went) went,
  count(*) filter (where searched and viewed) searched_viewed from s"""
Q["probes"] = """
select name, count(*) n, count(*) filter (where status between 200 and 399) ok,
  percentile_cont(0.95) within group (order by dur_ms) p95
from ops_events where true {pf} and kind = 'probe' and ts > now() - interval '7 days' group by 1 order by 1"""
Q["fetch_availability_7d"] = """
select count(*) n, count(*) filter (where status = 0 or status >= 500) fail
from ops_events where true {pf} and kind = 'fetch' and ts > now() - interval '7 days'"""
Q["recent_trace"] = """
with t as (select trace from ops_events where true {pf} and source = 'api' and kind = 'req'
  and path in ('/chat', '/chat/speak', '/chat/stream', '/voice') and trace is not null order by ts desc limit 1)
select e.ts, e.source, e.kind, e.name, e.path, e.status, e.dur_ms, e.meta from ops_events e, t
where e.trace = t.trace and e.kind <> 'search' and e.ts > now() - interval '7 days' order by e.ts"""
Q["events_size"] = """
select count(*) n, min(ts) oldest from ops_events"""

# ─── Product data ─────────────────────────────────────────────────────────
Q["users"] = """
select count(*) total, count(*) filter (where created_at > now() - interval '1 day') d1,
  count(*) filter (where created_at > now() - interval '7 days') d7,
  count(*) filter (where created_at > now() - interval '30 days') d30,
  count(*) filter (where role = 'owner') owners, count(*) filter (where role = 'admin') admins
from users"""
Q["signins"] = """
select count(*) filter (where last_sign_in_at > now() - interval '1 day') dau,
  count(*) filter (where last_sign_in_at > now() - interval '7 days') wau,
  count(*) filter (where last_sign_in_at > now() - interval '30 days') mau
from auth.users"""
Q["stores"] = """
select count(*) total, count(*) filter (where verified) live, count(*) filter (where not verified) pending,
  count(*) filter (where deletion_requested) deleting,
  count(*) filter (where verified and (latitude is null or longitude is null)) no_location
from businesses"""
Q["deals"] = """
select count(*) filter (where expiry_date >= current_date and status = 'approved') active,
  count(*) filter (where created_at > now() - interval '1 day') d1,
  count(*) filter (where created_at > now() - interval '7 days') d7,
  count(*) filter (where expiry_date < current_date and status = 'approved') expired_showing,
  count(*) filter (where expiry_date >= current_date and status = 'approved' and photo_url is null) active_no_photo,
  count(*) filter (where expiry_date >= current_date and status = 'approved' and price is null) active_no_price,
  count(*) filter (where business_id is not null and business_id not in (select id from businesses)) orphans,
  max(created_at) newest
from deals"""
Q["deals_by_source"] = """
select source, count(*) n from deals where created_at > now() - interval '7 days' group by 1 order by n desc"""
Q["stale_stores"] = """
select count(*) n from businesses b where b.verified and not exists
  (select 1 from deals d where d.business_id = b.id and d.created_at > now() - interval '7 days')"""
Q["store_insights"] = """
select b.id::text id, b.name, b.city,
  count(d.*) filter (where d.expiry_date >= current_date and d.status = 'approved') live,
  max(d.created_at) last_post,
  (select count(*) from favorites f join deals d2 on d2.id = f.deal_id
     where d2.business_id = b.id and f.created_at > now() - interval '7 days') saves
from businesses b left join deals d on d.business_id = b.id
where b.verified group by b.id, b.name, b.city order by live desc limit 30"""
Q["store_views"] = """
select substring(path from '/store/([0-9a-fA-F-]{36})') id, count(*) views
from ops_events where true {pf} and kind in ('page', 'screen') and path like '%/store/%' and ts > now() - interval '7 days'
group by 1"""
Q["store_actions"] = """
select meta->>'store' id, count(*) n from ops_events
where kind = 'action' and name = 'directions' and meta ? 'store' and ts > now() - interval '7 days' group by 1"""
Q["top_searches"] = """
select lower(trim(query)) q, count(*) n from user_searches where created_at > now() - interval '7 days'
group by 1 order by n desc limit 12"""
Q["engagement"] = """
select (select count(*) from user_searches where created_at > now() - interval '7 days') searches,
  (select count(*) from favorites where created_at > now() - interval '7 days') favorites,
  (select count(*) from shopping_list where created_at > now() - interval '7 days') list_items,
  (select count(*) from chat_sessions where created_at > now() - interval '7 days') chat_sessions"""
Q["savings"] = """
select count(*) n, coalesce(sum(total), 0) total from user_savings_history where saved_at > now() - interval '7 days'"""
Q["retention"] = """
with u as (select id, date_trunc('week', created_at) cw from users where created_at > now() - interval '42 days'),
act as (
  select user_id, created_at t from user_searches union all
  select user_id, created_at from favorites union all
  select user_id, created_at from shopping_list union all
  select user_id, created_at from chat_sessions union all
  select user_id, saved_at from user_savings_history union all
  select user_id, updated_at from user_grocery_lists)
select u.cw::date cohort, count(distinct u.id) users,
  count(distinct a.user_id) filter (where floor(extract(epoch from date_trunc('week', a.t) - u.cw) / 604800) = 1) w1,
  count(distinct a.user_id) filter (where floor(extract(epoch from date_trunc('week', a.t) - u.cw) / 604800) = 2) w2,
  count(distinct a.user_id) filter (where floor(extract(epoch from date_trunc('week', a.t) - u.cw) / 604800) = 3) w3,
  count(distinct a.user_id) filter (where floor(extract(epoch from date_trunc('week', a.t) - u.cw) / 604800) = 4) w4
from u left join act a on a.user_id = u.id group by 1 order by 1"""
Q["agents"] = """
select agent_name, count(*) runs, count(*) filter (where status = 'error') errors,
  count(*) filter (where status = 'partial') partial,
  percentile_cont(0.95) within group (order by duration_ms) p95, sum(output_count) outputs,
  sum(accepted_count) accepted, max(started_at) last_run,
  (array_agg(error_message order by started_at desc) filter (where error_message is not null))[1] last_error
from agent_logs where started_at > now() - interval '7 days' group by 1 order by runs desc"""
Q["error_logs"] = """
select source, count(*) n, max(created_at) last from error_logs
where created_at > now() - interval '7 days' group by 1 order by n desc limit 12"""
Q["error_logs_24h"] = """select count(*) n from error_logs where created_at > now() - interval '24 hours'"""
Q["flyers"] = """select count(*) n from store_flyers where created_at > now() - interval '7 days'"""

# ─── Database health ──────────────────────────────────────────────────────
Q["db_conn"] = """
select (select count(*) from pg_stat_activity) used, current_setting('max_connections')::int max,
  (select round(100.0 * sum(blks_hit) / nullif(sum(blks_hit) + sum(blks_read), 0), 2) from pg_stat_database) cache_hit,
  pg_database_size(current_database()) bytes"""
Q["db_slow"] = """
select left(regexp_replace(query, '\\s+', ' ', 'g'), 120) q, calls, round(mean_exec_time::numeric, 1) mean_ms,
  round(total_exec_time::numeric / 1000, 1) total_s
from pg_stat_statements where calls > 20 order by mean_exec_time desc limit 8"""
Q["db_latency"] = """
select round(sum(total_exec_time)::numeric / nullif(sum(calls), 0), 2) avg_ms, sum(calls) calls from pg_stat_statements"""
Q["migrations"] = """select version_num from alembic_version"""

# ─── Stored results ───────────────────────────────────────────────────────
Q["tests"] = """
select distinct on (suite) suite, created_at, passed, failed, total, data
from ops_test_results order by suite, created_at desc"""
Q["history"] = """
select created_at, summary from ops_snapshots order by created_at desc limit 60"""
Q["kv"] = """select key, value, updated_at from ops_kv"""


async def _run(name: str, sql: str):
    async with async_session_maker() as db:
        rows = (await db.execute(text(sql))).mappings().all()
        return [dict(r) for r in rows]


PLATFORMS = ("web", "ios", "android")


def platform_clause(platform: str | None) -> str:
    """SQL filter for one platform. `platform` is checked against a fixed list,
    so it is safe to inline. API requests carry the caller's platform in meta."""
    if platform not in PLATFORMS:
        return ""
    return f"and (source = '{platform}' or (source = 'api' and meta->>'plat' = '{platform}'))"


async def gather(platform: str | None = None) -> tuple[dict, dict]:
    """Run every query concurrently (bounded). Returns (results, errors)."""
    pf = platform_clause(platform)
    sem = asyncio.Semaphore(8)
    results: dict = {}
    errors: dict = {}

    async def one(name, sql):
        async with sem:
            try:
                results[name] = await asyncio.wait_for(_run(name, sql), timeout=20)
            except Exception as e:
                errors[name] = f"{type(e).__name__}: {str(e).splitlines()[0][:160]}"

    await asyncio.gather(*(one(n, s.replace("{pf}", pf)) for n, s in Q.items()))
    return results, errors


def first(results: dict, name: str) -> dict:
    rows = results.get(name) or []
    return rows[0] if rows else {}


def jsonable(v):
    return json.loads(json.dumps(v, default=str))
