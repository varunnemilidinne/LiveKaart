import asyncio
import os
import ssl
from urllib.parse import unquote, urlparse

from sqlalchemy.engine.url import URL
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool
from sqlmodel.ext.asyncio.session import AsyncSession

_raw = os.environ.get("DATABASE_POOL_URL", os.environ.get("DATABASE_URL", ""))

if "supabase.com" in _raw:
    _p = urlparse(_raw)
    _ctx = ssl.create_default_context()
    _ctx.check_hostname = False
    _ctx.verify_mode = ssl.CERT_NONE
    _sa_url = URL.create(
        drivername="postgresql+asyncpg",
        username=unquote(_p.username or ""),
        password=unquote(_p.password or ""),
        host=_p.hostname,
        port=_p.port or 5432,
        database=(_p.path or "/postgres").lstrip("/"),
    )
    _connect_args = {"ssl": _ctx, "statement_cache_size": 0}
    if os.environ.get("DB_POOL", "on") == "off":
        # Escape hatch: set DB_POOL=off on Vercel to go back to one fresh
        # connection per request without a code change.
        engine = create_async_engine(_sa_url, poolclass=NullPool, connect_args=_connect_args)
    else:
        # Reuse connections across requests on a warm instance. The Supabase
        # session pooler (port 5432) gives every open connection a real
        # database slot (60 on this plan), so keep at most ONE idle per
        # instance; bursts open up to 4 extra that close after use.
        engine = create_async_engine(
            _sa_url,
            pool_size=1,
            max_overflow=4,
            pool_timeout=10,
            pool_recycle=60,      # drop connections idle-old before the pooler does
            pool_pre_ping=True,   # check a reused connection is alive before using it
            connect_args=_connect_args,
        )
else:
    _url = (_raw.replace("postgresql://", "postgresql+asyncpg://").split("?")[0]
            or "postgresql+asyncpg://postgres:password@localhost:5432/postgres")
    engine = create_async_engine(_url, echo=False, poolclass=NullPool)

_sessionmaker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
_pool_loop = None


def _guard_loop() -> None:
    """asyncpg connections belong to the event loop that opened them. If the
    runtime ever hands us a new loop, forget the old pool (without touching
    its connections) so a fresh one is built on the current loop."""
    global _pool_loop
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    if _pool_loop is not loop:
        if _pool_loop is not None:
            engine.sync_engine.dispose(close=False)
        _pool_loop = loop


def async_session_maker(**kw) -> AsyncSession:
    _guard_loop()
    return _sessionmaker(**kw)


async def get_session() -> AsyncSession:
    async with async_session_maker() as session:
        yield session
