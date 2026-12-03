"""The chat routes must act for the verified login only, never for a user_id sent in the request."""
import uuid
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient

from backend.main import app
from backend.routers.chat import ChatRequest, _as_verified_user

SOMEONE_ELSE = str(uuid.uuid4())


def test_body_user_id_is_replaced_by_the_verified_user():
    me = SimpleNamespace(id=uuid.uuid4())
    req = _as_verified_user(ChatRequest(message="toor dal", user_id=SOMEONE_ELSE), me)
    assert req.user_id == str(me.id)


def test_body_user_id_is_dropped_without_a_login():
    req = _as_verified_user(ChatRequest(message="toor dal", user_id=SOMEONE_ELSE), None)
    assert req.user_id is None


@pytest.mark.asyncio
async def test_shopping_list_needs_a_login():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r = await client.get(f"/chat/list?user_id={SOMEONE_ELSE}")
        assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_deleting_a_list_item_needs_a_login():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r = await client.delete(f"/chat/list/{uuid.uuid4()}?user_id={SOMEONE_ELSE}")
        assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_forged_token_is_rejected():
    # The token is checked before the database is touched;
    # a stand-in session keeps this test offline.
    from backend.database import get_session

    async def no_db():
        yield None

    app.dependency_overrides[get_session] = no_db
    try:
        await _post_forged()
    finally:
        app.dependency_overrides.pop(get_session, None)


async def _post_forged():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r = await client.post("/chat", json={"message": "hi"},
                              headers={"Authorization": "Bearer not-a-real-token"})
        assert r.status_code == 401
