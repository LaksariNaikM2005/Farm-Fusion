#!/usr/bin/env python3
"""
Reproducible Official Indian Agricultural & Allied Institution Directory Fetcher.

Fetches official government and statutory authority directories into
datasets/institutions/raw_sources/ and records a verifiable SHA-256 manifest.
Never fabricates records and never bypasses CAPTCHAs or access controls.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Dict, List, Set, Tuple
from urllib.parse import urljoin, urlparse

import requests
import urllib3

# Some legacy state portals have incomplete intermediate TLS chains; verify=True first,
# fallback to verify=False ONLY if TLS verification fails, and record tls_verified in manifest.
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

ROOT_DIR = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT_DIR / "datasets" / "institutions" / "raw_sources"
MANIFEST_PATH = RAW_DIR / "fetch_manifest.json"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/json,application/pdf,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

SEED_SOURCES: List[Tuple[str, str]] = [
    # 1-4. ICAR & Accreditation
    ("icar_home", "https://icar.gov.in/"),
    ("icar_org_home", "https://icar.org.in/"),
    ("icar_institutes", "https://icar.org.in/en/institutes"),
    ("icar_gov_institutes", "https://icar.gov.in/en/institutes"),
    ("icar_list_au", "https://icar.gov.in/en/list-agricultural-universities"),
    ("icar_list_au_alt", "https://icar.gov.in/list-agricultural-universities"),
    ("icar_org_au", "https://icar.org.in/en/list-agricultural-universities"),
    ("icar_accred_node", "https://icar.gov.in/en/node/23694"),
    ("icar_accred_page", "https://icar.gov.in/the-updated-list-of-accreditation-agricultural-universitiescolleges-and-their-programs"),
    ("icar_edu_portal", "https://education.icar.gov.in/"),
    # 5. IGOD
    ("igod_home", "https://igod.gov.in/"),
    ("igod_agri", "https://igod.gov.in/sectors/agriculture"),
    ("igod_edu", "https://igod.gov.in/sectors/education"),
    # 6-7. MoA&FW & DARE
    ("dare_home", "https://dare.gov.in/"),
    ("agriwelfare_home", "https://agriwelfare.gov.in/"),
    # 8. UGC
    ("ugc_home", "https://www.ugc.gov.in/"),
    ("ugc_central", "https://www.ugc.gov.in/CentralUniversities.aspx"),
    ("ugc_state", "https://www.ugc.gov.in/StateUniversity.aspx"),
    ("ugc_deemed", "https://www.ugc.gov.in/deemedtoeduniversities.aspx"),
    ("ugc_private", "https://www.ugc.gov.in/PrivateUniversities.aspx"),
    # 9-11. KVK / ATARI / Allied Ministries
    ("kvk_portal", "https://kvk.icar.gov.in/"),
    ("atari_bengaluru", "https://ataribengaluru.icar.gov.in/"),
    ("atari_bengaluru_org", "https://www.ataribengaluru.org/"),
    ("atari_ludhiana", "https://atariludhiana.icar.gov.in/"),
    ("atari_ludhiana_z1", "https://atariz1.icar.gov.in/"),
    ("atari_jodhpur", "https://atarijodhpur.icar.gov.in/"),
    ("atari_jodhpur_res", "https://atarijodhpur.res.in/"),
    ("atari_kanpur", "https://atarikanpur.icar.gov.in/"),
    ("atari_patna", "https://ataripatna.icar.gov.in/"),
    ("atari_patna_org", "https://ataripatnaicar.org.in/"),
    ("atari_kolkata", "https://atarikolkata.icar.gov.in/"),
    ("atari_kolkata_org", "https://atarikolkata.org/"),
    ("atari_guwahati", "https://atariguwahati.icar.gov.in/"),
    ("atari_barapani", "https://ataribarapani.icar.gov.in/"),
    ("atari_pune", "https://ataripune.icar.gov.in/"),
    ("atari_jabalpur", "https://atarijabalpur.icar.gov.in/"),
    ("atari_hyderabad", "https://atarihyderabad.icar.gov.in/"),
    ("icfre_home", "https://icfre.gov.in/"),
    ("dahd_home", "https://dahd.gov.in/"),
    ("dof_home", "https://dof.gov.in/"),
    ("nhb_home", "https://nhb.gov.in/"),
    ("mofpi_home", "https://www.mofpi.gov.in/"),
    ("manage_home", "https://www.manage.gov.in/"),
    ("niphm_home", "https://niphm.gov.in/"),
    # Karnataka priority official university & department sources
    ("karnataka_agri", "https://raitamitra.karnataka.gov.in/"),
    ("uas_bangalore", "https://uasbangalore.edu.in/"),
    ("uas_dharwad", "https://uasd.edu/"),
    ("uas_raichur", "https://uasraichur.edu.in/"),
    ("ksnuaahs_shivamogga", "https://ksnuaahs.edu.in/"),
    ("uhs_bagalkot", "https://uhsbagalkot.edu.in/"),
    ("kvafsu_bidar", "https://kvafsu.edu.in/"),
    ("iwst_bengaluru", "https://iwst.icfre.gov.in/"),
]

ALLOWED_FOLLOW_DOMAINS = {
    "icar.gov.in",
    "icar.org.in",
    "education.icar.gov.in",
    "kvk.icar.gov.in",
    "igod.gov.in",
    "dare.gov.in",
    "agriwelfare.gov.in",
    "ugc.gov.in",
    "icfre.gov.in",
    "iwst.icfre.gov.in",
    "dahd.gov.in",
    "dof.gov.in",
    "nhb.gov.in",
    "mofpi.gov.in",
    "manage.gov.in",
    "niphm.gov.in",
    "ataribengaluru.icar.gov.in",
    "ataribengaluru.org",
    "atariludhiana.icar.gov.in",
    "atariz1.icar.gov.in",
    "atarijodhpur.icar.gov.in",
    "atarijodhpur.res.in",
    "atarikanpur.icar.gov.in",
    "ataripatna.icar.gov.in",
    "ataripatnaicar.org.in",
    "atarikolkata.icar.gov.in",
    "atarikolkata.org",
    "atariguwahati.icar.gov.in",
    "ataribarapani.icar.gov.in",
    "ataripune.icar.gov.in",
    "atarijabalpur.icar.gov.in",
    "atarihyderabad.icar.gov.in",
    "uasbangalore.edu.in",
    "uasd.edu",
    "uasraichur.edu.in",
    "ksnuaahs.edu.in",
    "uhsbagalkot.edu.in",
    "kvafsu.edu.in",
    "raitamitra.karnataka.gov.in",
}

RELEVANT_LINK_RE = re.compile(
    r"(instit|univ|college|kvk|atari|accredit|bureau|nrc|directorate|deemed|"
    r"sau|cau|research|station|campus|sector|agri|vet|dairy|fish|aquacul|horti|"
    r"forest|soil|water|engineer|food|manage|exten|list|directory|constituent|affiliated|"
    r"regional|central|state|\.(pdf|csv|xlsx|xls|json)$)",
    re.IGNORECASE,
)

CAPTCHA_RE = re.compile(
    r"(cf-turnstile|g-recaptcha|hcaptcha|verify you are human|captcha)",
    re.IGNORECASE,
)


class LinkExtractor(HTMLParser):
    def __init__(self, base_url: str) -> None:
        super().__init__()
        self.base_url = base_url
        self.links: List[Tuple[str, str]] = []
        self._current_href: str | None = None
        self._text_parts: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, str | None]]) -> None:
        if tag.lower() == "a":
            attr_dict = dict(attrs)
            href = attr_dict.get("href")
            if href and not href.startswith(("#", "javascript:", "mailto:", "tel:")):
                self._current_href = urljoin(self.base_url, href.strip())
                self._text_parts = []

    def handle_data(self, data: str) -> None:
        if self._current_href is not None:
            self._text_parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "a" and self._current_href is not None:
            label = " ".join(" ".join(self._text_parts).split())
            self.links.append((self._current_href, label))
            self._current_href = None
            self._text_parts = []


def sanitize_filename(url: str, content_type: str) -> str:
    parsed = urlparse(url)
    host = parsed.netloc.replace(":", "_")
    path_part = re.sub(r"[^a-zA-Z0-9._-]+", "_", parsed.path.strip("/")) or "index"
    if len(path_part) > 80:
        path_part = path_part[:80]
    url_hash = hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]
    ct = (content_type or "").lower()
    ext = ".html"
    if "pdf" in ct or parsed.path.lower().endswith(".pdf"):
        ext = ".pdf"
    elif "json" in ct or parsed.path.lower().endswith(".json"):
        ext = ".json"
    elif "csv" in ct or parsed.path.lower().endswith(".csv"):
        ext = ".csv"
    elif "spreadsheet" in ct or "excel" in ct or parsed.path.lower().endswith((".xlsx", ".xls")):
        ext = ".xlsx" if parsed.path.lower().endswith(".xlsx") or "openxmlformats" in ct else ".xls"
    if path_part.lower().endswith(ext):
        return f"{host}__{path_part}__{url_hash}{ext}" if not path_part.endswith(ext) else f"{host}__{path_part[:-len(ext)]}__{url_hash}{ext}"
    return f"{host}__{path_part}__{url_hash}{ext}"


def host_allowed(url: str) -> bool:
    host = urlparse(url).netloc.lower()
    if host.startswith("www."):
        host_no_www = host[4:]
    else:
        host_no_www = host
    return (
        host in ALLOWED_FOLLOW_DOMAINS
        or host_no_www in ALLOWED_FOLLOW_DOMAINS
        or host.endswith(".icar.gov.in")
        or host.endswith(".icar.org.in")
    )


def fetch_url(session: requests.Session, url: str) -> Dict:
    tls_verified = True
    try:
        resp = session.get(url, headers=HEADERS, timeout=20, allow_redirects=True, verify=True)
    except requests.exceptions.SSLError:
        tls_verified = False
        resp = session.get(url, headers=HEADERS, timeout=20, allow_redirects=True, verify=False)

    content_type = resp.headers.get("Content-Type", "")
    is_binary = any(t in content_type.lower() for t in ["pdf", "excel", "spreadsheet", "octet-stream", "zip"])
    if resp.status_code == 403 and "not allowed by policy" in (resp.text[:300] if not is_binary else "").lower():
        raise RuntimeError(f"SANDBOX_POLICY_BLOCKED: {resp.text.strip()}")
    if not is_binary and resp.status_code == 200:
        snippet = resp.text[:8000]
        if CAPTCHA_RE.search(snippet) and "captcha" not in url.lower():
            return {
                "requested_url": url,
                "final_url": resp.url,
                "status_code": resp.status_code,
                "status": "BLOCKED_ANTI_BOT",
                "content_type": content_type,
                "tls_verified": tls_verified,
                "bytes": len(resp.content),
            }

    filename = sanitize_filename(resp.url or url, content_type)
    out_path = RAW_DIR / filename
    out_path.write_bytes(resp.content)
    sha256 = hashlib.sha256(resp.content).hexdigest()

    return {
        "requested_url": url,
        "final_url": resp.url,
        "status_code": resp.status_code,
        "status": "OK" if resp.status_code < 400 else "HTTP_ERROR",
        "content_type": content_type,
        "tls_verified": tls_verified,
        "bytes": len(resp.content),
        "sha256": sha256,
        "saved_file": str(out_path.relative_to(ROOT_DIR)),
        "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
    }


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    session = requests.Session()

    manifest: List[Dict] = []
    seen_urls: Set[str] = set()
    discovered_queue: List[Tuple[str, str, int]] = []

    for label, url in SEED_SOURCES:
        discovered_queue.append((label, url, 0))

    max_total_fetches = 180
    fetch_count = 0

    while discovered_queue and fetch_count < max_total_fetches:
        label, url, depth = discovered_queue.pop(0)
        norm_url = url.split("#")[0].strip()
        if not norm_url or norm_url in seen_urls:
            continue
        seen_urls.add(norm_url)

        fetch_count += 1
        print(f"[{fetch_count}/{max_total_fetches}] (d={depth}) {label}: {norm_url}")
        try:
            entry = fetch_url(session, norm_url)
            entry["source_label"] = label
            entry["depth"] = depth
            manifest.append(entry)

            if (
                entry["status"] == "OK"
                and depth == 0
                and "html" in (entry.get("content_type") or "").lower()
            ):
                html_text = (ROOT_DIR / entry["saved_file"]).read_text(encoding="utf-8", errors="ignore")
                parser = LinkExtractor(entry["final_url"])
                parser.feed(html_text)
                added_for_page = 0
                for href, anchor_text in parser.links:
                    clean_href = href.split("#")[0].strip()
                    if clean_href in seen_urls or not host_allowed(clean_href):
                        continue
                    if RELEVANT_LINK_RE.search(clean_href) or RELEVANT_LINK_RE.search(anchor_text):
                        discovered_queue.append((f"{label}__sub", clean_href, 1))
                        added_for_page += 1
                        if added_for_page >= 15:
                            break
        except Exception as exc:
            if "SANDBOX_POLICY_BLOCKED" in str(exc):
                print(f"\nAborted: {exc}")
                raise SystemExit(2)
            manifest.append(
                {
                    "source_label": label,
                    "requested_url": norm_url,
                    "depth": depth,
                    "status": "FETCH_EXCEPTION",
                    "error": f"{type(exc).__name__}: {exc}",
                    "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
                }
            )
        time.sleep(0.15)

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    ok_count = sum(1 for m in manifest if m.get("status") == "OK")
    print(f"\nCompleted {len(manifest)} source probes ({ok_count} OK). Manifest saved to {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
