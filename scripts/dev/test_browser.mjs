import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'fs';
import path from 'path';

const SCREENSHOTS_DIR = '/tmp/lk_test_screenshots';
mkdirSync(SCREENSHOTS_DIR, { recursive: true });

let stepCount = 0;
async function shot(page, label) {
  stepCount++;
  const filename = `${String(stepCount).padStart(3, '0')}_${label.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
  const filepath = path.join(SCREENSHOTS_DIR, filename);
  await page.screenshot({ path: filepath, fullPage: true });
  console.log(`SCREENSHOT::${filepath}::${label}`);
  return filepath;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
  });
  const page = await context.newPage();

  // Capture console errors
  const consoleErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => consoleErrors.push(`PAGE ERROR: ${err.message}`));

  console.log('\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('ROLE 1: CUSTOMER / USER');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  // ── 1. Homepage ──────────────────────────────────────────────────────────────
  await page.goto('https://livekaart.com', { waitUntil: 'networkidle' });
  await shot(page, 'homepage');
  console.log('PAGE: Homepage loaded');

  // ── 2. Login page ────────────────────────────────────────────────────────────
  await page.goto('https://livekaart.com/login', { waitUntil: 'networkidle' });
  await shot(page, 'login_page');
  console.log('PAGE: Login page');

  // ── 3. Fill credentials ──────────────────────────────────────────────────────
  try {
    await page.fill('input[type="email"], input[name="email"], input[placeholder*="email" i]', 'admin@example.com');
    await page.fill('input[type="password"], input[name="password"], input[placeholder*="password" i]', 'Varun@123');
    await shot(page, 'login_filled');
    console.log('ACTION: Credentials filled');

    await page.click('button[type="submit"], button:has-text("Sign in"), button:has-text("Login"), button:has-text("Log in")');
    await page.waitForTimeout(3000);
    await shot(page, 'after_login');
    console.log(`PAGE: After login — URL: ${page.url()}`);
  } catch (e) {
    await shot(page, 'login_error');
    console.log(`ERROR during login: ${e.message}`);
  }

  // ── 4. Profile page ──────────────────────────────────────────────────────────
  await page.goto('https://livekaart.com/profile', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  await shot(page, 'profile_page');
  console.log(`PAGE: Profile — URL: ${page.url()}`);

  // ── 5. Homepage logged in ────────────────────────────────────────────────────
  await page.goto('https://livekaart.com', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  await shot(page, 'homepage_logged_in');
  console.log('PAGE: Homepage while logged in');

  // ── 6. Search / browse deals ─────────────────────────────────────────────────
  // Try searching for something
  const searchInput = await page.$('input[placeholder*="search" i], input[placeholder*="find" i], input[placeholder*="deal" i]');
  if (searchInput) {
    await searchInput.fill('basmati rice');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    await shot(page, 'search_results');
    console.log('ACTION: Searched for "basmati rice"');
  } else {
    console.log('MISSING: No search input found on homepage');
    await shot(page, 'homepage_no_search');
  }

  // ── 7. Store portal (Business Owner entry point) ─────────────────────────────
  console.log('\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('ROLE 2: BUSINESS OWNER');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  await page.goto('https://livekaart.com/store-portal', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  await shot(page, 'store_portal');
  console.log(`PAGE: Store portal — URL: ${page.url()}`);

  // ── 8. List your store page ──────────────────────────────────────────────────
  await page.goto('https://livekaart.com/list-your-store', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  await shot(page, 'list_your_store');
  console.log(`PAGE: List Your Store — URL: ${page.url()}`);

  // ── 9. Admin panel ────────────────────────────────────────────────────────────
  console.log('\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('ROLE 3: ADMIN');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  await page.goto('https://livekaart.com/admin', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  await shot(page, 'admin_login');
  console.log(`PAGE: Admin login — URL: ${page.url()}`);

  // Fill admin password
  try {
    const pwField = await page.$('input[type="password"]');
    if (pwField) {
      await pwField.fill('LiveKaart@Admin2026!');
      await shot(page, 'admin_password_filled');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(3000);
      await shot(page, 'admin_dashboard');
      console.log(`PAGE: Admin after login — URL: ${page.url()}`);

      // Navigate all admin sections
      const adminPages = [
        ['https://livekaart.com/admin/deals', 'admin_deals'],
        ['https://livekaart.com/admin/stores', 'admin_stores'],
        ['https://livekaart.com/admin/requests', 'admin_requests'],
        ['https://livekaart.com/admin/users', 'admin_users'],
        ['https://livekaart.com/admin/analytics', 'admin_analytics'],
        ['https://livekaart.com/admin/agents', 'admin_agents'],
        ['https://livekaart.com/admin/broadcast', 'admin_broadcast'],
        ['https://livekaart.com/admin/bulk-upload', 'admin_bulk_upload'],
        ['https://livekaart.com/admin/flyers', 'admin_flyers'],
        ['https://livekaart.com/admin/products', 'admin_products'],
      ];

      for (const [url, label] of adminPages) {
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForTimeout(2000);
        await shot(page, label);
        console.log(`PAGE: ${label} — URL: ${page.url()}`);
      }
    } else {
      console.log('MISSING: No password field on admin page');
    }
  } catch (e) {
    await shot(page, 'admin_error');
    console.log(`ERROR in admin: ${e.message}`);
  }

  // ── 10. Console errors summary ───────────────────────────────────────────────
  if (consoleErrors.length > 0) {
    console.log('\nCONSOLE ERRORS CAPTURED:');
    consoleErrors.slice(0, 20).forEach(e => console.log('  ' + e));
  }

  await browser.close();
  console.log('\nDONE. Screenshots saved to: ' + SCREENSHOTS_DIR);
}

main().catch(console.error);
