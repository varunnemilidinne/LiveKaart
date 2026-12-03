"""
AI gateway for the shopper assistant (/chat): only call Claude when a question
needs reasoning, and never twice for the same question on the same data.

  1. Lookup path (no AI). A plain product or price question ("toor dal price",
     "cheapest ghee") is answered straight from Postgres: matching in-stock
     products, cheapest first, in the same JSON shape the model returns.
  2. Answer cache. Every other question is normalized (case, punctuation,
     filler words, word order) and looked up in ai_answer_cache. A saved answer
     is reused only while the catalog version (every product, active deal and
     store row) and the assistant prompt are unchanged, and for at most 24 h.
  3. Validation before saving. An answer is saved only if it parsed as JSON,
     asks for no personal action (add to list, save deal) and names no price,
     product or store that was missing from the data given to the model.

Kill switches: feature flags `lookup_without_ai` and `answer_cache` on
/admin/ops (Flags & rollouts). A flag that does not exist counts as on.
Every route taken (lookup, cache, llm) is recorded on the search event, so
the AI assistant tab shows calls avoided and money saved.

Needs database/sql/2026-09-27_ai_answer_cache.sql. Without the table the
cache quietly turns itself off; the lookup path still works.
"""
import hashlib
import json
import re
import time
import unicodedata

from sqlalchemy import text

from backend.database import async_session_maker

CACHE_TTL_HOURS = 24
LOOKUP_LIMIT = 8

# Words that change how a question is phrased, not what it asks for.
FILLER = {
    "a", "an", "the", "is", "are", "do", "does", "can", "i", "me", "my", "what", "where", "when", "how", "find",
    "show", "get", "need", "want", "have", "has", "for", "and", "or", "in", "at", "of", "to", "any", "some", "tell",
    "about", "there", "which", "please", "pls", "near", "nearby", "buy", "you", "your", "it", "this", "that",
    "store", "stores", "shop", "shops", "available", "sell", "sells", "selling", "sold", "who", "has", "with",
    "price", "prices", "cost", "costs", "rate", "rates", "deal", "deals", "offer", "offers", "sale",
    "cheapest", "cheap", "cheaper", "lowest", "low", "best", "good", "affordable",
}
# Words that mean the shopper wants reasoning, advice or an action, not a lookup.
NEEDS_AI = re.compile(
    r"\b(why|how|should|recommend|suggest|compare|vs|versus|difference|better|healthy|health|recipe|make|cook|"
    r"prepare|ingredients?|substitute|instead|plan|budget|under|below|less|more|than|meal|party|people|"
    r"add|save|list|cart|remind|remember|explain|what\s+is|is\s+it|good\s+for)\b", re.I)

_flag_cache: dict = {"at": 0.0, "flags": {}}
_cache_off_until = 0.0   # set when ai_answer_cache is missing, so we stop trying for 5 minutes


def _cache_unavailable(e: Exception) -> None:
    global _cache_off_until
    if "does not exist" in str(e) or "UndefinedTable" in type(e).__name__ + str(e):
        _cache_off_until = time.time() + 300


def _prompt_version(prompt: str) -> str:
    return hashlib.sha1(prompt.encode()).hexdigest()[:12]


def normalize(message: str) -> tuple[str, list[str]]:
    """Canonical form of a question: lowercase, Unicode-normalized, no
    punctuation or filler words, words sorted. Returns (key text, product words)."""
    t = unicodedata.normalize("NFKC", message).lower()
    # Split on spaces and punctuation only, so Hindi, Telugu and Tamil words
    # (whose vowel signs are combining marks) stay whole.
    words = [w for w in re.split(r"[\s.,!?;:'\"()\[\]{}/\\|*+=<>~`^&%#@_-]+", t) if w]
    kept = [w for w in words if w not in FILLER]
    return " ".join(sorted(set(kept))), kept


async def flag_on(name: str, unit: str) -> bool:
    """Kill-switch check with a one-minute in-process cache. Missing flag = on."""
    try:
        if time.time() - _flag_cache["at"] > 60:
            from backend.ops import intel
            _flag_cache["flags"] = await intel.flags_all()
            _flag_cache["at"] = time.time()
        flags = _flag_cache["flags"]
        if name not in flags:
            return True
        from backend.ops import intel
        return intel.evaluate({name: flags[name]}, unit or "anon", None, None).get(name, True)
    except Exception:
        return True


# ── 1. lookup path ─────────────────────────────────────────────────────────────

def plan(message: str, intent: str, synonyms: dict, recipe: bool) -> tuple[list[list[str]] | None, str]:
    """(product words with synonym alternatives, reason). Words are None when
    the question needs the model; the reason is recorded for the dashboard."""
    if ACTION.search(message) or PERSONAL.search(message):
        return None, "personal or action request"
    if recipe:
        return None, "recipe or cooking question"
    if intent != "search":
        return None, f"intent {intent}"
    if NEEDS_AI.search(message):
        return None, "needs reasoning or advice"
    if re.search(r"\d", message):
        return None, "has numbers (quantity, size or budget)"
    _, kept = normalize(message)
    if not 1 <= len(kept) <= 4:
        return None, "more than 4 product words"
    if any(len(w) < 3 for w in kept):
        return None, "very short words"
    return [sorted({w, *[s.lower() for s in synonyms.get(w, [])]}) for w in kept], "plain product lookup"


def lookup_terms(message: str, intent: str, synonyms: dict) -> list[list[str]] | None:
    return plan(message, intent, synonyms, False)[0]


async def lookup(message: str, terms: list[list[str]]) -> dict | None:
    """Products whose name contains every product word, in stock, cheapest
    first. Exact words first; synonyms only when the exact words find nothing
    (a synonym such as basmati -> rice is broader and would pull in fried rice).
    None when nothing matches, so the question falls through to the model."""
    t0 = time.perf_counter()
    _, kept = normalize(message)
    phrase = " ".join(kept)
    found = await _match([[w] for w in kept], phrase) if len(kept) == len(terms) else None
    if not found and any(len(t) > 1 for t in terms):
        found = await _match(terms, phrase)
    ms = int((time.perf_counter() - t0) * 1000)
    if not found:
        return None
    rows = found
    items = [{"title": r["name"], "price": f"${float(r['price']):.2f}" + (f"/{r['unit']}" if r["unit"] else ""),
              "store": r["store"], "category": r["category"] or ""} for r in rows]
    best = rows[0]
    what = " ".join(kept)
    n = len(rows)
    cheapest = min(rows, key=lambda r: float(r["price"]))
    msg = f"Found {n} {'option' if n == 1 else 'options'} for {what}. Best match: {best['name']} at {best['store']} for ${float(best['price']):.2f}."
    if cheapest is not best and float(cheapest["price"]) < float(best["price"]):
        msg += f" Lowest price overall: {cheapest['name']} at {cheapest['store']} for ${float(cheapest['price']):.2f}."
    if n > 1:
        msg += " Closest matches first, then by price; all prices are from LiveKaart's store listings."
    return {"answer": {"message": msg, "deals": items, "action": {"type": "none"}},
            "intent": "search", "deals_used": n, "action": {"executed": False},
            "_rag": {"route": "lookup", "cache": "skip", "route_reason": "plain product lookup", "db_ms": ms, "llm_ms": 0, "products_fetched": n,
                     "deals_fetched": 0, "candidates": [r["id"] for r in rows], "keywords": sorted({a for t in terms for a in t}),
                     "stages": {"lookup_ms": ms}}}


async def _match(terms: list[list[str]], phrase: str) -> list:
    """Closest names first (the name is the phrase, then starts with it, then
    contains it, then the words appear apart), cheapest first within each."""
    where, params = [], {"exact": phrase, "starts": f"{phrase}%", "has": f"%{phrase}%"}
    for i, alts in enumerate(terms):
        where.append("(" + " or ".join(f"p.name ilike :t{i}_{j}" for j in range(len(alts))) + ")")
        params.update({f"t{i}_{j}": f"%{a}%" for j, a in enumerate(alts)})
    sql = text(f"""
        select p.id::text id, p.name, p.price, p.unit, p.category, b.name store
        from products p left join businesses b on b.id = p.business_id
        where p.in_stock = true and p.name != '__cover__' and p.price is not null and p.price > 0
          and b.id is not null and {' and '.join(where)}
        order by case when lower(p.name) = :exact then 0 when lower(p.name) like :starts then 1
                      when lower(p.name) like :has then 2 else 3 end, length(p.name), p.price asc, p.name
        limit {LOOKUP_LIMIT}""")
    async with async_session_maker() as db:
        return list((await db.execute(sql, params)).mappings().all())


# ── 2. answer cache ────────────────────────────────────────────────────────────

SCHEMA_VERSION = "chat-answer-v1"   # bump when the /chat answer JSON shape changes
SCOPE = "global"   # the assistant ignores location today; becomes market/store scope when it does not

# Cache policy, decided by the router for every question. Only SHARED answers
# are read from or written to the shared cache. SHARED must be earned: the
# question has to contain at least one recognized grocery word. Anything the
# router cannot classify falls to NONE, so unusual wording never ends up in
# the shared cache.
SHARED, USER, SESSION, NONE = "shared", "user", "session", "none"
ACTION = re.compile(
    r"\b(add|adding|remove|delete|save|remind\w*|clear|checkout|check out|order|put|mark|subscribe|"
    r"unsubscribe|set|cancel|update|change)\b", re.I)
PERSONAL = re.compile(
    r"\b(my|mine|our|ours|myself|favou?rites?|history|usual|last (time|week|month)|previous(ly)?|"
    r"i (bought|ordered|saved|added|liked))\b", re.I)
REFERENCE = re.compile(r"\b(it|that|this|those|these|them|same|there|the other|one before|above|earlier)\b", re.I)
LEXICON = {
    "grocery", "groceries", "food", "foods", "vegetable", "vegetables", "veggies", "fruit", "fruits", "spice", "spices",
    "lentil", "lentils", "flour", "rice", "snack", "snacks", "sweet", "sweets", "dal", "daal", "oil", "masala", "milk",
    "bread", "tea", "coffee", "grain", "grains", "pulses", "dairy", "frozen", "produce", "store", "stores", "market",
    "indian", "desi", "south", "biryani", "curry", "protein", "vegan", "vegetarian", "organic", "halal",
}
# Words that appear in product names or categories but say nothing about groceries
# ("Other" is a category), so they must not make a question look recognized.
GENERIC = {"other", "one", "all", "mix", "mixed", "ready", "eat", "plain", "fresh", "style", "special", "classic", "pure",
           "thick", "whole", "new", "big", "small", "pack", "box", "bag", "tin", "jar", "the", "and", "with", "for",
           "from", "made", "home", "house", "best", "good", "super", "premium", "extra", "original", "regular"}
_vocab: dict = {"at": 0.0, "words": set()}


async def vocabulary(synonyms: dict) -> set:
    """Recognized grocery words: product names, categories and brands (refreshed
    every 10 minutes), the synonym table and a small grocery word list."""
    if time.time() - _vocab["at"] > 600 or not _vocab["words"]:
        words = set(LEXICON)
        for k, vs in synonyms.items():
            words.add(k.lower())
            words.update(t for v in vs for t in re.findall(r"\w+", v.lower()) if len(t) > 2)
        try:
            async with async_session_maker() as db:
                blob = (await db.execute(text(
                    "select coalesce(string_agg(lower(name || ' ' || coalesce(category, '') || ' ' || coalesce(brand, '')), ' '), '') "
                    "from products where name != '__cover__'"))).scalar() or ""
            words.update(t for t in re.findall(r"\w+", blob) if len(t) > 2)
        except Exception:
            pass
        _vocab.update(at=time.time(), words=words - GENERIC)
    return _vocab["words"]


def classify_policy(message: str, vocab: set) -> tuple[str, str]:
    """(policy, reason). Fail-closed: SHARED only for a recognized public grocery question."""
    if ACTION.search(message):
        return NONE, "changes the shopper's data"
    if PERSONAL.search(message):
        return USER, "about the shopper's own data"
    _, kept = normalize(message)
    known = [w for w in kept if w in vocab]
    if not known:
        if REFERENCE.search(message):
            return SESSION, "refers to an earlier message"
        return NONE, "not recognized as a grocery question"
    return SHARED, "public grocery question"


VERSION_SQL = """md5(concat_ws('|',
  (select coalesce(string_agg(p.id::text || p.name || coalesce(p.price::text, '') || p.in_stock::text, ',' order by p.id), '')
     from products p),
  (select coalesce(string_agg(d.id::text || d.title || coalesce(d.price::text, '') || coalesce(d.status, '')
     || coalesce(d.expiry_date::text, ''), ',' order by d.id), '') from deals d
     where d.status = 'approved' and (d.expiry_date is null or d.expiry_date >= current_date)),
  (select coalesce(string_agg(b.id::text || b.name, ',' order by b.id), '') from businesses b)))"""


def language_of(message: str) -> str:
    if re.search(r"[ऀ-ॿ]", message):
        return "hi"
    if re.search(r"[ఀ-౿]", message):
        return "te"
    if re.search(r"[஀-௿]", message):
        return "ta"
    return "latin" if re.search(r"[a-z]", message, re.I) else "other"


def cache_key(norm: str, intent: str, prompt_version: str, language: str, scope: str = SCOPE) -> str:
    return hashlib.sha256(f"{SCHEMA_VERSION}|{prompt_version}|{scope}|{language}|{intent}|{norm}".encode()).hexdigest()


async def cache_get(key: str) -> tuple[str | None, dict | None, int]:
    """One round trip at the start of the request: reads the catalog version
    (kept for saving this request's answer, so a price change during
    generation cannot be mislabeled as the newer catalog) and returns the
    saved answer if it matches that version, has not expired and was saved
    for the same schema, prompt, scope, language and intent. Returns
    (catalog_version, hit or None, milliseconds)."""
    if time.time() < _cache_off_until:
        return None, None, 0
    t0 = time.perf_counter()
    try:
        async with async_session_maker() as db:
            row = (await db.execute(text(f"""
                with v as (select {VERSION_SQL} as ver),
                hit as (update ai_answer_cache c set hits = c.hits + 1, last_hit_at = now() from v
                        where c.key = :k and c.expires_at > now() and c.catalog_version = v.ver
                        returning c.answer, c.rag, c.intent, c.cost, c.input_tokens, c.output_tokens, c.model)
                select v.ver, hit.* from v left join hit on true"""), {"k": key})).mappings().first()
            await db.commit()
    except Exception as e:
        _cache_unavailable(e)
        return None, None, 0  # table missing or database error: behave as a miss
    ms = int((time.perf_counter() - t0) * 1000)
    if not row or row["answer"] is None:
        return (row["ver"] if row else None), None, ms
    answer = row["answer"]
    rag = dict(row["rag"] or {})
    rag.update({"route": "cache", "cache": "hit", "route_reason": "repeat of a saved answer", "db_ms": ms, "llm_ms": 0,
                "stages": {"cache_ms": ms}, "saved_cost": float(row["cost"] or 0),
                "saved_tokens_in": row["input_tokens"], "saved_tokens_out": row["output_tokens"]})
    deals = answer.get("deals") if isinstance(answer, dict) else None
    return row["ver"], {"answer": answer, "intent": row["intent"], "deals_used": len(deals or []),
                        "action": {"executed": False}, "_rag": rag}, ms


def validate(parsed, raw_answer: str, prompt: str) -> dict:
    """Checks before an answer may be shared: parsed JSON of the expected
    shape, no personal action, and no price, product or store that was not in
    the data given to the model."""
    out = {"schema": SCHEMA_VERSION, "parsed": isinstance(parsed, dict), "pass": False}
    if not isinstance(parsed, dict):
        out["reason"] = "not a JSON object"
        return out
    if not isinstance(parsed.get("message"), str) or not isinstance(parsed.get("deals", []), list):
        out["reason"] = "missing message or deals list"
        return out
    act = parsed.get("action")
    if isinstance(act, dict) and act.get("type") not in (None, "none"):
        out["reason"] = "asks for a personal action"
        return out
    try:
        from backend.ops.ai import grounding
        g = grounding(prompt, raw_answer)
    except Exception as e:
        out["reason"] = f"grounding check failed: {type(e).__name__}"
        return out
    out.update({"prices_checked": g.get("prices"), "items_checked": g.get("items"),
                "unsupported_prices": g.get("unsupported") or [], "unsupported_products": g.get("unsupported_products") or [],
                "unsupported_stores": g.get("unsupported_stores") or []})
    if g.get("unsupported") or g.get("unsupported_products") or g.get("unsupported_stores"):
        out["reason"] = "names a price, product or store not in the data given"
        return out
    out["pass"] = True
    return out


async def cache_put(key: str, catalog_version: str | None, question: str, norm: str, intent: str, language: str,
                    prompt_version: str, answer: dict, rag: dict, model: str, usage, validation: dict) -> bool:
    """Saves a validated answer labeled with the catalog version read at the
    start of the request, with provenance for debugging wrong answers."""
    if time.time() < _cache_off_until or not catalog_version or not validation.get("pass"):
        return False
    try:
        from datetime import datetime, timezone
        from backend.ops.ai import price_for
        tin = getattr(usage, "input_tokens", None) or 0
        tout = getattr(usage, "output_tokens", None) or 0
        p = price_for(model)
        cost = (tin * p[0] + tout * p[1]) / 1e6 if p else None
        keep = {k: rag.get(k) for k in ("keywords", "products_fetched", "deals_fetched", "candidates") if k in rag}
        provenance = {"products_given": rag.get("candidates") or [], "keywords": rag.get("keywords") or [],
                      "catalog_version": catalog_version, "prompt_version": prompt_version, "schema_version": SCHEMA_VERSION,
                      "scope": SCOPE, "language": language, "model": model,
                      "generated_at": datetime.now(timezone.utc).isoformat()}
        async with async_session_maker() as db:
            await db.execute(text(f"""
                insert into ai_answer_cache (key, question, norm, intent, language, scope, schema_version, catalog_version,
                  prompt_version, answer, rag, provenance, validation, model, input_tokens, output_tokens, cost, expires_at)
                values (:k, :q, :n, :i, :lang, :scope, :sv, :cv, :pv, cast(:a as jsonb), cast(:r as jsonb),
                  cast(:prov as jsonb), cast(:val as jsonb), :m, :tin, :tout, :c, now() + interval '{CACHE_TTL_HOURS} hours')
                on conflict (key) do update set answer = excluded.answer, rag = excluded.rag, provenance = excluded.provenance,
                  validation = excluded.validation, catalog_version = excluded.catalog_version, question = excluded.question,
                  model = excluded.model, input_tokens = excluded.input_tokens, output_tokens = excluded.output_tokens,
                  cost = excluded.cost, created_at = now(), expires_at = excluded.expires_at, hits = 0"""),
                {"k": key, "q": question[:500], "n": norm[:500], "i": intent, "lang": language, "scope": SCOPE,
                 "sv": SCHEMA_VERSION, "cv": catalog_version, "pv": prompt_version, "a": json.dumps(answer),
                 "r": json.dumps(keep), "prov": json.dumps(provenance), "val": json.dumps(validation),
                 "m": model, "tin": tin, "tout": tout, "c": cost})
            await db.commit()
        return True
    except Exception as e:  # never fail the answer because saving it failed
        _cache_unavailable(e)
        print(f"[ai_gateway] cache write skipped: {type(e).__name__}: {str(e)[:120]}")
        return False
