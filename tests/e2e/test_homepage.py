"""Tests the public-facing livekaart.com homepage."""
import re
from playwright.sync_api import Page, expect

BASE_URL = "https://livekaart.com"


def test_homepage_loads(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("domcontentloaded")
    expect(page).to_have_title(re.compile("LiveKaart", re.IGNORECASE))


def test_logo_visible(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("domcontentloaded")
    logo = page.get_by_alt_text("LiveKaart").first
    expect(logo).to_be_visible()


def test_hero_text_visible(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("domcontentloaded")
    expect(
        page.get_by_role("heading", name=re.compile("grocery deals", re.IGNORECASE))
    ).to_be_visible()


def test_stores_section_visible(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("domcontentloaded")
    expect(page.get_by_role("heading", name="Stores", exact=True)).to_be_visible()


def test_deals_section_visible(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")
    expect(page.get_by_role("heading", name="Deals near you", exact=True)).to_be_visible()


def test_tabs_visible(page: Page):
    page.goto(BASE_URL)
    page.wait_for_load_state("domcontentloaded")
    expect(page.get_by_role("button", name="Home", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="All Stores", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Events", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Deals", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Flyers", exact=True)).to_be_visible()


def test_no_console_errors(page: Page):
    critical_errors: list[str] = []

    def on_console(msg):
        if msg.type == "error":
            text = msg.text
            # Ignore expected 3rd-party and image load errors
            ignored = ["logo.dev", "clearbit", "favicon", "net::ERR", "Failed to load resource"]
            if not any(ig in text for ig in ignored):
                critical_errors.append(text)

    page.on("console", on_console)
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")
    assert critical_errors == [], f"Console errors: {critical_errors}"
