#!/usr/bin/env python3
"""Refresh the Space page's core panels from public NASA and NOAA sources.

The script updates only the fields the page reads. If one source fails, the
other files are still written, and the failed file keeps its previous data.
"""
from __future__ import annotations

import email.utils
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

UA = {"User-Agent": "XieCast/1.0 (public data capture; contact via xiecast.com)"}
DATA = "data"


def get(url, timeout=30):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def get_json(url, timeout=30):
    return json.loads(get(url, timeout))


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read(name):
    with open(f"{DATA}/{name}") as f:
        return json.load(f)


def write(name, payload):
    with open(f"{DATA}/{name}", "w") as f:
        json.dump(payload, f, indent=2)
        f.write("\n")
    print(f"{DATA}/{name} written")


def iso_from_published(value):
    try:
        return datetime.strptime(value, "%Y-%b-%d %H:%M").replace(tzinfo=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (TypeError, ValueError):
        return value


def kp_band(kp):
    if kp >= 9:
        return "Extreme", "G5"
    if kp >= 8:
        return "Severe", "G4"
    if kp >= 7:
        return "Strong", "G3"
    if kp >= 6:
        return "Moderate", "G2"
    if kp >= 5:
        return "Minor", "G1"
    if kp >= 4:
        return "Unsettled", "G0"
    return "Quiet", "G0"


def kp_block(row):
    start = datetime.fromisoformat(row["time_tag"]).replace(tzinfo=timezone.utc)
    end = start.timestamp() + 3 * 3600
    end_dt = datetime.fromtimestamp(end, timezone.utc)
    kp = float(row["Kp"])
    band, g = kp_band(kp)
    return {
        "start_utc": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "end_utc": end_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "label": start.strftime("%H") + "–" + end_dt.strftime("%H") + " UTC",
        "day_label": start.strftime("%a %d %b"),
        "kp": kp,
        "band": band,
        "g_scale": g,
        "g_scale_name": None,
    }


def asteroids():
    url = ("https://ssd-api.jpl.nasa.gov/cad.api?date-min=now&date-max=%2B30"
           "&dist-max=0.2&limit=50&sort=dist")
    d = get_json(url)
    fields = d.get("fields", [])
    rows = []
    for raw in d.get("data", []) or []:
        rec = dict(zip(fields, raw))
        dist_au = float(rec["dist"]) if rec.get("dist") else None
        rows.append({
            "designation": rec.get("des"),
            "fullname": rec.get("des"),
            "approach_time_utc": iso_from_published(rec.get("cd")),
            "approach_time_as_published": rec.get("cd"),
            "miss_distance_km": round(dist_au * 149_597_870.7) if dist_au is not None else None,
            "miss_distance_ld": round(dist_au * 389.17, 2) if dist_au is not None else None,
            "miss_distance_min_ld": round(float(rec["dist_min"]) * 389.17, 2) if rec.get("dist_min") else None,
            "miss_distance_max_ld": round(float(rec["dist_max"]) * 389.17, 2) if rec.get("dist_max") else None,
            "relative_velocity_km_s": round(float(rec["v_rel"]), 2) if rec.get("v_rel") else None,
            "absolute_magnitude_h": rec.get("h"),
            "diameter_m": None,
            "diameter_range_m": None,
            "diameter_status": "not published",
            "time_uncertainty_as_published": rec.get("t_sigma_f"),
        })
    closest = rows[0] if rows else None
    within_1 = sum(1 for r in rows if (r.get("miss_distance_ld") or 99) <= 1)
    within_75 = sum(1 for r in rows if (r.get("miss_distance_ld") or 99) <= 7.5)
    payload = read("asteroids.json")
    payload.update({
        "status": "ok" if rows else "empty",
        "generated_utc": now(),
        "source": "NASA/JPL CNEOS Close Approach Data API (version 1.5)",
        "window": {"days": 30, "max_distance_au": 0.2},
        "summary": {
            "total_approaches": len(rows),
            "within_1_ld": within_1,
            "within_7_5_ld": within_75,
            "closest_this_week": closest,
            "closest_overall": closest,
        },
        "approaches": rows,
    })
    write("asteroids.json", payload)


def aurora():
    rows = get_json("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json")
    blocks = [kp_block(r) for r in rows[-24:]]
    latest = blocks[-1] if blocks else None
    peak = max(blocks, key=lambda b: b["kp"]) if blocks else None
    summary = {}
    try:
        wind = get_json("https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json")
        active = [r for r in wind if r.get("active")] or wind
        rec = active[-1] if active else {}
        summary.update({
            "measured_at": rec.get("time_tag"),
            "feed_source": rec.get("source") or "DSCOVR/ACE via SWPC",
            "speed_km_s": round(float(rec["proton_speed"]), 1) if rec.get("proton_speed") not in (None, "") else None,
            "density_per_cc": round(float(rec["proton_density"]), 2) if rec.get("proton_density") not in (None, "") else None,
            "temperature_k": round(float(rec["proton_temperature"])) if rec.get("proton_temperature") not in (None, "") else None,
        })
    except Exception as exc:
        print(f"aurora solar wind: skipped ({exc})")
    try:
        mag = get_json("https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json")
        active = [r for r in mag if r.get("active")] or mag
        rec = active[-1] if active else {}
        summary.update({
            "bz_gsm_nt": round(float(rec["bz_gsm"]), 2) if rec.get("bz_gsm") not in (None, "") else None,
            "bt_nt": round(float(rec["bt"]), 2) if rec.get("bt") not in (None, "") else None,
        })
    except Exception as exc:
        print(f"aurora magnetic field: skipped ({exc})")
    if summary.get("speed_km_s"):
        summary["travel_time_estimate_minutes"] = round(1_500_000 / summary["speed_km_s"] / 60)
    payload = read("aurora.json")
    payload.update({
        "status": "ok" if blocks else "empty",
        "generated_utc": now(),
        "latest_kp": latest,
        "observed_recent": {"blocks": blocks, "peak_last_24h": peak},
        "solar_wind": {
            "status": "ok" if summary else "empty",
            "label": "Real-time solar wind",
            "caveat": "A disturbance measured at the spacecraft usually takes about 30–60 minutes to reach Earth.",
            **summary,
        },
    })
    write("aurora.json", payload)


def space_weather():
    regions_raw = get_json("https://services.swpc.noaa.gov/json/solar_regions.json")
    flares_raw = get_json("https://services.swpc.noaa.gov/json/goes/primary/xray-flares-latest.json")
    latest_date = max((r.get("observed_date", "") for r in regions_raw), default="")
    regions = []
    for r in regions_raw:
        if r.get("observed_date") != latest_date:
            continue
        regions.append({
            "number": r.get("region"),
            "location": r.get("location"),
            "carrington_longitude": r.get("carrington_longitude"),
            "area_millionths": r.get("area"),
            "mcintosh_class": r.get("spot_class"),
            "longitudinal_extent_deg": r.get("extent"),
            "spot_count": r.get("number_spots"),
            "magnetic_type": r.get("mag_class"),
            "flare_probability_percent": {"c": None, "m": None, "x": None},
            "proton_probability_percent": None,
            "flares_24h": {"c": r.get("c_xray_events", 0), "m": r.get("m_xray_events", 0), "x": r.get("x_xray_events", 0)},
        })
    latest_flare = flares_raw[-1] if flares_raw else {}
    payload = read("space-weather.json")
    payload["generated_utc"] = now()
    payload["status"] = "ok"
    panels = payload.setdefault("panels", {})
    panels.setdefault("regions", {}).update({
        "status": "ok" if regions else "empty",
        "source": "NOAA Space Weather Prediction Center (SWPC)",
        "issued_utc": latest_date + "T00:30:00Z" if latest_date else None,
        "region_count": len(regions),
        "total_spots_counted": sum((r.get("spot_count") or 0) for r in regions),
        "regions": regions,
        "probabilities_observed_date": latest_date,
    })
    panels.setdefault("flares", {}).update({
        "status": "ok" if latest_flare else "empty",
        "source": "NOAA Space Weather Prediction Center (SWPC)",
        "latest": {
            "feed_time_tag": latest_flare.get("time_tag"),
            "satellite": latest_flare.get("satellite"),
            "current_class_at_feed_time": latest_flare.get("current_class"),
            "latest_event": {
                "begin_time": latest_flare.get("begin_time"),
                "max_time": latest_flare.get("max_time"),
                "max_class": latest_flare.get("max_class"),
            },
        },
        "xray_flux": {
            "current": latest_flare.get("current_class"),
            "max_6h": latest_flare.get("max_class"),
            "band": "GOES X-ray",
        },
    })
    capture = payload.setdefault("capture", {})
    capture["latest_capture_utc"] = now()
    capture["captures"] = int(capture.get("captures", 0)) + 1
    write("space-weather.json", payload)


def rss_images(url, credit):
    root = ET.fromstring(get(url))
    channel = root.find("channel")
    images = []
    for item in (channel.findall("item") if channel is not None else [])[:8]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        desc = item.findtext("description") or ""
        match = re.search(r'<img[^>]+src="([^"]+)"', desc)
        if not match:
            continue
        text = re.sub(r"<[^>]+>", " ", desc)
        text = re.sub(r"\s+", " ", text).strip()
        published = item.findtext("pubDate")
        published_utc = None
        if published:
            try:
                published_utc = email.utils.parsedate_to_datetime(published).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            except (TypeError, ValueError):
                published_utc = published
        images.append({
            "title": title,
            "lead_description": text[:600],
            "page_url": link,
            "image_url": match.group(1),
            "published_utc": published_utc,
            "credit": credit,
            "image_fetched_utc": now(),
        })
    return images


def deep_sky():
    payload = read("deep-sky.json")
    payload["generated_utc"] = now()
    payload["status"] = "ok"
    panels = payload.setdefault("panels", {})
    panels.setdefault("jwst", {})["images"] = rss_images("https://esawebb.org/images/feed/", "ESA/Webb, NASA & CSA")
    panels.setdefault("hubble", {})["images"] = rss_images("https://esahubble.org/images/feed/", "ESA/Hubble & NASA")
    write("deep-sky.json", payload)


if __name__ == "__main__":
    for name, fn in (("asteroids", asteroids), ("aurora", aurora), ("space-weather", space_weather), ("deep-sky", deep_sky)):
        try:
            fn()
        except Exception as exc:
            print(f"{name}: skipped ({exc})")
