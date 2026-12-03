"""Routes that cost money per call: login or server secret, and rate limits."""
import pytest
from httpx import ASGITransport, AsyncClient

from backend import ratelimit
from backend.main import app
from backend.routers import agents, chat

SECRET = "test-cron-secret"


@pytest.fixture(autouse=True)
def fresh_limits(monkeypatch):
    monkeypatch.setattr(ratelimit, "CRON_SECRET", SECRET)
    monkeypatch.setattr(agents, "CRON_SECRET", SECRET)
    ratelimit.limiter.reset()
    from backend.database import get_session

    async def no_db():
        yield None

    app.dependency_overrides[get_session] = no_db
    yield
    app.dependency_overrides.pop(get_session, None)
    ratelimit.limiter.reset()


def client():
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_voice_needs_a_login():
    async with client() as c:
        r = await c.post("/voice", files={"audio": ("a.m4a", b"x" * 200, "audio/mp4")})
        assert r.status_code == 401


@pytest.mark.asyncio
async def test_voice_accepts_the_server_secret(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    async with client() as c:
        r = await c.post("/voice", headers={"Authorization": f"Bearer {SECRET}"},
                         files={"audio": ("a.m4a", b"x" * 200, "audio/mp4")})
        assert r.status_code == 503   # past the login check, stopped only by the missing key


@pytest.mark.asyncio
async def test_content_qa_needs_the_server_secret():
    async with client() as c:
        r = await c.post("/agents/content-qa", json={})
        assert r.status_code == 401


@pytest.mark.asyncio
async def test_anonymous_chat_is_rate_limited(monkeypatch):
    async def cheap(req):
        return {"spoken": "ok", "deals": []}

    monkeypatch.setattr(chat, "speak_core", cheap)
    async with client() as c:
        codes = [(await c.post("/chat/speak", json={"message": "rice"})).status_code
                 for _ in range(21)]
    assert codes[:20] == [200] * 20
    assert codes[20] == 429


@pytest.mark.asyncio
async def test_server_secret_is_not_rate_limited(monkeypatch):
    async def cheap(req):
        return {"spoken": "ok", "deals": []}

    monkeypatch.setattr(chat, "speak_core", cheap)
    async with client() as c:
        for _ in range(25):
            r = await c.post("/chat/speak", json={"message": "rice"},
                             headers={"Authorization": f"Bearer {SECRET}"})
            assert r.status_code == 200   # not limited, and not rejected as a bad login
