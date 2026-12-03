import os
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from backend.agents import content_qa, deal_expiry, deal_matcher, onboarding, price_monitor, smart_suggest

router = APIRouter(prefix="/agents", tags=["agents"])

CRON_SECRET = os.getenv("CRON_SECRET", "")


def verify_cron(authorization: Annotated[str | None, Header()] = None):
    """Vercel cron sends: Authorization: Bearer <CRON_SECRET>"""
    if CRON_SECRET and authorization != f"Bearer {CRON_SECRET}":
        raise HTTPException(status_code=401, detail="Unauthorized")


# ── Cron-triggered agents ────────────────────────────────────────────────────
# Vercel cron invokes these with GET; keep POST for manual triggering.

@router.api_route("/expire-deals", methods=["GET", "POST"], dependencies=[Depends(verify_cron)])
async def expire_deals():
    """Daily at midnight: expire overdue deals, warn 2-day-away deals."""
    return await deal_expiry.run()


@router.api_route("/price-monitor", methods=["GET", "POST"], dependencies=[Depends(verify_cron)])
async def price_monitor_run():
    """Weekly on Monday: nudge stores with stale deals."""
    return await price_monitor.run()


# ── Event-triggered agents ───────────────────────────────────────────────────

class OnboardingRequest(BaseModel):
    business_id: uuid.UUID


@router.post("/onboarding", dependencies=[Depends(verify_cron)])
async def onboard_store(body: OnboardingRequest):
    """Call this when admin approves a new store."""
    return await onboarding.run(body.business_id)


class ContentQARequest(BaseModel):
    image_url: str


@router.post("/content-qa", dependencies=[Depends(verify_cron)])
async def check_content(body: ContentQARequest):
    """Photo check for one image URL. Server use only (CRON_SECRET): it calls a paid
    vision model and fetches the URL. Deal uploads call content_qa.run directly."""
    return await content_qa.run(body.image_url)


class MatchDealRequest(BaseModel):
    deal_id: uuid.UUID


@router.post("/match-deal", dependencies=[Depends(verify_cron)])
async def match_deal(body: MatchDealRequest):
    """Fire after a new deal is created — finds users who searched for this and emails them."""
    return await deal_matcher.run(body.deal_id)


class SmartSuggestRequest(BaseModel):
    user_id: uuid.UUID | None = None  # omit to run for all opted-in users


@router.post("/smart-suggest", dependencies=[Depends(verify_cron)])
async def smart_suggest_run(body: SmartSuggestRequest = SmartSuggestRequest()):
    """
    Proactive intelligence — daily morning cron.
    Analyses each user's history and emails personalised deal picks.
    Like Apple Intelligence Suggestions but for desi grocery deals.
    """
    return await smart_suggest.run(body.user_id)
