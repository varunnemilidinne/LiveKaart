"""
Pure ASGI middleware that records one ops event per API request.

It only observes: the request and response pass through unchanged. For a few
search and AI routes it also keeps a copy of the JSON body (capped) to count
results, and for streaming answers it notes when the first chunk left the
server (time to first word).
"""
import json
import re
import time

from backend.ops import events

SKIP_PREFIXES = ("/ops/",)               # the dashboard's own polling
SEARCH_ROUTES = {"/search/suggest", "/chat", "/chat/speak", "/voice", "/chat/stream"}
CAPTURE_ROUTES = {"/search/suggest", "/chat", "/chat/speak", "/voice"}
MAX_CAPTURE = 512 * 1024
SEARCH_META = {"intent", "action", "heard", "app_error", "fb", "q", "db_ms", "llm_ms", "pf", "df", "kw", "cand", "results",
               "route", "cache", "saved_cost", "cached", "route_reason", "validation",
               "cache_policy", "policy_reason"}
_ID = re.compile(r"/(?:[0-9a-fA-F-]{32,36}|\d+)(?=/|$)")


def platform_from(headers: dict[str, str]) -> str:
    c = headers.get("x-lk-client", "").lower()
    if c.startswith(("ios", "android", "web")):
        return c.split("/")[0]
    ua = headers.get("user-agent", "")
    if "vercel-cron" in ua:
        return "cron"
    if "okhttp" in ua or "Android" in ua and "Mozilla" not in ua:
        return "android"
    if "CFNetwork" in ua or "Darwin" in ua:
        return "ios"
    if "Mozilla" in ua:
        return "web"
    return "other"


def route_of(scope) -> str:
    route = scope.get("route")
    path = getattr(route, "path_format", None) or getattr(route, "path", None)
    if path:
        return path
    return _ID.sub("/{id}", scope.get("path", ""))[:200]


def results_of(route: str, body: bytes) -> dict:
    """Result counts from a captured JSON body. Never raises."""
    try:
        data = json.loads(body)
    except Exception:
        return {}
    if not isinstance(data, dict):
        return {}
    out: dict = {}
    if "error" in data and route in ("/chat", "/chat/speak"):
        out["app_error"] = str(data.get("error"))[:200]
    if route == "/search/suggest":
        out["results"] = len(data.get("products") or []) + len(data.get("deals") or [])
        rag = data.get("_rag") if isinstance(data.get("_rag"), dict) else {}
        for k in ("products_ms", "deals_ms"):
            if isinstance(rag.get(k), (int, float)):
                out["st_" + k[:-3]] = rag[k]
        out["pf"] = len(data.get("products") or [])
        out["df"] = len(data.get("deals") or [])
    elif route == "/chat":
        ans = data.get("answer")
        n = data.get("deals_used")
        if n is None and isinstance(ans, dict):
            n = len(ans.get("deals") or [])
        out["results"] = n
        out["intent"] = data.get("intent")
        rag = data.get("_rag") if isinstance(data.get("_rag"), dict) else {}
        # Where the answer's time went: database retrieval vs the model, and
        # whether it was built from catalog products or posted deals.
        for k_out, k_in in (("db_ms", "db_ms"), ("llm_ms", "llm_ms"), ("pf", "products_fetched"), ("df", "deals_fetched")):
            if isinstance(rag.get(k_in), (int, float)):
                out[k_out] = rag[k_in]
        # Stage timings (st_*), candidate funnel (fn_*) and how many products the
        # model was given, for the search command center.
        for k, v in (rag.get("stages") or {}).items():
            if isinstance(v, (int, float)):
                out["st_" + str(k)[:-3] if str(k).endswith("_ms") else "st_" + str(k)] = v
        for k, v in (rag.get("funnel") or {}).items():
            if isinstance(v, (int, float)):
                out["fn_" + str(k)[:20]] = v
        if isinstance(rag.get("keywords"), list):
            out["kw"] = [str(x)[:30] for x in rag["keywords"][:20]]
        if isinstance(rag.get("candidates"), list):
            out["cand"] = len(rag["candidates"])
        # AI gateway: which route answered (lookup, cache, llm) and what a cache hit saved.
        for k in ("route", "cache"):
            if isinstance(rag.get(k), str):
                out[k] = rag[k][:12]
        for k in ("route_reason", "validation", "cache_policy", "policy_reason"):
            if isinstance(rag.get(k), str):
                out[k] = rag[k][:60]
        if isinstance(rag.get("saved_cost"), (int, float)):
            out["saved_cost"] = rag["saved_cost"]
        if rag.get("cached") is True:
            out["cached"] = True
    elif route in ("/chat/speak", "/voice"):
        out["results"] = len(data.get("deals") or [])
        act = data.get("action") or {}
        if isinstance(act, dict) and act.get("executed"):
            out["action"] = act.get("action")
        if route == "/voice":
            out["heard"] = bool((data.get("transcript") or "").strip())
    return out


def query_text(path: str, scope, req_body: bytes, resp_body: bytes) -> str | None:
    """The shopper's words, for top, zero-result and reformulated searches.
    No user id is stored with it (only the random per-launch session id)."""
    try:
        if path == "/search/suggest":
            from urllib.parse import parse_qs
            return (parse_qs(scope.get("query_string", b"").decode("latin-1")).get("q") or [""])[0][:120] or None
        if path == "/voice":
            return (json.loads(resp_body).get("transcript") or "")[:120] or None
        if req_body:
            return (json.loads(req_body).get("message") or "")[:120] or None
    except Exception:
        return None
    return None


class OpsMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http" or scope.get("path", "").startswith(SKIP_PREFIXES) \
                or scope.get("method") == "OPTIONS":
            return await self.app(scope, receive, send)

        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        if "LiveKaart-Ops" in headers.get("user-agent", ""):
            # Our own probes and daily tests: not counted as traffic, but model
            # calls they cause are still labeled with their route (the spend is real).
            t_r = events.current_route.set(scope.get("path"))
            t_s = events.current_source.set("test")
            try:
                return await self.app(scope, receive, send)
            finally:
                await events.drain()
                events.current_route.reset(t_r)
                events.current_source.reset(t_s)
        plat = platform_from(headers)
        trace = headers.get("x-lk-trace", "")[:32] or events.new_trace()
        t_route = events.current_route.set(scope.get("path"))
        t_trace = events.current_trace.set(trace)
        from backend.ops.intel import parse_ua
        client = {"plat": plat, **parse_ua(headers.get("user-agent", ""))}
        if headers.get("x-lk-app-version"):
            client["ver"] = headers["x-lk-app-version"][:24]
        if headers.get("x-lk-device"):
            client["dev"] = headers["x-lk-device"][:40]
        if headers.get("x-lk-os"):
            client["os"] = headers["x-lk-os"][:40]
        t_client = events.current_client.set(client)
        start = time.perf_counter()
        state = {"status": 500, "first_body": None, "sse": False, "body": bytearray(), "capture": False}
        path = scope.get("path", "")
        req_body = bytearray()
        wrapped_receive = receive
        if path in ("/chat", "/chat/speak", "/chat/stream"):
            async def wrapped_receive():
                msg = await receive()
                if msg.get("type") == "http.request" and len(req_body) < 16384:
                    req_body.extend(msg.get("body", b"")[: 16384 - len(req_body)])
                return msg

        async def send_wrapper(message):
            try:
                if message["type"] == "http.response.start":
                    state["status"] = message.get("status", 500)
                    ctype = dict((k.decode("latin-1").lower(), v.decode("latin-1"))
                                 for k, v in message.get("headers", [])).get("content-type", "")
                    state["sse"] = "text/event-stream" in ctype
                    state["capture"] = path in CAPTURE_ROUTES and "json" in ctype
                elif message["type"] == "http.response.body":
                    chunk = message.get("body", b"")
                    if chunk and state["first_body"] is None:
                        state["first_body"] = time.perf_counter()
                    if state["capture"] and len(state["body"]) + len(chunk) <= MAX_CAPTURE:
                        state["body"].extend(chunk)
            except Exception:
                pass
            await send(message)

        try:
            await self.app(scope, wrapped_receive, send_wrapper)
        except Exception:
            state["status"] = 500
            raise
        finally:
            try:
                dur = (time.perf_counter() - start) * 1000
                route = route_of(scope)
                meta = {**client, "m": scope.get("method")}
                if state["sse"] and state["first_body"] is not None:
                    meta["fb"] = round((state["first_body"] - start) * 1000, 1)
                if state["capture"] and state["body"]:
                    meta.update(results_of(path, bytes(state["body"])))
                events.emit("req", name=scope.get("method"), path=route, status=state["status"],
                            dur_ms=dur, source="api", session=headers.get("x-lk-session"),
                            trace=trace, meta=meta)
                if path in SEARCH_ROUTES and state["status"] < 500:
                    q = query_text(path, scope, bytes(req_body), bytes(state["body"]))
                    if q:
                        meta["q"] = q  # the shopper's words, never with a user id
                    events.emit("search", name=path, path=route, status=state["status"], dur_ms=dur,
                                value=meta.get("results"), source=plat, session=headers.get("x-lk-session"),
                                trace=trace, meta={k: meta[k] for k in meta if k in SEARCH_META or k.startswith(("st_", "fn_"))})
            except Exception:
                pass
            await events.drain()
            events.current_route.reset(t_route)
            events.current_trace.reset(t_trace)
            events.current_client.reset(t_client)
