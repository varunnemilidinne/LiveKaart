"""
Regenerates scripts/ops/flyers/: six price images in different real-world
styles with known prices (labels.json). The daily doc_eval suite sends each
image to /deals/parse-photo and checks every price was read exactly.

Usage: pip install playwright && python -m playwright install chromium
       python scripts/ops/make_flyers.py
Real flyers can be added: drop a .png/.jpg in flyers/ and add its items to labels.json.
"""
import asyncio
import json
import os

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "flyers")

SETS = {
    "01_grid_flyer": [("Toor Dal 4 lb", r"toor|tur", 5.99), ("Basmati Rice 10 lb", r"basmati", 12.49), ("Paneer 14 oz", r"paneer", 3.99),
                      ("Ghee 32 oz", r"ghee", 14.99), ("Atta 20 lb", r"atta", 11.99), ("Okra 1 lb", r"okra", 1.79)],
    "02_chalkboard": [("Methi bunch", r"methi", 0.99), ("Curry leaves", r"curry", 1.49), ("Green chillies lb", r"chil", 2.29),
                      ("Coriander bunch", r"coriander|cilantro", 0.79), ("Mangoes box", r"mango", 24.99)],
    "03_price_table": [("Chana Dal 2 lb", r"chana", 3.49), ("Moong Dal 2 lb", r"moong|mung", 3.99), ("Urad Dal 2 lb", r"urad", 4.29),
                       ("Masoor Dal 4 lb", r"masoor", 6.49), ("Sona Masoori 20 lb", r"sona", 21.99), ("Jaggery 1 kg", r"jaggery|gur", 4.49),
                       ("Amul Butter 500 g", r"butter", 6.99)],
    "04_shelf_tags": [("Kesar Mango Pulp", r"pulp", 3.49), ("Parle-G biscuits", r"parle", 0.89), ("Haldiram Bhujia", r"bhujia", 2.99),
                      ("MDH Garam Masala", r"garam", 2.79)],
    "05_receipt": [("ONIONS 3LB", r"onion", 2.49), ("TOMATOES", r"tomato", 1.99), ("POTATOES 10LB", r"potato", 4.99),
                   ("GINGER", r"ginger", 3.29), ("GARLIC", r"garlic", 2.89), ("LEMONS 6CT", r"lemon", 2.00)],
    "06_crowded": [("Toor Dal 8 lb", r"toor|tur", 10.99), ("Rice Flour 2 lb", r"rice flour", 2.49), ("Besan 4 lb", r"besan|gram", 5.49),
                   ("Sugar 4 lb", r"sugar", 3.29), ("Tea 1 kg", r"tea", 9.99), ("Rajma 4 lb", r"rajma|kidney", 6.99),
                   ("Poha 2 lb", r"poha", 2.99), ("Sooji 4 lb", r"sooji|suji|semolina", 4.49)],
}
WAS = {"Kesar Mango Pulp": 4.99, "Parle-G biscuits": 1.29, "Haldiram Bhujia": 3.99, "MDH Garam Masala": 3.49}


def html(name, items):
    base = "<html><head><style>body{margin:0;font-family:Helvetica,Arial,sans-serif}</style></head><body>"
    if name == "01_grid_flyer":
        cells = "".join(f"<div style='background:#fff;border:3px solid #c62828;border-radius:10px;padding:14px;text-align:center'>"
                        f"<div style='font-size:22px;font-weight:700'>{n}</div><div style='font-size:46px;color:#c62828;font-weight:900'>${p:.2f}</div></div>"
                        for n, _, p in items)
        return base + ("<div style='background:#ffeb3b;padding:20px;width:760px'><h1 style='margin:0 0 12px;font-size:40px;color:#c62828'>"
                       "WEEKEND SPECIALS - Patel Grocers</h1><div style='display:grid;grid-template-columns:repeat(3,1fr);gap:12px'>"
                       + cells + "</div><p>Prices valid Fri-Sun while supplies last.</p></div></body></html>")
    if name == "02_chalkboard":
        rows = "".join(f"<div style='display:flex;justify-content:space-between;font-size:34px;margin:8px 0'><span>{n}</span><span>${p:.2f}</span></div>"
                       for n, _, p in items)
        return base + ("<div style='background:#1f2b24;color:#f4f1e8;padding:30px 40px;width:620px;font-family:\"Chalkboard SE\",\"Marker Felt\",cursive'>"
                       "<div style='font-size:44px;text-align:center;margin-bottom:10px'>Fresh today!</div>" + rows + "</div></body></html>")
    if name == "03_price_table":
        rows = "".join(f"<tr><td style='padding:8px;border:1px solid #999'>{n}</td><td style='padding:8px;border:1px solid #999;text-align:right'>{p:.2f}</td></tr>"
                       for n, _, p in items)
        return base + ("<div style='padding:24px;width:600px;background:#fff'><h2>Price list - week of Sept 22</h2>"
                       "<table style='border-collapse:collapse;font-size:20px;width:100%'><tr><th style='text-align:left;padding:8px;border:1px solid #999'>Item</th>"
                       "<th style='padding:8px;border:1px solid #999'>Price (USD)</th></tr>" + rows + "</table></div></body></html>")
    if name == "04_shelf_tags":
        tags = "".join(f"<div style='border:2px solid #333;background:#fffde7;padding:12px;width:300px'><div style='font-size:20px;font-weight:700'>{n}</div>"
                       f"<div style='font-size:16px;color:#555'>Was <s>${WAS[n]:.2f}</s></div><div style='font-size:40px;font-weight:900;color:#d32f2f'>NOW ${p:.2f}</div></div>"
                       for n, _, p in items)
        return base + "<div style='display:grid;grid-template-columns:repeat(2,320px);gap:14px;padding:20px;background:#eee'>" + tags + "</div></body></html>"
    if name == "05_receipt":
        rows = "".join(f"<div style='display:flex;justify-content:space-between'><span>{n}</span><span>{p:.2f}</span></div>" for n, _, p in items)
        total = sum(p for _, _, p in items)
        return base + ("<div style='font-family:Courier,monospace;font-size:20px;width:380px;padding:24px;background:#fafafa'>"
                       "<div style='text-align:center'>APNA BAZAR<br>EDISON NJ</div><hr>" + rows +
                       f"<hr><div style='display:flex;justify-content:space-between'><b>TOTAL</b><b>{total:.2f}</b></div></div></body></html>")
    cells = "".join(f"<div style='background:{bg};padding:8px;transform:rotate({rot}deg)'><div style='font-size:15px'>{n}</div>"
                    f"<div style='font-size:26px;font-weight:900'>${p:.2f}</div></div>"
                    for (n, _, p), bg, rot in zip(items, ["#ffcdd2", "#c8e6c9", "#bbdefb", "#fff9c4"] * 3, [-3, 2, -1, 3, 0, -2, 1, 2]))
    return base + ("<div style='width:640px;padding:14px;background:#fff'><div style='font-size:30px;font-weight:900;color:#1565c0'>MEGA SALE</div>"
                   "<div style='display:grid;grid-template-columns:repeat(4,1fr);gap:10px'>" + cells + "</div>"
                   "<p style='font-size:11px'>Limit 2 per customer. Not responsible for typographical errors.</p></div></body></html>")


async def main():
    from playwright.async_api import async_playwright
    os.makedirs(D, exist_ok=True)
    labels = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(device_scale_factor=1.5)
        for name, items in SETS.items():
            await pg.set_content(html(name, items))
            el = await pg.query_selector("body > div")
            await el.screenshot(path=os.path.join(D, name + ".png"))
            labels[name + ".png"] = [{"name": n, "match": rx, "price": pr} for n, rx, pr in items]
        await b.close()
    json.dump({"about": "Synthetic price images with known prices. Shelf tags must be read as the NOW price, not the WAS price. "
               "The receipt TOTAL is not an item.", "images": labels}, open(os.path.join(D, "labels.json"), "w"), indent=1)
    print(sum(len(v) for v in labels.values()), "labeled prices in", len(labels), "images")


if __name__ == "__main__":
    asyncio.run(main())
