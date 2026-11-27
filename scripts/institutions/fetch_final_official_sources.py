#!/usr/bin/env python3
"""
Third-pass laser-focused official source fetcher for:
- ICAR NAEAB Accreditation PDFs (2025/latest) & All-India KVK Telephone Directory
- UGC JSON university API (Getuniversity_details)
- Remaining ATARI directories (Zone VI Guwahati, Zone VIII Pune JS, Zone X Hyderabad)
- VCI DAHD portal & NIFTEM/CFTRI/Fisheries portals
- Karnataka Priority Portals: UHS Bagalkot (karnataka.gov.in), KSNUAHS colleges/ARS/KVK, UASD/UASB/UASR/KVAFSU English pages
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
    "Accept": "application/json,text/html,application/xhtml+xml,application/pdf,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

TARGETS: List[Tuple[str, str]] = [
    # 1. ICAR NAEAB Accreditation & All-India KVK Directories
    ("icar_naeab_main", "https://icar.org.in/national-agricultural-education-accreditation-board"),
    ("icar_naeab_saus_pdf", "https://icar.org.in/sites/default/files/inline-files/Accredited%20Agricultural%20Universities%20their%20Colleges%20and%20degree%20programmes%20%28SAUs%29-13.08.2025.pdf"),
    ("icar_naeab_constituent_au_pdf", "https://icar.org.in/sites/default/files/inline-files/Constituent%20Colleges%20or%20Faculties%20of%20Agricultural%20Universities%20-%2013.08.2025.pdf"),
    ("icar_naeab_constituent_su_pdf", "https://icar.org.in/sites/default/files/inline-files/Constituent%20Agricultural%20colleges%20under%20State%20Universities%20-%2013.08.2025.pdf"),
    ("icar_naeab_affiliated_pdf", "https://icar.org.in/sites/default/files/inline-files/Colleges%20affliated%20to%20SAUs%20General%20Private%20or%20Public%20Universities%20-13.08.2025.pdf"),
    ("icar_kvk_teldir_pdf", "https://icar.org.in/sites/default/files/inline-files/KVK-TELEPHONE-Directory-2020.pdf"),
    ("icar_teldir_page", "https://www.icar.org.in/en/telephone-directory"),

    # 2. UGC Complete JSON University API (1=Central, 2=State, 3=Private, 4=Deemed)
    ("ugc_api_central", "https://www.ugc.gov.in/universitydetails/Getuniversity_details?unitypeID=1"),
    ("ugc_api_state", "https://www.ugc.gov.in/universitydetails/Getuniversity_details?unitypeID=2"),
    ("ugc_api_private", "https://www.ugc.gov.in/universitydetails/Getuniversity_details?unitypeID=3"),
    ("ugc_api_deemed", "https://www.ugc.gov.in/universitydetails/Getuniversity_details?unitypeID=4"),

    # 3. ATARI Zone directories not yet captured in detail
    ("atari_z5_kolkata_retry", "https://www.atarikolkata.org/"),
    ("atari_z6_guwahati_map", "https://icaratariguwahati.org.in/map-of-kvks"),
    ("atari_z7_umiam_status", "https://atariumiamicar.org.in/kvks-status.php"),
    ("atari_z7_umiam_host", "https://atariumiamicar.org.in/host-institute.php"),
    ("atari_z7_umiam_kvktech", "https://atariumiamicar.org.in/kvks-technical.php"),
    ("atari_z8_pune_js", "https://ataripune.org.in/static/js/main.cf0d5d02.js"),
    ("atari_z10_hyd_kvks", "https://atari-hyderabad.org.in/atarihyderabad/kvks"),
    ("atari_z10_hyd_kvkmain", "https://atari-hyderabad.org.in/atarihyderabad/kvkmain"),
    ("atari_z10_hyd_teldir", "https://atari-hyderabad.org.in/atarihyderabad/teldir"),

    # 4. VCI / Veterinary / Fisheries / Food / Agri-Engg portals
    ("vci_dahd_portal", "https://vci.dahd.gov.in/"),
    ("dahd_home_www", "https://dahd.gov.in/"),

    # 5. Karnataka Official Priority Portals
    ("uhsb_karnataka_portal", "https://uhsbagalkot.karnataka.gov.in/"),
    ("uhsb_karnataka_en", "https://uhsbagalkot.karnataka.gov.in/en"),
    ("ksnuaahs_colleges", "https://uahs.edu.in/colleges/"),
    ("ksnuaahs_research", "https://uahs.edu.in/research-stations/"),
    ("ksnuaahs_kvk", "https://uahs.edu.in/kvk/"),
    ("ksnuaahs_iruvakki", "https://uahs.edu.in/agricollege-iruvakki/"),
    ("ksnuaahs_shivamogga", "https://uahs.edu.in/agricollege-shivamogga/"),
    ("ksnuaahs_mudigere", "https://uahs.edu.in/horticollege-mudigere/"),
    ("ksnuaahs_hiriyur", "https://uahs.edu.in/horticollege-hiriyur/"),
    ("uasb_colleges_en", "https://www.uasbangalore.edu.in/en/colleges/"),
    ("uasb_research_en", "https://www.uasbangalore.edu.in/en/research/"),
    ("uasb_extension_en", "https://www.uasbangalore.edu.in/en/extension/"),
    ("uasd_teldir", "http://www.uasd.edu/images/uasd_data/teldir5.pdf"),
    ("uasr_colleges_en", "https://uasraichur.karnataka.gov.in/new-page/Colleges/en"),
    ("kvafsu_colleges_check", "https://kvafsu.edu.in/extension_education_centers.html"),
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
    elif "json" in ct or parsed.path.lower().endswith(".json") or "Getuniversity_details" in url:
        ext = ".json"
    elif "javascript" in ct or parsed.path.lower().endswith(".js"):
        ext = ".js"
    return f"{host}__{path_part}__{url_hash}{ext}"


def fetch_one(session: requests.Session, label: str, url: str) -> Dict:
    tls_verified = True
    try:
        resp = session.get(url, headers=HEADERS, timeout=(6, 18), allow_redirects=True, verify=True, stream=True)
    except requests.exceptions.SSLError:
        tls_verified = False
        resp = session.get(url, headers=HEADERS, timeout=(6, 18), allow_redirects=True, verify=False, stream=True)

    chunks = []
    total = 0
    max_bytes = 25 * 1024 * 1024
    for chunk in resp.iter_content(chunk_size=65536):
        if chunk:
            chunks.append(chunk)
            total += len(chunk)
            if total >= max_bytes:
                break
    content = b"".join(chunks)

    content_type = resp.headers.get("Content-Type", "")
    is_binary = any(t in content_type.lower() for t in ["pdf", "octet-stream", "zip", "excel"])
    if resp.status_code == 403 and not is_binary:
        txt_head = content[:400].decode("utf-8", errors="ignore").lower()
        if "not allowed by policy" in txt_head:
            raise RuntimeError(f"SANDBOX_POLICY_BLOCKED: {txt_head}")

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


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    session = requests.Session()

    existing: List[Dict] = []
    if MANIFEST_PATH.exists():
        existing = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    by_url: Dict[str, Dict] = {m["requested_url"]: m for m in existing if m.get("requested_url")}
    queue = list(TARGETS)
    seen: Set[str] = set()

    idx = 0
    while queue:
        label, url = queue.pop(0)
        if url in seen:
            continue
        seen.add(url)
        idx += 1
        print(f"[{idx}] {label}: {url}", flush=True)
        try:
            entry = fetch_one(session, label, url)
            by_url[url] = entry
            print(f"    -> {entry['status']} ({entry['status_code']}) {entry['bytes']}B [{entry['saved_file']}]", flush=True)

            # Auto-discover PDFs or college/research links from key portals
            if entry["status"] == "OK" and "html" in (entry.get("content_type") or "").lower():
                html_txt = (ROOT_DIR / entry["saved_file"]).read_text(encoding="utf-8", errors="ignore")
                soup = BeautifulSoup(html_txt, "lxml")
                if label in {"icar_naeab_main", "uhsb_karnataka_portal", "uhsb_karnataka_en", "vci_dahd_portal", "icar_teldir_page"}:
                    for a in soup.find_all("a", href=True):
                        full = urljoin(entry["final_url"], a["href"].strip()).split("#")[0]
                        if full in seen:
                            continue
                        low = (full + " " + a.get_text(" ", strip=True)).lower()
                        if any(k in low for k in ["accred", "constituent", "affiliat", "college", "station", "extension", "kvk", "recogni", "schedule", "director", "telephone", ".pdf"]):
                            if urlparse(full).netloc == urlparse(entry["final_url"]).netloc:
                                queue.append((f"{label}__sub", full))
                                if len(queue) > 90:
                                    break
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
        time.sleep(0.08)

    MANIFEST_PATH.write_text(json.dumps(list(by_url.values()), indent=2), encoding="utf-8")
    print(f"\nUpdated {MANIFEST_PATH} with {len(by_url)} manifest entries.", flush=True)


if __name__ == "__main__":
    main()
