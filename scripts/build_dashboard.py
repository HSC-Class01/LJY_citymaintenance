#!/usr/bin/env python3
"""Build a self-contained static dashboard from the collected official CSV."""
import csv
import hashlib
import html
import json
import math
import shutil
from collections import Counter
from pathlib import Path
from build_history import build_history

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ['시도', '시군구', '구역명칭', '현 사업추진단계', '사업유형', '사업시행자', '공급 예정 세대수']


def quantile(values, p):
    if not values:
        return None
    pos = (len(values) - 1) * p
    lower = math.floor(pos)
    return values[lower] + (values[math.ceil(pos)] - values[lower]) * (pos - lower)


def describe(values):
    values = sorted(values)
    n = len(values)
    if not n:
        return dict(n=0, sum=0, mean=None, median=None, min=None, max=None, q1=None, q3=None, std=None)
    mean = sum(values) / n
    return dict(n=n, sum=sum(values), mean=mean, median=quantile(values, .5), min=values[0], max=values[-1], q1=quantile(values, .25), q3=quantile(values, .75), std=math.sqrt(sum((v-mean)**2 for v in values)/n))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def bar_figure(path, title, counter, subtitle):
    items = sorted(counter.items(), key=lambda v: (-v[1], v[0]))
    width, left, right, row_h = 1120, 220, 110, 46
    height = 140 + row_h * len(items)
    maximum = max(counter.values(), default=1)
    esc = html.escape
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" aria-label="{esc(title)}" style="font-family:Noto Sans KR,Malgun Gothic,sans-serif"><title>{esc(title)}</title><rect width="100%" height="100%" fill="white"/>', f'<text x="30" y="42" font-size="27" font-weight="700" fill="#163343">{esc(title)}</text>', f'<text x="30" y="73" font-size="17" fill="#607483">{esc(subtitle)}</text>']
    for i, (label, count) in enumerate(items):
        y = 102 + i * row_h
        bar_w = (width-left-right) * count / maximum
        parts.extend([f'<text x="{left-18}" y="{y+22}" text-anchor="end" font-size="19" fill="#456171">{esc(label)}</text>', f'<rect x="{left}" y="{y}" width="{width-left-right}" height="30" rx="4" fill="#eff4f6"/>', f'<rect x="{left}" y="{y}" width="{bar_w}" height="30" rx="4" fill="#087f8c"><title>{esc(label)}: {count:,}건</title></rect>', f'<text x="{width-35}" y="{y+22}" text-anchor="end" font-size="19" fill="#23495d">{count:,}</text>'])
    parts.append('</svg>')
    path.write_text('\n'.join(parts), encoding='utf-8')


def build():
    csv_path = ROOT/'data/processed/citymaintenance.csv'
    metadata = json.loads((ROOT/'data/metadata.json').read_text(encoding='utf-8'))
    with csv_path.open(encoding='utf-8-sig', newline='') as stream:
        source = list(csv.DictReader(stream))
    if not source or len(source) != metadata['row_count']:
        raise ValueError('CSV record count does not match collection metadata')
    rows = []
    for item in source:
        numeric = item['공급예정세대수_수치'].strip()
        value = int(numeric) if numeric else None
        if value is not None and value < 0:
            raise ValueError('Negative planned household count')
        rows.append({**{field:item[field] for field in FIELDS}, 'households':value})
    numeric = [r['households'] for r in rows if r['households'] is not None]
    positive = [v for v in numeric if v > 0]
    regions = Counter(r['시도'] for r in rows)
    types = Counter(r['사업유형'] for r in rows)
    stages = Counter(r['현 사업추진단계'] for r in rows)
    duplicate_count = len(rows)-len({tuple(r[f] for f in FIELDS) for r in rows})
    stats = {
        'source':metadata['source_page'], 'file_label_date':metadata['release']['file_label_date'],
        'collected_at_kst':metadata['collected_at_kst'], 'count':len(rows), 'regions':len(regions),
        'numeric':describe(numeric), 'positive':describe(positive), 'zeros':numeric.count(0),
        'nonnumeric':len(rows)-len(numeric), 'missingOperator':sum(not r['사업시행자'] for r in rows),
        'duplicates':duplicate_count, 'by_region':dict(regions), 'by_type':dict(types), 'by_stage':dict(stages),
        'denominator':'원본 행 수 (완전 중복 행 포함)',
        'quartiles':'linear interpolation at (n-1)*p', 'standard_deviation':'sqrt(sum((x-mean)^2)/n)',
        'csv_sha256':hashlib.sha256(csv_path.read_bytes()).hexdigest(),
    }
    output = ROOT/'docs'
    (output/'assets').mkdir(parents=True, exist_ok=True)
    (output/'figures').mkdir(parents=True, exist_ok=True)
    history=build_history(output)
    assets=sorted((p for p in (ROOT/'dashboard').iterdir() if p.suffix in ['.js','.mjs','.css']),key=lambda p:p.name)
    asset_hash=hashlib.sha256(b''.join(p.name.encode('utf-8')+b'\0'+p.read_bytes()+b'\0' for p in assets)).hexdigest()[:12]
    asset_prefix=f'assets/{asset_hash}'
    (output/asset_prefix).mkdir(parents=True,exist_ok=True)
    payload = {'rows':rows, 'metadata':metadata, 'statistics':stats, 'history':history, 'asset_prefix':asset_prefix}
    serialized = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
    template = (ROOT/'dashboard/index.template.html').read_text(encoding='utf-8')
    template=template.replace('href="assets/styles.css"',f'href="{asset_prefix}/styles.css"').replace('src="assets/app.js"',f'src="{asset_prefix}/app.js"')
    if template.count('{{DATASET_JSON}}') != 1:
        raise ValueError('Dashboard template must contain exactly one data placeholder')
    (output/'index.html').write_text(template.replace('{{DATASET_JSON}}',serialized), encoding='utf-8')
    for asset in assets:
        shutil.copyfile(asset, output/asset_prefix/asset.name)
    shutil.copyfile(csv_path, output/'citymaintenance.csv')
    shutil.copyfile(ROOT/'data/metadata.json', output/'metadata.json')
    write_json(output/'statistics.json',stats)
    (output/'.nojekyll').write_text('',encoding='utf-8')
    subtitle = f"국토교통부 · 자료명 날짜 {stats['file_label_date']} · 전체 {len(rows):,}행 (완전 중복 {duplicate_count}행 포함)"
    bar_figure(output/'figures/regions.svg','시도별 도시정비사업 분포',regions,subtitle)
    bar_figure(output/'figures/types.svg','사업유형별 도시정비사업 분포',types,subtitle)
    bar_figure(output/'figures/stages.svg','현재 추진단계별 도시정비사업 분포',stages,subtitle)
    print(f"Dashboard built: {len(rows):,} rows, {len(regions)} regions, {len(positive):,} positive household values")
    print(f"Planned household sum {sum(positive):,}; positive median {stats['positive']['median']:,.1f}")


if __name__ == '__main__':
    build()
