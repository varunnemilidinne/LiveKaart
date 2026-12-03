import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from backend.auth import get_current_user
from backend.database import get_session
from backend.models import Deal, Favorite, User

router = APIRouter(prefix="/favorites", tags=["Favorites"])


@router.get("")
async def get_favorites(
    user: User = Depends(get_current_user), session: AsyncSession = Depends(get_session)
):
    try:
        query = (
            select(Deal)
            .join(Favorite, Deal.id == Favorite.deal_id)
            .where(Favorite.user_id == user.id)
            .order_by(Favorite.created_at.desc())
        )
        result = await session.exec(query)
        return result.all()
    except Exception:
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/{deal_id}")
async def add_favorite(
    deal_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        deal = await session.get(Deal, deal_id)
        if not deal:
            raise HTTPException(status_code=404, detail="Deal not found")

        fav = await session.get(Favorite, (user.id, deal_id))
        if not fav:
            fav = Favorite(user_id=user.id, deal_id=deal_id)
            session.add(fav)
            await session.commit()
        return {"status": "success"}
    except HTTPException:
        raise
    except Exception:
        await session.rollback()
        raise HTTPException(status_code=500, detail="Internal server error")


@router.delete("/{deal_id}")
async def remove_favorite(
    deal_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        fav = await session.get(Favorite, (user.id, deal_id))
        if fav:
            await session.delete(fav)
            await session.commit()
        return {"deleted": True}
    except Exception:
        await session.rollback()
        raise HTTPException(status_code=500, detail="Internal server error")
