"""Tests login, signup, and admin auth flows."""
from playwright.sync_api import Page, expect

BASE_URL = "https://livekaart.com"


def test_login_page_loads(page: Page):
    page.goto(f"{BASE_URL}/login")
    page.wait_for_load_state("domcontentloaded")
    expect(page.locator("input[type='email']")).to_be_visible()
    expect(page.locator("input[type='password']")).to_be_visible()


def test_login_wrong_password_shows_error(page: Page):
    page.goto(f"{BASE_URL}/login")
    page.wait_for_load_state("domcontentloaded")
    page.fill("input[type='email']", "wrong@example.com")
    page.fill("input[type='password']", "wrongpassword")
    # exact=True: page also has a "Sign in with a code instead" button
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.wait_for_timeout(2000)
    assert "/login" in page.url or page.get_by_text("Invalid", exact=False).is_visible()


def test_signup_page_loads(page: Page):
    page.goto(f"{BASE_URL}/signup")
    page.wait_for_load_state("domcontentloaded")
    # Signup shows a role selector first — pick the shopper role
    shopper_btn = page.get_by_role("button", name="Shop and Compare")
    if shopper_btn.is_visible():
        shopper_btn.click()
        page.wait_for_timeout(300)
    expect(page.locator("input[type='email']")).to_be_visible()


def test_admin_login_page_loads(page: Page):
    page.goto(f"{BASE_URL}/admin/login")
    page.wait_for_load_state("domcontentloaded")
    expect(page.get_by_role("textbox", name="Password")).to_be_visible()


def test_admin_wrong_password_rejected(page: Page):
    page.goto(f"{BASE_URL}/admin/login")
    page.fill("input[type='password']", "wrongpassword")
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.wait_for_timeout(1500)
    assert "/admin/login" in page.url


def test_admin_redirects_unauthenticated(page: Page):
    page.goto(f"{BASE_URL}/admin")
    page.wait_for_url("**/admin/login", timeout=5000)
    assert "/admin/login" in page.url
