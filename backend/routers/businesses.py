import os
import uuid
from datetime import datetime

from fastapi import APIRouter, Body, Depends, HTTPException, Response
from sqlmodel import or_, select
from sqlmodel.ext.asyncio.session import AsyncSession

from backend.auth import get_admin_user, get_current_user, get_optional_user, get_owner_user
from backend.database import get_session
from backend.email_util import send_email
from backend.models import Business, User

# Where new-store-application alerts are sent. Override with ADMIN_NOTIFY_EMAIL.
ADMIN_NOTIFY_EMAIL = os.environ.get("ADMIN_NOTIFY_EMAIL", "admin@example.com").strip()

router = APIRouter(prefix="/businesses", tags=["Businesses"])


@router.post("/apply", response_model=Business)
async def apply_as_owner(
    name: str = Body(...),
    address: str | None = Body(None),
    city: str | None = Body(None),
    phone: str | None = Body(None),
    website: str | None = Body(None),
    latitude: float | None = Body(None),
    longitude: float | None = Body(None),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Register a store as a PENDING request. The applicant stays a shopper and
    gets no owner access until an admin approves (verifies) the store. Approval
    (POST/PATCH verify) is what promotes the user to the owner role."""
    try:
        existing = await session.exec(
            select(Business).where(Business.owner_user_id == user.id)
        )
        if existing.first():
            raise HTTPException(status_code=400, detail="You already have a store request or store")

        # Do NOT change the user's role here — the store is pending until approved.
        business = Business(
            owner_user_id=user.id,
            name=name,
            address=address,
            city=city,
            phone=phone,
            website=website,
            latitude=latitude,
            longitude=longitude,
            verified=False,
        )
        session.add(business)
        await session.commit()
        await session.refresh(business)

        await send_email(
            ADMIN_NOTIFY_EMAIL,
            f"New store request: {name}",
            f"<p>A new store just applied on LiveKaart and is awaiting your approval.</p>"
            f"<p><b>Store:</b> {name}<br>"
            f"<b>Applicant:</b> {user.email}<br>"
            f"<b>City:</b> {city or '—'}<br>"
            f"<b>Address:</b> {address or '—'}</p>"
            f"<p>Approve it in your admin panel to make the store live and unlock the owner's dashboard.</p>",
        )
        return business
    except HTTPException:
        raise
    except Exception as e:
        await session.rollback()
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/mine/request-deletion")
async def request_store_deletion(
    reason: str | None = Body(None),
    user: User = Depends(get_owner_user),
    session: AsyncSession = Depends(get_session),
):
    """Owner requests deletion of their store. Emails the admin, who removes it
    from the admin panel (we don't hard-delete on the owner's behalf)."""
    try:
        result = await session.exec(select(Business).where(Business.owner_user_id == user.id))
        business = result.first()
        if not business:
            raise HTTPException(status_code=404, detail="No store found for this account")

        # Flag the store so it appears in the admin "Deletions" tab.
        business.deletion_requested = True
        business.deletion_reason = reason
        business.deletion_requested_at = datetime.utcnow()
        session.add(business)
        await session.commit()

        await send_email(
            ADMIN_NOTIFY_EMAIL,
            f"Store deletion request: {business.name}",
            f"<p>A store owner has requested that their store be removed from LiveKaart.</p>"
            f"<p><b>Store:</b> {business.name}<br>"
            f"<b>Owner:</b> {user.email}<br>"
            f"<b>City:</b> {business.city or '—'}<br>"
            f"<b>Reason:</b> {reason or '—'}</p>"
            f"<p>Remove it from your admin panel if appropriate.</p>",
        )
        return {"requested": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/mine", response_model=Business)
async def get_my_business(
    user: User = Depends(get_owner_user), session: AsyncSession = Depends(get_session)
):
    try:
        query = select(Business).where(Business.owner_user_id == user.id)
        result = await session.exec(query)
        business = result.first()
        if not business:
            raise HTTPException(status_code=404, detail="Business not found")
        return business
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=500, detail="Internal server error")


@router.patch("/mine", response_model=Business)
async def update_my_business(
    name: str | None = Body(None),
    address: str | None = Body(None),
    city: str | None = Body(None),
    latitude: float | None = Body(None),
    longitude: float | None = Body(None),
    logo_url: str | None = Body(None),
    user: User = Depends(get_owner_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        query = select(Business).where(Business.owner_user_id == user.id)
        result = await session.exec(query)
        business = result.first()
        if not business:
            raise HTTPException(status_code=404, detail="Business not found")

        if name is not None:
            business.name = name
        if address is not None:
            business.address = address
        if city is not None:
            business.city = city
        if latitude is not None:
            business.latitude = latitude
        if longitude is not None:
            business.longitude = longitude
        if logo_url is not None:
            business.logo_url = logo_url

        session.add(business)
        await session.commit()
        await session.refresh(business)
        return business
    except HTTPException:
        raise
    except Exception:
        await session.rollback()
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("", response_model=Business)
async def create_business(
    owner_email: str = Body(...),
    name: str = Body(...),
    address: str | None = Body(None),
    city: str | None = Body(None),
    latitude: float | None = Body(None),
    longitude: float | None = Body(None),
    user: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        query = select(User).where(User.email == owner_email)
        result = await session.exec(query)
        owner_user = result.first()
        if not owner_user:
            raise HTTPException(status_code=404, detail="User with email not found")

        owner_user.role = "owner"
        session.add(owner_user)

        business = Business(
            owner_user_id=owner_user.id,
            name=name,
            address=address,
            city=city,
            latitude=latitude,
            longitude=longitude,
            verified=True,
        )
        session.add(business)
        await session.commit()
        await session.refresh(business)
        return business
    except HTTPException:
        raise
    except Exception:
        await session.rollback()
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("", response_model=list[Business])
async def list_businesses(
    q: str | None = None,
    user: User | None = Depends(get_optional_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        # Admins see every store (the approval screen needs pending ones);
        # everyone else only sees verified stores.
        query = select(Business)
        if not (user and user.role == "admin"):
            query = query.where(Business.verified == True)
        if q:
            query = query.where(
                or_(Business.name.ilike(f"%{q}%"), Business.city.ilike(f"%{q}%"))
            )
        query = query.order_by(Business.name)
        result = await session.exec(query)
        return result.all()
    except Exception:
        raise HTTPException(status_code=500, detail="Internal server error")


@router.patch("/{business_id}/verify", response_model=Business)
async def set_business_verified(
    business_id: uuid.UUID,
    verified: bool = Body(..., embed=True),
    user: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_session),
):
    """Admin approves (or un-approves) a store application."""
    try:
        business = await session.get(Business, business_id)
        if not business:
            raise HTTPException(status_code=404, detail="Store not found")
        business.verified = verified
        biz_name = business.name
        owner = await session.get(User, business.owner_user_id)
        owner_email = owner.email if owner else None
        if verified and owner and owner.role != "admin":
            owner.role = "owner"
            session.add(owner)
        session.add(business)
        await session.commit()
        await session.refresh(business)

        if verified and owner_email:
            await send_email(
                owner_email,
                f'Your store "{biz_name}" is approved',
                f"<p>Good news — your store <b>{biz_name}</b> has been approved on LiveKaart.</p>"
                f"<p>Open the LiveKaart app and your <b>owner dashboard is now unlocked</b>. "
                f"You can add products, post deals, and create events.</p>",
            )
        return business
    except HTTPException:
        raise
    except Exception:
        await session.rollback()
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/{business_id}", response_model=Business)
async def get_business(business_id: uuid.UUID, response: Response, session: AsyncSession = Depends(get_session)):
    business = await session.get(Business, business_id)
    if not business:
        raise HTTPException(status_code=404, detail="Store not found")
    response.headers["Cache-Control"] = "public, s-maxage=60, stale-while-revalidate=300"
    return business
