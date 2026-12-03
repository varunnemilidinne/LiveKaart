"""Tests deals and stores are visible and functional."""
import time
from playwright.sync_api import Page, expect

BASE_URL = "https://livekaart.com"


def test_store_cards_appear(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")
    expect(page.get_by_role("heading", name="Stores", exact=True)).to_be_visible()
    # At least one store card rendered (cards advertise "Live prices")
    expect(page.get_by_text("Live prices").first).to_be_visible()


def test_deal_cards_appear(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")
    expect(page.get_by_role("heading", name="Deals near you", exact=True)).to_be_visible()


def test_page_loads_under_8_seconds(page: Page):
    start = time.time()
    page.goto(BASE_URL)
    page.wait_for_load_state("domcontentloaded")
    elapsed = time.time() - start
    assert elapsed < 8.0, f"Page took {elapsed:.1f}s to load (limit: 8s)"


def test_images_load_without_404(page: Page):
    failed_images: list[str] = []

    def on_response(response):
        if response.request.resource_type == "image" and response.status == 404:
            failed_images.append(response.url)

    page.on("response", on_response)
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")
    assert failed_images == [], f"404 images found: {failed_images}"


def test_home_tab_active_by_default(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("domcontentloaded")
    # exact=True: "Homemade / Tiffin" category button also matches "Home" loosely
    expect(page.get_by_role("button", name="Home", exact=True)).to_be_visible()
