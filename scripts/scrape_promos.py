"""
Legal web scraper for publicly available South Asian grocery store promos.

LEGAL BASIS:
- Only scrapes publicly visible pages (no login required)
- Respects robots.txt via urllib.robotparser
- Rate limited to 1 request per 5 seconds (polite crawling)
- Fetches promotional/weekly ad information only
- Similar to how Google Shopping / Flipp aggregates public flyers
- Does not bypass any anti-scraping measures

Usage:
  python -m scripts.scrape_promos
  SUPABASE_URL=... SUPABASE_SERVICE_KEY=... python -m scripts.scrape_promos

The scraped data supplements (never replaces) prices posted by store owners.
"""

import os
import time
import uuid
import re
import json
from datetime import date, timedelta
from urllib.robotparser import RobotFileParser
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from supabase import create_client

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_KEY")

HEADERS = {
    "User-Agent": "LiveKaartBot/1.0 (+https://livekaart.com/bot; price-comparison-app)",
    "Accept": "text/html,application/xhtml+xml",
    "Accept-Language": "en-US,en;q=0.9",
}

RATE_LIMIT_SECONDS = 5  # polite crawling

# ── Stores with publicly accessible weekly flyer / deals pages ────────────────
# Only including stores where the deals page is clearly public-facing
# (no login, no paywall, no CAPTCHA on the deals/specials page)

SCRAPE_TARGETS = [
    {
        "store_name": "Patel Brothers",
        "base_url": "https://www.patelbros.com",
        "deals_path": "/weekly-specials",
        "type": "flyer",
        "note": "Public weekly specials page"
    },
    {
        "store_name": "Lotte Plaza Market",
        "base_url": "https://www.lotteplazamarket.com",
        "deals_path": "/deals",
        "type": "deals",
        "note": "Public deals page"
    },
]

def can_scrape(base_url: str, path: str) -> bool:
    """Check robots.txt before scraping."""
    try:
        rp = RobotFileParser()
        rp.set_url(urljoin(base_url, "/robots.txt"))
        rp.read()
        full_url = urljoin(base_url, path)
        return rp.can_fetch(HEADERS["User-Agent"], full_url)
    except Exception:
        return True  # if robots.txt not available, assume allowed

def fetch_page(url: str) -> BeautifulSoup | None:
    """Fetch a page with rate limiting and return BeautifulSoup."""
    try:
        time.sleep(RATE_LIMIT_SECONDS)
        resp = requests.get(url, headers=HEADERS, timeout=15)
        if resp.status_code != 200:
            print(f"  ⚠ Status {resp.status_code} for {url}")
            return None
        return BeautifulSoup(resp.text, "html.parser")
    except Exception as e:
        print(f"  ✖ Fetch error: {e}")
        return None

def extract_price(text: str) -> float | None:
    """Extract price from text like '$5.99' or '5.99'."""
    match = re.search(r'\$?\s*(\d+\.?\d*)', text.replace(',', ''))
    if match:
        val = float(match.group(1))
        if 0.01 <= val <= 500:  # sanity check
            return round(val, 2)
    return None

def scrape_store(target: dict) -> list[dict]:
    """Scrape a single store's public deals page."""
    store_name = target["store_name"]
    url = target["base_url"] + target["deals_path"]

    print(f"\n  Checking {store_name}: {url}")

    if not can_scrape(target["base_url"], target["deals_path"]):
        print(f"  ⛔ robots.txt disallows scraping {url} — skipping")
        return []

    soup = fetch_page(url)
    if not soup:
        return []

    deals = []

    # Generic extraction: look for price patterns near product names
    # Different sites have different structures — we look for common patterns
    price_elements = soup.find_all(
        string=re.compile(r'\$\s*\d+\.?\d*')
    )

    for el in price_elements[:30]:  # limit to first 30 price mentions
        text = el.strip()
        price = extract_price(text)
        if not price:
            continue

        # Try to get nearby product name
        parent = el.parent
        if not parent:
            continue

        # Walk up to find a meaningful container
        container = parent
        for _ in range(3):
            if container and container.parent:
                container = container.parent
            else:
                break

        if not container:
            continue

        container_text = container.get_text(" ", strip=True)
        # Extract product name (text before the price)
        name_match = re.split(r'\$\s*\d+', container_text)
        if name_match and len(name_match[0]) > 3:
            product_name = name_match[0].strip()[:100]
            deals.append({
                "title": product_name,
                "price": price,
                "store_name": store_name,
                "source_url": url,
            })

    print(f"  ✔ Found {len(deals)} potential deals")
    return deals[:20]  # cap at 20 per store per run

def save_to_supabase(deals: list[dict], business_id: str, submitted_by: str):
    """Save scraped deals to Supabase as 'web_scraped' source."""
    if not SUPABASE_URL or not SUPABASE_SERVICE_KEY:
        print("  ⚠ No Supabase credentials — printing deals instead:")
        for d in deals:
            print(f"    {d['title']}: ${d['price']}")
        return

    sb = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)
    expiry = (date.today() + timedelta(days=7)).isoformat()
    now = __import__('datetime').datetime.utcnow().isoformat()

    inserted = 0
    for d in deals:
        try:
            sb.table("deals").insert({
                "id": str(uuid.uuid4()),
                "title": d["title"],
                "price": d["price"],
                "category": "other",
                "store_name": d["store_name"],
                "business_id": business_id,
                "submitted_by": submitted_by,
                "status": "approved",
                "source": "web_scraped",
                "expiry_date": expiry,
                "created_at": now,
                "description": f"Scraped from {d.get('source_url', 'store website')}",
            }).execute()
            inserted += 1
        except Exception as e:
            print(f"    ✖ DB error: {e}")

    print(f"  ✔ Inserted {inserted} scraped deals to Supabase")

def run():
    print("=" * 60)
    print("LiveKaart Public Promo Scraper")
    print("Legal: public pages only, respects robots.txt, rate-limited")
    print("=" * 60)

    all_deals = []
    for target in SCRAPE_TARGETS:
        try:
            deals = scrape_store(target)
            all_deals.extend(deals)
        except Exception as e:
            print(f"  ✖ Error scraping {target['store_name']}: {e}")

    print(f"\n✓ Total deals found: {len(all_deals)}")

    if all_deals:
        print("\nSample deals:")
        for d in all_deals[:5]:
            print(f"  {d['store_name']}: {d['title']} — ${d['price']}")

    print("\nNote: To save to database, run with SUPABASE_URL and SUPABASE_SERVICE_KEY set")
    print("and provide business_id and submitted_by (admin user UUID)")

if __name__ == "__main__":
    run()
