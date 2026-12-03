"""
App Store Connect and Google Play data for the dashboard.

Apple and Google publish crash rates, ratings and release state about once a
day, so this runs from the daily cron (and at most every 6 hours on demand)
and caches the result in ops_kv under the key 'stores'.

Environment variables (all optional; each store is skipped until its keys exist):
  ASC_ISSUER_ID, ASC_KEY_ID, ASC_PRIVATE_KEY   App Store Connect API key (.p8 text)
  ASC_APP_ID                                   default 6781018583
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON             full service-account JSON
  PLAY_PACKAGE                                 default com.livekaart.app
"""
import csv
import gzip
import io
import json
import os
import time
from datetime import datetime, timedelta, timezone

import httpx
import jwt

ASC = "https://api.appstoreconnect.apple.com"
REPORTING = "https://playdeveloperreporting.googleapis.com/v1beta1"
PUBLISHER = "https://androidpublisher.googleapis.com/androidpublisher/v3"


def _env_key(name: str) -> str:
    return os.environ.get(name, "").strip().replace("\\n", "\n")


# ─── Apple ────────────────────────────────────────────────────────────────

def asc_token() -> str | None:
    iss, kid, key = _env_key("ASC_ISSUER_ID"), _env_key("ASC_KEY_ID"), _env_key("ASC_PRIVATE_KEY")
    if not (iss and kid and key):
        return None
    now = int(time.time())
    return jwt.encode({"iss": iss, "iat": now, "exp": now + 15 * 60, "aud": "appstoreconnect-v1"},
                      key, algorithm="ES256", headers={"kid": kid, "typ": "JWT"})


def _sum_col(rows: list[dict], word: str) -> float | None:
    cols = [c for c in (rows[0].keys() if rows else []) if word.lower() in c.lower()]
    if not cols:
        return None
    total = 0.0
    for r in rows:
        try:
            total += float(r[cols[0]] or 0)
        except Exception:
            pass
    return total


async def _asc_report_rows(c: httpx.AsyncClient, h: dict, report_id: str, days: int = 7) -> list[dict]:
    inst = (await c.get(f"{ASC}/v1/analyticsReports/{report_id}/instances",
                        params={"filter[granularity]": "DAILY", "limit": days}, headers=h)).json().get("data", [])
    rows: list[dict] = []
    for i in inst[:days]:
        segs = (await c.get(f"{ASC}/v1/analyticsReportInstances/{i['id']}/segments", headers=h)).json().get("data", [])
        for s in segs:
            url = s.get("attributes", {}).get("url")
            if not url:
                continue
            raw = (await c.get(url)).content
            try:
                raw = gzip.decompress(raw)
            except Exception:
                pass
            rows += list(csv.DictReader(io.StringIO(raw.decode("utf-8", "replace")), delimiter="\t"))
    return rows


async def apple() -> dict:
    tok = asc_token()
    if not tok:
        return {"configured": False}
    app_id = os.environ.get("ASC_APP_ID", "6781018583").strip()
    h = {"Authorization": f"Bearer {tok}"}
    out: dict = {"configured": True}
    async with httpx.AsyncClient(timeout=30) as c:
        try:
            v = (await c.get(f"{ASC}/v1/apps/{app_id}/appStoreVersions", params={"limit": 3}, headers=h)).json()
            out["versions"] = [{"version": d["attributes"].get("versionString"),
                                "state": d["attributes"].get("appVersionState") or d["attributes"].get("appStoreState")}
                               for d in v.get("data", [])]
        except Exception as e:
            out["versions_error"] = type(e).__name__
        try:
            rv = (await c.get(f"{ASC}/v1/apps/{app_id}/customerReviews",
                              params={"sort": "-createdDate", "limit": 200}, headers=h)).json().get("data", [])
            ratings = [d["attributes"]["rating"] for d in rv if d.get("attributes", {}).get("rating")]
            week = datetime.now(timezone.utc) - timedelta(days=7)
            recent = [d for d in rv if datetime.fromisoformat(d["attributes"]["createdDate"].replace("Z", "+00:00")) >= week]
            out["reviews"] = {"count_recent": len(recent), "avg_recent_200": round(sum(ratings) / len(ratings), 2) if ratings else None,
                              "low_recent": [d["attributes"].get("title", "")[:80] for d in recent if d["attributes"].get("rating", 5) <= 2][:5]}
        except Exception as e:
            out["reviews_error"] = type(e).__name__
        # Analytics reports: crashes and sessions. Needs an ONGOING report request,
        # created once (Admin key). Apple starts publishing 1-2 days later.
        try:
            reqs = (await c.get(f"{ASC}/v1/apps/{app_id}/analyticsReportRequests", headers=h)).json().get("data", [])
            ongoing = [r for r in reqs if r.get("attributes", {}).get("accessType") == "ONGOING"]
            if not ongoing:
                body = {"data": {"type": "analyticsReportRequests", "attributes": {"accessType": "ONGOING"},
                                 "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}}
                r = await c.post(f"{ASC}/v1/analyticsReportRequests", json=body, headers=h)
                out["analytics"] = {"status": "requested" if r.status_code in (200, 201) else f"request failed ({r.status_code})"}
            else:
                rid = ongoing[0]["id"]
                reps = (await c.get(f"{ASC}/v1/analyticsReportRequests/{rid}/reports",
                                    params={"filter[category]": "APP_USAGE", "limit": 50}, headers=h)).json().get("data", [])
                by_name = {r["attributes"]["name"]: r["id"] for r in reps}
                crash_id = next((i for n, i in by_name.items() if "crash" in n.lower()), None)
                sess_id = next((i for n, i in by_name.items() if "session" in n.lower()), None)
                a: dict = {"status": "ok", "reports": sorted(by_name)[:20]}
                if crash_id and sess_id:
                    crashes = _sum_col(await _asc_report_rows(c, h, crash_id), "crash")
                    sessions = _sum_col(await _asc_report_rows(c, h, sess_id), "session")
                    a.update({"crashes_7d": crashes, "sessions_7d": sessions,
                              "crash_free_sessions": round(100 * (1 - crashes / sessions), 3) if crashes is not None and sessions else None})
                else:
                    a["status"] = "waiting for Apple to publish the first reports"
                out["analytics"] = a
        except Exception as e:
            out["analytics_error"] = type(e).__name__
    return out


# ─── Google ───────────────────────────────────────────────────────────────

async def google_token(c: httpx.AsyncClient) -> str | None:
    raw = os.environ.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON", "").strip()
    if not raw:
        return None
    sa = json.loads(raw)
    now = int(time.time())
    assertion = jwt.encode({
        "iss": sa["client_email"],
        "scope": "https://www.googleapis.com/auth/playdeveloperreporting https://www.googleapis.com/auth/androidpublisher",
        "aud": sa.get("token_uri", "https://oauth2.googleapis.com/token"), "iat": now, "exp": now + 3600,
    }, sa["private_key"], algorithm="RS256")
    r = await c.post(sa.get("token_uri", "https://oauth2.googleapis.com/token"),
                     data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion})
    return r.json().get("access_token")


def _dec(row: dict, metric: str):
    for m in row.get("metrics", []):
        if m.get("metric") == metric:
            v = (m.get("decimalValue") or {}).get("value")
            return float(v) if v is not None else None
    return None


async def _metric_set(c, h, pkg: str, name: str, metrics: list[str], days: int = 28) -> list[dict]:
    info = (await c.get(f"{REPORTING}/apps/{pkg}/{name}", headers=h)).json()
    fresh = next((f for f in info.get("freshnessInfo", {}).get("freshnesses", [])
                  if f.get("aggregationPeriod") == "DAILY"), None)
    if not fresh:
        return []
    end = fresh["latestEndTime"]
    end_d = datetime(end["year"], end["month"], end["day"])
    start_d = end_d - timedelta(days=days)
    tz = end.get("timeZone", {"id": "America/Los_Angeles"})
    body = {"timelineSpec": {"aggregationPeriod": "DAILY",
                             "startTime": {"year": start_d.year, "month": start_d.month, "day": start_d.day, "timeZone": tz},
                             "endTime": {"year": end_d.year, "month": end_d.month, "day": end_d.day, "timeZone": tz}},
            "metrics": metrics}
    rows = (await c.post(f"{REPORTING}/apps/{pkg}/{name}:query", json=body, headers=h)).json().get("rows", [])
    return [{"day": f'{r["startTime"]["year"]}-{r["startTime"]["month"]:02d}-{r["startTime"]["day"]:02d}',
             **{m: _dec(r, m) for m in metrics}} for r in rows]


async def google() -> dict:
    pkg = os.environ.get("PLAY_PACKAGE", "com.livekaart.app").strip()
    out: dict = {}
    async with httpx.AsyncClient(timeout=30) as c:
        try:
            tok = await google_token(c)
        except Exception as e:
            return {"configured": True, "error": f"auth failed: {type(e).__name__}"}
        if not tok:
            return {"configured": False}
        out["configured"] = True
        h = {"Authorization": f"Bearer {tok}"}
        try:
            out["crash"] = await _metric_set(c, h, pkg, "crashRateMetricSet", ["crashRate", "userPerceivedCrashRate", "distinctUsers"])
        except Exception as e:
            out["crash_error"] = type(e).__name__
        try:
            out["anr"] = await _metric_set(c, h, pkg, "anrRateMetricSet", ["anrRate", "userPerceivedAnrRate", "distinctUsers"])
        except Exception as e:
            out["anr_error"] = type(e).__name__
        try:
            issues = (await c.get(f"{REPORTING}/apps/{pkg}/errorIssues:search", params={"pageSize": 10}, headers=h)).json()
            out["top_issues"] = [{"cause": i.get("cause", "")[:160], "type": i.get("type"),
                                  "users": i.get("distinctUsers"), "reports": i.get("errorReportCount"),
                                  "first_version": (i.get("firstAppVersion") or {}).get("versionCode")}
                                 for i in issues.get("errorIssues", [])]
        except Exception as e:
            out["issues_error"] = type(e).__name__
        try:
            rv = (await c.get(f"{PUBLISHER}/applications/{pkg}/reviews", params={"maxResults": 100}, headers=h)).json()
            stars = [cm["userComment"]["starRating"] for r in rv.get("reviews", []) for cm in r.get("comments", [])
                     if "userComment" in cm]
            out["reviews"] = {"count_recent": len(stars), "avg_recent": round(sum(stars) / len(stars), 2) if stars else None}
        except Exception as e:
            out["reviews_error"] = type(e).__name__
        try:  # read the production track inside a throwaway edit, then delete the edit
            edit = (await c.post(f"{PUBLISHER}/applications/{pkg}/edits", headers=h)).json()
            eid = edit.get("id")
            if eid:
                tr = (await c.get(f"{PUBLISHER}/applications/{pkg}/edits/{eid}/tracks/production", headers=h)).json()
                out["production"] = [{"versions": rel.get("versionCodes"), "status": rel.get("status"),
                                      "fraction": rel.get("userFraction"), "name": rel.get("name")}
                                     for rel in tr.get("releases", [])]
                await c.delete(f"{PUBLISHER}/applications/{pkg}/edits/{eid}", headers=h)
        except Exception as e:
            out["track_error"] = type(e).__name__
    return out


async def refresh() -> dict:
    data = {"apple": {}, "google": {}, "updated": time.time()}
    try:
        data["apple"] = await apple()
    except Exception as e:
        data["apple"] = {"configured": True, "error": type(e).__name__}
    try:
        data["google"] = await google()
    except Exception as e:
        data["google"] = {"configured": True, "error": type(e).__name__}
    return data
