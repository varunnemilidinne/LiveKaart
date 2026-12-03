"""Static security checks that run in CI (.github/workflows/security.yml). Exit 1 on any failure.

1. No admin check compares against the shared ADMIN_PASSWORD (admin = Supabase login + role + 2FA).
2. No website API route answers every origin (Access-Control-Allow-Origin: *).
3. No Supabase service-role or secret key is committed in tracked files, and the website/app use the
   publishable key, not the legacy anon JWT.
Run: python scripts/security/static_checks.py
"""
import re
import subprocess
import sys

files = subprocess.run(["git", "ls-files"], capture_output=True, text=True, check=True).stdout.split()
code = [f for f in files if f.endswith((".ts", ".tsx", ".py", ".js")) and "node_modules" not in f]
fail = []


def read(path):
    try:
        return open(path, encoding="utf-8", errors="ignore").read()
    except OSError:
        return ""


for f in code:
    src = read(f)
    if f.startswith("website/") and re.search(r"(===|!==|==)\s*(process\.env\.ADMIN_PASSWORD|PW\b)|ADMIN_PASSWORD\s*\?\?", src):
        fail.append(f"{f}: compares a request against the shared ADMIN_PASSWORD")
    if f.startswith("website/") and re.search(r"Access-Control-Allow-Origin['\"]?\s*:\s*['\"]\*['\"]", src):
        fail.append(f"{f}: Access-Control-Allow-Origin: * (use the allowlist in website/middleware.ts)")

for f in files:
    if f.endswith((".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".ttf", ".otf", ".woff", ".woff2", ".lock", ".aab", ".ipa")):
        continue
    src = read(f)
    if re.search(r"sb_secret_[A-Za-z0-9_-]{20,}", src):
        fail.append(f"{f}: contains a Supabase secret key (sb_secret_...)")
    for tok in re.findall(r"eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}", src):
        import base64, json
        try:
            role = json.loads(base64.urlsafe_b64decode(tok + "=" * (-len(tok) % 4))).get("role")
        except Exception:
            continue
        if role == "service_role":
            fail.append(f"{f}: contains a Supabase service_role JWT")
        elif role == "anon" and f.startswith(("website/", "mobile/")):
            fail.append(f"{f}: uses the legacy anon JWT key; use the sb_publishable_ key so legacy keys can stay off")

if fail:
    print(f"FAIL: {len(fail)} security problem(s):")
    for x in fail:
        print("  " + x)
    sys.exit(1)
print(f"ok: {len(code)} code files checked (admin auth, CORS, committed keys)")
