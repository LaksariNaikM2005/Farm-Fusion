#!/usr/bin/env python3
"""
Second-pass targeted official directory, API/JS endpoint, PDF, ATARI/KVK,
ICAR institute, VCI/Fisheries/Forestry/Food-Tech, and Karnataka SAU fetcher.

Preserves and extends datasets/institutions/raw_sources/fetch_manifest.json.
Never fabricates data and never bypasses CAPTCHAs or access controls.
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
MANIFEST_TARGET_PATH = RAW_DIR / "fetch_manifest_targeted.json"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/json,application/pdf,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

CAPTCHA_RE = re.compile(
    r"(cf-turnstile|g-recaptcha|hcaptcha|verify you are human|captcha)",
    re.IGNORECASE,
)

# Priority targeted seeds discovered from Pass 1 inspection and official portal structure
TARGET_SEEDS: List[Tuple[str, str, int]] = [
    # ICAR www host & Education/NAEAB Accreditation
    ("icar_www_home", "https://www.icar.gov.in/", 0),
    ("icar_www_institutes", "https://www.icar.gov.in/content/institutions", 0),
    ("icar_www_au", "https://www.icar.gov.in/en/list-agricultural-universities", 0),
    ("icar_www_naeab", "https://www.icar.gov.in/content/national-agricultural-education-accreditation-board", 0),
    ("icar_www_accred_list", "https://www.icar.gov.in/content/updated-list-accreditation-agricultural-universitiescolleges-and-their-programs", 0),
    ("icar_www_accred_node", "https://www.icar.gov.in/en/node/23694", 0),
    ("icar_www_deemed", "https://www.icar.gov.in/content/deemed-universities", 0),
    ("icar_org_deemed", "https://icar.org.in/en/deemed-universities", 0),
    ("icar_org_cau", "https://icar.org.in/en/central-agricultural-universities", 0),
    ("icar_org_cu_agri", "https://icar.org.in/en/central-universities-agriculture-faculty", 0),
    ("icar_org_sau", "https://icar.org.in/en/state-agricultural-universities", 0),
    ("icar_org_edu_networks", "https://icar.org.in/en/agricultural-education-division/networks", 0),
    ("icar_org_edu_institutes", "https://icar.org.in/en/agricultural-education-division/institutes", 0),
    ("icar_org_ext_networks", "https://icar.org.in/en/agricultural-extension-division/institutes-and-networks", 0),

    # UGC JS & Official PDFs & University pages
    ("ugc_unijs", "https://www.ugc.gov.in/Scripts/Pages/unijs.js", 0),
    ("ugc_central_new", "https://www.ugc.gov.in/universitydetails/university?type=ddmCMsxJZgXH2S/m0uMOKQ==", 0),
    ("ugc_state_new", "https://www.ugc.gov.in/universitydetails/university?type=LZ1FUMk6U2JWGNLvhWfVSA==", 0),
    ("ugc_deemed_new", "https://www.ugc.gov.in/universitydetails/university?type=UCL6fMspL2LJS89kv++N3A==", 0),
    ("ugc_private_new", "https://www.ugc.gov.in/universitydetails/university?type=0wBmFB1Rb4JGVzq9UP/iOg==", 0),
    ("ugc_pdf_central", "https://www.ugc.gov.in/oldpdf/centraluniversities.pdf", 0),
    ("ugc_pdf_state", "https://www.ugc.gov.in/oldpdf/State%20Universitites%20(List).pdf", 0),
    ("ugc_pdf_deemed", "https://www.ugc.gov.in/oldpdf/deemeduniversities.pdf", 0),
    ("moe_ini_pdf", "https://www.dohe-education.gov.in/static/uploads/2026/01/9de3a363f1e3ca10e9645b323f76738e.pdf", 0),

    # IGOD additional relevant sectors
    ("igod_sector_2_forestry", "https://igod.gov.in/sector/2/organizations", 0),
    ("igod_sector_3_env", "https://igod.gov.in/sector/3/organizations", 0),
    ("igod_sector_14_food", "https://igod.gov.in/sector/14/organizations", 0),
    ("igod_sector_17_rural", "https://igod.gov.in/sector/17/organizations", 0),

    # All 11 ICAR-ATARIs + KVK portals
    ("atari_z1_ludhiana", "https://atariz1.org.in/", 0),
    ("atari_z2_jodhpur_rj_est", "https://atarijodhpur.res.in/establishment-year-of-kvks-of-rajasthan", 0),
    ("atari_z2_jodhpur_hr_est", "https://atarijodhpur.res.in/establishment-year-of-kvks-of-haryana", 0),
    ("atari_z2_jodhpur_dl_est", "https://atarijodhpur.res.in/establishment-year-of-kvks-of-delhi", 0),
    ("atari_z2_jodhpur_rj_head", "https://atarijodhpur.res.in/senior-scientist-heads-of-kvks-of-rajasthan", 0),
    ("atari_z2_jodhpur_hr_head", "https://atarijodhpur.res.in/senior-scientist-heads-of-kvks-of-haryana", 0),
    ("atari_z2_jodhpur_dl_head", "https://atarijodhpur.res.in/senior-scientist-heads-of-kvk-of-delhi", 0),
    ("atari_z3_kanpur", "https://atarikanpur.org.in/", 0),
    ("atari_z4_patna_status", "https://ataripatnaicar.org.in/kvks-status.php", 0),
    ("atari_z4_patna_host", "https://ataripatnaicar.org.in/host-institute.php", 0),
    ("atari_z4_patna_tech", "https://ataripatnaicar.org.in/kvks-technical.php", 0),
    ("atari_z4_patna_sau", "https://ataripatnaicar.org.in/sau.php", 0),
    ("atari_z4_patna_cau", "https://ataripatnaicar.org.in/cau.php", 0),
    ("atari_z4_patna_deemed", "https://ataripatnaicar.org.in/deemed.php", 0),
    ("atari_z4_patna_inst", "https://ataripatnaicar.org.in/institution.php", 0),
    ("atari_z4_patna_nrc", "https://ataripatnaicar.org.in/nationalresearchcenter.php", 0),
    ("atari_z5_kolkata", "https://www.atarikolkata.org/", 0),
    ("atari_z6_guwahati", "https://icaratariguwahati.org.in/", 0),
    ("atari_z7_umiam", "https://atariumiamicar.org.in/", 0),
    ("atari_z7_zcu3_kvks", "https://icarzcu3.gov.in/kvk_websites.html", 0),
    ("atari_z8_pune", "https://ataripune.org.in/", 0),
    ("atari_z8_kvk8", "https://kvk8.in/", 0),
    ("atari_z9_jabalpur", "https://atarijabalpur.org/", 0),
    ("atari_z10_hyderabad", "https://atari-hyderabad.org.in/", 0),
    ("atari_z11_bengaluru_js", "https://www.ataribengaluru.org/assets/index-D6uByWP0.js", 0),

    # VCI / DAHD / Fisheries / Forestry / Food Tech / Extension / Plant Health
    ("vci_dadf", "https://vci.dadf.gov.in/", 0),
    ("vci_nic", "https://vci.nic.in/", 0),
    ("nfdb_home", "https://nfdb.gov.in/", 0),
    ("cifnet_home", "https://cifnet.gov.in/", 0),
    ("cicef_home", "https://cicef.gov.in/", 0),
    ("icfre_en_inst", "https://www.icfre.gov.in/en/institutes", 0),
    ("icfre_en_dir", "https://www.icfre.gov.in/en/directorates", 0),
    ("niftem_kundli", "https://niftem.ac.in/", 0),
    ("niftem_thanjavur", "https://niftem-t.ac.in/", 0),
    ("cftri_mysuru", "https://www.cftri.res.in/", 0),
    ("manage_centres", "https://www.manage.gov.in/facultyStaff/faculty/centerStaff.asp", 0),
    ("manage_eei", "https://www.manage.gov.in/nf/mastertrainers/EEI-hyd.pdf", 0),

    # Karnataka Priority Universities, Colleges, ARSs, KVKs
    ("uasb_en_home", "https://www.uasbangalore.edu.in/en/home/", 0),
    ("uasb_colleges", "https://www.uasbangalore.edu.in/colleges-kn/", 0),
    ("uasd_email_pdf", "https://uasd.edu/wp-content/uploads/Email.pdf", 0),
    ("uasd_teldir_pdf", "http://www.uasd.edu/images/uasd_data/teldir5.pdf", 0),
    ("uasr_en_home", "https://uasraichur.karnataka.gov.in/en", 0),
    ("ksnuaahs_uahs", "https://uahs.edu.in/", 0),
    ("uhs_bagalkot_www", "https://www.uhsbagalkot.edu.in/", 0),
    ("uhs_bagalkot_http", "http://www.uhsbagalkot.edu.in/", 0),
    ("kvafsu_en_vc_bidar", "https://kvafsu.edu.in/vcn_bidar.html", 0),
    ("kvk_dharwad", "http://www.kvkdharwad.org", 0),
    ("kvk_vijayapura1", "https://kvkvijayapura.org", 0),
    ("kvk_vijayapura2", "http://kvkvijayapura2.com/", 0),
    ("kvk_bagalkot", "http://www.kvkbagalkot.com", 0),
    ("kvk_haveri", "http://www.kvkhaveri.in", 0),
    ("kvk_uk_sirsi", "https://www.kvkuttarkannada.org", 0),
    ("kvk_dk", "https://kvkdk.org/", 0),
    ("kvk_jss_mysuru", "https://icarjsskvk.org/", 0),
    ("kvk_raichur", "https://kvkraichur.org/", 0),
]

RELEVANT_SUBLINK_RE = re.compile(
    r"(kvk|atari|accred|naeab|list-agricultural|central-agri|state-agri|deemed|"
    r"instit|univ|college|constituent|affiliated|research[-_ ]?station|zars|rars|ars|"
    r"hrs|zahrs|lric|fric|extension|directorat|veterin|fisher|horti|forest|campus|"
    r"directory|host[-_ ]?instit|recognized|recognition|schedule)",
    re.IGNORECASE,
)

ATARI_ALLOWED_DOMAINS = {
    "atariz1.org.in", "atarijodhpur.res.in", "atarikanpur.org.in", "ataripatnaicar.org.in",
    "atarikolkata.org", "icaratariguwahati.org.in", "atariumiamicar.org.in",
    "ataripune.org.in", "kvk8.in", "atarijabalpur.org", "atari-hyderabad.org.in",
    "ataribengaluru.org", "icarzcu3.gov.in",
}

KA_UNI_DOMAINS = {
    "uasbangalore.edu.in", "uasd.edu", "uasraichur.karnataka.gov.in",
    "uahs.edu.in", "uhsbagalkot.edu.in", "kvafsu.edu.in",
}

PRIORITY_DOMAINS = (
    ATARI_ALLOWED_DOMAINS
    | KA_UNI_DOMAINS
    | {
        "icar.gov.in", "icar.org.in", "ugc.gov.in", "igod.gov.in",
        "vci.dadf.gov.in", "vci.nic.in", "nfdb.gov.in", "cifnet.gov.in",
        "icfre.gov.in", "niftem.ac.in", "niftem-t.ac.in", "cftri.res.in",
    }
)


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
    elif "javascript" in ct or parsed.path.lower().endswith(".js"):
        ext = ".js"
    elif "json" in ct or parsed.path.lower().endswith(".json"):
        ext = ".json"
    elif "csv" in ct or parsed.path.lower().endswith(".csv"):
        ext = ".csv"
    elif "spreadsheet" in ct or "excel" in ct or parsed.path.lower().endswith((".xlsx", ".xls")):
        ext = ".xlsx" if parsed.path.lower().endswith(".xlsx") or "openxmlformats" in ct else ".xls"
    return f"{host}__{path_part}__{url_hash}{ext}"


def normalize_host(host: str) -> str:
    h = host.lower().strip()
    return h[4:] if h.startswith("www.") else h


def is_priority_host(url: str) -> bool:
    h = normalize_host(urlparse(url).netloc)
    return h in PRIORITY_DOMAINS or h.endswith((".icar.gov.in", ".icar.org.in", ".icfre.gov.in"))


def fetch_url(session: requests.Session, url: str, timeout: int = 20) -> Dict:
    tls_verified = True
    try:
        resp = session.get(url, headers=HEADERS, timeout=timeout, allow_redirects=True, verify=True)
    except requests.exceptions.SSLError:
        tls_verified = False
        resp = session.get(url, headers=HEADERS, timeout=timeout, allow_redirects=True, verify=False)

    content_type = resp.headers.get("Content-Type", "")
    is_binary = any(
        t in content_type.lower()
        for t in ["pdf", "excel", "spreadsheet", "octet-stream", "zip"]
    )
    if resp.status_code == 403 and not is_binary and "not allowed by policy" in resp.text[:300].lower():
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
                "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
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


def extract_icar_institute_seeds() -> List[Tuple[str, str, int]]:
    """Extract all 110 official ICAR institute URLs already downloaded in icar.org.in/en/institutes."""
    p = RAW_DIR / "icar.org.in__en_institutes__9e0bbe1406.html"
    if not p.exists():
        return []
    soup = BeautifulSoup(p.read_text(encoding="utf-8", errors="ignore"), "lxml")
    out: List[Tuple[str, str, int]] = []
    seen = set()
    for tbl in soup.find_all("table"):
        for tr in tbl.find_all("tr")[1:]:
            a = tr.find("a", href=True)
            if not a:
                continue
            href = a["href"].split("#")[0].strip()
            if href.startswith("http") and href not in seen:
                seen.add(href)
                out.append(("icar_inst_site", href, 1))
    return out


def extract_igod_list_all_seeds() -> List[Tuple[str, str, int]]:
    """Extract IGOD /list_all AJAX URLs (excluding schemes SPMA) from already-fetched sector HTMLs."""
    out: List[Tuple[str, str, int]] = []
    seen = set()
    for f in RAW_DIR.glob("igod.gov.in__sector_*__*.html"):
        out.extend(_extract_igod_buttons(f, seen))
    return out


def _extract_igod_buttons(html_file: Path, seen: Set[str]) -> List[Tuple[str, str, int]]:
    soup = BeautifulSoup(html_file.read_text(encoding="utf-8", errors="ignore"), "lxml")
    out: List[Tuple[str, str, int]] = []
    for btn in soup.select("[data-url]"):
        u = btn["data-url"].strip()
        if "/SPMA/" in u or "/E013/" in u:
            continue
        if u.startswith("http") and u not in seen:
            seen.add(u)
            out.append(("igod_list_all", u, 1))
    return out


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    session = requests.Session()

    existing_manifest: List[Dict] = []
    seen_ok_urls: Set[str] = set()
    if MANIFEST_PATH.exists():
        existing_manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        for m in existing_manifest:
            if m.get("status") == "OK":
                sf = m.get("saved_file")
                if sf and (ROOT_DIR / sf).exists():
                    seen_ok_urls.add(m.get("requested_url", ""))
                    if m.get("final_url"):
                        seen_ok_urls.add(m["final_url"])

    queue: List[Tuple[str, str, int]] = list(TARGET_SEEDS)
    queue.extend(extract_igod_list_all_seeds())
    queue.extend(extract_icar_institute_seeds())

    new_entries: List[Dict] = []
    attempted_urls: Set[str] = set()
    igod_seen: Set[str] = {u for _, u, _ in queue if "igod.gov.in" in u}

    max_fetches = 360
    fetch_count = 0

    while queue and fetch_count < max_fetches:
        label, url, depth = queue.pop(0)
        norm_url = url.split("#")[0].strip()
        if not norm_url or norm_url in attempted_urls or norm_url in seen_ok_urls:
            continue
        attempted_urls.add(norm_url)

        fetch_count += 1
        print(f"[{fetch_count}/{max_fetches}] (d={depth}) {label}: {norm_url}")
        try:
            entry = fetch_url(session, norm_url, timeout=18)
            entry["source_label"] = label
            entry["depth"] = depth
            new_entries.append(entry)

            if entry.get("status") != "OK" or not entry.get("saved_file"):
                time.sleep(0.1)
                continue

            saved_path = ROOT_DIR / entry["saved_file"]
            ctype = (entry.get("content_type") or "").lower()

            # Dynamic discovery from UGC unijs.js
            if label == "ugc_unijs" and saved_path.exists():
                js_txt = saved_path.read_text(encoding="utf-8", errors="ignore")
                for m in re.findall(r'["\'](/universitydetails/[^"\']+|/colleges/[^"\']+|/api/[^"\']+)["\']', js_txt, re.I):
                    full = urljoin("https://www.ugc.gov.in/", m)
                    if full not in attempted_urls:
                        queue.insert(0, ("ugc_api_sub", full, 1))

            # Dynamic discovery from ATARI Bengaluru Vite JS bundle
            if label == "atari_z11_bengaluru_js" and saved_path.exists():
                js_txt = saved_path.read_text(encoding="utf-8", errors="ignore")
                for m in re.findall(r'https?://[^\s"\'`<>]+ataribengaluru[^\s"\'`<>]+|/api/[^\s"\'`<>]+|/[a-zA-Z0-9_-]*kvk[a-zA-Z0-9_/-]*\.json', js_txt, re.I):
                    full = urljoin("https://www.ataribengaluru.org/", m)
                    if full not in attempted_urls:
                        queue.insert(0, ("atari_z11_discovered", full, 1))

            # Dynamic IGOD newly fetched sectors -> add their /list_all AJAX endpoints
            if label.startswith("igod_sector_") and saved_path.exists():
                for child in _extract_igod_buttons(saved_path, igod_seen):
                    queue.insert(0, child)

            # Parse sublinks on depth 0 HTML pages for priority directories
            if depth == 0 and "html" in ctype and saved_path.exists():
                html_txt = saved_path.read_text(encoding="utf-8", errors="ignore")
                soup = BeautifulSoup(html_txt, "lxml")
                added = 0
                for a in soup.find_all("a", href=True):
                    href = a["href"].strip()
                    if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
                        continue
                    full = urljoin(entry["final_url"], href).split("#")[0].strip()
                    if full in attempted_urls or full in seen_ok_urls:
                        continue
                    if not is_priority_host(full):
                        continue
                    anchor = " ".join(a.get_text(" ", strip=True).split())
                    is_doc = full.lower().endswith((".pdf", ".csv", ".xlsx", ".xls", ".json"))
                    if (is_doc and RELEVANT_SUBLINK_RE.search(full + " " + anchor)) or RELEVANT_SUBLINK_RE.search(full + " " + anchor):
                        queue.insert(0 if (label.startswith(("icar_", "atari_", "vci_", "ksnuaahs", "uas", "uhs", "kvafsu"))) else len(queue), (f"{label}__sub", full, 1))
                        added += 1
                        if added >= 25:
                            break

        except Exception as exc:
            if "SANDBOX_POLICY_BLOCKED" in str(exc):
                print(f"\nAborted: {exc}")
                raise SystemExit(2)
            new_entries.append(
                {
                    "source_label": label,
                    "requested_url": norm_url,
                    "depth": depth,
                    "status": "FETCH_EXCEPTION",
                    "error": f"{type(exc).__name__}: {exc}",
                    "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
                }
            )
        time.sleep(0.1)

    # Merge into fetch_manifest.json without duplicating identical URLs
    by_url: Dict[str, Dict] = {m["requested_url"]: m for m in existing_manifest if m.get("requested_url")}
    for m in new_entries:
        by_url[m["requested_url"]] = m
    merged = list(by_url.values())

    MANIFEST_TARGET_PATH.write_text(json.dumps(new_entries, indent=2), encoding="utf-8")
    MANIFEST_PATH.write_text(json.dumps(merged, indent=2), encoding="utf-8")

    ok_new = sum(1 for m in new_entries if m.get("status") == "OK")
    ok_tot = sum(1 for m in merged if m.get("status") == "OK")
    print(f"\nTargeted pass: {len(new_entries)} attempted ({ok_new} OK). Combined manifest: {len(merged)} total ({ok_tot} OK).")


if __name__ == "__main__":
    main()
