from fastapi import APIRouter
from fastapi.responses import HTMLResponse

router = APIRouter(tags=["Pages"])

_PRIVACY = """<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Privacy Policy – DesiDeals</title>
<style>body{font-family:sans-serif;max-width:800px;margin:40px auto;padding:0 20px;line-height:1.7;color:#333}
h1{color:#FF6F00}h2{margin-top:32px}</style></head><body>
<h1>Privacy Policy</h1>
<p><strong>Last updated: June 11, 2026</strong></p>
<p>DesiDeals ("we", "our", or "us") operates the DesiDeals mobile application. This page informs you of our policies regarding the collection, use, and disclosure of personal data.</p>

<h2>Information We Collect</h2>
<ul>
<li><strong>Account data:</strong> email address and name when you register.</li>
<li><strong>Order data:</strong> name, phone number, delivery address when you place an order.</li>
<li><strong>Usage data:</strong> deals you view, favorites, and searches — used to improve the app.</li>
<li><strong>Photos:</strong> deal photos uploaded by business owners are stored on our servers.</li>
</ul>

<h2>How We Use Your Information</h2>
<ul>
<li>To provide and operate the DesiDeals service.</li>
<li>To process your orders and payments (via Stripe — see Stripe's privacy policy).</li>
<li>To send order confirmation and status updates.</li>
<li>To improve the app and fix bugs.</li>
</ul>

<h2>Data Sharing</h2>
<p>We do not sell your personal data. We share data only with:</p>
<ul>
<li><strong>Stripe</strong> – for payment processing.</li>
<li><strong>Supabase</strong> – for database and authentication.</li>
<li>Business owners receive your name, phone, and delivery address for orders placed at their store.</li>
</ul>

<h2>Data Retention</h2>
<p>We retain your account data as long as your account is active. You may request deletion by emailing us.</p>

<h2>Your Rights</h2>
<p>You may request access to, correction of, or deletion of your personal data at any time.</p>

<h2>Children's Privacy</h2>
<p>DesiDeals is not directed at children under 13. We do not knowingly collect data from children.</p>

<h2>Changes</h2>
<p>We may update this policy and will notify users of significant changes via the app.</p>

<h2>Contact</h2>
<p>Email: <a href="mailto:support@desidaydeals.com">support@desidaydeals.com</a></p>
</body></html>"""

_TERMS = """<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Terms of Service – DesiDeals</title>
<style>body{font-family:sans-serif;max-width:800px;margin:40px auto;padding:0 20px;line-height:1.7;color:#333}
h1{color:#FF6F00}h2{margin-top:32px}</style></head><body>
<h1>Terms of Service</h1>
<p><strong>Last updated: June 11, 2026</strong></p>
<p>By using DesiDeals you agree to these Terms. Please read them carefully.</p>

<h2>Use of Service</h2>
<p>DesiDeals is a marketplace connecting consumers with local Desi grocery and restaurant deals. You must be 18+ to place orders.</p>

<h2>Accounts</h2>
<p>You are responsible for maintaining the security of your account. Provide accurate information when registering.</p>

<h2>Orders and Payments</h2>
<p>Orders are subject to availability and store confirmation. Payments are processed securely via Stripe. Refunds are handled on a case-by-case basis — contact support within 24 hours of order.</p>

<h2>Business Owners</h2>
<p>Business owners are responsible for the accuracy of deal listings, prices, and availability. Fraudulent listings will result in account termination.</p>

<h2>Prohibited Conduct</h2>
<ul>
<li>Posting false or misleading deals.</li>
<li>Attempting to circumvent payments.</li>
<li>Harassing other users.</li>
<li>Scraping or reverse-engineering the app.</li>
</ul>

<h2>Limitation of Liability</h2>
<p>DesiDeals is not liable for disputes between buyers and sellers. We provide the platform; transactions are between the consumer and the business.</p>

<h2>Termination</h2>
<p>We reserve the right to terminate accounts that violate these terms.</p>

<h2>Contact</h2>
<p>Email: <a href="mailto:support@desidaydeals.com">support@desidaydeals.com</a></p>
</body></html>"""


@router.get("/privacy", response_class=HTMLResponse)
async def privacy_policy():
    return _PRIVACY


@router.get("/terms", response_class=HTMLResponse)
async def terms_of_service():
    return _TERMS
