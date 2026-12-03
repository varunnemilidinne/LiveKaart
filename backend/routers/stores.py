import math
import os
import time
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Query, Request

from backend.ratelimit import PLACES, limiter

router = APIRouter(prefix="/stores", tags=["Stores"])

GOOGLE_PLACES_KEY = os.getenv("GOOGLE_PLACES_API_KEY", "").strip()
LOGO_DEV_TOKEN = os.getenv("LOGO_DEV_TOKEN", "").strip()
NEARBY_URL = "https://places.googleapis.com/v1/places:searchNearby"
FIELD_MASK = "places.id,places.displayName,places.formattedAddress,places.location,places.currentOpeningHours,places.businessStatus"


@router.get("/address-autocomplete")
@limiter.limit(PLACES)
async def address_autocomplete(request: Request, q: str = Query(...)):
    """Google Places (New) address autocomplete for owner/store address fields.
    Keeps the API key server-side; the app just calls this."""
    query = (q or "").strip()
    if not GOOGLE_PLACES_KEY or len(query) < 3:
        return {"suggestions": []}
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            resp = await client.post(
                "https://places.googleapis.com/v1/places:autocomplete",
                headers={"X-Goog-Api-Key": GOOGLE_PLACES_KEY, "Content-Type": "application/json"},
                json={"input": query, "includedRegionCodes": ["us"]},
            )
        data = resp.json()
        out = []
        for s in data.get("suggestions", []):
            pp = s.get("placePrediction") or {}
            sf = pp.get("structuredFormat") or {}
            out.append({
                "place_id": pp.get("placeId"),
                "main": (sf.get("mainText") or {}).get("text", ""),
                "secondary": (sf.get("secondaryText") or {}).get("text", ""),
                "description": (pp.get("text") or {}).get("text", ""),
            })
        return {"suggestions": out}
    except Exception:
        return {"suggestions": []}


@router.get("/place-details")
@limiter.limit(PLACES)
async def place_details(request: Request, place_id: str = Query(...)):
    """Resolve an autocomplete place_id to full address parts (street, city,
    state, zip, coordinates) so the app can autofill the whole address block."""
    pid = (place_id or "").strip()
    if not GOOGLE_PLACES_KEY or not pid:
        return {}
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            resp = await client.get(
                f"https://places.googleapis.com/v1/places/{pid}",
                headers={
                    "X-Goog-Api-Key": GOOGLE_PLACES_KEY,
                    "X-Goog-FieldMask": "addressComponents,location,formattedAddress",
                },
            )
        data = resp.json()
        comps = data.get("addressComponents", []) or []

        def part(*types: str):
            for c in comps:
                ctypes = c.get("types") or []
                if any(t in ctypes for t in types):
                    return c
            return {}

        num = part("street_number").get("longText", "")
        route = part("route").get("longText", "")
        street = " ".join(x for x in [num, route] if x).strip()
        city = part("locality", "sublocality", "postal_town").get("longText", "")
        state = part("administrative_area_level_1").get("shortText", "")
        zip_ = part("postal_code").get("longText", "")
        loc = data.get("location") or {}
        formatted = data.get("formattedAddress") or ""
        return {
            "address": street or (formatted.split(",")[0] if formatted else ""),
            "city": city,
            "state": state,
            "zip": zip_,
            "lat": loc.get("latitude"),
            "lng": loc.get("longitude"),
        }
    except Exception:
        return {}

# In-memory cache — keyed by rounded lat/lng, 30-minute TTL
_cache: dict[str, tuple[float, Any]] = {}
_CACHE_TTL = 1800

CHAIN_DOMAINS: dict[str, str] = {
    # Nationwide
    "walmart":          "walmart.com",
    "target":           "target.com",
    "costco":           "costco.com",
    "sam's club":       "samsclub.com",
    "whole foods":      "wholefoodsmarket.com",
    "trader joe":       "traderjoes.com",
    "aldi":             "aldi.us",
    "sprouts":          "sprouts.com",
    # Kroger family
    "kroger":           "kroger.com",
    "fred meyer":       "fredmeyer.com",
    "king soopers":     "kingsoopers.com",
    "ralph's":          "ralphs.com",
    "ralphs":           "ralphs.com",
    "fry's food":       "frysfood.com",
    "smith's":          "smithsfoodanddrug.com",
    "harris teeter":    "harristeeter.com",
    "qfc":              "qfc.com",
    "mariano":          "marianos.com",
    "pick n save":      "picknsave.com",
    "dillons":          "dillons.com",
    "food 4 less":      "food4less.com",
    # Albertsons
    "albertsons":       "albertsons.com",
    "safeway":          "safeway.com",
    "vons":             "vons.com",
    "jewel-osco":       "jewelosco.com",
    "jewel osco":       "jewelosco.com",
    "shaw's":           "shaws.com",
    "shaws":            "shaws.com",
    "acme market":      "acmemarkets.com",
    "randalls":         "randalls.com",
    "tom thumb":        "tomthumb.com",
    "united supermarket":"unitedtexas.com",
    "carrs":            "carrsqc.com",
    # Ahold Delhaize
    "stop & shop":      "stopandshop.com",
    "giant food":       "giantfood.com",
    "giant martin":     "giant.com",
    "giant":            "giantfood.com",
    "food lion":        "foodlion.com",
    "hannaford":        "hannaford.com",
    "tops market":      "topsmarkets.com",
    # Regional
    "publix":           "publix.com",
    "h-e-b":            "heb.com",
    "heb":              "heb.com",
    "meijer":           "meijer.com",
    "wegmans":          "wegmans.com",
    "hy-vee":           "hy-vee.com",
    "hyvee":            "hy-vee.com",
    "winco":            "wincofoods.com",
    "market basket":    "shopmarketbasket.com",
    "stater bros":      "staterbros.com",
    "winn-dixie":       "winndixie.com",
    "winn dixie":       "winndixie.com",
    "grocery outlet":   "groceryoutlet.com",
    "lidl":             "lidl.com",
    "bj's":             "bjs.com",
    "bjs":              "bjs.com",
    "fresh market":     "thefreshmarket.com",
    "brookshire":       "brookshires.com",
    "shoprite":         "shoprite.com",
    # Asian / Ethnic
    "h mart":           "hmart.com",
    "hmart":            "hmart.com",
    "99 ranch":         "99ranch.com",
    "seafood city":     "seafoodcity.com",
    "lotte plaza":      "lotteplazamarket.com",
    "patel brothers":   "patelbrothers.com",
    "mitsuwa":          "mitsuwa.com",
}


def _logo_url(name: str) -> str | None:
    nl = name.lower()
    for chain, domain in CHAIN_DOMAINS.items():
        if chain in nl:
            token = LOGO_DEV_TOKEN or "pk_aoZPFXbxSCyTFEYxt0WzQw"
            return f"https://img.logo.dev/{domain}?token={token}&size=200&format=png"
    return None


def _haversine(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    R = 3958.8
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlng / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _drive_min(miles: float) -> int:
    return max(1, round(miles * 1.35 / 28 * 60))


def _cache_get(key: str) -> Any | None:
    entry = _cache.get(key)
    if entry and time.time() - entry[0] < _CACHE_TTL:
        return entry[1]
    _cache.pop(key, None)
    return None


def _cache_set(key: str, data: Any) -> None:
    _cache[key] = (time.time(), data)


@router.get("/nearby")
async def nearby_stores(
    lat: float = Query(..., description="User latitude"),
    lng: float = Query(..., description="User longitude"),
    radius_miles: float = Query(15.0, le=30.0),
):
    if not GOOGLE_PLACES_KEY:
        raise HTTPException(status_code=503, detail="Places API not configured")

    # Round to ~1 km for cache key
    cache_key = f"{round(lat, 2)},{round(lng, 2)},{radius_miles}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    radius_m = radius_miles * 1609.34

    payload = {
        "includedTypes": ["grocery_store", "supermarket", "food_store", "asian_grocery_store", "department_store", "discount_store"],
        "maxResultCount": 20,
        "rankPreference": "DISTANCE",
        "locationRestriction": {
            "circle": {
                "center": {"latitude": lat, "longitude": lng},
                "radius": radius_m,
            }
        },
    }

    try:
        async with httpx.AsyncClient(timeout=12) as client:
            resp = await client.post(
                NEARBY_URL,
                json=payload,
                headers={
                    "Content-Type": "application/json",
                    "X-Goog-Api-Key": GOOGLE_PLACES_KEY,
                    "X-Goog-FieldMask": FIELD_MASK,
                },
            )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Places request failed: {str(exc)}")

    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Google Places error {resp.status_code}: {resp.text[:300]}")

    places = resp.json().get("places", [])

    stores = []
    for p in places:
        name = p.get("displayName", {}).get("text", "")
        loc = p.get("location", {})
        slat, slng = loc.get("latitude"), loc.get("longitude")
        if slat is None or slng is None:
            continue

        dist = _haversine(lat, lng, slat, slng)
        is_open = p.get("currentOpeningHours", {}).get("openNow")

        stores.append({
            "place_id":       p.get("id", ""),
            "name":           name,
            "address":        p.get("formattedAddress", ""),
            "lat":            slat,
            "lng":            slng,
            "distance_miles": round(dist, 1),
            "drive_minutes":  _drive_min(dist),
            "is_open":        is_open,
            "logo_url":       _logo_url(name),
        })

    stores.sort(key=lambda s: s["distance_miles"])
    result = {"stores": stores, "count": len(stores)}
    _cache_set(cache_key, result)
    return result
