#!/usr/bin/env python3
"""
Supplemental fast official PDF and missing Karnataka / ICAR institute fetcher:
- VCI 2026 Recognized & Provisionally Recognized Veterinary Colleges PDFs
- ICAR Annual Report 2025-26 English PDF
- UHS Bagalkot English pages, UAS Bangalore/Dharwad/Raichur research/college subpages
- Remaining ICAR research institute homepages from icar.org.in/en/institutes
"""

from __future__ import annotations

import hashlib
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Set, Tuple
from urllib.parse import urljoin, urlparse

import requests
import urllib3
from bs4 import BeautifulSoup

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

ROOT_DIR = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT_DIR / "datasets" / "institutions" / "raw_sources"
MANIFEST_PATH = RAW_DIR / "fetch_manifest.json"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/pdf,text/html,application/xhtml+xml,application/json,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

DIRECT_URLS: List[Tuple[str, str]] = [
    ("vci_recognized_2026_pdf", "https://vci.dahd.gov.in/sites/default/files/CollegeList/list%20of%20Recognzied%20vety.%20colleges%20(as%20on%2022.10.26).pdf"),
    ("vci_provisional_pdf", "https://vci.dahd.gov.in/sites/default/files/CollegeList/ListOfProvisionallyRecognizedVetyColleges.pdf"),
    ("icar_annual_report_2025_26", "https://icar.org.in/sites/default/files/2026-11/ICAR%20Annual%20Report%202025-26%20English.pdf"),
    ("uhsb_colleges_en", "https://uhsbagalkot.karnataka.gov.in/31/colleges/en"),
    ("uhsb_research_staff_en", "https://uhsbagalkot.karnataka.gov.in/238/directorate-of-research,-staff-details-/en"),
    ("uhsb_extension_en", "https://uhsbagalkot.karnataka.gov.in/270/director-of-extension/en"),
    ("uhsb_accred_en", "https://uhsbagalkot.karnataka.gov.in/135/icar-accreditation/en"),
    ("uasr_en_home_exact", "https://uasraichur.karnataka.gov.in/en"),
    ("kvafsu_constituent_vcb", "https://kvafsu.edu.in/vch_bengaluru.html"),
    ("kvafsu_vc_hassan", "https://kvafsu.edu.in/vc_hassan.html"),
    ("kvafsu_vc_gadag", "https://kvafsu.edu.in/vc_gadag.html"),
    ("kvafsu_vc_athani", "https://kvafsu.edu.in/vc_athani.html"),
    ("kvafsu_research", "https://kvafsu.edu.in/research_stations.html"),
    ("uahs_jrf_srf_pdf", "https://uahs.edu.in/wp-content/uploads/KSNUAHS/Others/All%20India%20Level%20ICAR%20-%20JRF%20and%20SRF%20Rank%20list%20College%20wise.pdf"),
    ("uasd_pg_courses_pdf", "https://uasd.edu/wp-content/uploads/PG_courses_offered.pdf"),
    ("uasd_act_2009_pdf", "https://uasd.edu/wp-content/uploads/uasact2009english.pdf"),
    ("uasb_mandya_en", "https://www.uasbangalore.edu.in/en/college-of-agriculture-mandya/"),
    ("uasb_hassan_en", "https://www.uasbangalore.edu.in/en/college-of-agriculture-hassan/"),
    ("uasb_chintamani_en", "https://www.uasbangalore.edu.in/en/college-of-sericulture-chintamani/"),
    ("uasb_chamarajanagar_en", "https://www.uasbangalore.edu.in/en/college-of-agriculture-chamarajanagara/"),
    ("uasb_gkfk_ag_en", "https://www.uasbangalore.edu.in/en/college-of-agriculture-bangalore/"),
    ("uasb_gkfk_eng_en", "https://www.uasbangalore.edu.in/en/college-of-agricultural-engineering/"),
]


def sanitize_filename(url: str, content_type: str) -> str:
    parsed = urlparse(url)
    host = parsed.netloc.replace(":", "_")
    path_part = re.sub(r"[^a-zA-Z0-9._-]+", "_", parsed.path.strip("/")) or "index"
    if len(path_part) > 75:
        path_part = path_part[:75]
    url_hash = hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]
    ct = (content_type or "").lower()
    ext = ".html"
    if "pdf" in ct or parsed.path.lower().endswith(".pdf"):
        ext = ".pdf"
    elif "json" in ct or parsed.path.lower().endswith(".json"):
        ext = ".json"
    return f"{host}__{path_part}__{url_hash}{ext}"


def fetch_one(session: requests.Session, label: str, url: str) -> Dict:
    tls_verified = True
    try:
        resp = session.get(url, headers=HEADERS, timeout=(4, 15), allow_redirects=True, verify=True, stream=True)
    except requests.exceptions.SSLError:
        tls_verified = False
        resp = session.get(url, headers=HEADERS, timeout=(4, 15), allow_redirects=True, verify=False, stream=True)

    chunks = []
    total = 0
    for chunk in resp.iter_content(chunk_size=65536):
        if chunk:
            chunks.append(chunk)
            total += len(chunk)
            if total >= 35 * 1024 * 1024:
                break
    content = b"".join(chunks)
    content_type = resp.headers.get("Content-Type", "")
    is_binary = any(t in content_type.lower() for t in ["pdf", "octet-stream", "zip"])
    if resp.status_code == 403 and not is_binary:
        head = content[:300].decode("utf-8", errors="ignore").lower()
        if "not allowed by policy" in head:
            raise RuntimeError(f"SANDBOX_POLICY_BLOCKED: {head}")

    filename = sanitize_filename(resp.url or url, content_type)
    out_path = RAW_DIR / filename
    out_path.write_bytes(content)

    return {
        "source_label": label,
        "requested_url": url,
        "final_url": resp.url,
        "status_code": resp.status_code,
        "status": "OK" if resp.status_code < 400 else "HTTP_ERROR",
        "content_type": content_type,
        "tls_verified": tls_verified,
        "bytes": len(content),
        "sha256": hashlib.sha256(content).hexdigest(),
        "saved_file": str(out_path.relative_to(ROOT_DIR)),
        "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
    }


def extract_icar_inst_urls() -> List[Tuple[str, str]]:
    p = RAW_DIR / "icar.org.in__en_institutes__9e0bbe1406.html"
    if not p.exists():
        return []
    soup = BeautifulSoup(p.read_text(encoding="utf-8", errors="ignore"), "lxml")
    out: List[Tuple[str, str]] = []
    seen = set()
    for tbl in soup.find_all("table"):
        for tr in tbl.find_all("tr")[1:]:
            a = tr.find("a", href=True)
            if not a:
                continue
            href = a["href"].split("#")[0].strip()
            if href.startswith("http") and href not in seen:
                seen.add(href)
                out.append(("icar_inst_homepage", href))
    return out


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    existing = json.loads(MANIFEST_PATH.read_text(encoding="utf-8")) if MANIFEST_PATH.exists() else []
    by_url: Dict[str, Dict] = {m["requested_url"]: m for m in existing if m.get("requested_url")}

    seen_on_disk: Set[str] = {
        m.get("requested_url", "")
        for m in existing
        if m.get("status") == "OK" and m.get("saved_file") and (ROOT_DIR / m["saved_file"]).exists()
    }

    queue: List[Tuple[str, str]] = list(DIRECT_URLS)
    for lbl, u in extract_icar_inst_urls():
        if u not in seen_on_disk and not (RAW_DIR / sanitize_filename(u, "")).exists():
            queue.append((lbl, u))

    print(f"Queued {len(queue)} supplemental targets (priority PDFs + Karnataka + ICAR institutes)", flush=True)
    for idx, (label, url) in enumerate(queue, 1):
        print(f"[{idx}/{len(queue)}] {label}: {url}", flush=True)
        try:
            entry = fetch_one(session, label, url)
            by_url[url] = entry
            print(f"    -> {entry['status']} ({entry['status_code']}) {entry['bytes']}B", flush=True)
        except Exception as exc:
            if "SANDBOX_POLICY_BLOCKED" in str(exc):
                print(f"Aborted: {exc}", flush=True)
                raise SystemExit(2)
            print(f"    -> ERROR: {type(exc).__name__}: {exc}", flush=True)
            by_url[url] = {
                "source_label": label,
                "requested_url": url,
                "status": "FETCH_EXCEPTION",
                "error": f"{type(exc).__name__}: {exc}",
                "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
            }
        time.sleep(0.05)

    MANIFEST_PATH.write_text(json.dumps(list(by_url.values()), indent=2), encoding="utf-8")
    print(f"\nUpdated {MANIFEST_PATH} ({len(by_url)} entries)", flush=True)


if __name__ == "__main__":
    main()
