"""
Search command center for /admin/ops: four report tabs that measure whether
search works for the shopper, not only whether the API is up.

  Search quality     golden-query relevance (scripts/ops/search_quality.py)
  Search pipeline    stage latencies, candidate funnel, retrievers, routing,
                     trace completeness, event pipeline health
  Catalog & prices   coverage, data quality, duplicates, price freshness,
                     store coverage
  Shopper outcomes   reformulation, abandonment, time to success, search to
                     cart, top / growing / reformulated / zero-result queries
                     with the reason each zero-result search failed

Anything the current engine does not have (vector search, reranker, cache,
inventory feeds, recipes, checkout, personalization) is shown as an explicit
"Not built" row instead of a made-up number.
"""
import difflib
import re

from backend.ops import data as D
from backend.ops.report import bars, grade, item, pct, r, table, test

Q = D.Q
W7 = "ts > now() - interval '7 days'"

Q["sc_chat"] = f"""
select count(*) n,
  percentile_cont(0.5) within group (order by dur_ms) p50, percentile_cont(0.95) within group (order by dur_ms) p95,
  percentile_cont(0.99) within group (order by dur_ms) p99,
  percentile_cont(0.5) within group (order by (meta->>'st_understand')::float) filter (where meta ? 'st_understand') understand,
  percentile_cont(0.5) within group (order by (meta->>'st_stores')::float) filter (where meta ? 'st_stores') stores,
  percentile_cont(0.5) within group (order by (meta->>'st_deals')::float) filter (where meta ? 'st_deals') deals,
  percentile_cont(0.5) within group (order by (meta->>'st_products')::float) filter (where meta ? 'st_products') products,
  percentile_cont(0.5) within group (order by (meta->>'st_compose')::float) filter (where meta ? 'st_compose') compose,
  percentile_cont(0.5) within group (order by (meta->>'llm_ms')::float) filter (where meta ? 'llm_ms') model,
  percentile_cont(0.5) within group (order by (meta->>'st_parse')::float) filter (where meta ? 'st_parse') parse,
  percentile_cont(0.95) within group (order by (meta->>'st_products')::float) filter (where meta ? 'st_products') products_p95,
  percentile_cont(0.95) within group (order by (meta->>'st_deals')::float) filter (where meta ? 'st_deals') deals_p95,
  avg((meta->>'fn_keywords')::float) keywords, avg((meta->>'fn_synonym_terms')::float) synonym_terms,
  count(*) filter (where (meta->>'fn_synonym_hits')::int > 0) synonym_used,
  count(*) filter (where (meta->>'fn_recipe_intent')::int > 0) recipe,
  avg((meta->>'fn_deal_keyword_hits')::float) deal_hits, avg((meta->>'df')::float) deals_given,
  avg((meta->>'pf')::float) products_given, avg((meta->>'results')::float) answer_items,
  count(*) filter (where trace is not null and session is not null and meta ? 'intent' and meta ? 'kw'
                   and meta ? 'llm_ms' and meta ? 'db_ms' and meta ? 'results' and meta ? 'q') complete
from ops_events where true {{pf}} and kind = 'search' and name = '/chat' and {W7}"""

Q["sc_suggest"] = f"""
select count(*) n, count(*) filter (where value = 0) zero,
  percentile_cont(0.5) within group (order by dur_ms) p50, percentile_cont(0.95) within group (order by dur_ms) p95,
  percentile_cont(0.99) within group (order by dur_ms) p99,
  percentile_cont(0.5) within group (order by (meta->>'st_products')::float) filter (where meta ? 'st_products') products,
  percentile_cont(0.5) within group (order by (meta->>'st_deals')::float) filter (where meta ? 'st_deals') deals,
  avg((meta->>'pf')::float) products_returned, avg((meta->>'df')::float) deals_returned
from ops_events where true {{pf}} and kind = 'search' and name = '/search/suggest' and {W7}"""

Q["sc_routing"] = f"""
select name, count(*) n from ops_events where true {{pf}} and kind = 'search' and name like '/%' and {W7} group by 1"""

Q["sc_queries"] = f"""
select lower(meta->>'q') q, count(*) n, count(*) filter (where value = 0) zero,
  count(*) filter (where ts > now() - interval '1 day') d1, count(*) filter (where ts <= now() - interval '1 day') d6
from ops_events where true {{pf}} and kind = 'search' and name like '/%' and meta ? 'q' and {W7}
group by 1 order by n desc limit 40"""

Q["sc_reform"] = f"""
with s as (
  select session, ts, lower(meta->>'q') q,
    lead(ts) over w nts, lead(lower(meta->>'q')) over w nq
  from ops_events where kind = 'search' and name like '/%' and session is not null and meta ? 'q' and {W7}
  window w as (partition by session order by ts)),
t as (
  select s.*, (s.nts is not null and s.nts - s.ts < interval '60 seconds' and s.nq is distinct from s.q) reform,
    (select min(e.ts) from ops_events e where e.session = s.session and e.kind = 'action'
       and e.ts > s.ts and e.ts < s.ts + interval '5 minutes') act
  from s)
select count(*) n, count(*) filter (where reform) reform, count(*) filter (where act is not null) engaged,
  count(*) filter (where act is null and not reform) abandoned,
  percentile_cont(0.5) within group (order by extract(epoch from act - ts)) filter (where act is not null) tts_s
from t"""

Q["sc_reform_pairs"] = f"""
with s as (
  select session, ts, lower(meta->>'q') q, lead(ts) over w nts, lead(lower(meta->>'q')) over w nq
  from ops_events where kind = 'search' and name like '/%' and session is not null and meta ? 'q' and {W7}
  window w as (partition by session order by ts))
select q, nq, count(*) n from s where nts - ts < interval '60 seconds' and nq is distinct from q
group by 1, 2 order by n desc limit 15"""

Q["sc_search_cart"] = """
with s as (select distinct user_id, created_at from user_searches
           where user_id is not null and created_at > now() - interval '30 days'),
c as (select distinct s.user_id from s join user_cart_items ci on ci.user_id = s.user_id
      and ci.updated_at between s.created_at and s.created_at + interval '1 day')
select (select count(distinct user_id) from s) searchers, (select count(*) from c) carted,
  (select count(*) from user_searches where created_at > now() - interval '30 days') searches"""

Q["sc_pipe"] = f"""
select count(*) writes, coalesce(sum(value), 0) written, coalesce(sum((meta->>'dropped')::int), 0) dropped,
  percentile_cont(0.5) within group (order by dur_ms) filter (where dur_ms is not null) p50,
  percentile_cont(0.95) within group (order by dur_ms) filter (where dur_ms is not null) p95
from ops_events where kind = 'pipe' and {W7}"""

Q["sc_catalog"] = """
select count(*) n, count(*) filter (where in_stock) in_stock,
  count(*) filter (where price is not null and price > 0) priced,
  count(*) filter (where price is null or price <= 0 or price > 500) bad_price,
  count(*) filter (where coalesce(unit, '') <> '') with_unit, count(*) filter (where coalesce(photo_url, '') <> '') with_photo,
  count(*) filter (where coalesce(brand, '') <> '') with_brand,
  count(*) filter (where coalesce(category, '') not in ('', 'Other')) with_category,
  count(*) filter (where coalesce(description, '') <> '') with_description,
  count(*) filter (where length(coalesce(name, '')) < 3) bad_name,
  count(*) filter (where updated_at > now() - interval '1 day') fresh_1d,
  count(*) filter (where updated_at > now() - interval '7 days') fresh_7d,
  count(*) filter (where updated_at > now() - interval '30 days') fresh_30d,
  min(updated_at) oldest, max(updated_at) newest
from products where name != '__cover__'"""

Q["sc_dupes"] = """
select (select count(*) from (select business_id, lower(trim(name)) from products where name != '__cover__'
                               group by 1, 2 having count(*) > 1) x) same_store_groups,
  (select coalesce(sum(c - 1), 0) from (select count(*) c from products where name != '__cover__'
                               group by business_id, lower(trim(name)) having count(*) > 1) x) same_store_extra,
  (select count(*) from (select lower(trim(name)) from products where name != '__cover__'
                               group by 1 having count(distinct business_id) > 1) y) cross_store_groups,
  (select count(*) from (select lower(regexp_replace(name, '[^A-Za-z]', '', 'g')) k, count(distinct lower(trim(name))) v
                         from products where name != '__cover__' group by 1 having count(distinct lower(trim(name))) > 1) z) spelling_variants"""

Q["sc_cross_store"] = """
select lower(trim(name)) name, count(distinct business_id) stores, min(price) low, max(price) high
from products where name != '__cover__' group by 1 having count(distinct business_id) > 1 order by stores desc, 1 limit 15"""

Q["sc_stores"] = """
select (select count(*) from businesses) stores, (select count(*) from businesses where verified) verified,
  (select count(distinct business_id) from products where name != '__cover__') with_products,
  (select count(distinct business_id) from products where name != '__cover__' and in_stock) with_stock,
  (select count(distinct business_id) from products where updated_at > now() - interval '30 days') fresh_30d,
  (select count(distinct business_id) from deals where status = 'approved' and expiry_date >= current_date) with_deals,
  (select count(*) from businesses where latitude is null or longitude is null) no_location,
  (select count(*) from products p where p.name != '__cover__'
     and not exists (select 1 from businesses b where b.id = p.business_id)) orphan_products"""

Q["sc_categories"] = """
select coalesce(nullif(category, ''), 'none') category, count(*) n from products where name != '__cover__' group by 1 order by n desc"""

Q["sc_catalog_words"] = """select lower(name) name from products where name != '__cover__'"""

Q["sc_ai_features"] = f"""
select coalesce(meta->>'feature', 'unknown') feature, count(*) n, count(*) filter (where status = 0) failed,
  coalesce(sum(value), 0) cost, avg((meta->>'in')::float) tin, avg((meta->>'out')::float) tout
from ops_events where true {{pf}} and kind = 'ai' and {W7} group by 1 order by n desc"""

Q["sc_grounding"] = f"""
select count(*) filter (where (meta->>'items')::int > 0) item_answers,
  count(*) filter (where jsonb_array_length(coalesce(meta->'unsupported_products', '[]'::jsonb)) > 0) bad_products,
  count(*) filter (where jsonb_array_length(coalesce(meta->'unsupported_stores', '[]'::jsonb)) > 0) bad_stores,
  count(*) filter (where (meta->>'prices')::int > 0) price_answers,
  count(*) filter (where jsonb_array_length(coalesce(meta->'unsupported', '[]'::jsonb)) > 0) bad_prices
from ops_events where true {{pf}} and kind = 'ai' and meta->>'feature' in ('assistant', 'voice') and {W7}"""


Q["sc_gateway"] = f"""
select count(*) n,
  count(*) filter (where meta->>'route' = 'lookup') lookup,
  count(*) filter (where meta->>'route' = 'cache') cache_hits,
  count(*) filter (where meta->>'route' = 'llm') llm,
  count(*) filter (where meta->>'route' = 'llm' and meta->>'cache' = 'miss') cache_misses,
  count(*) filter (where meta->>'cached' = 'true') newly_saved,
  coalesce(sum((meta->>'saved_cost')::float), 0) saved_cost
from ops_events where true {{pf}} and kind = 'search' and name = '/chat' and {W7}"""

Q["sc_route_reasons"] = f"""
select coalesce(meta->>'route', 'llm') route, coalesce(meta->>'route_reason', 'not recorded') reason, count(*) n
from ops_events where true {{pf}} and kind = 'search' and name = '/chat' and {W7} group by 1, 2 order by n desc limit 12"""

Q["sc_cache_policy"] = f"""
select coalesce(meta->>'cache_policy', 'not recorded') policy, coalesce(meta->>'policy_reason', '') reason, count(*) n
from ops_events where true {{pf}} and kind = 'search' and name = '/chat' and meta ? 'cache_policy' and {W7}
group by 1, 2 order by n desc"""

Q["sc_validation"] = f"""
select meta->>'validation' result, count(*) n from ops_events
where true {{pf}} and kind = 'search' and name = '/chat' and meta ? 'validation' and {W7} group by 1 order by n desc"""

Q["sc_answer_cache"] = """
select count(*) entries, count(*) filter (where expires_at > now()) live, coalesce(sum(hits), 0) hits,
  coalesce(sum(hits * cost), 0) saved, max(created_at) newest
from ai_answer_cache"""


def not_built(label, why):
    return item(label, None, "", "off", "", "Not built: " + why)


# ── zero-result reasons ────────────────────────────────────────────────────────

def zero_reason(q: str, words: set, categories: set, synonyms: dict) -> str:
    toks = [t for t in re.findall(r"\w+", q.lower()) if len(t) > 2]
    if re.search(r"[^\x00-\x7f]", q):
        return "Language or script not supported"
    if any(t in categories for t in toks):
        return "Category word (suggestions search names only)"
    if any(t in synonyms for t in toks):
        return "Synonym known to the assistant, not to suggestions"
    if len(toks) > 1 and any(t in words for t in toks):
        return "Whole phrase not in any name (words match separately)"
    if any(difflib.get_close_matches(t, words, n=1, cutoff=0.8) for t in toks if t not in words):
        return "Misspelling (no spelling correction)"
    return "Not in the catalog"


def _synonyms() -> dict:
    try:
        from backend.routers.chat import _SYNONYMS
        return _SYNONYMS
    except Exception:
        return {}


# ── tabs ───────────────────────────────────────────────────────────────────────

def quality_tab(res):
    t = test(res, "search_quality")
    d = (t or {}).get("data") or {}
    s, a = d.get("suggest") or {}, d.get("assistant") or {}
    tested = f'Tested {str((t or {}).get("created_at") or "")[:16]} on {d.get("queries")} golden queries.' if t else \
        "Runs in the daily suite (scripts/ops/search_quality.py); not run yet."
    P = lambda v: r(v * 100, 1) if v is not None else None  # noqa: E731
    items = [
        item("Hit rate@1 / @5", f'{P(s.get("hit1"))} / {P(s.get("hit5"))}' if s else None, "%", grade(P(s.get("hit5")), 90, 75, True), "@5 ≥ 90%",
             "Suggestions: right product in the top 1 / top 5. " + tested),
        item("Precision@5 / @10", f'{P(s.get("p5"))} / {P(s.get("p10"))}' if s else None, "%", "ok" if s else "off", "",
             "Share of returned products that are relevant. Suggestions return at most 8, so @10 counts empty slots"),
        item("Recall@5 / @10 / @20 / @50", " / ".join(str(P(s.get(k))) for k in ("r5", "r10", "r20", "r50")) if s else None, "%",
             grade(P(s.get("r10")), 80, 60, True), "@10 ≥ 80%", "Share of all relevant catalog products found"),
        item("NDCG@5 / @10 / @20", " / ".join(str(r(s.get(k), 3)) for k in ("ndcg5", "ndcg10", "ndcg20")) if s else None, "",
             grade(s.get("ndcg10"), 0.85, 0.7, True), "@10 ≥ 0.85", "Ranking quality with binary relevance"),
        item("MRR / MAP", f'{r(s.get("rr"), 3)} / {r(s.get("ap"), 3)}' if s else None, "", grade(s.get("rr"), 0.85, 0.7, True), "MRR ≥ 0.85"),
        item("Exact-name match", P(s.get("exact_match")), "%", grade(P(s.get("exact_match")), 98, 90, True), "≥ 98%",
             "Query is a product's name; the top result is that product"),
        item("Golden-query zero-result rate", P(s.get("zero")), "%", grade(P(s.get("zero")), 5, 15), "≤ 5%"),
        item("Negative queries answered", P(d.get("negative_false_positive")), "%", grade(P(d.get("negative_false_positive")), 0, 10), "0%",
             "Queries for things LiveKaart does not sell (iphone, car tires) that still returned products"),
        item("Assistant candidate recall@10 / @25", f'{P(a.get("cand_recall10"))} / {P(a.get("cand_recall25"))}' if a.get("cand_recall25") is not None else None,
             "%", grade(P(a.get("cand_hit")), 90, 75, True), "hit ≥ 90%", "Products retrieved for the model, before it answers"),
        item("Assistant answer precision", P(a.get("answer_precision")), "%", grade(P(a.get("answer_precision")), 95, 85, True), "≥ 95%",
             "Products named in answers that match the question"),
        item("Intent accuracy", P(a.get("intent_accuracy")), "%", grade(P(a.get("intent_accuracy")), 95, 85, True), "≥ 95%",
             "Engine classes: search, qa, both"),
        item("Entity recall (keywords)", P(a.get("entity_recall")), "%", grade(P(a.get("entity_recall")), 95, 80, True), "≥ 95%",
             "The product word was among the extracted keywords. Precision and F1 need labeled entities: not built"),
        item("Deploy gate", ("pass" if (d.get("gate") or {}).get("pass") else "fail") if d.get("gate") else None, "",
             ("ok" if (d.get("gate") or {}).get("pass") else "bad") if d.get("gate") else "off", "pass",
             "; ".join((d.get("gate") or {}).get("fails") or []) or "Floors in scripts/ops/search_gate.json"),
        not_built("Spelling correction", "misspelled queries return nothing in suggestions (see Misspelling rows)"),
        not_built("Language detection and translation", "native-script queries are not translated; measured per language below"),
        not_built("Synonym admin", "48 Hindi-English synonyms are hard-coded in backend/routers/chat.py and used by the assistant only"),
    ]
    panels = []
    for key, title in (("by_type", "By query type"), ("by_lang", "By language")):
        rows = d.get(key) or {}
        if rows:
            panels.append(table(title + " (suggestions)", "Golden queries. Hit@5, NDCG@10, zero-result.",
                                ["Group", "Queries", "Hit@5", "NDCG@10", "Zero results"],
                                [[k, v["n"], f'{P(v.get("hit5"))}%', r(v.get("ndcg10"), 3), f'{P(v.get("zero"))}%'] for k, v in rows.items()]))
    if a.get("by_lang"):
        panels.append(table("Assistant retrieval by language", "Share of golden questions whose candidates included a relevant product.",
                            ["Language", "Candidate hit"], [[k, f"{P(v)}%" if v is not None else "–"] for k, v in a["by_lang"].items()]))
    if d.get("misses"):
        panels.append(table("Golden queries that missed", "No relevant product in the top 5 suggestions.", ["Query"], [[m] for m in d["misses"]]))
    return {"id": "search_quality", "title": "Search quality", "items": items, "panels": panels}


def pipeline_tab(res):
    c, s = D.first(res, "sc_chat"), D.first(res, "sc_suggest")
    routing = {x["name"]: x["n"] for x in res.get("sc_routing") or []}
    pipe = D.first(res, "sc_pipe")
    llm = sum(v for k, v in routing.items() if k.startswith("/chat") or k == "/voice")
    det = routing.get("/search/suggest", 0)
    n = c.get("n") or 0
    lost = (pipe.get("dropped") or 0)
    items = [
        item("Suggestions p50 / p95 / p99", f'{r(s.get("p50"), 0)} / {r(s.get("p95"), 0)} / {r(s.get("p99"), 0)}' if s.get("n") else None, "ms",
             grade(s.get("p95"), 300, 800), "p95 ≤ 300 ms", f'{s.get("n") or 0} searches, 7 d. No AI'),
        item("Assistant p50 / p95 / p99", f'{r(c.get("p50"), 0)} / {r(c.get("p95"), 0)} / {r(c.get("p99"), 0)}' if n else None, "ms",
             grade(c.get("p95"), 5000, 9000), "p95 ≤ 5 s", f"{n} answers, 7 d"),
        item("Query understanding p50", r(c.get("understand"), 0), "ms", grade(c.get("understand"), 20, 100), "≤ 20 ms",
             "Keyword extraction, synonym expansion, recipe intent (rules, no AI)"),
        item("Store list load p50", r(c.get("stores"), 0), "ms", grade(c.get("stores"), 100, 300), "≤ 100 ms"),
        item("Deal retrieval p50 / p95", f'{r(c.get("deals"), 0)} / {r(c.get("deals_p95"), 0)}' if c.get("deals") is not None else None, "ms",
             grade(c.get("deals_p95"), 300, 800), "p95 ≤ 300 ms", "Keyword match on deal titles, plus recent deals when fewer than 5 match"),
        item("Product retrieval p50 / p95", f'{r(c.get("products"), 0)} / {r(c.get("products_p95"), 0)}' if c.get("products") is not None else None, "ms",
             grade(c.get("products_p95"), 300, 800), "p95 ≤ 300 ms", "Keyword match on in-stock catalog names, up to 25"),
        item("Context composition p50", r(c.get("compose"), 0), "ms", grade(c.get("compose"), 20, 100), "≤ 20 ms"),
        item("Model p50", r(c.get("model"), 0), "ms", grade(c.get("model"), 2500, 4000), "≤ 2.5 s", "Claude Haiku 4.5"),
        item("Response parsing p50", r(c.get("parse"), 0), "ms", grade(c.get("parse"), 10, 50), "≤ 10 ms"),
        item("Suggestion product / deal query p50", f'{r(s.get("products"), 0)} / {r(s.get("deals"), 0)}' if s.get("products") is not None else None, "ms",
             grade(s.get("products"), 150, 400), "≤ 150 ms"),
        item("Keywords per question", r(c.get("keywords"), 1), "", "ok" if n else "off", "",
             f'{r(c.get("synonym_terms"), 1)} added by synonyms on average; synonyms used in {pct(c.get("synonym_used"), n)}% of questions' if n else ""),
        item("Candidates given to the model", f'{r(c.get("products_given"), 1)} products, {r(c.get("deals_given"), 1)} deals' if n else None, "", "ok" if n else "off",
             "", f'Deal keyword hits {r(c.get("deal_hits"), 1)}; answer lists {r(c.get("answer_items"), 1)} items on average' if n else ""),
        item("Recipe-intent questions", pct(c.get("recipe"), n), "%", "ok" if n else "off", "",
             "Questions with make, cook, recipe: 16 staple ingredients are added to the search"),
        item("Answered without an LLM", pct(det, det + llm), "%", "ok" if det + llm else "off", "",
             f"Suggestions {det}, assistant and voice {llm} (7 d). Suggestions are deterministic; every assistant question calls Claude"),
        item("Trace completeness", pct(c.get("complete"), n), "%", grade(pct(c.get("complete"), n), 99, 95, True), "≥ 99%",
             "Assistant searches with trace, session, query, intent, keywords, retrieval and model time, result count"),
        item("Event loss rate", pct(lost, (pipe.get("written") or 0) + lost, 2) if pipe.get("writes") else None, "%",
             grade(pct(lost, (pipe.get("written") or 0) + lost, 2), 0.1, 1), "≈ 0%",
             f'{int(pipe.get("written") or 0):,} events written in {pipe.get("writes") or 0} writes, {lost} dropped, 7 d'),
        item("Event write p50 / p95", f'{r(pipe.get("p50"), 0)} / {r(pipe.get("p95"), 0)}' if pipe.get("p50") is not None else None, "ms",
             grade(pipe.get("p95"), 500, 1500), "p95 ≤ 500 ms", "Database insert of each batch"),
        item("Index lag", 0 if n or s.get("n") else None, "s", "ok" if n or s.get("n") else "off", "0",
             "No separate search index: queries read Postgres directly, so changes are searchable at once"),
        not_built("Vector (semantic) retrieval", "no embeddings; retrieval is keyword substring match (ILIKE)"),
        not_built("BM25 / full-text ranking", "no Postgres full-text search or pg_trgm; suggestions are ordered by name"),
        not_built("Reranker and ML ranker", "suggestions sort alphabetically; the assistant's model picks and orders items"),
        not_built("Result cache", "no Redis or query cache"),
        not_built("Per-product ranking scores (why shown)", "candidates are keyword matches without scores; see the trace for keywords used"),
        not_built("Personalization", "results do not depend on the shopper"),
    ]
    panels = []
    if n:
        panels.append(bars("Where assistant answer time goes (p50)", "Milliseconds per stage, 7 days.",
                           [[k, r(c.get(v), 0) or 0] for k, v in (("Understand", "understand"), ("Stores", "stores"), ("Deals", "deals"),
                            ("Products", "products"), ("Compose", "compose"), ("Model", "model"), ("Parse", "parse"))], "ms"))
        panels.append(table("Retrievers", "What each source contributes to the model, 7-day averages.", ["Retriever", "Candidates", "Notes"], [
            ["Catalog keyword match", r(c.get("products_given"), 1), "In-stock products, name ILIKE any keyword, max 25"],
            ["Deal keyword match", r(c.get("deal_hits"), 1), "Approved deals, title ILIKE any keyword, max 50"],
            ["Recent-deal fallback", r((c.get("deals_given") or 0) - (c.get("deal_hits") or 0), 1), "Added when fewer than 5 deals match"],
            ["Synonym expansion", r(c.get("synonym_terms"), 1), "Extra keywords from the 48-word table"],
            ["Recipe staples", f'{pct(c.get("recipe"), n)}% of questions', "16 staple keywords on cooking questions"]]))
    if routing:
        panels.append(bars("Searches by path", "7 days. /search/suggest uses no AI.", [[k, v] for k, v in sorted(routing.items(), key=lambda x: -x[1])]))
    return {"id": "search_pipeline", "title": "Search pipeline", "items": items, "panels": panels}


def catalog_tab(res):
    c, du, st = D.first(res, "sc_catalog"), D.first(res, "sc_dupes"), D.first(res, "sc_stores")
    n = c.get("n") or 0
    P = lambda k: pct(c.get(k), n)  # noqa: E731
    items = [
        item("Products in the catalog", n or None, "", "ok" if n else "off", "", f'{c.get("in_stock")} marked in stock'),
        item("Searchable (in stock, named)", P("in_stock"), "%", grade(P("in_stock"), 98, 90, True), "≥ 98%",
             "Search reads Postgres directly: every in-stock product is searchable, no separate index"),
        item("With a valid price", P("priced"), "%", grade(P("priced"), 99, 95, True), "≥ 99%", f'{c.get("bad_price")} missing, zero or over $500'),
        item("With a category", P("with_category"), "%", grade(P("with_category"), 95, 80, True), "≥ 95%", "'Other' counts as missing"),
        item("With a brand", P("with_brand"), "%", grade(P("with_brand"), 80, 50, True), "≥ 80%"),
        item("With a unit", P("with_unit"), "%", grade(P("with_unit"), 95, 80, True), "≥ 95%", "Needed to compare prices per unit"),
        item("With a photo", P("with_photo"), "%", grade(P("with_photo"), 90, 70, True), "≥ 90%"),
        item("With a description", P("with_description"), "%", "ok" if n else "off"),
        item("Duplicate listings in the same store", du.get("same_store_extra"), "", grade(du.get("same_store_extra"), 0, 10), "0",
             f'{du.get("same_store_groups")} names listed more than once by one store'),
        item("Same product at several stores", du.get("cross_store_groups"), "names", "ok" if du else "off", "",
             "Exact-name matches across stores: the only canonical matching today"),
        item("Name spelling variants", du.get("spelling_variants"), "groups", grade(du.get("spelling_variants"), 0, 10), "0",
             "Names that differ only in spacing or punctuation (for example Red Chili / Red Chilli need a fuzzy check)"),
        item("Prices updated in 24 h / 7 d / 30 d", f'{P("fresh_1d")} / {P("fresh_7d")} / {P("fresh_30d")}' if n else None, "%",
             grade(P("fresh_30d"), 90, 60, True), "30 d ≥ 90%", f'Oldest update {str(c.get("oldest"))[:10]}, newest {str(c.get("newest"))[:10]}'),
        item("Stores with products / in stock", f'{st.get("with_products")} / {st.get("with_stock")} of {st.get("stores")}' if st else None, "",
             "ok" if st else "off", "", f'{st.get("verified")} verified; {st.get("no_location")} without a map location'),
        item("Stores with prices updated in 30 d", st.get("fresh_30d"), f'of {st.get("stores")}' if st else "",
             grade(pct(st.get("fresh_30d"), st.get("stores")), 80, 50, True), "≥ 80%"),
        item("Stores with an active deal", st.get("with_deals"), f'of {st.get("stores")}' if st else "",
             grade(pct(st.get("with_deals"), st.get("stores")), 50, 20, True), "≥ 50%"),
        item("Products whose store no longer exists", st.get("orphan_products"), "", grade(st.get("orphan_products"), 0, 0), "0",
             "Still searchable and shown to shoppers, but the store record is gone"),
        not_built("Inventory feed", "stock is a manual in_stock flag per product; no feed, so freshness and false in-stock cannot be measured"),
        not_built("Canonical products and UPCs", "no canonical product table or barcode; matching is by exact name"),
        not_built("Live price check against the store", "no retailer price feed to compare with"),
    ]
    panels = []
    if res.get("sc_categories"):
        panels.append(bars("Products by category", "Current catalog.", [[x["category"], x["n"]] for x in res["sc_categories"]]))
    if res.get("sc_cross_store"):
        panels.append(table("Same product at several stores", "Exact-name matches and their price range.", ["Product", "Stores", "Lowest", "Highest"],
                            [[x["name"], x["stores"], f'${float(x["low"] or 0):.2f}', f'${float(x["high"] or 0):.2f}'] for x in res["sc_cross_store"]]))
    return {"id": "catalog", "title": "Catalog & prices", "items": items, "panels": panels}


def outcomes_tab(res):
    rf, sc = D.first(res, "sc_reform"), D.first(res, "sc_search_cart")
    n = rf.get("n") or 0
    qs = res.get("sc_queries") or []
    words = {w for x in res.get("sc_catalog_words") or [] for w in re.findall(r"\w+", x["name"]) if len(w) > 2}
    cats = {w for x in res.get("sc_categories") or [] for w in re.findall(r"\w+", str(x["category"]).lower()) if len(w) > 2} | {"spices", "sweets", "snacks", "lentils"}
    syn = _synonyms()
    zero = [x for x in qs if x["zero"]]
    reasons: dict = {}
    for x in zero:
        k = zero_reason(x["q"] or "", words, cats, syn)
        reasons[k] = reasons.get(k, 0) + x["zero"]
    items = [
        item("Searches with a session (7 d)", n or None, "", "ok" if n else "off", "", "Suggestions, assistant and voice"),
        item("Reformulation rate", pct(rf.get("reform"), n), "%", grade(pct(rf.get("reform"), n), 15, 30), "≤ 15%",
             "Another, different search in the same session within 60 s"),
        item("Search then action", pct(rf.get("engaged"), n), "%", grade(pct(rf.get("engaged"), n), 30, 15, True), "≥ 30%",
             "Store click, directions or call within 5 min"),
        item("Abandonment", pct(rf.get("abandoned"), n), "%", grade(pct(rf.get("abandoned"), n), 50, 70), "≤ 50%",
             "No action and no new search within 5 min"),
        item("Time to success p50", r(rf.get("tts_s"), 0), "s", "ok" if rf.get("tts_s") is not None else "off", "", "Search to first action"),
        item("Search to cart (30 d)", pct(sc.get("carted"), sc.get("searchers")), "%", "ok" if sc.get("searchers") else "off", "",
             f'{sc.get("carted")} of {sc.get("searchers")} signed-in searchers changed their cart within a day; {sc.get("searches")} logged searches' if sc else ""),
        item("Zero-result searches (7 d)", sum(x["zero"] for x in zero) or (0 if qs else None), "", "ok" if qs else "off", "",
             ", ".join(f"{k} {v}" for k, v in sorted(reasons.items(), key=lambda x: -x[1])) or "None"),
        not_built("Result impressions and CTR by rank", "apps do not send which results were shown or clicked"),
        not_built("Search to purchase", "LiveKaart has no checkout; the cart is a shopping list"),
        not_built("Recipe search, ingredient extraction and matching", "only a recipe-intent rule that adds staple keywords"),
        not_built("Basket optimization", "no multi-store basket pricing"),
        not_built("Personalized vs non-personalized", "no personalization to compare"),
        item("A/B experiments", "feature flags", "", "ok", "", "Percentage rollouts exist (Flags & rollouts tab); any metric can be split by flag on / off"),
    ]
    panels = []
    if qs:
        panels.append(bars("Top searches (7 d)", "Every path; no user ids.", [[x["q"], x["n"]] for x in qs[:15]]))
        grow = sorted([x for x in qs if x["d1"]], key=lambda x: x["d1"] - (x["d6"] or 0) / 6, reverse=True)[:10]
        if grow:
            panels.append(table("Fastest-growing searches", "Last 24 h vs the daily average of the 6 days before.", ["Search", "24 h", "Prior daily avg"],
                                [[x["q"], x["d1"], r((x["d6"] or 0) / 6, 1)] for x in grow]))
    if zero:
        panels.append(table("Zero-result searches and why", "Reason from the catalog, the synonym table and spelling distance.", ["Search", "Times", "Likely reason"],
                            [[x["q"], x["zero"], zero_reason(x["q"] or "", words, cats, syn)] for x in zero[:15]]))
    if res.get("sc_reform_pairs"):
        panels.append(table("Reformulated searches", "First search, then the next one within 60 s.", ["First", "Then", "Times"],
                            [[x["q"], x["nq"], x["n"]] for x in res["sc_reform_pairs"]]))
    return {"id": "outcomes", "title": "Shopper outcomes", "items": items, "panels": panels}


def ai_extras(res):
    """Rows added to the AI assistant tab: grounding beyond prices, cost by feature."""
    g = D.first(res, "sc_grounding")
    gw, ac = D.first(res, "sc_gateway"), D.first(res, "sc_answer_cache")
    real = [m for m in (res.get("ai_models_real") or []) if m.get("feature") in ("assistant", "voice")]
    per_call = (sum(float(m["cost"] or 0) for m in real) / sum(m["n"] for m in real)) if real and sum(m["n"] for m in real) else None
    n = gw.get("n") or 0
    avoided = (gw.get("lookup") or 0) + (gw.get("cache_hits") or 0)
    lookups = (gw.get("cache_hits") or 0) + (gw.get("cache_misses") or 0)
    saved = float(gw.get("saved_cost") or 0) + (gw.get("lookup") or 0) * (per_call or 0)
    items = [
        item("Questions answered without Claude", pct(avoided, n), "%", "ok" if n else "off", "",
             f'{avoided} of {n} assistant questions (7 d): {gw.get("lookup") or 0} straight from the database, '
             f'{gw.get("cache_hits") or 0} from saved answers' if n else "No assistant questions yet"),
        item("Answer cache hit rate", pct(gw.get("cache_hits"), lookups), "%", "ok" if lookups else "off", "",
             "Repeated questions served from a saved answer, of all questions that checked the cache"),
        item("Estimated savings (7 d)", r(saved, 4) if n else None, "USD", "ok" if n else "off", "",
             "Cost of the saved answers reused, plus database lookups at the average cost of a real Claude answer"
             + (f" (${per_call:.4f})" if per_call else "")),
        item("Saved answers", f'{ac.get("live")} live of {ac.get("entries")}, reused {ac.get("hits")} times' if ac else None, "",
             "ok" if ac else "off", "", "Expire when any product, deal or store changes, when the prompt changes, or after 24 h"
             if ac else "Run database/sql/2026-09-27_ai_answer_cache.sql to turn the answer cache on"),
        not_built("Semantic answer cache (pgvector)", "exact-question matches only; similar wording is matched after normalization, not by meaning"),
        not_built("Prompt caching", "the assistant prompt (about 1,650 tokens) is below the minimum length Anthropic caches for Claude Haiku 4.5"),
        not_built("Token budget and model router", "every AI question uses Claude Haiku 4.5 with an 800-token answer cap; no budget check before the call"),
        item("Invented products", g.get("bad_products"), "answers", grade(g.get("bad_products"), 0, 0) if g.get("item_answers") else "off", "0",
             f'Product named in an answer but not in the data given to the model. {g.get("item_answers") or 0} answers with products checked'),
        item("Invented stores", g.get("bad_stores"), "answers", grade(g.get("bad_stores"), 0, 0) if g.get("item_answers") else "off", "0"),
        not_built("Invented inventory or nutrition", "answers do not state stock or nutrition from data, so there is nothing to check yet"),
    ]
    panels = []
    if res.get("sc_route_reasons"):
        panels.append(table("How each assistant question was answered", "Route and the reason it was chosen, 7 days.",
                            ["Route", "Reason", "Questions"], [[x["route"], x["reason"], x["n"]] for x in res["sc_route_reasons"]]))
    if res.get("sc_cache_policy"):
        panels.append(table("Cache policy decisions", "SHARED answers may be reused for other shoppers; USER, SESSION and NONE never are. "
                            "SHARED needs a recognized grocery word, so unclassified wording defaults to NONE. 7 days.",
                            ["Policy", "Reason", "Questions"], [[x["policy"], x["reason"], x["n"]] for x in res["sc_cache_policy"]]))
    if res.get("sc_validation"):
        panels.append(table("Answer checks before saving", "Pass = shared with later shoppers. Anything else = answered but not saved.",
                            ["Result", "Answers"], [[x["result"], x["n"]] for x in res["sc_validation"]]))
    feats = res.get("sc_ai_features") or []
    if feats:
        panels.append(table("AI cost by feature", "7 days, every source.", ["Feature", "Calls", "Failed", "Cost", "Per call", "Tokens in / out"],
                            [[f["feature"], f["n"], f["failed"], f'${float(f["cost"] or 0):.2f}',
                              f'${float(f["cost"] or 0) / f["n"]:.4f}' if f["n"] else "–",
                              f'{round(f["tin"] or 0):,} / {round(f["tout"] or 0):,}'] for f in feats]))
    return items, panels


def tabs(res):
    return [quality_tab(res), pipeline_tab(res), catalog_tab(res), outcomes_tab(res)]
