#!/usr/bin/env python3
"""Read-only launch verification for the XieCast site.

Checks DNS, TLS, redirects, core assets and day-one page markers. Makes no
changes to DNS, the repository or the hosting provider.

Usage:
    python3 scripts/verify_launch.py                 # check https://xiecast.com
    python3 scripts/verify_launch.py --preview       # check the Pages preview
    python3 scripts/verify_launch.py --domain example.com
"""

from __future__ import annotations

import argparse
import http.client
import socket
import ssl
import sys
import urllib.request

PAGES_APEX_IPS = {
    "185.199.108.153",
    "185.199.109.153",
    "185.199.110.153",
    "185.199.111.153",
}
PARKING_IPS = {"162.255.119.215"}
PREVIEW_URL = "https://rrhpv879nz-design.github.io/Xiecast-website/"
ASSETS = ("manifest.webmanifest", "sw.js", "app.js", "style.css", "xiescan.html")
PAGE_MARKERS = (
    'lang="en-GB"',
    'rel="manifest"',
    'id="crypto-board"',
    'id="forecast"',
    'id="xiescan',
)

results: list[tuple[bool, str]] = []


def check(ok: bool, message: str) -> None:
    results.append((ok, message))
    print(("PASS  " if ok else "FAIL  ") + message)


def resolve(host: str) -> set[str]:
    try:
        return {info[4][0] for info in socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)}
    except OSError as exc:
        check(False, f"DNS {host}: {exc}")
        return set()


def get(url: str, timeout: float = 20.0) -> tuple[int, dict[str, str], bytes]:
    request = urllib.request.Request(url, headers={"User-Agent": "xiecast-launch-check/1"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.status, dict(response.headers), response.read()


def check_dns(domain: str) -> None:
    apex = resolve(domain)
    www = resolve("www." + domain)
    check(bool(apex), f"DNS {domain} resolves: {sorted(apex)}")
    if apex & PARKING_IPS:
        check(False, f"DNS {domain} still points at registrar parking {sorted(apex & PARKING_IPS)}")
    elif apex:
        check(bool(apex & PAGES_APEX_IPS), f"DNS {domain} points at GitHub Pages A records")
    check(bool(www), f"DNS www.{domain} resolves: {sorted(www)}")


def check_redirect(domain: str) -> None:
    for scheme, port in (("http", 80), ("https", 443)):
        try:
            conn = http.client.HTTPConnection(domain, port, timeout=15) if scheme == "http" else http.client.HTTPSConnection(domain, port, timeout=15)
            conn.request("GET", "/", headers={"User-Agent": "xiecast-launch-check/1"})
            response = conn.getresponse()
            status = response.status
            location = response.getheader("Location", "")
            conn.close()
            if status in (301, 302, 307, 308):
                check(True, f"{scheme}://{domain} redirects ({status}) to {location}")
            else:
                check(scheme == "https", f"{scheme}://{domain} returned {status} (expected redirect on http)")
        except OSError as exc:
            check(False, f"{scheme}://{domain}: {exc}")


def check_tls(domain: str) -> None:
    context = ssl.create_default_context()
    try:
        with socket.create_connection((domain, 443), timeout=15) as raw:
            with context.wrap_socket(raw, server_hostname=domain) as tls:
                cert = tls.getpeercert()
        subject = dict(x[0] for x in cert.get("subject", ()))
        issuer = dict(x[0] for x in cert.get("issuer", ()))
        check(True, f"TLS valid for {domain}: CN={subject.get('commonName')} issuer={issuer.get('organizationName', issuer.get('commonName'))} expires={cert.get('notAfter')}")
    except (OSError, ssl.SSLError) as exc:
        check(False, f"TLS {domain}: {exc}")


def check_content(base: str) -> None:
    try:
        status, headers, body = get(base)
    except Exception as exc:  # noqa: BLE001 - report any transport failure
        check(False, f"GET {base}: {exc}")
        return
    check(status == 200, f"GET {base} -> {status}")
    text = body.decode("utf-8", errors="replace")
    check("<title>" in text and "XieCast" in text, "page title present")
    for marker in PAGE_MARKERS:
        check(marker in text, f"page marker {marker}")
    for asset in ASSETS:
        url = base.rstrip("/") + "/" + asset
        try:
            status, headers, _ = get(url)
            check(status == 200, f"asset {asset} -> {status} ({headers.get('Content-Type', '?')})")
        except Exception as exc:  # noqa: BLE001
            check(False, f"asset {asset}: {exc}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--domain", default="xiecast.com")
    parser.add_argument("--preview", action="store_true", help="check the GitHub Pages preview URL instead of the custom domain")
    args = parser.parse_args()

    if args.preview:
        print(f"Preview mode: {PREVIEW_URL}")
        check_content(PREVIEW_URL)
    else:
        print(f"Launch mode: https://{args.domain}")
        check_dns(args.domain)
        check_tls(args.domain)
        check_redirect(args.domain)
        check_content(f"https://{args.domain}/")

    failed = [message for ok, message in results if not ok]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
