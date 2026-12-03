"""
Records every Anthropic and OpenAI call made by the backend, without editing
any call site: the SDK methods are wrapped once at startup. Each call becomes
an "ai" event with model, tokens, cost, latency and, for the shopping
assistant, a price-grounding check.

Grounding check: every dollar amount in the model's answer must appear
somewhere in the prompt it was given (the deals pulled from the database).
A price that is not in the prompt was invented by the model. That is a hard
gate on the dashboard: it must stay at 0.
"""
import json
import re
import time

from backend.ops import events

# USD per million tokens (input, output). Anthropic first-party rates.
PRICES = {
    "claude-haiku-4-5": (1.0, 5.0),
    "claude-sonnet-4-6": (3.0, 15.0),
    "claude-opus-4-5": (5.0, 25.0),
    "claude-sonnet-4-5": (3.0, 15.0),
    "gpt-4o-mini": (0.15, 0.60),
    "gpt-4o": (2.50, 10.0),
}
_PRICE = re.compile(r"\$\s?(\d{1,5}(?:\.\d{1,2})?)")
_NUM = re.compile(r"\d{1,5}(?:\.\d{1,2})?")


def price_for(model: str | None):
    m = (model or "").lower()
    for k in sorted(PRICES, key=len, reverse=True):
        if m.startswith(k):
            return PRICES[k]
    return None


def feature_for(route: str | None) -> str:
    r = route or ""
    if r.startswith("/voice") or r == "/chat/speak" or r.startswith("/api/tts"):
        return "voice"
    if "price-scan" in r:
        return "document_ai"
    if "ai-catalog" in r or "ai-product" in r:
        return "catalog_ai"
    if r.startswith("/chat"):
        return "assistant"
    if "parse" in r or "photo" in r:
        return "document_ai"
    if r.startswith("/agents/"):
        return "agent:" + r.split("/")[2]
    return "background" if not r else r


def _text_of(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        out = []
        for b in content:
            if isinstance(b, dict) and b.get("type") == "text":
                out.append(str(b.get("text", "")))
            elif isinstance(b, str):
                out.append(b)
        return "\n".join(out)
    return ""


def prompt_text(kwargs: dict) -> str:
    parts = [_text_of(kwargs.get("system"))]
    for m in kwargs.get("messages") or []:
        if isinstance(m, dict):
            parts.append(_text_of(m.get("content")))
    return "\n".join(p for p in parts if p)


def output_text(msg) -> str:
    try:
        return "\n".join(getattr(b, "text", "") for b in (msg.content or []) if getattr(b, "type", "") == "text")
    except Exception:
        return ""


def _items_of(answer: str) -> list[dict]:
    """Product rows the assistant returned, when its answer is JSON."""
    try:
        data = json.loads(answer)
    except Exception:
        return []
    rows = data.get("deals") if isinstance(data, dict) else data if isinstance(data, list) else None
    return [r for r in (rows or []) if isinstance(r, dict)][:30]


def _norm(t: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (t or "").lower()).strip()


_UNITS = {"lb", "lbs", "oz", "kg", "gm", "gms", "pack", "pcs", "pc", "count", "ct", "each", "bag", "box", "jar", "tin", "the", "and", "with", "fresh"}


def _supported(name: str, ctx_words: set, share: float) -> bool:
    """True when enough of the name's words appear in the data given to the
    model. Word-level, so a shortened or reordered name ('Toor Dal 4 lb' for
    'Toor Dal') is not flagged, but a product that was never given is."""
    words = [w for w in _norm(name).split() if len(w) > 2 and not w.isdigit() and w not in _UNITS]
    if not words:
        return True
    return sum(1 for w in words if w in ctx_words) / len(words) >= share


def grounding(prompt: str, answer: str) -> dict:
    """Claims in the answer that never appear in the data the model was given:
    dollar amounts (unsupported), product names (unsupported_products) and
    store names (unsupported_stores)."""
    said = {f"{float(p):.2f}" for p in _PRICE.findall(answer)}
    out: dict = {"prices": len(said), "unsupported": []}
    if said:
        nums = sorted({float(n) for n in _NUM.findall(prompt)})
        known = {f"{n:.2f}" for n in nums}
        bad = said - known
        if bad and len(nums) <= 600:
            # "Save $2.00" is the gap between two real prices, not an invented one.
            vals = [n for n in nums if n < 10000]
            diffs = {f"{abs(x - y):.2f}" for i, x in enumerate(vals) for y in vals[i + 1:]}
            bad -= diffs
        out["unsupported"] = sorted(bad)[:10]
    items = _items_of(answer)
    if items:
        ctx_words = set(_norm(prompt).split())
        bad_p = [str(r.get("title") or r.get("name"))[:60] for r in items
                 if (r.get("title") or r.get("name")) and not _supported(str(r.get("title") or r.get("name")), ctx_words, 0.6)]
        bad_s = sorted({str(r.get("store"))[:60] for r in items if r.get("store") and not _supported(str(r["store"]), ctx_words, 1.0)})
        out["items"] = len(items)
        out["unsupported_products"] = bad_p[:10]
        out["unsupported_stores"] = bad_s[:10]
    return out


def record(model, usage, started, *, route=None, error=None, prompt=None, answer=None,
           ttft_ms=None, provider="anthropic", stop=None):
    try:
        route = route if route is not None else events.current_route.get()
        inp = getattr(usage, "input_tokens", None) if usage else None
        if inp is None and usage is not None:
            inp = getattr(usage, "prompt_tokens", None)
        out = getattr(usage, "output_tokens", None) if usage else None
        if out is None and usage is not None:
            out = getattr(usage, "completion_tokens", None)
        cache_r = getattr(usage, "cache_read_input_tokens", 0) or 0 if usage else 0
        cache_w = getattr(usage, "cache_creation_input_tokens", 0) or 0 if usage else 0
        cost = None
        p = price_for(model)
        if p and inp is not None and out is not None:
            cost = ((inp or 0) * p[0] + cache_w * p[0] * 1.25 + cache_r * p[0] * 0.1 + (out or 0) * p[1]) / 1e6
        feature = feature_for(route)
        meta = {"in": inp, "out": out, "feature": feature, "provider": provider, **(events.current_client.get() or {})}
        if cache_r:
            meta["cache_read"] = cache_r
        if ttft_ms is not None:
            meta["ttft"] = round(ttft_ms, 1)
        if stop:
            meta["stop"] = stop
        if error:
            meta["error"] = error[:200]
        if answer is not None and prompt is not None and feature in ("assistant", "voice"):
            meta.update(grounding(prompt, answer))
        events.emit("ai", name=model, path=route, status=0 if error else 200,
                    dur_ms=(time.perf_counter() - started) * 1000, value=cost, meta=meta)
    except Exception:
        pass


class _StreamRecorder:
    """Wraps the object returned by messages.stream() so we can read the final
    message when the `async with` block ends. Everything else is delegated."""

    def __init__(self, manager, kwargs):
        self._m = manager
        self._kw = kwargs
        self._stream = None
        self._t = time.perf_counter()

    async def __aenter__(self):
        self._stream = await self._m.__aenter__()
        self._t_open = time.perf_counter()
        return self._stream

    async def __aexit__(self, exc_type, exc, tb):
        try:
            snap = getattr(self._stream, "current_message_snapshot", None)
            record(self._kw.get("model"), getattr(snap, "usage", None), self._t,
                   error=f"{exc_type.__name__}" if exc_type else None,
                   prompt=prompt_text(self._kw), answer=output_text(snap) if snap else None,
                   stop=getattr(snap, "stop_reason", None))
        except Exception:
            pass
        return await self._m.__aexit__(exc_type, exc, tb)

    def __getattr__(self, name):
        return getattr(self._m, name)


_patched = False


def install() -> None:
    """Wrap the SDK methods once per process. Safe to call more than once."""
    global _patched
    if _patched:
        return
    _patched = True
    try:
        from anthropic.resources.messages import AsyncMessages, Messages

        orig_acreate = AsyncMessages.create
        orig_create = Messages.create
        orig_astream = AsyncMessages.stream

        async def acreate(self, *args, **kwargs):
            t = time.perf_counter()
            try:
                r = await orig_acreate(self, *args, **kwargs)
            except Exception as e:
                record(kwargs.get("model"), None, t, error=type(e).__name__)
                raise
            if hasattr(r, "usage"):
                record(kwargs.get("model"), r.usage, t, prompt=prompt_text(kwargs), answer=output_text(r),
                       stop=getattr(r, "stop_reason", None))
            return r

        def create(self, *args, **kwargs):
            t = time.perf_counter()
            try:
                r = orig_create(self, *args, **kwargs)
            except Exception as e:
                record(kwargs.get("model"), None, t, error=type(e).__name__)
                raise
            if hasattr(r, "usage"):
                record(kwargs.get("model"), r.usage, t, prompt=prompt_text(kwargs), answer=output_text(r),
                       stop=getattr(r, "stop_reason", None))
            return r

        def astream(self, *args, **kwargs):
            return _StreamRecorder(orig_astream(self, *args, **kwargs), kwargs)

        AsyncMessages.create = acreate
        Messages.create = create
        AsyncMessages.stream = astream
    except Exception:
        pass

    try:
        from openai.resources.audio.transcriptions import AsyncTranscriptions

        orig_tr = AsyncTranscriptions.create

        async def transcribe(self, *args, **kwargs):
            t = time.perf_counter()
            try:
                r = await orig_tr(self, *args, **kwargs)
            except Exception as e:
                record(kwargs.get("model"), None, t, error=type(e).__name__, provider="openai")
                raise
            heard = bool((getattr(r, "text", None) or (r if isinstance(r, str) else "")).strip())
            record(kwargs.get("model"), getattr(r, "usage", None), t, provider="openai",
                   stop="heard" if heard else "nothing_heard")
            return r

        AsyncTranscriptions.create = transcribe
    except Exception:
        pass

    try:
        from openai.resources.chat.completions import AsyncCompletions

        orig_cc = AsyncCompletions.create

        async def complete(self, *args, **kwargs):
            t = time.perf_counter()
            try:
                r = await orig_cc(self, *args, **kwargs)
            except Exception as e:
                record(kwargs.get("model"), None, t, error=type(e).__name__, provider="openai")
                raise
            if hasattr(r, "usage"):
                record(kwargs.get("model"), r.usage, t, provider="openai")
            return r

        AsyncCompletions.create = complete
    except Exception:
        pass
