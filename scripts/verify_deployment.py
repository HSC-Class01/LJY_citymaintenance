#!/usr/bin/env python3
"""Check the published Pages URL and its data after deployment propagation."""
import csv
import hashlib
import io
import json
import re
import sys
import time
import tempfile
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import Request, urlopen
from build_history import build_history

ROOT = Path(__file__).resolve().parents[1]


def fetch(base, relative=''):
    url = urljoin(base, relative)
    with urlopen(Request(url, headers={'User-Agent':'LJY-citymaintenance-deployment-check/1.0', 'Cache-Control':'no-cache'}), timeout=30) as response:
        data = response.read()
        if response.status != 200:
            raise ValueError(f'{url}: HTTP {response.status}')
        return data, response.headers.get('Content-Type', '')


def verify(base):
    metadata = json.loads((ROOT/'data/metadata.json').read_text(encoding='utf-8'))
    raw, mime = fetch(base)
    if 'text/html' not in mime:
        raise ValueError(f'Unexpected HTML MIME type: {mime}')
    page = raw.decode('utf-8-sig')
    match = re.search(r'<script id="dataset" type="application/json">([\s\S]*?)</script>',page)
    if not match:
        raise ValueError('Published HTML does not contain the dashboard dataset')
    payload = json.loads(match.group(1))
    if len(payload['rows']) != metadata['row_count']:
        raise ValueError('Published record count does not match collection metadata')
    if payload['metadata'] != metadata:
        raise ValueError('Published collection metadata is stale')
    if 'href="https://github.com/jinawinwin"' not in page:
        raise ValueError('Published project author link is missing')
    checks = [f'HTML: HTTP 200; {len(payload["rows"]):,} records; author link present']
    assets=sorted(p for p in (ROOT/'dashboard').iterdir() if p.suffix in ['.js','.mjs','.css'])
    for asset in assets:
        relative=payload.get('asset_prefix','assets')+'/'+asset.name
        mime_word='text/css' if asset.suffix=='.css' else 'javascript'
        body, content_type = fetch(base,relative)
        valid_type = mime_word in content_type or (mime_word == 'javascript' and 'ecmascript' in content_type)
        if not valid_type:
            raise ValueError(f'{relative}: browser cannot load MIME type {content_type}')
        expected = (ROOT/'dashboard'/Path(relative).name).read_bytes()
        if body != expected:
            raise ValueError(f'{relative}: published asset differs from source')
        checks.append(f'{relative}: HTTP 200; MIME {content_type}; source matches')
    body, _ = fetch(base,'statistics.json')
    stats = json.loads(body)
    if stats != payload['statistics']:
        raise ValueError('Published statistics JSON differs from dashboard statistics')
    body, _ = fetch(base,'citymaintenance.csv')
    records = list(csv.DictReader(io.StringIO(body.decode('utf-8-sig'))))
    if len(records) != metadata['row_count'] or hashlib.sha256(body).hexdigest() != stats['csv_sha256']:
        raise ValueError('Published CSV count or checksum does not match dashboard statistics')
    checks += [f'statistics.json: HTTP 200; {stats["count"]:,} records', f'citymaintenance.csv: HTTP 200; {len(records):,} records; SHA-256 matches']
    if not all(f'id="view-{name}"' in page for name in ['overview','types','panel']):
        raise ValueError('Published analysis tab panels are missing')
    if not payload.get('history'):
        raise ValueError('Published historical coverage metadata is missing')
    with tempfile.TemporaryDirectory() as temporary:
        directory=Path(temporary)
        expected_history=build_history(directory)
        if payload['history']!=expected_history:
            raise ValueError('Published historical coverage differs from the source tables')
        for filename in ['history_panel.json','history_panel.csv','history_coverage.json']:
            body,_=fetch(base,filename)
            if body!=(directory/filename).read_bytes():
                raise ValueError(f'{filename}: published historical data differs from the source build')
            checks.append(f'{filename}: HTTP 200; source matches')
        historical=json.loads((directory/'history_panel.json').read_text(encoding='utf-8'))
        if len(historical['rows'])!=payload['history']['record_count']:
            raise ValueError('Historical observation count mismatch')
        checks.append(f'Tabs and historical panel: 3 main tabs; {len(historical["rows"]):,} normalized source cells verified')
    for relative in ['figures/regions.svg','figures/types.svg','figures/stages.svg']:
        body, _ = fetch(base,relative)
        if not body.lstrip().startswith(b'<svg'):
            raise ValueError(f'{relative}: not an SVG figure')
        checks.append(f'{relative}: HTTP 200; SVG available')
    return checks


def main():
    base = (sys.argv[1] if len(sys.argv)>1 else 'https://hsc-class01.github.io/LJY_citymaintenance/').rstrip('/')+'/'
    for attempt in range(12):
        try:
            checks = verify(base)
            print('\n'.join(checks))
            print(f'Published dashboard verified: {base}')
            return
        except Exception as exc:
            if attempt == 11:
                raise
            print(f'Waiting for published content ({attempt+1}/12): {type(exc).__name__}: {exc}',flush=True)
            time.sleep(5)


if __name__ == '__main__':
    main()
