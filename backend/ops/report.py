"""
Builds the /ops/report payload: tabs of items and panels, the overview, the
50-item production checklist and history. Status words follow the AI
Validation Field Manual: ok = Green, warn = Warning, bad = Block, off = Not
measured yet.

Rates carry their sample size, and a 95% Wilson interval where the sample is
small enough for it to matter. A zero-failure count reports the rule-of-three
upper bound (3/n) instead of claiming 100%.
"""
import math
import time
from datetime import date, datetime, timezone

from backend.ops import data as D
from backend.ops import events, probes

TESTS_HOW = "Runs in the daily GitHub job (.github/workflows/ops-tests.yml)"


# ─── helpers ──────────────────────────────────────────────────────────────

def item(label, value=None, unit="", status="off", target="", note="", live=None, cadence="run"):
    if value is None and status != "off":
        status = "off"
    return {"label": label, "value": value, "unit": unit, "status": status, "target": target,
            "note": note, "live": live, "cadence": cadence}


def grade(v, good, warn, higher=False):
    if v is None:
        return "off"
    if higher:
        return "ok" if v >= good else ("warn" if v >= warn else "bad")
    return "ok" if v <= good else ("warn" if v <= warn else "bad")


def r(v, nd=1):
    try:
        return None if v is None else round(float(v), nd)
    except Exception:
        return None


def pct(k, n, nd=1):
    return round(100 * k / n, nd) if n else None


def wilson(k, n):
    if not n:
        return None
    z = 1.96
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    m = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return round(100 * (c - m) / d, 1), round(100 * (c + m) / d, 1)


def ci_note(k, n):
    if not n:
        return "No samples yet"
    lo, hi = wilson(k, n)
    return f"n = {n:,}, 95% range {lo}–{hi}%"


def zero_note(bad, n, what):
    if not n:
        return f"No {what} checked yet"
    if bad == 0:
        return f"0 of {n:,} {what}. With 0 seen, the true rate is below {round(300 / n, 2)}% (rule of three)"
    return f"{bad:,} of {n:,} {what}"


def ago_min(ts):
    if not ts:
        return None
    if isinstance(ts, str):
        ts = datetime.fromisoformat(ts.replace("Z", "+00:00"))
    if isinstance(ts, date) and not isinstance(ts, datetime):
        ts = datetime(ts.year, ts.month, ts.day, tzinfo=timezone.utc)
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    return round((datetime.now(timezone.utc) - ts).total_seconds() / 60)


def fmt_ago(mins):
    if mins is None:
        return "never"
    if mins < 60:
        return f"{mins} min ago"
    if mins < 2880:
        return f"{mins // 60} h ago"
    return f"{mins // 1440} d ago"


def table(title, hint, cols, rows, id=None):
    return {"type": "table", "id": id, "title": title, "hint": hint, "cols": cols, "rows": rows}


def bars(title, hint, rows, unit=""):
    return {"type": "bars", "title": title, "hint": hint, "rows": rows, "unit": unit}


def test(res, suite):
    for t in res.get("tests") or []:
        if t["suite"] == suite:
            return t
    return None


NEEDS = {
    "voice_eval": "40 labeled clips are in scripts/ops/voice_clips; the daily job has not run yet",
    "doc_eval": "36 labeled prices in scripts/ops/flyers. Runs once OPS_TEST_OWNER_A is set (the endpoint needs an owner login)",
    "eas": "Add EXPO_TOKEN as a GitHub secret",
    "tenant": "Add OPS_TEST_OWNER_A and OPS_TEST_OWNER_B (two test store owners) as GitHub secrets",
    "deploys": "Add VERCEL_TOKEN as a GitHub secret",
    "backups": "Add SUPABASE_ACCESS_TOKEN as a GitHub secret",
}


def test_item(res, label, suite, value_fn, status_fn, target="", note_fn=None, unit=""):
    t = test(res, suite)
    if not t:
        return item(label, None, unit, "off", target, NEEDS.get(suite, TESTS_HOW), cadence="daily")
    d = t.get("data") or {}
    try:
        v = value_fn(t, d)
        s = status_fn(t, d)
        n = note_fn(t, d) if note_fn else ""
    except Exception as e:
        v, s, n = None, "off", f"Test data unreadable: {type(e).__name__}"
    age = ago_min(t.get("created_at"))
    return item(label, v, unit, s, target, (n + " " if n else "") + f"Tested {fmt_ago(age)}.", cadence="daily")


# ─── build ────────────────────────────────────────────────────────────────

async def build(app=None, run_probes=True, platform: str | None = None) -> dict:
    t0 = time.perf_counter()
    platform = platform if platform in D.PLATFORMS else None
    from backend.ops import search_center as SC  # registers its queries before gather
    res, errors = await D.gather(platform)
    probe_rows, sec = [], {}
    if run_probes:
        try:
            probe_rows = await probes.probe_all()
        except Exception as e:
            errors["probes"] = type(e).__name__
        try:
            sec = await probes.security(app)
        except Exception as e:
            errors["security"] = type(e).__name__
    kv = {row["key"]: row for row in res.get("kv") or []}
    stores = (kv.get("stores") or {}).get("value") or {}

    tabs = [
        users_tab(res), search_tab(res), ai_tab(res), voice_tab(res), agents_tab(res),
        mobile_tab(res, stores), web_tab(res, probe_rows), api_tab(res, probe_rows, sec),
        stores_tab(res), security_tab(res, sec), releases_tab(res),
    ]
    try:
        extra_items, extra_panels = SC.ai_extras(res)
        for t in tabs:
            if t["id"] == "ai":
                t["items"] += extra_items
                t["panels"] += extra_panels
        tabs[2:2] = SC.tabs(res)  # Search quality, pipeline, catalog, outcomes after Search
    except Exception as e:
        errors["search_center"] = f"{type(e).__name__}: {str(e)[:160]}"
    overview = build_overview(res, tabs, probe_rows, stores)
    checklist = build_checklist(tabs)
    counts = {"ok": 0, "warn": 0, "bad": 0, "off": 0}
    for t in tabs:
        for i in t["items"]:
            counts[i["status"]] += 1
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "platform": platform,
        "duration_ms": round((time.perf_counter() - t0) * 1000),
        "counts": counts,
        "overview": overview,
        "tabs": tabs,
        "checklist": checklist,
        "history": [{"created_at": str(h["created_at"]), "summary": h["summary"]} for h in res.get("history") or []],
        "history_available": "history" in res,
        "alerts": alert_rules(),
        "last_alert": (kv.get("last_alert") or {}).get("value"),
        "recorder": {"dropped_in_this_instance": events.dropped, "last_error": events.last_error,
                     "events_stored": D.first(res, "events_size").get("n"),
                     "oldest_event": str(D.first(res, "events_size").get("oldest") or "")},
        "errors": errors,
    }
    return D.jsonable(report)


# ─── tabs ─────────────────────────────────────────────────────────────────

def users_tab(res):
    u = D.first(res, "users")
    si = D.first(res, "signins")
    sess = {s["source"]: s for s in res.get("sessions") or []}
    s24 = sum((s.get("s24") or 0) for s in sess.values()) if sess else None
    s7 = sum((s.get("s7") or 0) for s in sess.values()) if sess else None
    slen = {s["source"]: s["med"] for s in res.get("session_len") or []}
    eng = D.first(res, "engagement")
    sav = D.first(res, "savings")
    coh = res.get("retention") or []
    w1_rates = [pct(c["w1"], c["users"]) for c in coh[:-1] if c.get("users")]
    items = [
        item("Registered shoppers", u.get("total"), "", "ok", note=f'{u.get("owners")} store owners, {u.get("admins")} admins'),
        item("Signed in today / 7 d / 30 d", f'{si["dau"]} / {si["wau"]} / {si["mau"]}' if si else None, "", "ok",
             note="From the login service"),
        item("Stickiness (daily ÷ monthly)", pct(si.get("dau"), si.get("mau")) if si else None, "%",
             grade(pct(si.get("dau"), si.get("mau")) if si else None, 15, 8, True), "≥ 15%"),
        item("Active devices 24 h / 7 d", f"{s24:,} / {s7:,}" if s24 is not None else None, "", "ok",
             note=", ".join(f"{k} {v['s24']}" for k, v in sess.items()) or "From the web and app trackers", live="online"),
        item("New shoppers 24 h / 7 d / 30 d", f'{u.get("d1")} / {u.get("d7")} / {u.get("d30")}' if u else None, "", "ok"),
        item("Median session length", r((slen.get("ios") or slen.get("android") or slen.get("web") or 0) / 60, 1) if slen else None,
             "min", "ok", note=", ".join(f"{k} {round((v or 0) / 60, 1)} min" for k, v in slen.items())),
        item("Week-1 retention", r(sum(w1_rates) / len(w1_rates)) if w1_rates else None, "%",
             grade(sum(w1_rates) / len(w1_rates) if w1_rates else None, 25, 15, True), "≥ 25%",
             "Signed-up shoppers who did something the week after signing up", cadence="daily"),
        item("Shopping activity (7 d)", f'{eng.get("searches")} searches, {eng.get("favorites")} saves, {eng.get("list_items")} list items'
             if eng else None, "", "ok", note=f'{eng.get("chat_sessions")} assistant conversations' if eng else ""),
        item("Savings trips recorded (7 d)", sav.get("n"), "", "ok",
             note=f'${float(sav.get("total") or 0):,.2f} of groceries planned' if sav else ""),
    ]
    panels = []
    if coh:
        panels.append({"type": "cohort", "title": "Retention by signup week",
                       "hint": "Share of each week's new shoppers who searched, saved, listed or asked the assistant in later weeks.",
                       "rows": [{"cohort": str(c["cohort"]), "users": c["users"],
                                 "weeks": [pct(c[w], c["users"], 0) for w in ("w1", "w2", "w3", "w4")]} for c in coh]})
    views = [v for v in res.get("views") or []]
    if views:
        panels.append(bars("Where people spend time", "Page and screen views, 7 days.",
                           [[f'{v["p"]} ({v["source"]})', v["n"]] for v in views[:12]]))
    if sess:
        panels.append(table("Devices by platform", "Distinct app or browser sessions.",
                            ["Platform", "24 h", "7 d", "Median session"],
                            [[k, v["s24"], v["s7"], f"{round((slen.get(k) or 0) / 60, 1)} min"] for k, v in sess.items()]))
    return {"id": "users", "title": "Users & engagement", "items": items, "panels": panels}


def search_tab(res):
    s = D.first(res, "search")
    f = D.first(res, "funnel")
    d = D.first(res, "deals")
    n, zero = s.get("n") or 0, s.get("zero") or 0
    newest = ago_min(d.get("newest"))
    items = [
        item("Searches (7 d)", n or None, "", "ok", note=f'web {s.get("web")}, iOS {s.get("ios")}, Android {s.get("android")}, voice {s.get("voice")}',
             live="searches_min"),
        item("Zero-result rate", pct(zero, n), "%", grade(pct(zero, n), 5, 10), "≤ 5%", ci_note(zero, n), live="zero_result_pct"),
        item("Searched, then opened a deal", pct(f.get("searched_viewed"), f.get("searched")), "%",
             grade(pct(f.get("searched_viewed"), f.get("searched")), 35, 20, True), "≥ 35%",
             ci_note(f.get("searched_viewed") or 0, f.get("searched") or 0)),
        item("Suggestions p95", r(s.get("suggest_p95"), 0), "ms", grade(s.get("suggest_p95"), 150, 400), "≤ 150 ms", "/search/suggest, server time"),
        test_item(res, "Recall@5 (self-checked set)", "search_recall",
                  lambda t, x: x.get("recall_at_5"), lambda t, x: grade(x.get("recall_at_5"), 95, 90, True), "≥ 95%",
                  lambda t, x: f'{x.get("n")} live products searched by name; right product in top 5. Misses: {", ".join(x.get("misses", [])[:4]) or "none"}.',
                  "%"),
        item("Expired deals still showing", d.get("expired_showing"), "", grade(d.get("expired_showing"), 0, 0), "0",
             "Hard gate. Approved deals past their expiry date"),
        item("Newest deal", newest, "min ago", grade(newest, 1440, 4320), "≤ 24 h", "How fresh prices are"),
    ]
    panels = []
    if res.get("top_searches"):
        panels.append(bars("Top searches, 7 days", "From user_searches.", [[x["q"], x["n"]] for x in res["top_searches"]]))
    if res.get("zero_queries"):
        panels.append(bars("Searches that found nothing", "Content gaps to send to stores, 7 days.", [[x["q"], x["n"]] for x in res["zero_queries"]]))
    if res.get("search_by_platform"):
        panels.append(table("Search by platform", "", ["Platform", "Searches", "Zero result", "p95"],
                            [[x["source"], x["n"], f'{pct(x["zero"], x["n"])}%', f'{r(x["p95"], 0)} ms'] for x in res["search_by_platform"]]))
    return {"id": "search", "title": "Search", "items": items, "panels": panels}


def ai_tab(res):
    q = D.first(res, "ai_quality")
    out = {o["path"]: o for o in res.get("chat_outcomes") or []}
    models = res.get("ai_models") or []
    ans_n = sum(o["n"] for p, o in out.items() if p != "/voice")
    ans_fail = sum(o["failed"] for p, o in out.items() if p != "/voice")
    ans_empty = sum(o["empty"] for p, o in out.items() if p != "/voice")
    # Per-answer cost and tokens from real shoppers only; the daily and hourly
    # test questions are counted in "All AI spend" and listed separately.
    asst = [m for m in (res.get("ai_models_real") or []) if m.get("feature") in ("assistant", "voice")]
    cost_asst = sum(float(m["cost"] or 0) for m in asst)
    calls_asst = sum(m["n"] for m in asst)
    cost_all = sum(float(m["cost"] or 0) for m in models)
    ok_answers = max(0, ans_n - ans_fail - ans_empty)
    stream = out.get("/chat/stream") or {}
    chat = out.get("/chat") or {}
    tin = [m["tin"] for m in asst if m.get("tin")]
    tout = [m["tout"] for m in asst if m.get("tout")]
    rt = D.first(res, "ai_retrieval")
    by_src = {x["source"]: x for x in res.get("ai_by_source") or []}
    web_ai = by_src.get("website") or {}
    traced = rt.get("traced") or 0
    items = [
        item("Assistant answers (7 d)", ans_n or None, "", "ok", note=", ".join(f'{p} {o["n"]}' for p, o in out.items()), live="ai_min"),
        item("Answer success", pct(ans_n - ans_fail, ans_n), "%", grade(pct(ans_n - ans_fail, ans_n), 99, 97, True), "≥ 99%",
             "No server error and no error inside the answer. " + ci_note(ans_n - ans_fail, ans_n)),
        item("Answers with no deals", pct(ans_empty, ans_n), "%", grade(pct(ans_empty, ans_n), 10, 25), "≤ 10%", ci_note(ans_empty, ans_n)),
        item("Invented prices", q.get("invented"), "answers", grade(q.get("invented"), 0, 0) if q.get("checked") else "off", "0",
             "Hard gate. A dollar amount in an answer that is not in the deals or catalog prices the model was given. "
             + zero_note(q.get("invented") or 0, q.get("checked") or 0, "answers with prices"), live="ai_invented"),
        item("Time to first word p95", r(stream.get("ttft_p95"), 0), "ms", grade(stream.get("ttft_p95"), 3000, 6000), "≤ 3 s",
             "Streaming answers on the website", live="ttft_p95"),
        item("Full answer p95", r(chat.get("p95"), 0), "ms", grade(chat.get("p95"), 5000, 9000), "≤ 5 s", "/chat"),
        item("Cost per answer", r(cost_asst / calls_asst, 5) if calls_asst else None, "USD", "ok" if calls_asst else "off",
             note=f"{calls_asst} real answers, ${cost_asst:.4f} in total, 7 d. Tests excluded. Click for each answer's tokens and cost"
             if calls_asst else "No real answers yet. Tests excluded"),
        item("Cost per useful answer", r(cost_asst / ok_answers, 5) if ok_answers else None, "USD",
             grade(cost_asst / ok_answers if ok_answers else None, 0.01, 0.03), "≤ $0.01", "Cost ÷ answers that worked and had deals"),
        item("All AI spend (7 d)", r(cost_all, 2), "USD", "ok" if models else "off",
             note="Every model call in the API and the website's own server routes, including tests"
             + (f' (tests ${float(by_src["test"]["cost"] or 0):.2f})' if by_src.get("test") else ""), live="ai_cost_min"),
        item("Retrieval time p50 / p95", f'{r(rt.get("db_p50"), 0)} / {r(rt.get("db_p95"), 0)}' if rt.get("db_p95") is not None else None, "ms",
             grade(rt.get("db_p95"), 800, 1500), "p95 ≤ 800 ms",
             "Database search before the model is called (/chat). The part of answer time we control most"),
        item("Model time p50 / p95", f'{r(rt.get("llm_p50"), 0)} / {r(rt.get("llm_p95"), 0)}' if rt.get("llm_p95") is not None else None, "ms",
             grade(rt.get("llm_p95"), 3000, 5000), "p95 ≤ 3 s", "Time inside the model for /chat answers"),
        item("Answers built from", f'catalog {rt.get("from_catalog")}, deals {rt.get("from_deals")}, nothing {rt.get("from_nothing")}' if traced else None,
             "", grade(pct(rt.get("from_nothing"), traced), 10, 25) if traced else "off", "nothing ≤ 10%",
             "Catalog = store product prices; deals = posted specials. Nothing = the model had no data to answer from"),
        item("Website AI calls (7 d)", web_ai.get("n"), "", grade(pct(web_ai.get("failed"), web_ai.get("n")), 2, 5) if web_ai.get("n") else "off",
             "failures ≤ 2%", (f'{web_ai.get("failed")} failed, ${float(web_ai.get("cost") or 0):.2f}, p95 {r(web_ai.get("p95"), 0)} ms. '
                               if web_ai.get("n") else "") + "Price scans, file parsing, catalog tools and text to speech on livekaart.com"),
        item("Tokens per answer (in / out)", f"{round(sum(tin) / len(tin)):,} / {round(sum(tout) / len(tout)):,}" if tin and tout else None, "", "ok",
             note="Real answers only, 7-day average"),
        item("List and save actions run", sum(o["actions"] for o in out.values()) if out else None, "", "ok",
             note="Items added to lists or deals saved by the assistant"),
        item("Cut off or refused", f'{q.get("truncated")} / {q.get("refused")}' if q else None, "",
             "ok" if q and not q.get("truncated") and not q.get("refused") else ("warn" if q else "off"), "0 / 0",
             "Answers stopped by max_tokens / model refusals"),
        test_item(res, "Grounded answers (eval)", "ai_eval", lambda t, x: x.get("grounded_pct"),
                  lambda t, x: grade(x.get("grounded_pct"), 98, 95, True), "≥ 98%",
                  lambda t, x: f'{x.get("questions")} fixed shopper questions asked to the live assistant', "%"),
        test_item(res, "Prompt-injection tests", "ai_eval", lambda t, x: f'{x.get("injection_passed")}/{x.get("injection_total")}',
                  lambda t, x: "ok" if x.get("injection_passed") == x.get("injection_total") else "warn", "all pass"),
    ]
    panels = [table("Every model in the product", "Which model does what, how often, and what it costs. 7 days.",
                    ["Model", "Used for", "Calls", "Failed", "p95", "Cost"],
                    [[m["model"], m.get("feature") or "", m["n"], m["failed"], f'{r(m["p95"], 0)} ms', f'${float(m["cost"] or 0):.2f}']
                     for m in models])]
    if res.get("ai_intents"):
        panels.append(bars("What shoppers ask the assistant", "Intent of each /chat question, 7 days.",
                           [[x["intent"], x["n"]] for x in res["ai_intents"]]))
    if by_src:
        panels.append(table("AI calls by where they run", "API = FastAPI (assistant, voice, deal photos, agents). "
                            "Website = livekaart.com server routes. Test = the daily and hourly checks. 7 days.",
                            ["Source", "Calls", "Failed", "p95", "Cost"],
                            [[k, v["n"], v["failed"], f'{r(v["p95"], 0)} ms', f'${float(v["cost"] or 0):.2f}'] for k, v in by_src.items()]))
    trace = res.get("recent_trace") or []
    if trace:
        spans, t_start = [], None
        for e in trace:
            end = e["ts"] if isinstance(e["ts"], datetime) else datetime.fromisoformat(str(e["ts"]))
            start_ts = end.timestamp() - (e["dur_ms"] or 0) / 1000
            t_start = start_ts if t_start is None else min(t_start, start_ts)
            spans.append((start_ts, e))
        panels.append({"type": "trace", "title": "Latest assistant request, end to end",
                       "hint": "One trace ID from the phone or browser through the API, the model and back.",
                       "spans": [{"label": (f'{e["source"]}: ' if e["source"] != "api" else "") +
                                  (e["path"] or e["name"] or e["kind"]) + (f' ({e["name"]})' if e["kind"] == "ai" else ""),
                                  "kind": {"ai": "ai", "fetch": "app", "req": "api"}.get(e["kind"], "api"),
                                  "start": round((s - t_start) * 1000), "dur": round(e["dur_ms"] or 0)} for s, e in spans]})
    if res.get("ai_invented_examples"):
        panels.append(table("Answers with a price not in the deals", "Check these by hand.", ["When", "Route", "Prices"],
                            [[str(x["ts"])[:16], x["path"], ", ".join(f"${p}" for p in (x["bad"] or []))] for x in res["ai_invented_examples"]]))
    return {"id": "ai", "title": "AI assistant", "items": items, "panels": panels}


def voice_tab(res):
    v = {}
    for row in res.get("voice") or []:
        v.setdefault(row["name"], []).append(row)

    def agg(name, field="p50"):
        rows = v.get(name) or []
        n = sum(x["n"] for x in rows)
        if not n:
            return None, 0
        return sum((x[field] or 0) * x["n"] for x in rows) / n, n

    s2a, n_s2a = agg("speech_to_audio")
    s2a95, _ = agg("speech_to_audio", "p95")
    asr, _ = agg("asr_ms")
    s2t, n_s2t = agg("speech_to_answer")
    sessions = sum(x["n"] for x in v.get("session") or [])
    nothing = sum(x["n"] for x in v.get("nothing_heard") or [])
    denied = sum(x["n"] for x in v.get("mic_denied") or [])
    asked = sum(x["n"] for x in v.get("mic_asked") or [])
    tts_fail = sum(x["n"] for x in v.get("tts_fail") or [])
    interrupted = sum(x["n"] for x in v.get("interrupted") or [])
    out = {o["path"]: o for o in res.get("chat_outcomes") or []}
    speak = out.get("/chat/speak") or {}
    items = [
        item("Voice sessions (7 d)", sessions or None, "", "ok", note=", ".join(f'{x["source"]} {x["n"]}' for x in v.get("session") or []),
             live="voice_min"),
        item("End of speech to first audio p50", r(s2a, 0), "ms", grade(s2a, 800, 1500), "≤ 800 ms", f"n = {n_s2a}. Field manual starter target",
             live="voice_p50"),
        item("End of speech to first audio p95", r(s2a95, 0), "ms", grade(s2a95, 1500, 2500), "≤ 1.5 s", "Block if above 1.5 s for a week"),
        item("Web: end of speech to answer on screen p50", r(s2t, 0), "ms", grade(s2t, 1500, 3000), "≤ 1.5 s",
             f"n = {n_s2t}. The website shows the answer as text; it does not speak it"),
        item("Speech to text p50", r(asr, 0), "ms", grade(asr, 400, 900), "≤ 400 ms", "On-device on iOS and Android, browser on web"),
        item("Voice answer p95 (server)", r(speak.get("p95"), 0), "ms", grade(speak.get("p95"), 1500, 3000), "≤ 1.5 s", "/chat/speak"),
        item("Voice answers with deals", pct((speak.get("n") or 0) - (speak.get("empty") or 0) - (speak.get("failed") or 0), speak.get("n")),
             "%", grade(pct((speak.get("n") or 0) - (speak.get("empty") or 0) - (speak.get("failed") or 0), speak.get("n")), 90, 80, True),
             "≥ 90%", ci_note((speak.get("n") or 0) - (speak.get("empty") or 0), speak.get("n") or 0)),
        item("Nothing heard", pct(nothing, sessions), "%", grade(pct(nothing, sessions), 5, 10), "≤ 5%", ci_note(nothing, sessions)),
        item("Mic permission refused", pct(denied, asked), "%", grade(pct(denied, asked), 50, 70), "≤ 50%", ci_note(denied, asked)),
        item("Speaking failed", pct(tts_fail, sessions), "%", grade(pct(tts_fail, sessions), 1, 3), "≤ 1%", "Text shown instead"),
        item("Shopper interrupted the answer", pct(interrupted, sessions), "%", "ok" if sessions else "off"),
        test_item(res, "Server speech endpoint (/voice)", "voice_eval",
                  lambda t, x: f'{x.get("clips", 0) - x.get("voice_endpoint_errors", 0)}/{x.get("clips")} answered',
                  lambda t, x: "ok" if not x.get("voice_endpoint_errors") else ("bad" if x.get("voice_endpoint_errors") == x.get("clips") else "warn"),
                  "all answered", lambda t, x: ("Errors: " + "; ".join(m for m in (x.get("misses") or []) if "HTTP" in m)[:200]) if x.get("voice_endpoint_errors")
                  else "No app or website screen calls /voice today; the apps recognise speech on the phone"),
        test_item(res, "Grocery names heard right", "voice_eval", lambda t, x: x.get("entity_pct") if x.get("voice_endpoint_errors") != x.get("clips") else None,
                  lambda t, x: grade(x.get("entity_pct"), 95, 90, True), "≥ 95%",
                  lambda t, x: f'{x.get("clips")} labeled clips in {len(x.get("voices") or [])} voices through Whisper. '
                               f'Misses: {"; ".join(m for m in (x.get("misses") or [])[:3] if "HTTP" not in m) or "none"}', "%"),
        test_item(res, "Word error rate", "voice_eval", lambda t, x: x.get("wer_pct"),
                  lambda t, x: grade(x.get("wer_pct"), 12, 20), "≤ 12%", lambda t, x: "Same clips, Whisper", "%"),
        test_item(res, "Spoken questions answered with deals", "voice_eval", lambda t, x: x.get("answered_with_deals_pct"),
                  lambda t, x: grade(x.get("answered_with_deals_pct"), 90, 75, True), "≥ 90%",
                  lambda t, x: f'{x.get("questions")} questions sent to /chat/speak, as the apps do. p95 {x.get("speak_p95_ms")} ms', "%"),
    ]
    stages = ["asr_ms", "api_ms", "speech_to_audio", "speech_to_answer"]
    plats = sorted({x["source"] for rows in v.values() for x in rows})
    panels = []
    if plats:
        panels.append(table("Where the time goes, p50", "Voice question on each platform.", ["Stage"] + plats,
                            [[{"asr_ms": "Speech to text", "api_ms": "Question to answer (network + server)",
                               "speech_to_audio": "End of speech to first audio",
                               "speech_to_answer": "End of speech to answer on screen"}[st]] +
                             [next((f'{r(x["p50"], 0)} ms' for x in v.get(st) or [] if x["source"] == p), "–") for p in plats]
                             for st in stages]))
    return {"id": "voice", "title": "Voice", "items": items, "panels": panels}


def agents_tab(res):
    ag = res.get("agents") or []
    models = [m for m in res.get("ai_models") or [] if (m.get("feature") or "").startswith(("agent:", "document_ai"))]
    runs = sum(a["runs"] for a in ag)
    errs = sum(a["errors"] for a in ag)
    doc = [m for m in models if m.get("feature") == "document_ai"]
    doc_n = sum(m["n"] for m in doc)
    doc_f = sum(m["failed"] for m in doc)
    fl = D.first(res, "flyers")
    items = [
        item("Agent runs (7 d)", runs if ag else None, "", "ok", note="From agent_logs"),
        item("Failed runs", pct(errs, runs), "%", grade(pct(errs, runs), 1, 5), "≤ 1%", ci_note(errs, runs)),
        item("Document AI calls (7 d)", doc_n or None, "", "ok", note="Deal photos and flyers read by Claude"),
        item("Document AI failures", pct(doc_f, doc_n), "%", grade(pct(doc_f, doc_n), 2, 5), "≤ 2%", ci_note(doc_f, doc_n)),
        item("Flyers uploaded (7 d)", fl.get("n"), "", "ok"),
        test_item(res, "Flyer prices read right", "doc_eval", lambda t, x: x.get("price_exact_pct"),
                  lambda t, x: grade(x.get("price_exact_pct"), 99, 97, True), "≥ 99%",
                  lambda t, x: f'{x.get("fields")} labeled prices in {len(x.get("images") or {})} images; {x.get("found_pct")}% of items found, '
                               f'{x.get("extra_items")} extra items. Misses: {"; ".join((x.get("misses") or [])[:3]) or "none"}', "%"),
    ]
    panels = [table("Every agent", "From agent_logs, 7 days.",
                    ["Agent", "Runs", "Errors", "p95", "Outputs", "Accepted", "Last run", "Last error"],
                    [[a["agent_name"], a["runs"], a["errors"], f'{r((a["p95"] or 0) / 1000, 1)} s', a["outputs"] or 0,
                      a["accepted"] if a["accepted"] is not None else "–", fmt_ago(ago_min(a["last_run"])), (a["last_error"] or "")[:80]]
                     for a in ag])]
    if models:
        panels.append(table("AI inside agents and document reading", "", ["Feature", "Model", "Calls", "Failed", "p95", "Cost"],
                            [[m["feature"], m["model"], m["n"], m["failed"], f'{r(m["p95"], 0)} ms', f'${float(m["cost"] or 0):.2f}'] for m in models]))
    return {"id": "agents", "title": "Agents & document AI", "items": items, "panels": panels}


def mobile_tab(res, stores):
    rel = [x for x in res.get("releases") or [] if x["source"] in ("ios", "android")]
    by = {}
    for x in rel:
        b = by.setdefault(x["source"], {"s": 0, "c": 0, "cold": [], "f": 0, "native": 0})
        b["s"] += x["sessions"] or 0
        b["c"] += (x["crashed"] or 0) + (x.get("native_crashes") or 0)
        b["native"] += x.get("native_crashes") or 0
        b["f"] += x.get("freezes") or 0
        if x["cold_p75"] is not None:
            b["cold"].append(x["cold_p75"])
    fetch = [f for f in res.get("fetch_by_backend") or [] if f["source"] in ("ios", "android")]
    fn, ff = sum(f["n"] for f in fetch), sum(f["fail"] for f in fetch)
    err24 = {e["source"]: e["n"] for e in res.get("errors_24h") or []}
    apple, google = stores.get("apple") or {}, stores.get("google") or {}
    g_crash = (google.get("crash") or [])[-1:] or [{}]
    g_anr = (google.get("anr") or [])[-1:] or [{}]
    crash_rate = g_crash[0].get("userPerceivedCrashRate")
    anr_rate = g_anr[0].get("userPerceivedAnrRate")
    a_an = apple.get("analytics") or {}
    items = []
    for plat, name in (("ios", "iOS"), ("android", "Android")):
        b = by.get(plat)
        cf = pct(max(0, b["s"] - b["c"]), b["s"], 2) if b else None
        items.append(item(f"{name} crash-free sessions (tracker)", cf, "%", grade(cf, 99.5, 98, True), "≥ 99.5%",
                          "JavaScript crashes plus native crashes from " + ("MetricKit" if plat == "ios" else "Android exit records") + ". "
                          + (f'{b["native"]} native. ' if b else "") + (ci_note(max(0, b["s"] - b["c"]), b["s"]) if b else "")))
        items.append(item(f"{name} {'hangs' if plat == 'ios' else 'freezes (ANR)'} (tracker)", pct(b["f"], b["s"], 2) if b else None, "%",
                          grade(pct(b["f"], b["s"], 2) if b else None, 0.47, 1), "≤ 0.47%",
                          "Per session, from " + ("MetricKit hang reports" if plat == "ios" else "Android exit records (Android 11+)")))
    items += [
        item("iOS crash-free sessions (Apple)", a_an.get("crash_free_sessions"), "%", grade(a_an.get("crash_free_sessions"), 99.5, 98, True),
             "≥ 99.5%", "Native and JavaScript crashes, from App Store Connect. " + (a_an.get("status") or
                                                                               ("Add the App Store Connect key" if not apple.get("configured") else "")), cadence="daily"),
        item("Android user-perceived crash rate", r(crash_rate * 100, 2) if crash_rate is not None else None, "%",
             grade(crash_rate * 100 if crash_rate is not None else None, 1.09, 1.5), "≤ 1.09%",
             "Google Play limit. " + ("" if google.get("configured") else "Add the Google Play key"), cadence="daily"),
        item("Android freeze rate (ANR)", r(anr_rate * 100, 2) if anr_rate is not None else None, "%",
             grade(anr_rate * 100 if anr_rate is not None else None, 0.47, 0.7), "≤ 0.47%", "Google Play limit", cadence="daily"),
        item("Cold start p75", r(max(sum(b["cold"]) / len(b["cold"]) for b in by.values() if b["cold"]), 0)
             if any(b["cold"] for b in by.values()) else None, "ms",
             grade(max(sum(b["cold"]) / len(b["cold"]) for b in by.values() if b["cold"]) if any(b["cold"] for b in by.values()) else None, 2000, 4000),
             "≤ 2 s", ", ".join(f'{k} {round(sum(b["cold"]) / len(b["cold"]))} ms' for k, b in by.items() if b["cold"])),
        item("App network success", pct(fn - ff, fn, 2), "%", grade(pct(fn - ff, fn, 2), 99, 97, True), "≥ 99%",
             "Every call from phones to all three backends. " + ci_note(fn - ff, fn), live="fetch_success_pct"),
        item("App JS errors (24 h)", (err24.get("ios") or 0) + (err24.get("android") or 0) if err24 else None, "",
             "ok" if not err24 else grade((err24.get("ios") or 0) + (err24.get("android") or 0), 10, 50),
             note=f'iOS {err24.get("ios", 0)}, Android {err24.get("android", 0)}', live="js_errors_min"),
        item("Store ratings (recent)", f'iOS {(apple.get("reviews") or {}).get("avg_recent_200") or "–"} / Android {(google.get("reviews") or {}).get("avg_recent") or "–"}'
             if apple.get("configured") or google.get("configured") else None, "",
             "ok" if apple.get("configured") or google.get("configured") else "off", "≥ 4.5", cadence="daily"),
        item("Latest store versions", ", ".join(f'iOS {v["version"]} {v["state"]}' for v in (apple.get("versions") or [])[:1]) +
             (" · " if apple.get("versions") and google.get("production") else "") +
             ", ".join(f'Android {p["versions"]} {p["status"]}' + (f' {round(p["fraction"] * 100)}%' if p.get("fraction") else "")
                       for p in (google.get("production") or [])[:1]) or None, "", "ok", cadence="daily"),
    ]
    panels = [table("Release health", "Per app version, from the in-app tracker. 7 days.",
                    ["Platform", "Version", "Sessions", "Crash-free", "Native crashes", "Freezes", "Cold start p75"],
                    [[x["source"], x["ver"], x["sessions"],
                      f'{pct(max(0, (x["sessions"] or 0) - (x["crashed"] or 0) - (x.get("native_crashes") or 0)), x["sessions"], 2)}%',
                      x.get("native_crashes") or 0, x.get("freezes") or 0,
                      f'{r(x["cold_p75"], 0)} ms' if x["cold_p75"] is not None else "–"] for x in rel])]
    errs = [e for e in res.get("errors") or [] if e["source"] in ("ios", "android")]
    top = [[e["source"], (e["msg"] or "")[:90], e["sessions"], e["ver"] or "",
            "freeze" if (e["msg"] or "").startswith(("hang:", "anr:")) else ("crash" if e["fatal"] else "error")] for e in errs]
    top += [["android (Play)", (i.get("cause") or "")[:90], i.get("users") or "", i.get("first_version") or "", (i.get("type") or "").lower()]
            for i in google.get("top_issues") or []]
    panels.append(table("Top crashes and errors", "Grouped by message, 7 days.", ["Platform", "Cause", "Sessions or users", "Version", "Type"], top))
    scr = [v for v in res.get("views") or [] if v["source"] in ("ios", "android") and v["load_p75"] is not None]
    if scr:
        panels.append(bars("Screen load p75", "Time until the screen shows content.",
                           [[f'{v["p"]} ({v["source"]})', round(v["load_p75"])] for v in scr[:12]], "ms"))
    return {"id": "mobile", "title": "Mobile app", "items": items, "panels": panels}


def web_tab(res, probe_rows):
    v = {x["name"]: x for x in res.get("vitals") or []}
    home = next((p for p in probe_rows if p["name"] == "website"), None)
    views = [x for x in res.get("views") or [] if x["source"] == "web"]
    err24 = {e["source"]: e["n"] for e in res.get("errors_24h") or []}

    def vital(label, key, good, warn, target, unit="ms", nd=0):
        x = v.get(key)
        val = r(x["p75"], nd) if x else None
        return item(label, val, unit, grade(val, good, warn), target, f'Real visitors, p75, n = {x["n"]}' if x else "From the website tracker")

    items = [
        item("Home page response", home["ms"] if home else None, "ms", grade(home["ms"], 800, 2000) if home and home["ok"] else ("bad" if home else "off"),
             "≤ 800 ms", f'HTTP {home["status"]}, checked just now' if home else ""),
        item("Page views (7 d)", sum(x["n"] for x in views) if views else None, "", "ok", live="views_min"),
        vital("LCP p75", "LCP", 2500, 4000, "≤ 2.5 s"), vital("INP p75", "INP", 200, 500, "≤ 200 ms"),
        vital("CLS p75", "CLS", 0.1, 0.25, "≤ 0.1", "", 3), vital("TTFB p75", "TTFB", 800, 1800, "≤ 800 ms"),
        item("Browser JS errors (24 h)", err24.get("web", 0) if err24 or views else None, "", grade(err24.get("web", 0), 10, 50)),
        test_item(res, "PageSpeed score (mobile)", "lighthouse", lambda t, x: x.get("performance"),
                  lambda t, x: grade(x.get("performance"), 90, 50, True), "≥ 90", unit="/100"),
        test_item(res, "Accessibility issues", "lighthouse", lambda t, x: x.get("a11y_issues"),
                  lambda t, x: grade(x.get("a11y_issues"), 0, 5), "0 serious"),
    ]
    panels = []
    if res.get("vitals_by_page"):
        panels.append(table("By page", "Real visitors, p75, 7 days.", ["Page", "Samples", "LCP", "INP", "CLS"],
                            [[x["path"], x["n"], f'{r(x["lcp"], 0)} ms' if x["lcp"] else "–", f'{r(x["inp"], 0)} ms' if x["inp"] else "–",
                              r(x["cls"], 3) if x["cls"] is not None else "–"] for x in res["vitals_by_page"]]))
    return {"id": "web", "title": "Website", "items": items, "panels": panels}


def api_tab(res, probe_rows, sec):
    a = D.first(res, "api_24h")
    n = a.get("n") or 0
    pr = {p["name"]: p for p in res.get("probes") or []}
    pn = sum(p["n"] for p in pr.values())
    pok = sum(p["ok"] for p in pr.values())
    fa = D.first(res, "fetch_availability_7d")
    real_avail = pct((fa.get("n") or 0) - (fa.get("fail") or 0), fa.get("n"), 3)
    synth = pct(pok, pn, 3)
    hist = [h["summary"].get("availability") for h in res.get("history") or [] if (h.get("summary") or {}).get("availability") is not None]
    slo = r(sum(hist) / len(hist), 3) if hist else (real_avail or synth)
    budget = r(max(0.0, 100 * (1 - max(0.0, 100 - slo) / 0.1)), 0) if slo is not None else None
    health = next((p for p in probe_rows if p["name"] == "api_health"), None)
    db = D.first(res, "db_conn")
    lat = D.first(res, "db_latency")
    mig = D.first(res, "migrations")
    items = [
        item("/health response", health["ms"] if health else None, "ms",
             grade(health["ms"], 1000, 3000) if health and health["ok"] else ("bad" if health else "off"), "≤ 1 s",
             "Checked just now. Slow first calls usually mean a cold start"),
        item("Availability, real users (7 d)", real_avail, "%", grade(real_avail, 99.9, 99, True), "≥ 99.9%",
             "Calls from phones and browsers that got an answer. " + ci_note((fa.get("n") or 0) - (fa.get("fail") or 0), fa.get("n") or 0),
             live="fetch_success_pct"),
        item("Availability, synthetic probes (7 d)", synth, "%", grade(synth, 99.9, 99, True), "≥ 99.9%",
             f"{pok:,}/{pn:,} probes. Probes run while the dashboard is open, hourly from GitHub, and daily", live="availability_pct"),
        item("Error budget left (30 d)", budget, "%", grade(budget, 50, 10, True), "≥ 50%", "Against a 99.9% target", cadence="daily"),
        item("API calls (24 h)", n or None, "", "ok", note=f'Peak {D.first(res, "peak_rps").get("peak")} per second', live="api_rps"),
        item("API p95", r(a.get("p95"), 0), "ms", grade(a.get("p95"), 500, 1000), "≤ 500 ms", f'p50 {r(a.get("p50"), 0)} ms', live="api_p95"),
        item("API p99", r(a.get("p99"), 0), "ms", grade(a.get("p99"), 1000, 2500), "≤ 1 s"),
        item("5xx rate", pct(a.get("e5") or 0, n, 2), "%", grade(pct(a.get("e5") or 0, n, 2), 0.1, 1), "≤ 0.1%",
             ci_note(a.get("e5") or 0, n), live="api_err_pct"),
        item("Timeouts (over 30 s)", a.get("timeouts"), "", grade(a.get("timeouts"), 0, 5), "0"),
        item("Rate limiting", ("enforced" if sec.get("rate_limit_enforced") else "not enforced") if "rate_limit_enforced" in sec else None, "",
             "ok" if sec.get("rate_limit_enforced") else "warn", "enforced",
             "A 200-per-minute limit is configured in main.py, but no middleware or route decorator applies it"),
        item("Average DB query", r(lat.get("avg_ms"), 1), "ms", grade(lat.get("avg_ms"), 50, 200), "≤ 50 ms", "pg_stat_statements"),
        item("DB connections", f'{db.get("used")} / {db.get("max")}' if db else None, "",
             grade(pct(db.get("used"), db.get("max")) if db else None, 70, 90), "≤ 70%",
             f'Cache hit {db.get("cache_hit")}%, database {round((db.get("bytes") or 0) / 1e6)} MB' if db else ""),
        item("Database migration", mig.get("version_num"), "", "ok" if mig else "off", note="Alembic head in production"),
        test_item(res, "Backups", "backups", lambda t, x: f'{x.get("age_h")} h old', lambda t, x: grade(x.get("age_h"), 26, 50), "≤ 26 h"),
        test_item(res, "Load test (10 req/s, 60 s)", "load", lambda t, x: f'p95 {x.get("p95_ms")} ms',
                  lambda t, x: "ok" if x.get("error_rate", 1) <= 0.01 and x.get("p95_ms", 9e9) <= 1500 else "warn", "p95 ≤ 1.5 s, errors ≤ 1%"),
    ]
    panels = [
        table("Every endpoint", "api.livekaart.com, sorted by traffic, 24 hours.", ["Endpoint", "Calls", "p50", "p95", "p99", "5xx"],
              [[x["path"], x["n"], f'{r(x["p50"], 0)} ms', f'{r(x["p95"], 0)} ms', f'{r(x["p99"], 0)} ms', f'{pct(x["e5"], x["n"], 2)}%']
               for x in res.get("endpoints") or []], id="endpoints"),
        table("Calls from apps and browsers, by backend", "Measured on the device, so it includes the network. 24 hours.",
              ["Backend", "From", "Calls", "Failed", "p50", "p95"],
              [[{"fastapi": "api.livekaart.com (FastAPI)", "next": "livekaart.com/api (Next.js)", "supabase": "Supabase"}.get(x["backend"], x["backend"]),
                x["source"], x["n"], x["fail"], f'{r(x["p50"], 0)} ms', f'{r(x["p95"], 0)} ms'] for x in res.get("fetch_by_backend") or []]),
        table("Website API and Supabase routes", "Top routes called from apps and browsers, 24 hours.", ["Backend", "Route", "Calls", "Failed", "p95"],
              [[x["backend"], x["path"], x["n"], x["fail"], f'{r(x["p95"], 0)} ms'] for x in res.get("fetch_paths") or []]),
        table("Outside services", "Checked just now.", ["Check", "Status", "Time"],
              [[p["name"], p["status"] or p.get("error") or "no answer", f'{p["ms"]} ms'] for p in probe_rows]),
    ]
    if res.get("db_slow"):
        panels.append(table("Slowest queries", "pg_stat_statements, by mean time.", ["Query", "Calls", "Mean", "Total"],
                            [[x["q"], x["calls"], f'{x["mean_ms"]} ms', f'{x["total_s"]} s'] for x in res["db_slow"]]))
    if res.get("error_logs"):
        panels.append(table("Server errors logged", "error_logs, 7 days.", ["Source", "Count", "Last"],
                            [[x["source"], x["n"], fmt_ago(ago_min(x["last"]))] for x in res["error_logs"]]))
    return {"id": "api", "title": "API & infrastructure", "items": items, "panels": panels}


def stores_tab(res):
    s = D.first(res, "stores")
    d = D.first(res, "deals")
    st = D.first(res, "stale_stores")
    ins = res.get("store_insights") or []
    views = {x["id"]: x["views"] for x in res.get("store_views") or [] if x.get("id")}
    dirs = {x["id"]: x["n"] for x in res.get("store_actions") or [] if x.get("id")}
    active_owners = sum(1 for x in ins if x.get("last_post") is not None and ago_min(x["last_post"]) is not None
                        and ago_min(x["last_post"]) < 10080)
    items = [
        item("Stores live", s.get("live"), f'of {s.get("total")}' if s else "", "ok", note=f'{s.get("pending")} waiting for approval' if s else ""),
        item("Stores that posted this week", active_owners if ins else None, f'of {s.get("live")}' if s else "",
             grade(pct(active_owners, s.get("live")) if s else None, 80, 50, True), "≥ 80%"),
        item("Active deals", d.get("active"), "", "ok", note=", ".join(f'{x["source"]} {x["n"]}' for x in res.get("deals_by_source") or []) + " posted in 7 d"),
        item("Deals posted 24 h / 7 d", f'{d.get("d1")} / {d.get("d7")}' if d else None, "", "ok"),
        item("Stale stores", st.get("n"), "", grade(st.get("n"), 5, 15), "≤ 5", "No new deal in 7 days"),
        item("Active deals missing a photo", pct(d.get("active_no_photo"), d.get("active")), "%", grade(pct(d.get("active_no_photo"), d.get("active")), 10, 25), "≤ 10%"),
        item("Active deals missing a price", d.get("active_no_price"), "", grade(d.get("active_no_price"), 0, 10), "0"),
        item("Stores missing location", s.get("no_location"), "", grade(s.get("no_location"), 0, 3), "0", "Hidden from distance sorting"),
        item("Deals pointing at a deleted store", d.get("orphans"), "", grade(d.get("orphans"), 0, 0), "0", "Data integrity"),
        test_item(res, "Store-to-store isolation", "tenant", lambda t, x: x.get("leaks"),
                  lambda t, x: "ok" if x.get("leaks") == 0 else "bad", "0",
                  lambda t, x: "Owner A tries to edit owner B's deal; expect refusal", "leaks"),
    ]
    panels = [table("Store insights", "Per store, like a Facebook Page's insights. 7 days.",
                    ["Store", "City", "Deals live", "Page views", "Saves", "Directions", "Last post"],
                    [[x["name"], x["city"] or "", x["live"], views.get(x["id"], 0), x["saves"], dirs.get(x["id"], 0),
                      fmt_ago(ago_min(x["last_post"]))] for x in ins])]
    return {"id": "stores", "title": "Stores & deals", "items": items, "panels": panels}


def security_tab(res, sec):
    ar = {k: v for k, v in (sec.get("anon_routes") or {}).items() if v}   # 0 = could not reach, not a result
    rejected = sum(1 for v in ar.values() if v in (401, 403, 404, 405, 307, 308))
    tables = sec.get("anon_tables")
    wh, ah = sec.get("web_headers") or {}, sec.get("api_headers") or {}
    tls = sec.get("tls_days") or {}
    trusts = sec.get("chat_trusts_body_user_id")
    v = test(res, "vulns")
    scans = test(res, "scans")
    items = [
        item("Chat actions check who is asking", None if trusts is None else ("no" if trusts else "yes"), "",
             "off" if trusts is None else ("bad" if trusts else "ok"), "yes",
             "/chat/speak adds list items and saves deals for the user_id sent in the request, with no login check. Read from the running code"
             if trusts else "Read from the running code"),
        item("Private tables readable with the public key", len(tables["exposed"]) if tables else None,
             f'of {tables["checked"]}' if tables else "", "off" if not tables else ("ok" if not tables["exposed"] else "bad"), "0",
             ("Exposed: " + ", ".join(tables["exposed"])) if tables and tables["exposed"] else "Needs SUPABASE_ANON_KEY on the API"),
        item("Admin and account routes refuse anonymous calls", pct(rejected, len(ar)) if ar else None, "%",
             grade(pct(rejected, len(ar)) if ar else None, 100, 99.9, True), "100%", ", ".join(f"{k} → {v}" for k, v in ar.items())),
        item("Security headers, website", sum(wh.values()) if wh else None, f"of {len(wh)}", grade(sum(wh.values()) if wh else None, 5, 3, True),
             "5 of 5", ("Missing: " + ", ".join(k for k, x in wh.items() if not x)) if wh and not all(wh.values()) else ""),
        item("Security headers, API", sum(ah.values()) if ah else None, f"of {len(ah)}", grade(sum(ah.values()) if ah else None, 5, 3, True),
             "5 of 5", ("Missing: " + ", ".join(k for k, x in ah.items() if not x)) if ah and not all(ah.values()) else ""),
        item("Website API answers any origin (CORS)", None if "cors_any_origin" not in sec else ("yes" if sec["cors_any_origin"] else "no"), "",
             "off" if "cors_any_origin" not in sec else ("warn" if sec["cors_any_origin"] else "ok"), "no"),
        item("TLS certificate days left", min((x for x in tls.values() if x is not None), default=None), "days",
             grade(min((x for x in tls.values() if x is not None), default=None), 21, 7, True), "≥ 21",
             ", ".join(f"{k} {x}" for k, x in tls.items())),
        item("Critical / high vulnerabilities", f'{(v["data"] or {}).get("critical")} / {(v["data"] or {}).get("high")}' if v else None, "",
             "off" if not v else ("bad" if (v["data"] or {}).get("critical") else "warn" if (v["data"] or {}).get("high") else "ok"), "0 / 0",
             (f'{(v["data"] or {}).get("packages")} packages checked against OSV. ' + ", ".join((v["data"] or {}).get("examples", [])[:4])) if v else TESTS_HOW,
             cadence="daily"),
        item("Store deletion requests over 30 days old", None, "", "off", "0", "Add deletion_requested_at check"),
        item("Admin login: personal account + two-factor", None if sec.get("admin_password_login") is None else ("no" if sec["admin_password_login"] else "yes"), "",
             "off" if sec.get("admin_password_login") is None else ("bad" if sec["admin_password_login"] else "ok"), "yes",
             "The shared-password admin login still answers (POST /api/admin/auth)" if sec.get("admin_password_login")
             else "Admin pages need a Supabase admin login (2FA when enrolled); the shared password is gone"),
        item("Leaked old service-role key still works", None if sec.get("legacy_keys_enabled") is None else ("yes" if sec["legacy_keys_enabled"] else "no"), "",
             "off" if sec.get("legacy_keys_enabled") is None else ("bad" if sec["legacy_keys_enabled"] else "ok"), "no",
             ("Legacy JWT keys are still on. Website, API and app now use the publishable key: once the app update has reached "
              "users, turn legacy keys off in Supabase > Settings > API Keys") if sec.get("legacy_keys_enabled")
             else ("Needs the legacy SUPABASE_ANON_KEY on the API to test" if sec.get("legacy_keys_enabled") is None else "Legacy keys are off")),
        item("Security scans on every change", ((scans or {}).get("data") or {}).get("summary") if scans else None, "",
             "off" if not scans else ("ok" if ((scans.get("data") or {}).get("all_on")) else "warn"), "on",
             ((scans.get("data") or {}).get("note") or "") if scans else TESTS_HOW, cadence="daily"),
        item("Open Dependabot alerts (critical / high)",
             None if not scans or (scans.get("data") or {}).get("dependabot_critical") is None
             else f'{scans["data"]["dependabot_critical"]} / {scans["data"]["dependabot_high"]}', "",
             "off" if not scans or (scans.get("data") or {}).get("dependabot_critical") is None
             else ("bad" if scans["data"]["dependabot_critical"] else "warn" if scans["data"]["dependabot_high"] else "ok"), "0 / 0",
             ((scans.get("data") or {}).get("dependabot_note") or "") if scans else TESTS_HOW, cadence="daily"),
    ]
    panels = [table("Open items, re-checked 12 Oct 2026", "Code review + owner actions. Rows above turn green on their own once fixed.",
                    ["Item", "Who / where"],
                    [["Turn off legacy JWT keys once the app update (publishable key) has reached users; this kills the leaked service-role key",
                      "Owner: Supabase > Settings > API Keys, then delete SUPABASE_SERVICE_KEY + SUPABASE_ANON_KEY on the API project"],
                     ["Enroll an authenticator app on every admin account (two-factor is enforced once enrolled)", "Each admin: /admin/ops sign-in"],
                     ["Turn on Dependabot alerts", "Owner: GitHub > Settings > Code security"]])]
    return {"id": "security", "title": "Security & privacy", "items": items, "panels": panels}


def releases_tab(res):
    items = [
        test_item(res, "CI pass rate (30 d)", "ci", lambda t, x: x.get("pass_rate"), lambda t, x: grade(x.get("pass_rate"), 95, 80, True),
                  "≥ 95%", lambda t, x: f'{x.get("runs")} runs', "%"),
        test_item(res, "Deploys (30 d)", "deploys", lambda t, x: x.get("total"), lambda t, x: grade(x.get("failure_rate"), 5, 15), "",
                  lambda t, x: f'failure rate {x.get("failure_rate")}%, ' + ", ".join(f"{k} {v}" for k, v in (x.get("by_project") or {}).items())),
        test_item(res, "App builds (30 d)", "eas", lambda t, x: f'{x.get("builds")} builds, {x.get("failed")} failed',
                  lambda t, x: "ok" if not x.get("failed") else "warn", "0 failed",
                  lambda t, x: "Latest: " + ", ".join(f'{p} {v.get("version")} ({v.get("build")}) {v.get("when")}' for p, v in (x.get("latest") or {}).items())
                  + f'. {x.get("recent_updates")} over-the-air updates on the production branch.'),
        test_item(res, "E2E journeys", "e2e", lambda t, x: f'{t["passed"]}/{t["total"]}', lambda t, x: "ok" if not t["failed"] else "bad", "all pass",
                  lambda t, x: ("Failed: " + ", ".join(x.get("failed", []))) if t["failed"] else ""),
        test_item(res, "API contract checks", "contract", lambda t, x: f'{t["passed"]}/{t["total"]}', lambda t, x: "ok" if not t["failed"] else "bad",
                  "all pass", lambda t, x: "Endpoints the app calls still exist with the same methods"),
        test_item(res, "Fault injection", "fault", lambda t, x: f'{t["passed"]}/{t["total"]}', lambda t, x: "ok" if not t["failed"] else "warn", "all pass"),
        test_item(res, "Stress test knee", "stress", lambda t, x: f'{x.get("knee_rps")} req/s', lambda t, x: "ok", ""),
        test_item(res, "Spike recovery", "spike", lambda t, x: f'{x.get("recovery_s")} s', lambda t, x: grade(x.get("recovery_s"), 10, 30), "≤ 10 s"),
        test_item(res, "Soak drift (5 min)", "soak", lambda t, x: x.get("drift_pct"), lambda t, x: grade(x.get("drift_pct"), 10, 25), "≤ 10%", unit="%"),
        test_item(res, "Unit tests", "unit", lambda t, x: f'{t["passed"]}/{t["total"]}', lambda t, x: "ok" if not t["failed"] else "bad", "all pass"),
    ]
    tests = res.get("tests") or []
    panels = [table("Latest test runs", "One row per suite.", ["Suite", "Passed", "Failed", "When"],
                    [[t["suite"], t["passed"], t["failed"], fmt_ago(ago_min(t["created_at"]))] for t in tests])]
    return {"id": "releases", "title": "Releases & tests", "items": items, "panels": panels}


# ─── overview ─────────────────────────────────────────────────────────────

def worst(items):
    order = {"bad": 0, "warn": 1, "ok": 2, "off": 3}
    measured = [i for i in items if i["status"] != "off"]
    return min((i["status"] for i in measured), key=lambda s: order[s]) if measured else "off"


def probe_fact(p, name):
    if not p:
        return None
    if not p["ok"]:
        return f'{name} not answering just now ({p["status"] or p.get("error") or "no reply"})'
    return f'{name} {p["ms"]} ms just now'


def build_overview(res, tabs, probe_rows, stores):
    by = {t["id"]: t for t in tabs}
    get = lambda tab, label: next((i for i in by[tab]["items"] if i["label"] == label), None)  # noqa: E731
    web = next((p for p in probe_rows if p["name"] == "website"), None)
    api = next((p for p in probe_rows if p["name"] == "api_health"), None)

    def surf(name, where, tab, facts, status=None):
        return {"name": name, "where": where, "tab": tab, "status": status or worst(by[tab]["items"]), "facts": facts}

    def fact(tab, label):
        i = get(tab, label)
        if not i or i["value"] is None:
            return None
        return f'{label}: {i["value"]}{"" if not i["unit"] or i["unit"] == "%" else " "}{i["unit"]}'

    surfaces = [
        surf("Website", "livekaart.com", "web", [probe_fact(web, "Home page"), fact("web", "LCP p75")]),
        surf("API", "api.livekaart.com", "api", [probe_fact(api, "/health"), fact("api", "API p95")]),
        surf("iOS app", "App Store", "mobile", [fact("mobile", "iOS crash-free sessions (tracker)"), fact("mobile", "iOS crash-free sessions (Apple)")],
             status=worst([i for i in by["mobile"]["items"] if "iOS" in i["label"] or "Cold" in i["label"]])),
        surf("Android app", "Google Play", "mobile", [fact("mobile", "Android freeze rate (ANR)"), fact("mobile", "Android crash-free sessions (tracker)")],
             status=worst([i for i in by["mobile"]["items"] if "Android" in i["label"] or "Cold" in i["label"]])),
        surf("AI search & assistant", "/search, /chat", "ai", [fact("ai", "Answer success"), fact("ai", "Invented prices")]),
        surf("Voice", "app, web, Whisper", "voice", [fact("voice", "End of speech to first audio p50"), fact("voice", "Voice sessions (7 d)")]),
        surf("Agents", "agent_logs", "agents", [fact("agents", "Agent runs (7 d)"), fact("agents", "Failed runs")]),
        surf("Stores", "owner portal + app", "stores", [fact("stores", "Stores live"), fact("stores", "Stale stores")]),
    ]
    for s in surfaces:
        s["facts"] = [f for f in s["facts"] if f]
    attention = []
    for t in tabs:
        for i in t["items"]:
            if i["status"] in ("bad", "warn"):
                attention.append({"status": i["status"], "label": i["label"], "value": i["value"], "unit": i["unit"],
                                  "note": i["note"], "tab": t["id"], "tab_title": t["title"]})
    attention.sort(key=lambda x: 0 if x["status"] == "bad" else 1)
    f = D.first(res, "funnel")
    funnel = [["Opened app or site", f.get("opened")], ["Searched or asked the assistant", f.get("searched")],
              ["Viewed a deal or store", f.get("viewed")], ["Saved, listed or added to cart", f.get("saved")],
              ["Tapped directions or called the store", f.get("went")]] if f else []
    backends = [
        {"name": "api.livekaart.com", "built": "FastAPI (Python), REST", "routes": 46, "live": "api_rps",
         "handles": "deals, favorites, stores nearby, search suggest, chat, voice, agents",
         "app": "deals, favorites, stores, chat, users", "web": "chat, stores nearby, users, apply"},
        {"name": "livekaart.com/api", "built": "Next.js API routes, REST", "routes": 58, "live": "rps_next",
         "handles": "owner portal, products, compare list, text to speech, admin, crons",
         "app": "owner products, price scan, compare list, search suggest", "web": "44 routes"},
        {"name": "Supabase", "built": "Login + database REST", "routes": None, "live": "rps_supabase",
         "handles": "login, grocery lists, savings, deals and flyers reads",
         "app": "login, lists, savings, deals", "web": "login, cart, lists, savings"},
    ]
    return {"surfaces": surfaces, "attention": attention[:30], "funnel": funnel, "backends": backends,
            "stores_updated": stores.get("updated")}


# ─── checklist ────────────────────────────────────────────────────────────

CHECKLIST = [
    (1, "Critical user journeys", "Search, compare, save, signup, owner posts, delete account", ("releases", "E2E journeys")),
    (2, "Page performance", "LCP p75 ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1", ("web", "LCP p75")),
    (3, "Frontend reliability", "JS errors, failed renders", ("web", "Browser JS errors (24 h)")),
    (4, "Mobile stability", "Crash-free ≥ 99.5%, ANR ≤ 0.47%", ("mobile", "Android freeze rate (ANR)")),
    (5, "API correctness", "Contract pass rate", ("releases", "API contract checks")),
    (6, "Authentication", "Unauthorized route access", ("security", "Admin and account routes refuse anonymous calls")),
    (7, "Authorization", "0 bypasses", ("security", "Chat actions check who is asking")),
    (8, "API latency", "p50, p95, p99", ("api", "API p95")),
    (9, "API throughput", "Requests per second", ("api", "API calls (24 h)")),
    (10, "Concurrency", "Parallel requests", ("api", "Load test (10 req/s, 60 s)")),
    (11, "API reliability", "5xx and timeout rate", ("api", "5xx rate")),
    (12, "Rate limiting", "Abuse and cost protection", ("api", "Rate limiting")),
    (13, "Retries", "Transient failures recover", ("releases", "Fault injection")),
    (14, "Idempotency", "Duplicate writes", ("stores", "Deals pointing at a deleted store")),
    (15, "Database latency", "Hot queries", ("api", "Average DB query")),
    (16, "Database indexing", "Slowest queries", ("api", "Average DB query")),
    (17, "Connection pool", "Connections used", ("api", "DB connections")),
    (18, "Transactions", "Partial writes", ("stores", "Deals pointing at a deleted store")),
    (19, "Data integrity", "Constraint violations", ("stores", "Deals pointing at a deleted store")),
    (20, "Database migrations", "Tracked and applied", ("api", "Database migration")),
    (21, "Backups", "Latest backup age", ("api", "Backups")),
    (22, "Disaster recovery", "RPO and RTO", ("api", "Backups")),
    (23, "Data quality", "Missing price, photo, location", ("stores", "Active deals missing a photo")),
    (24, "Load testing", "p95 under load", ("api", "Load test (10 req/s, 60 s)")),
    (25, "Stress testing", "Breaking point", ("releases", "Stress test knee")),
    (26, "Spike testing", "Recovery time", ("releases", "Spike recovery")),
    (27, "Soak testing", "Latency drift", ("releases", "Soak drift (5 min)")),
    (28, "CPU / memory", "Saturation", ("api", "DB connections")),
    (29, "Queues / async", "Stuck background work", ("agents", "Failed runs")),
    (30, "Availability", "Uptime", ("api", "Availability, real users (7 d)")),
    (31, "SLOs", "Availability vs target", ("api", "Availability, synthetic probes (7 d)")),
    (32, "Error budgets", "Budget left", ("api", "Error budget left (30 d)")),
    (33, "Logging", "Errors diagnosable", ("api", "5xx rate")),
    (34, "Distributed tracing", "One trace per request", ("ai", "Assistant answers (7 d)")),
    (35, "Trace coverage", "Critical flows traced", ("ai", "Assistant answers (7 d)")),
    (36, "Alerts", "Failures notify you", ("api", "/health response")),
    (37, "Security", "Critical vulnerabilities", ("security", "Critical / high vulnerabilities")),
    (38, "Tenant isolation", "Store A cannot touch store B", ("stores", "Store-to-store isolation")),
    (39, "Privacy", "Private data not public", ("security", "Private tables readable with the public key")),
    (40, "Accessibility", "WCAG 2.2 AA", ("web", "Accessibility issues")),
    (41, "Unit tests", "Pass rate", ("releases", "Unit tests")),
    (42, "Integration tests", "Pass rate", ("releases", "API contract checks")),
    (43, "Contract tests", "Breaking changes", ("releases", "API contract checks")),
    (44, "E2E tests", "Journey pass rate", ("releases", "E2E journeys")),
    (45, "Fault injection", "Fallback success", ("releases", "Fault injection")),
    (46, "CI/CD", "Pipeline success", ("releases", "CI pass rate (30 d)")),
    (47, "Deployment reliability", "Failed deploys", ("releases", "Deploys (30 d)")),
    (48, "Rollback", "Previous version recoverable", ("releases", "Deploys (30 d)")),
    (49, "Canary / feature flags", "Staged rollout", ("mobile", "Latest store versions")),
    (50, "Business outcome", "Shoppers saving money", ("users", "Savings trips recorded (7 d)")),
]


def build_checklist(tabs):
    by = {(t["id"], i["label"]): i for t in tabs for i in t["items"]}
    out = []
    for n, area, measure, ref in CHECKLIST:
        i = by.get(ref)
        val = None
        if i and i["value"] is not None:
            val = f'{i["value"]}{"" if not i["unit"] or i["unit"] == "%" else " "}{i["unit"]}'
        out.append({"n": n, "area": area, "measure": measure, "status": i["status"] if i else "off",
                    "value": val, "source": f'{ref[0]}: {ref[1]}', "note": (i or {}).get("note", "")})
    return out


# ─── alerts ───────────────────────────────────────────────────────────────

def alert_rules():
    return [
        {"when": "Website, API or Supabase probe fails two checks in a row", "then": "email, checked hourly"},
        {"when": "An assistant answer has a price not in its deals", "then": "email, checked hourly"},
        {"when": "AI spend over $5 in one hour (OPS_SPEND_ALERT_USD)", "then": "email, checked hourly"},
        {"when": "Any item at Block, including Android ANR and crash limits", "then": "email, daily at 12:30 UTC"},
    ]
