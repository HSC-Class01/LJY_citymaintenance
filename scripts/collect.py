#!/usr/bin/env python3
"""Download the complete official CSV; preserve bytes and validate before writing."""

import csv
import hashlib
import io
import json
import os
import re
import sys
import time
from collections import Counter
from datetime import datetime
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, unquote
from urllib.request import HTTPCookieProcessor, Request, build_opener
from zoneinfo import ZoneInfo


ROOT = Path(__file__).resolve().parents[1]
BASE = "https://www.data.go.kr"
CONFIG = json.loads((ROOT / "source.json").read_text(encoding="utf-8"))


class PageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def visible_text(html):
    html = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", "", html, flags=re.S | re.I)
    parser = PageText()
    parser.feed(html)
    return re.sub(r"\s+", " ", " ".join(parser.parts)).strip()


def request(opener, url):
    for attempt in range(3):
        try:
            req = Request(url, headers={
                "User-Agent": "LJY-citymaintenance/1.0 (public CSV research collector)",
                "Referer": CONFIG["page_url"],
            })
            with opener.open(req, timeout=60) as response:
                return response.read(), dict(response.headers), response.url
        except HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(2 ** attempt)
    raise RuntimeError("Download did not complete")


def discover(html):
    """Use the portal's download button, never its truncated preview table."""
    html = unescape(html)
    text = visible_text(html)
    dataset_id = CONFIG["dataset_id"]
    pattern = (r"fn_fileDataDown\s*\(\s*['\"]" + dataset_id
               + r"['\"]\s*,\s*['\"](uddi:[0-9a-fA-F-]+)['\"]")
    match = re.search(pattern, html)
    if not match:
        # The API shown on this same portal page identifies the file release.
        match = re.search(r"/" + dataset_id + r"/v1/(uddi:[0-9a-fA-F-]{36})", html)
    if not match:
        raise ValueError("Portal download identifier was not found; refusing to use preview rows")
    detail_id = match.group(1)
    known = CONFIG["known_release"]
    label = re.search(r"전국\s*도시정비사업\s*통합\s*데이터[_\s]+(20\d{6})", text)
    count = re.search(r"전체\s*행\s*([\d,]+)", text)
    expected = int(count.group(1).replace(",", "")) if count else None
    if detail_id == known["detail_id"]:
        if expected is not None and expected != known["expected_rows"]:
            raise ValueError("Portal row count differs from the configured release; review source.json")
        expected = known["expected_rows"]
    return {
        "detail_id": detail_id,
        "file_label_date": label.group(1) if label else (
            known["file_label_date"] if detail_id == known["detail_id"] else None),
        "expected_rows": expected,
    }


def find_attachment(value):
    if isinstance(value, dict):
        if value.get("atchFileId"):
            return value
        for child in value.values():
            found = find_attachment(child)
            if found:
                return found
    if isinstance(value, list):
        for child in value:
            found = find_attachment(child)
            if found:
                return found
    return None


def decode_csv(raw):
    for encoding in ("utf-8-sig", "cp949", "euc-kr"):
        try:
            return raw.decode(encoding), encoding
        except UnicodeDecodeError:
            pass
    raise ValueError("CSV is not UTF-8, CP949, or EUC-KR")


def decode_header(value):
    """HTTP libraries expose non-ASCII response header bytes as Latin-1."""
    value = unquote(value)
    try:
        return value.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return value


def parse_csv(raw, expected_rows):
    text, encoding = decode_csv(raw)
    if text.lstrip().startswith(("<", "{")):
        raise ValueError("The download returned an HTML/JSON response instead of a CSV")
    reader = csv.reader(io.StringIO(text, newline=""))
    header = next(reader, None)
    columns = CONFIG["columns"]
    compact = lambda value: re.sub(r"\s+", "", value).lstrip("\ufeff")
    if header is None or [compact(v) for v in header] != [compact(v) for v in columns]:
        raise ValueError(f"Unexpected CSV columns: {header!r}")
    rows = []
    for line, values in enumerate(reader, start=2):
        if not values or all(not v.strip() for v in values):
            continue
        if len(values) != len(columns):
            raise ValueError(f"Malformed CSV record at line {line}: {len(values)} fields")
        rows.append(dict(zip(columns, (v.strip() for v in values))))
    if not rows:
        raise ValueError("The CSV is empty")
    if expected_rows is not None and len(rows) != expected_rows:
        raise ValueError(f"Incomplete CSV: expected {expected_rows} records, got {len(rows)}")
    for number, row in enumerate(rows, start=1):
        if not row["시도"] or not row["구역명칭"]:
            raise ValueError(f"Missing region or district name in record {number}")
    return rows, encoding, header


def household_value(raw):
    value = raw.replace(",", "").strip()
    if value.isascii() and value.isdigit():
        return int(value), "0으로 기재" if int(value) == 0 else "수치 기재"
    if not value or value in ("-", "미정", "미상", "미기재"):
        return None, "미기재·미정"
    if re.sub(r"\s+", "", value) == "해당없음":
        return None, "해당없음"
    return None, "기타 비수치"


def csv_bytes(rows, columns):
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=columns, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode("utf-8-sig")


def save(relative, content):
    path = ROOT / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or path.read_bytes() != content:
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_bytes(content)
        tmp.replace(path)


def main():
    opener = build_opener(HTTPCookieProcessor())
    page, _, _ = request(opener, CONFIG["page_url"])
    release = discover(page.decode("utf-8-sig"))
    descriptor_url = BASE + "/tcs/dss/selectFileDataDownload.do?" + urlencode({
        "publicDataPk": CONFIG["dataset_id"],
        "publicDataDetailPk": release["detail_id"],
        "fileDetailSn": "1",
    })
    descriptor_raw, _, _ = request(opener, descriptor_url)
    descriptor = json.loads(descriptor_raw.decode("utf-8-sig"))
    attachment = find_attachment(descriptor)
    if not attachment:
        raise ValueError("The portal did not return an attachment ID")
    attachment_id = attachment["atchFileId"]
    if not re.fullmatch(r"[A-Za-z0-9_-]+", str(attachment_id)):
        raise ValueError("Invalid attachment ID")
    download_url = BASE + "/cmm/cmm/fileDownload.do?" + urlencode({
        "atchFileId": attachment_id,
        "fileDetailSn": str(attachment.get("fileDetailSn") or "1"),
    })
    raw, headers, final_url = request(opener, download_url)
    rows, encoding, original_columns = parse_csv(raw, release["expected_rows"])
    digest = hashlib.sha256(raw).hexdigest()
    raw_path = f"data/raw/citymaintenance_{digest[:16]}.csv"
    processed = []
    statuses = Counter()
    for row in rows:
        number, status = household_value(row["공급 예정 세대수"])
        statuses[status] += 1
        processed.append({**row, "공급예정세대수_수치": number, "공급예정세대수_상태": status})
    duplicate_count = len(rows) - len({tuple(row.values()) for row in rows})
    disposition = next((v for k, v in headers.items() if k.lower() == "content-disposition"), "")
    by_region = dict(sorted(Counter(row["시도"] for row in rows).items()))
    metadata = {
        "dataset_id": CONFIG["dataset_id"], "provider": CONFIG["provider"],
        "title": CONFIG["title"], "source_page": CONFIG["page_url"],
        "release": release, "download_url": download_url,
        "resolved_download_url": final_url, "content_disposition": decode_header(disposition),
        "license": CONFIG["license"], "source_update_frequency": CONFIG["update_frequency"],
        "collection_method": "official_csv_download", "raw_path": raw_path,
        "raw_sha256": digest, "raw_bytes": len(raw), "raw_encoding": encoding,
        "original_columns": original_columns, "row_count": len(rows),
        "expected_row_count_matches": len(rows) == release["expected_rows"] if release["expected_rows"] is not None else None,
        "duplicate_rows_preserved": duplicate_count,
        "missing_by_column": {c: sum(not r[c] for r in rows) for c in CONFIG["columns"]},
        "household_value_status": dict(sorted(statuses.items())),
        "by_region": by_region,
    }
    previous_path = ROOT / "data/metadata.json"
    previous = json.loads(previous_path.read_text(encoding="utf-8")) if previous_path.exists() else {}
    stable_previous = {k: v for k, v in previous.items() if k != "collected_at_kst"}
    metadata["collected_at_kst"] = previous.get("collected_at_kst") if stable_previous == metadata else datetime.now(ZoneInfo("Asia/Seoul")).isoformat(timespec="seconds")
    report = [
        "# 전국 도시정비사업 수집 결과", "",
        f"- 출처: [{CONFIG['title']}]({CONFIG['page_url']})",
        f"- 수집 시각(KST): {metadata['collected_at_kst']}",
        f"- 원본 파일명 날짜 표기: {release['file_label_date'] or '확인되지 않음'} (수집일과 다름)",
        f"- 수집 행 수: **{len(rows):,}건**",
        f"- 원본 행 수 검증: {release['expected_rows'] if release['expected_rows'] is not None else '페이지에 미표시'}",
        f"- 원본 인코딩: {encoding}; 가공 CSV: UTF-8 BOM",
        f"- 완전히 같은 중복 행: {duplicate_count}건 (원본대로 보존)", "",
        "| 시도 | 사업 수 |", "| --- | ---: |",
        *[f"| {region} | {count:,} |" for region, count in by_region.items()], "",
        "공급 예정 세대수의 원문은 보존합니다. `0`, `해당없음`, 빈 값은 구분하며,",
        "비수치 값을 임의로 0으로 바꾸지 않습니다. 현재 단계의 단면 자료이므로 사업별",
        "진행 기간·일정·확정 공급량을 이 파일만으로 추정할 수 없습니다.", "",
    ]
    # All downloads and validation complete before replacing any published data.
    save(raw_path, raw)
    save("data/processed/citymaintenance.csv", csv_bytes(processed, list(processed[0])))
    save("data/processed/citymaintenance.json", (json.dumps(processed, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    save("data/metadata.json", (json.dumps(metadata, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    save("data/REPORT.md", "\n".join(report).encode("utf-8"))
    print(f"Collected and validated {len(rows):,} records; raw SHA-256: {digest}")
    print(f"Raw: {raw_path}; processed CSV/JSON: data/processed/")
    if summary_path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary_path, "a", encoding="utf-8") as summary:
            summary.write("\n".join(report))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Collection failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
