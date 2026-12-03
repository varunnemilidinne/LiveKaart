"""Website search suggestions are recorded so the Suggestions p50/p95/p99 cards have data."""
import pytest
from httpx import ASGITransport, AsyncClient

from backend.main import app
from backend.ops import events

SECRET = "test-cron-secret"
ROW = {"ms": 142, "results": 5, "pf": 4, "df": 1, "products_ms": 61, "deals_ms": 58, "stores_ms": 40,
       "q": "basmati", "source": "ios", "session": "s-1"}


@pytest.fixture
def captured(monkeypatch):
    monkeypatch.setenv("CRON_SECRET", SECRET)
    seen = []
    monkeypatch.setattr(events, "emit", lambda kind, **kw: seen.append((kind, kw)))
    return seen


def client():
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_needs_the_server_secret(captured):
    async with client() as c:
        r = await c.post("/ops/search", json={"searches": [ROW]})
    assert r.status_code == 401
    assert not [k for k, _ in captured if k == "search"]


@pytest.mark.asyncio
async def test_records_a_suggestion_search(captured):
    async with client() as c:
        r = await c.post("/ops/search", json={"searches": [ROW]}, headers={"Authorization": f"Bearer {SECRET}"})
    assert r.status_code == 204
    kind, kw = [e for e in captured if e[0] == "search"][0]
    assert kw["name"] == "/search/suggest" and kw["dur_ms"] == 142 and kw["value"] == 5
    assert kw["source"] == "ios" and kw["session"] == "s-1"
    assert kw["meta"] == {"pf": 4, "df": 1, "results": 5, "st_products": 61, "st_deals": 58, "st_stores": 40, "q": "basmati"}


@pytest.mark.asyncio
async def test_bad_rows_are_skipped(captured):
    body = {"searches": [{"results": 3}, "x", {"ms": True}, {**ROW, "source": "mars"}]}
    async with client() as c:
        r = await c.post("/ops/search", json=body, headers={"Authorization": f"Bearer {SECRET}"})
    assert r.status_code == 204
    rows = [kw for k, kw in captured if k == "search"]
    assert len(rows) == 1 and rows[0]["source"] == "web"
