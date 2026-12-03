from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlmodel.ext.asyncio.session import AsyncSession

from backend.database import get_session

router = APIRouter(tags=["Health"])


@router.get("/health")
async def get_health(session: AsyncSession = Depends(get_session)):
    try:
        await session.exec(text("SELECT 1"))
        db_status = "ok"
    except Exception:
        db_status = "error"

    return {"status": "ok", "db": db_status}
