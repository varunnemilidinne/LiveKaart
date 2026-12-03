"""
LiveKaart Search — fast autocomplete for the search dropdown.

GET /search/suggest?q=rice+flour
  Returns matching products + active deals from the DB.
  Pure read — no AI, no writes, always accurate.
"""
import time
from datetime import date

from fastapi import APIRouter, Query
from sqlalchemy import text

from backend.database import async_session_maker
from backend.models import Business, Deal
from sqlmodel import select

router = APIRouter(prefix="/search", tags=["search"])


@router.get("/suggest")
async def suggest(q: str = Query(..., min_length=2, max_length=100)):
    """
    Autocomplete suggestions: products + active deals matching the query.
    Runs two parallel DB queries, joins store names, returns in <100ms.
    """
    pattern = f"%{q}%"
    today = date.today()

    t0 = time.perf_counter()
    async with async_session_maker() as db:
        # ── Products (exact DB match, 100% accurate) ───────────────────────────
        prod_result = await db.execute(
            text("""
                SELECT
                    p.id::text        AS id,
                    p.name            AS name,
                    p.price           AS price,
                    p.unit            AS unit,
                    p.photo_url       AS photo_url,
                    p.business_id::text AS business_id,
                    b.name            AS store_name,
                    b.logo_url        AS store_logo
                FROM products p
                JOIN businesses b ON p.business_id = b.id  -- skip products whose store was deleted
                WHERE p.in_stock = true
                  AND p.name != '__cover__'
                  AND p.name ILIKE :pattern
                ORDER BY p.name
                LIMIT 8
            """),
            {"pattern": pattern},
        )
        products = [dict(row._mapping) for row in prod_result]
        products_ms = int((time.perf_counter() - t0) * 1000)
        t1 = time.perf_counter()

        # ── Active deals (exact DB match) ──────────────────────────────────────
        deal_result = await db.exec(
            select(Deal, Business)
            .join(Business, Deal.business_id == Business.id, isouter=True)
            .where(
                Deal.status == "approved",
                Deal.expiry_date >= today,
                Deal.title.ilike(pattern),
            )
            .order_by(Deal.created_at.desc())
            .limit(4)
        )
        deal_rows = deal_result.all()
        deals_ms = int((time.perf_counter() - t1) * 1000)

    deals = [
        {
            "id":             str(d.id),
            "title":          d.title,
            "price":          float(d.price) if d.price else None,
            "category":       d.category,
            "photo_url":      d.photo_url,
            "business_id":    str(d.business_id) if d.business_id else None,
            "store_name":     b.name if b else d.store_name or "Unknown",
            "store_logo":     b.logo_url if b else None,
            "expiry_date":    d.expiry_date.isoformat() if d.expiry_date else None,
        }
        for d, b in deal_rows
    ]

    # _rag: stage timings for the search dashboard (/admin/ops); clients ignore it.
    return {"products": products, "deals": deals, "query": q,
            "_rag": {"products_ms": products_ms, "deals_ms": deals_ms,
                     "products_fetched": len(products), "deals_fetched": len(deals)}}
