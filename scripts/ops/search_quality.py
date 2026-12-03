"""
Search quality evaluation for LiveKaart (golden queries).

Scores the two search paths against the live catalog:
  1. Suggestions  GET /search/suggest   (no AI; returns up to 8 products, ranked)
  2. Assistant    POST /chat            (keywords + synonyms -> up to 25 catalog
                                         candidates -> Claude Haiku 4.5 answer)

Ground truth: scripts/ops/golden_queries.json, judged against GET /ops/catalog
(needs CRON_SECRET). A product is relevant when its name, brand or category
contains a query's match terms, or its category is listed in 'cat'.

Metrics (binary relevance): Precision@K, Recall@K, HitRate@K, NDCG@K, MRR,
MAP, exact-match (top result relevant), zero-result rate, negative-query
false positives; per query type and per language. Assistant: candidate
Recall@10/20/25, answer precision, intent accuracy, entity (keyword) recall.

Run:  python scripts/ops/search_quality.py            print the report
      python scripts/ops/search_quality.py --gate     exit 1 if below the floors
Floors: scripts/ops/search_gate.json. Also runs in the daily ops suite.
"""
import asyncio
import json
import math
import os
import pathlib
import sys
import time

import httpx

HERE = pathlib.Path(__file__).parent
API = os.environ.get("OPS_API_URL", "https://api.livekaart.com").rstrip("/")
UA = {"User-Agent": "LiveKaart-Ops-Tests/1.0"}
# /chat is rate limited per caller; the server's own key is not
INTERNAL = {"Authorization": f"Bearer {os.environ.get('CRON_SECRET', '')}"}


# ── metrics (binary relevance) ─────────────────────────────────────────────────

def precision_at(ranked, rel, k):
    top = ranked[:k]
    return sum(1 for x in top if x in rel) / k if k else 0.0


def recall_at(ranked, rel, k):
    return sum(1 for x in ranked[:k] if x in rel) / len(rel) if rel else None


def hit_at(ranked, rel, k):
    return 1.0 if any(x in rel for x in ranked[:k]) else 0.0


def ndcg_at(ranked, rel, k):
    if not rel:
        return None
    dcg = sum(1 / math.log2(i + 2) for i, x in enumerate(ranked[:k]) if x in rel)
    idcg = sum(1 / math.log2(i + 2) for i in range(min(len(rel), k)))
    return dcg / idcg if idcg else 0.0


def reciprocal_rank(ranked, rel):
    for i, x in enumerate(ranked):
        if x in rel:
            return 1 / (i + 1)
    return 0.0


def average_precision(ranked, rel):
    if not rel:
        return None
    hits, total = 0, 0.0
    for i, x in enumerate(ranked):
        if x in rel:
            hits += 1
            total += hits / (i + 1)
    return total / min(len(rel), len(ranked)) if ranked else 0.0


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 4) if xs else None


# ── ground truth ───────────────────────────────────────────────────────────────

def relevant_ids(q, catalog):
    if q.get("none"):
        return set()
    terms = [t.lower() for t in q.get("match") or []]
    cats = set(q.get("cat") or [])
    out = set()
    for p in catalog:
        hay = " ".join(str(p.get(k) or "") for k in ("name", "brand", "category")).lower()
        if (terms and any(t in hay for t in terms)) or (p.get("category") in cats):
            out.add(str(p["id"]))
    return out


def relevant_name(name, q):
    n = (name or "").lower()
    return any(t.lower() in n for t in q.get("match") or [])


# ── runs ───────────────────────────────────────────────────────────────────────

async def run(c, with_chat=True):
    golden = json.loads((HERE / "golden_queries.json").read_text())["queries"]
    if os.environ.get("OPS_CATALOG_FILE"):  # local runs: a saved copy of GET /ops/catalog
        catalog = json.loads(pathlib.Path(os.environ["OPS_CATALOG_FILE"]).read_text())["products"]
    else:
        secret = os.environ.get("CRON_SECRET", "")
        r = await c.get(f"{API}/ops/catalog", headers={**UA, "Authorization": f"Bearer {secret}"})
        if r.status_code != 200:
            return {"error": f"catalog HTTP {r.status_code} (needs CRON_SECRET)"}
        catalog = r.json()["products"]

    rows = []
    for q in golden:
        rel = relevant_ids(q, catalog)
        t = time.perf_counter()
        rr = await c.get(f"{API}/search/suggest", params={"q": q["q"]}, headers=UA)
        ms = (time.perf_counter() - t) * 1000
        body = rr.json() if rr.status_code == 200 else {}
        ranked = [str(p.get("id")) for p in body.get("products") or []]
        row = {"q": q["q"], "type": q["type"], "lang": q["lang"], "n_rel": len(rel), "returned": len(ranked),
               "ms": round(ms), "status": rr.status_code, "negative": bool(q.get("none"))}
        if q.get("none"):
            row["false_positive"] = 1.0 if ranked else 0.0
        elif rel:
            row.update({
                "p5": precision_at(ranked, rel, 5), "p10": precision_at(ranked, rel, 10),
                "r5": recall_at(ranked, rel, 5), "r10": recall_at(ranked, rel, 10),
                "r20": recall_at(ranked, rel, 20), "r50": recall_at(ranked, rel, 50),
                "hit1": hit_at(ranked, rel, 1), "hit5": hit_at(ranked, rel, 5), "hit10": hit_at(ranked, rel, 10),
                "ndcg5": ndcg_at(ranked, rel, 5), "ndcg10": ndcg_at(ranked, rel, 10), "ndcg20": ndcg_at(ranked, rel, 20),
                "rr": reciprocal_rank(ranked, rel), "ap": average_precision(ranked, rel), "zero": 1.0 if not ranked else 0.0,
            })
        else:
            row["no_ground_truth"] = True
        if with_chat and q.get("chat"):
            t = time.perf_counter()
            cr = await c.post(f"{API}/chat", json={"message": q["q"]},
                               headers={**UA, **INTERNAL}, timeout=60)
            row["chat_ms"] = round((time.perf_counter() - t) * 1000)
            cb = cr.json() if cr.status_code == 200 else {}
            rag = cb.get("_rag") or {}
            has_cands = isinstance(rag.get("candidates"), list)  # older API builds do not return them
            cands = [str(x) for x in rag.get("candidates") or []]
            ans = cb.get("answer") if isinstance(cb.get("answer"), dict) else {}
            items = [d for d in (ans.get("deals") or []) if isinstance(d, dict)]
            kws = [k.lower() for k in rag.get("keywords") or []]
            row.update({
                "chat_status": cr.status_code, "intent_got": cb.get("intent"), "intent_want": q.get("intent"),
                "intent_ok": 1.0 if cb.get("intent") == q.get("intent") else 0.0,
                "cand_r10": recall_at(cands, rel, 10) if rel and has_cands else None,
                "cand_r20": recall_at(cands, rel, 20) if rel and has_cands else None,
                "cand_r25": recall_at(cands, rel, 25) if rel and has_cands else None,
                "cand_hit": hit_at(cands, rel, 25) if rel and has_cands else None,
                "answer_items": len(items),
                "answer_precision": (sum(1 for d in items if relevant_name(d.get("title") or d.get("name"), q)) / len(items)) if items and q.get("match") else None,
                "entity_recall": (1.0 if any(any(t.lower() in k or k in t.lower() for k in kws) for t in q.get("match") or []) else 0.0) if q.get("match") else None,
                "stages": rag.get("stages"),
            })
        rows.append(row)
    return {"rows": rows, "catalog": len(catalog)}


def summarize(res):
    rows = [r for r in res["rows"] if not r.get("negative") and not r.get("no_ground_truth")]
    neg = [r for r in res["rows"] if r.get("negative")]
    chat = [r for r in res["rows"] if "chat_status" in r]
    keys = ["p5", "p10", "r5", "r10", "r20", "r50", "hit1", "hit5", "hit10", "ndcg5", "ndcg10", "ndcg20", "rr", "ap", "zero"]
    agg = lambda rs: {k: mean(r.get(k) for r in rs) for k in keys} | {"n": len(rs)}  # noqa: E731
    by = lambda f: {v: agg([r for r in rows if r[f] == v]) for v in sorted({r[f] for r in rows})}  # noqa: E731
    exact = [r for r in rows if r["type"] == "exact"]
    ms = sorted(r["ms"] for r in res["rows"])
    out = {
        "catalog_products": res["catalog"], "queries": len(res["rows"]),
        "suggest": agg(rows) | {"exact_match": mean(r.get("hit1") for r in exact),
                                "p50_ms": ms[len(ms) // 2] if ms else None, "p95_ms": ms[int(len(ms) * 0.95) - 1] if ms else None},
        "negative_false_positive": mean(r.get("false_positive") for r in neg),
        "by_type": by("type"), "by_lang": by("lang"),
        "no_ground_truth": [r["q"] for r in res["rows"] if r.get("no_ground_truth")],
        "misses": [r["q"] for r in rows if not r.get("hit5")][:30],
    }
    if chat:
        with_rel = [r for r in chat if r.get("cand_r25") is not None]
        out["assistant"] = {
            "n": len(chat), "errors": sum(1 for r in chat if r["chat_status"] != 200),
            "cand_recall10": mean(r.get("cand_r10") for r in with_rel), "cand_recall20": mean(r.get("cand_r20") for r in with_rel),
            "cand_recall25": mean(r.get("cand_r25") for r in with_rel), "cand_hit": mean(r.get("cand_hit") for r in with_rel),
            "answer_precision": mean(r.get("answer_precision") for r in chat), "intent_accuracy": mean(r.get("intent_ok") for r in chat),
            "entity_recall": mean(r.get("entity_recall") for r in chat),
            "p50_ms": sorted(r["chat_ms"] for r in chat)[len(chat) // 2],
            "by_lang": {l: mean(r.get("cand_hit") for r in with_rel if r["lang"] == l) for l in sorted({r["lang"] for r in with_rel})},
            "intent_misses": [f'{r["q"]}: got {r["intent_got"]}, want {r["intent_want"]}' for r in chat if not r.get("intent_ok")][:10],
            "misses": [r["q"] for r in with_rel if not r.get("cand_hit")][:20],
        }
    return out


def gate(summary):
    floors = json.loads((HERE / "search_gate.json").read_text())
    s, a = summary["suggest"], summary.get("assistant") or {}
    checks = [
        ("suggest hit rate@5", s.get("hit5"), floors["suggest_hit5_min"], ">="),
        ("suggest NDCG@10", s.get("ndcg10"), floors["suggest_ndcg10_min"], ">="),
        ("suggest zero-result rate", s.get("zero"), floors["suggest_zero_max"], "<="),
        ("negative false positives", summary.get("negative_false_positive"), floors["negative_fp_max"], "<="),
        ("assistant candidate hit rate", a.get("cand_hit"), floors["assistant_cand_hit_min"], ">="),
        ("assistant errors", a.get("errors"), floors["assistant_errors_max"], "<="),
    ]
    fails = [f"{n}: {v} (limit {op} {lim})" for n, v, lim, op in checks
             if v is not None and ((op == ">=" and v < lim) or (op == "<=" and v > lim))]
    return {"pass": not fails, "fails": fails}


async def suite(c):
    """Entry point for scripts/ops/suites.py."""
    t = time.perf_counter()
    res = await run(c)
    if "error" in res:
        return {"suite": "search_quality", "passed": 0, "failed": 1, "total": 1, "data": res}
    s = summarize(res)
    g = gate(s)
    s["gate"] = g
    s["seconds"] = round(time.perf_counter() - t, 1)
    ok = [r for r in res["rows"] if (r.get("negative") and not r.get("false_positive")) or r.get("hit5")]
    return {"suite": "search_quality", "passed": len(ok), "failed": len(res["rows"]) - len(ok), "total": len(res["rows"]), "data": s}


async def main():
    async with httpx.AsyncClient(timeout=60) as c:
        r = await suite(c)
    print(json.dumps(r["data"], indent=1, default=str))
    if "--gate" in sys.argv and not (r["data"].get("gate") or {}).get("pass"):
        print("SEARCH QUALITY GATE FAILED:", "; ".join(r["data"]["gate"]["fails"]))
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
