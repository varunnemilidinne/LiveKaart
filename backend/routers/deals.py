import base64
import io
import json
import math
import os
import re
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Body, Depends, File, Form, HTTPException, Request, UploadFile, Response
from pydantic import BaseModel
from sqlmodel import func, or_, select
from sqlmodel.ext.asyncio.session import AsyncSession

from backend.auth import get_current_user, get_owner_user
from backend.database import async_session_maker, get_session
from backend.models import Business, Deal, DealPublic, User
from backend.supabase_client import supabase

router = APIRouter(prefix="/deals", tags=["Deals"])

VALID_CATEGORIES = {
    "rice_grains", "lentils_dal", "produce", "spices",
    "halal_meat", "meat", "frozen", "dairy", "snacks", "beverages",
    "bakery", "breakfast", "pasta_noodles", "oils_condiments",
    "household", "bulk", "other",
}


class ParsedItem(BaseModel):
    title: str
    price: Optional[float] = None
    category: str = "other"
    description: Optional[str] = None


class UpsertItem(BaseModel):
    title: str
    price: Optional[float] = None
    category: str = "other"
    description: Optional[str] = None
    expiry_date: date


class BatchUpsertResponse(BaseModel):
    created: int
    updated: int
    items: List[DealPublic]


@router.get("", response_model=list[DealPublic])
async def list_deals(
    request: Request,
    response: Response,
    category: str | None = None,
    city: str | None = None,
    q: str | None = None,
    business_id: str | None = None,
    lat: float | None = None,
    lng: float | None = None,
    radius_km: float | None = None,
    limit: int = 200,
    offset: int = 0,
    session: AsyncSession = Depends(get_session),
):
    response.headers["Cache-Control"] = "public, s-maxage=60, stale-while-revalidate=300"
    try:
        query = select(Deal).where(Deal.status == "approved", Deal.expiry_date >= date.today())

        if category:
            query = query.where(Deal.category == category)
        if city:
            query = query.where(Deal.city.ilike(f"%{city}%"))
        if q:
            query = query.where(or_(Deal.title.ilike(f"%{q}%"), Deal.store_name.ilike(f"%{q}%")))
        if business_id:
            import uuid as _uuid
            query = query.where(Deal.business_id == _uuid.UUID(business_id))

        query = query.order_by(Deal.created_at.desc()).offset(offset).limit(limit)
        result = await session.exec(query)
        deals = result.all()

        # Geo-filter using internal coords (never returned to client)
        if lat is not None and lng is not None and radius_km is not None:
            filtered = []
            for deal in deals:
                if deal.latitude is None or deal.longitude is None:
                    continue
                d_lat = math.radians(deal.latitude - lat)
                d_lng = math.radians(deal.longitude - lng)
                a = (
                    math.sin(d_lat / 2) ** 2
                    + math.cos(math.radians(lat))
                    * math.cos(math.radians(deal.latitude))
                    * math.sin(d_lng / 2) ** 2
                )
                if (6371 * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))) <= radius_km:
                    filtered.append(deal)
            deals = filtered

        return deals
    except Exception as e:
        print(f"Error fetching deals: {e}")
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/mine", response_model=list[Deal])
async def get_my_deals(
    user: User = Depends(get_owner_user),
    session: AsyncSession = Depends(get_session),
):
    """Owner-facing endpoint — returns full Deal including coords for their own deals."""
    try:
        biz_result = await session.exec(select(Business).where(Business.owner_user_id == user.id))
        business = biz_result.first()
        if not business:
            return []
        query = select(Deal).where(Deal.business_id == business.id).order_by(Deal.created_at.desc())
        result = await session.exec(query)
        return result.all()
    except Exception:
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/{id}", response_model=DealPublic)
async def get_deal(id: uuid.UUID, session: AsyncSession = Depends(get_session)):
    try:
        deal = await session.get(Deal, id)
        if not deal or deal.status != "approved":
            raise HTTPException(status_code=404, detail="Deal not found")
        return deal
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/{id}/contribute-photo", response_model=DealPublic)
async def contribute_photo(
    id: uuid.UUID,
    photo: UploadFile = File(...),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Any logged-in user can add a photo to a deal that has no photo.
    The photo is also propagated to all deals with the same product title
    that are also missing a photo."""
    if photo.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Please upload a JPEG, PNG, or WebP image.")

    deal = await session.get(Deal, id)
    if not deal or deal.status != "approved":
        raise HTTPException(status_code=404, detail="Deal not found")

    try:
        ext = (photo.filename or "photo.jpg").rsplit(".", 1)[-1].lower()
        file_name = f"contrib/{uuid.uuid4()}.{ext}"
        bucket = os.environ.get("STORAGE_BUCKET", "deal-photos")
        content = await photo.read()
        supabase.storage.from_(bucket).upload(file_name, content, file_options={"content-type": photo.content_type})
        photo_url = supabase.storage.from_(bucket).get_public_url(file_name)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Photo upload failed: {e}")

    # Apply to this deal
    deal.photo_url = photo_url
    session.add(deal)

    # Propagate to all deals with the same title that have no photo
    title_lower = deal.title.strip().lower()
    same_title = await session.exec(
        select(Deal).where(
            func.lower(Deal.title) == title_lower,
            Deal.photo_url == None,
            Deal.id != deal.id,
        )
    )
    for sibling in same_title.all():
        sibling.photo_url = photo_url
        session.add(sibling)

    await session.commit()
    await session.refresh(deal)
    return deal


async def _resolve_owner_business(
    session: AsyncSession, user: User, business_id: uuid.UUID | None
) -> Business:
    """Owners can have several stores: honor an explicit business_id (must be
    theirs), otherwise fall back to their oldest store."""
    result = await session.exec(
        select(Business).where(Business.owner_user_id == user.id).order_by(Business.created_at)
    )
    businesses = result.all()
    if not businesses:
        raise HTTPException(status_code=400, detail="No business associated with this account")
    if business_id is None:
        return businesses[0]
    for b in businesses:
        if b.id == business_id:
            return b
    raise HTTPException(status_code=403, detail="Not your store")


@router.post("", response_model=DealPublic)
async def create_deal(
    background_tasks: BackgroundTasks,
    title: str = Form(...),
    category: str = Form(...),
    expiry_date: date = Form(...),
    starts_at: datetime | None = Form(None),
    ends_at: datetime | None = Form(None),
    city: str | None = Form(None),
    price: Decimal | None = Form(None),
    description: str | None = Form(None),
    latitude: float | None = Form(None),
    longitude: float | None = Form(None),
    business_id: uuid.UUID | None = Form(None),
    photo_url: str | None = Form(None),
    photo: UploadFile | None = File(None),
    user: User = Depends(get_owner_user),
    session: AsyncSession = Depends(get_session),
):
    if expiry_date < date.today():
        raise HTTPException(status_code=400, detail="Expiry date can't be in the past.")
    try:
        business = await _resolve_owner_business(session, user, business_id)

        # photo_url may arrive from the form (mobile pre-uploads to storage and
        # sends the public URL). A directly-uploaded file takes precedence.
        if photo:
            try:
                ext = photo.filename.split(".")[-1] if photo.filename else "jpg"
                file_name = f"{uuid.uuid4()}.{ext}"
                bucket = os.environ.get("STORAGE_BUCKET", "deal-photos")
                content = await photo.read()
                supabase.storage.from_(bucket).upload(
                    file_name, content, file_options={"content-type": photo.content_type}
                )
                photo_url = supabase.storage.from_(bucket).get_public_url(file_name)
            except Exception as e:
                print(f"Error uploading photo: {e}")

        deal = Deal(
            title=title,
            category=category,
            expiry_date=expiry_date,
            starts_at=starts_at,
            ends_at=ends_at,
            price=price,
            description=description,
            city=city or business.city,
            latitude=latitude or business.latitude,
            longitude=longitude or business.longitude,
            photo_url=photo_url,
            business_id=business.id,
            store_name=business.name,
            submitted_by=user.id,
            source="owner_posted",
            status="approved",
        )
        session.add(deal)
        await session.commit()
        await session.refresh(deal)

        # Content QA + Deal Match both run after response is sent
        deal_id_str = str(deal.id)
        if photo_url:
            background_tasks.add_task(_run_content_qa, photo_url, deal_id_str)
        background_tasks.add_task(_run_deal_matcher, deal_id_str)

        return deal
    except HTTPException:
        raise
    except Exception as e:
        await session.rollback()
        raise HTTPException(status_code=500, detail=str(e))


async def _run_content_qa(photo_url: str, deal_id: str) -> None:
    from backend.agents import content_qa
    try:
        result = await content_qa.run(photo_url)
        print(f"[content_qa] deal={deal_id} result={result}")
        # If flagged, auto-set deal to pending for admin review
        if result.get("approved") is False:
            async with async_session_maker() as session:
                import uuid as _uuid
                deal = await session.get(Deal, _uuid.UUID(deal_id))
                if deal:
                    deal.status = "pending"
                    session.add(deal)
                    await session.commit()
                    print(f"[content_qa] deal={deal_id} flagged → set to pending")
    except Exception as e:
        print(f"[content_qa] error: {e}")


async def _run_deal_matcher(deal_id: str) -> None:
    from backend.agents import deal_matcher
    try:
        result = await deal_matcher.run(deal_id)
        print(f"[deal_matcher] {result}")
    except Exception as e:
        print(f"[deal_matcher] error: {e}")


# ── Bulk Flyer Upload ─────────────────────────────────────────────────────────

_FLYER_PROMPT = """You are scanning a store's weekly circular / flyer / price tag photo.

Extract EVERY product deal you can see. Be thorough — get every single item.

Return ONLY a valid JSON array. No prose, no explanation, no markdown.

For each item use this exact format:
{
  "title": "full product name with size or weight",
  "price": "9.99",
  "category": "one of: produce|dairy|meat|halal_meat|frozen|bakery|snacks|beverages|breakfast|rice_grains|lentils_dal|spices|pasta_noodles|oils_condiments|household|bulk|other",
  "description": "any extra details visible (brand, variety, pack size) or empty string"
}

Rules:
- price must be a number string like "3.99" — no dollar signs
- If a sale price and original price are both shown, use the SALE price
- If no price is visible for an item, still include it with price as null
- Guess the expiry as end of current week if not shown
- category must be exactly one of the values listed above
- Extract EVERYTHING visible — do not skip items"""

import anthropic as _anthropic
_vision_client = _anthropic.AsyncAnthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))


class FlyerParseRequest(BaseModel):
    image_url: str


class BulkDealItem(BaseModel):
    title: str
    price: float | None = None
    category: str = "other"
    description: str | None = None
    expiry_date: date


class BulkCreateRequest(BaseModel):
    deals: list[BulkDealItem]


@router.post("/parse-flyer")
async def parse_flyer(
    req: FlyerParseRequest,
    user: User = Depends(get_owner_user),
):
    """
    Step 1 of bulk upload: feed a flyer image URL to Claude Vision.
    Returns every deal extracted from the flyer as a JSON array.
    Store owner reviews the list then calls /deals/bulk to publish.
    """
    try:
        response = await _vision_client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=4096,
            messages=[{
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {"type": "url", "url": req.image_url},
                    },
                    {"type": "text", "text": _FLYER_PROMPT},
                ],
            }],
        )
        raw = response.content[0].text.strip()
        raw = re.sub(r"^```[a-z]*\s*", "", raw)
        raw = re.sub(r"\s*```$", "", raw).strip()
        items = json.loads(raw)
        if not isinstance(items, list):
            items = []

        # Default expiry = end of this week (Sunday)
        today = date.today()
        end_of_week = today + timedelta(days=(6 - today.weekday()))

        clean = []
        for item in items:
            cat = item.get("category", "other")
            if cat not in VALID_CATEGORIES:
                cat = "other"
            price_raw = item.get("price")
            try:
                price = float(price_raw) if price_raw is not None else None
            except (TypeError, ValueError):
                price = None
            clean.append({
                "title": str(item.get("title", "")).strip(),
                "price": price,
                "category": cat,
                "description": str(item.get("description", "")).strip() or None,
                "expiry_date": str(end_of_week),
            })

        # Filter out blank titles
        clean = [c for c in clean if c["title"]]
        return {"deals": clean, "count": len(clean)}

    except json.JSONDecodeError:
        raise HTTPException(status_code=422, detail="AI could not parse the flyer — try a clearer photo")
    except Exception as e:
        print(f"[parse-flyer] error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/bulk")
async def bulk_create_deals(
    background_tasks: BackgroundTasks,
    req: BulkCreateRequest,
    business_id: uuid.UUID | None = None,
    user: User = Depends(get_owner_user),
    session: AsyncSession = Depends(get_session),
):
    """
    Step 2 of bulk upload: create all reviewed deals at once.
    Each deal triggers Content QA + Deal Match in the background.
    Returns count of created deals.
    """
    business = await _resolve_owner_business(session, user, business_id)

    created_ids = []
    for item in req.deals:
        cat = item.category if item.category in VALID_CATEGORIES else "other"
        deal = Deal(
            title=item.title,
            price=Decimal(str(item.price)) if item.price else None,
            category=cat,
            description=item.description,
            expiry_date=item.expiry_date,
            city=business.city,
            latitude=business.latitude,
            longitude=business.longitude,
            business_id=business.id,
            store_name=business.name,
            submitted_by=user.id,
            source="owner_posted",
            status="approved",
        )
        session.add(deal)
        await session.flush()  # get the id before commit
        created_ids.append(str(deal.id))

    await session.commit()

    # Fire Deal Matcher for each deal in background
    for deal_id in created_ids:
        background_tasks.add_task(_run_deal_matcher, deal_id)

    return {"created": len(created_ids), "deal_ids": created_ids}


@router.patch("/{id}", response_model=DealPublic)
async def update_deal(
    id: uuid.UUID,
    title: str | None = Form(None),
    category: str | None = Form(None),
    expiry_date: date | None = Form(None),
    starts_at: datetime | None = Form(None),
    ends_at: datetime | None = Form(None),
    city: str | None = Form(None),
    price: Decimal | None = Form(None),
    description: str | None = Form(None),
    photo: UploadFile | None = File(None),
    user: User = Depends(get_owner_user),
    session: AsyncSession = Depends(get_session),
):
    if expiry_date is not None and expiry_date < date.today():
        raise HTTPException(status_code=400, detail="Expiry date can't be in the past.")
    try:
        deal = await session.get(Deal, id)
        if not deal:
            raise HTTPException(status_code=404, detail="Deal not found")
        biz = await session.get(Business, deal.business_id) if deal.business_id else None
        owns = (biz is not None and biz.owner_user_id == user.id) or deal.submitted_by == user.id
        if not owns:
            raise HTTPException(status_code=403, detail="Cannot edit another owner's deal")

        if title is not None:
            deal.title = title
        if category is not None:
            deal.category = category
        if expiry_date is not None:
            deal.expiry_date = expiry_date
        if starts_at is not None:
            deal.starts_at = starts_at
        if ends_at is not None:
            deal.ends_at = ends_at
        if city is not None:
            deal.city = city
        if price is not None:
            deal.price = price
        if description is not None:
            deal.description = description

        if photo:
            try:
                ext = photo.filename.split(".")[-1] if photo.filename else "jpg"
                file_name = f"{uuid.uuid4()}.{ext}"
                bucket = os.environ.get("STORAGE_BUCKET", "deal-photos")
                content = await photo.read()
                supabase.storage.from_(bucket).upload(
                    file_name, content, file_options={"content-type": photo.content_type}
                )
                deal.photo_url = supabase.storage.from_(bucket).get_public_url(file_name)
            except Exception as e:
                print(f"Error uploading photo: {e}")

        session.add(deal)
        await session.commit()
        await session.refresh(deal)
        return deal
    except HTTPException:
        raise
    except Exception as e:
        await session.rollback()
        raise HTTPException(status_code=500, detail=str(e))


ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"}
CLAUDE_MEDIA_MAP = {
    "image/jpeg": "image/jpeg", "image/jpg": "image/jpeg",
    "image/png": "image/png", "image/webp": "image/webp",
    "image/heic": "image/jpeg", "image/heif": "image/jpeg",
}


@router.post("/parse-photo", response_model=List[ParsedItem])
async def parse_photo(
    file: UploadFile = File(...),
    user: User = Depends(get_owner_user),
):
    """Owner takes a photo of their price list → AI extracts products for review."""
    ct = (file.content_type or "").lower()
    if ct not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Please upload a photo (JPEG, PNG, or HEIC)")

    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="AI extraction not configured (ANTHROPIC_API_KEY missing)")

    try:
        import anthropic

        content = await file.read()
        media_type = CLAUDE_MEDIA_MAP.get(ct, "image/jpeg")
        b64 = base64.standard_b64encode(content).decode("utf-8")

        client = anthropic.Anthropic(api_key=api_key)
        message = client.messages.create(
            model="claude-opus-4-5",
            max_tokens=4096,
            messages=[{
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {"type": "base64", "media_type": media_type, "data": b64},
                    },
                    {
                        "type": "text",
                        "text": (
                            "This is a photo of a grocery store price list. "
                            "Extract every product and its price. "
                            "Return ONLY a valid JSON array — no markdown, no explanation:\n"
                            '[{"title": "...", "price": 1.99, "category": "...", "description": "..."}]\n\n'
                            "Rules:\n"
                            "- title: product name as written, include size/weight (e.g. 'Basmati Rice 20lb')\n"
                            "- price: number only, null if not visible\n"
                            "- description: sale note or special offer if mentioned, otherwise null\n"
                            "- category: one of: rice_grains, lentils_dal, produce, spices, "
                            "halal_meat, frozen, dairy, snacks, beverages, other\n"
                            "If the photo is blurry or not a price list, return []."
                        ),
                    },
                ],
            }],
        )

        raw = message.content[0].text.strip()
        raw = re.sub(r"^```[a-z]*\n?", "", raw)
        raw = re.sub(r"\n?```$", "", raw)

        extracted = json.loads(raw)
        result = []
        for item in extracted:
            cat = item.get("category", "other")
            if cat not in VALID_CATEGORIES:
                cat = "other"
            title = str(item.get("title", "")).strip()
            if not title:
                continue
            result.append(ParsedItem(
                title=title,
                price=float(item["price"]) if item.get("price") is not None else None,
                category=cat,
                description=item.get("description"),
            ))
        return result

    except json.JSONDecodeError:
        raise HTTPException(status_code=422, detail="AI couldn't read the photo clearly — try better lighting")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/batch-upsert", response_model=BatchUpsertResponse)
async def batch_upsert_deals(
    items: List[UpsertItem] = Body(...),
    business_id: uuid.UUID | None = None,
    user: User = Depends(get_owner_user),
    session: AsyncSession = Depends(get_session),
):
    """
    Create or update deals in bulk.
    Match rule: same business + same title (case-insensitive) → update price & expiry.
    New titles → create fresh deal.
    """
    try:
        business = await _resolve_owner_business(session, user, business_id)

        # Load all existing deals for this business (title → deal)
        existing_result = await session.exec(
            select(Deal).where(Deal.business_id == business.id)
        )
        existing_by_title = {d.title.strip().lower(): d for d in existing_result.all()}

        created = 0
        updated = 0
        result_deals: List[Deal] = []

        for item in items:
            key = item.title.strip().lower()
            if key in existing_by_title:
                deal = existing_by_title[key]
                if item.price is not None:
                    deal.price = Decimal(str(item.price))
                deal.expiry_date = item.expiry_date
                deal.category = item.category
                if item.description is not None:
                    deal.description = item.description
                deal.status = "approved"
                session.add(deal)
                updated += 1
                result_deals.append(deal)
            else:
                deal = Deal(
                    title=item.title.strip(),
                    price=Decimal(str(item.price)) if item.price is not None else None,
                    category=item.category,
                    description=item.description,
                    expiry_date=item.expiry_date,
                    city=business.city,
                    latitude=business.latitude,
                    longitude=business.longitude,
                    business_id=business.id,
                    store_name=business.name,
                    submitted_by=user.id,
                    source="owner_posted",
                    status="approved",
                )
                session.add(deal)
                created += 1
                result_deals.append(deal)

        await session.commit()
        for d in result_deals:
            await session.refresh(d)

        return BatchUpsertResponse(created=created, updated=updated, items=result_deals)
    except HTTPException:
        raise
    except Exception as e:
        await session.rollback()
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/{id}")
async def delete_deal(
    id: uuid.UUID,
    user: User = Depends(get_owner_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        deal = await session.get(Deal, id)
        if not deal:
            raise HTTPException(status_code=404, detail="Deal not found")
        # Owners can delete any deal belonging to a store they own — including
        # deals created server-side (e.g. legacy product-synced deals) that have
        # no submitted_by. Fall back to submitted_by for older rows without a business.
        biz = await session.get(Business, deal.business_id) if deal.business_id else None
        owns = (biz is not None and biz.owner_user_id == user.id) or deal.submitted_by == user.id
        if not owns:
            raise HTTPException(status_code=403, detail="Cannot delete another owner's deal")
        await session.delete(deal)
        await session.commit()
        return {"deleted": True}
    except HTTPException:
        raise
    except Exception as e:
        await session.rollback()
        raise HTTPException(status_code=500, detail=str(e))
