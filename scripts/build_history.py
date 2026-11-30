"""Normalize official tables without adding totals or filling absent observations."""
import csv
import hashlib
import io
import json
import re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
REGIONS=dict(zip(['서울','부산','대구','인천','광주','대전','울산','세종','경기','강원','충북','충남','전북','전남','경북','경남','제주'],['서울특별시','부산광역시','대구광역시','인천광역시','광주광역시','대전광역시','울산광역시','세종특별자치시','경기도','강원특별자치도','충청북도','충청남도','전북특별자치도','전라남도','경상북도','경상남도','제주특별자치도']))
PRIMARY={6187:(1,2),6188:(6,7),6189:(5,7),6190:(7,9),6191:(23,25),6192:(24,26)}
COLUMNS=['year','region','type','scope','status','metric','metric_id','unit','value','raw_value','default_count','default_households','period_kind','period_label']
PERIOD_SOURCES=[
 {'label':'재개발 첫 기간(1973~2004) 확인: 국토교통부 통계연보','url':'https://www.codil.or.kr/filebank/original/EC/OTKCEC240469/OTKCEC240469.pdf'},
 {'label':'주거환경개선 첫 기간(1989~2004) 확인: 국토교통부 인용 표','url':'https://cerik.re.kr/uploads/report/2455/노후%20주택의%20개·보수%20및%20리모델링%20지원%20정책%20연구.pdf'},
]


def number(value):
    text=str(value if value is not None else '').strip().replace(',','')
    if text in ('','-','…','...','–'):return None
    if not re.fullmatch(r'-?\d+(?:\.\d+)?',text):raise ValueError(f'Unrecognized official numeric value: {value!r}')
    return float(text) if '.' in text else int(text)


def metric_name(column,columns):
    names=[re.sub(r'\s+','',column['DATA_DIV_NM'])]
    parent=column['UP_DATA_DIV_ID'];visited={column['DATA_DIV_ID']}
    while parent and parent not in visited:
        visited.add(parent);node=columns[parent]
        names.append(re.sub(r'\s+','',node['DATA_DIV_NM']));parent=node['UP_DATA_DIV_ID']
    names.reverse()
    result=[]
    for value in names:
        if not result or result[-1]!=value:result.append(value)
    return ' > '.join(result)


def unit(label):
    if '면적' in label:return '㎡'
    if '철거' in label:return '동'
    if any(s in label for s in ['주택','가구','조합원','일반분양','임대']):return '호'
    if '조합' in label:return '조합'
    return '개소'


def build_history(output):
    path=ROOT/'data/history/manifest.json'
    if not path.exists():raise ValueError('Historical source manifest is missing. Run the history collection workflow first.')
    manifest=json.loads(path.read_text(encoding='utf-8'));records=[];coverage=[];keys=set()
    for table in manifest['tables']:
        responses={}
        for kind in ['columns','data']:
            entry=table['responses'][kind];raw=(ROOT/entry['path']).read_bytes()
            if hashlib.sha256(raw).hexdigest()!=entry['sha256']:raise ValueError(f'Historical source checksum mismatch: {entry["path"]}')
            responses[kind]=json.loads(raw)['data']
        columns={c['DATA_DIV_ID']:c for c in responses['columns']}
        dims=[c for c in responses['columns'] if c['DATA_DIV']=='D']
        measures=[c for c in responses['columns'] if c['DATA_DIV']=='M']
        count_id,households_id=PRIMARY[table['table_id']]
        source_rows=responses['data'];table_rows=[]
        for source in source_rows:
            raw_year=str(source[str(dims[0]['DATA_DIV_ID'])])
            if not re.fullmatch(r'\d{4}',raw_year):raise ValueError(f'Unexpected year label {raw_year!r}')
            year=int(raw_year);region='전국';status='계'
            if table['scope']=='regional':
                original=source[str(dims[1]['DATA_DIV_ID'])]
                if original not in ['계','총계','전국','합계'] and original not in REGIONS:raise ValueError(f'Unrecognized source region: {original}')
                region=REGIONS.get(original,'전국')
                if len(dims)>2:status=source[str(dims[2]['DATA_DIV_ID'])]
            period_kind='annual';period_label=str(year)
            if table['scope']=='annual' and year==2004 and table['table_id'] in [6187,6189]:
                period_kind='historical_cumulative_base';period_label='1989–2004 누계' if table['table_id']==6187 else '1973–2004 누계'
            for col in measures:
                cid=col['DATA_DIV_ID'];label=metric_name(col,columns);raw_value=source.get(str(cid),'')
                record=dict(zip(COLUMNS,[year,region,table['type'],table['scope'],status,label,f'{table["table_id"]}:{cid}',unit(label),number(raw_value),str(raw_value if raw_value is not None else ''),cid==count_id,cid==households_id,period_kind,period_label]))
                key=tuple(record[f] for f in ['year','region','type','scope','status','metric_id'])
                if key in keys:raise ValueError(f'Duplicate historical panel cell: {key}')
                keys.add(key);records.append(record);table_rows.append(record)
        ordinary=[r for r in table_rows if r['period_kind']=='annual']
        years=sorted({r['year'] for r in ordinary})
        coverage.append({'table_id':table['table_id'],'title':table['title'],'type':table['type'],'scope':table['scope'],'start':min(years),'end':max(years),'year_count':len(years),'region_count':len({r['region'] for r in ordinary if r['region']!='전국'}),'source_rows':len(source_rows),'normalized_cells':len(table_rows),'missing_cells':sum(r['value'] is None for r in table_rows),'source_url':table['source_url'],'default_count_metric':metric_name(columns[count_id],columns),'default_households_metric':metric_name(columns[households_id],columns)})
    records.sort(key=lambda r:(r['scope'],r['type'],r['region'],r['status'],r['metric_id'],r['year']))
    payload={'columns':COLUMNS,'rows':[[r[c] for c in COLUMNS] for r in records],'coverage':coverage,
             'collected_at_kst':manifest['collected_at_kst'],'period_sources':PERIOD_SOURCES,
             'notes':['전국 연도별 표와 지역별 누계 표는 서로 다른 통계계열입니다.',
                      '재개발 지역통계는 진행구분 계 행을 기본 분석에 사용합니다. 완료·시행중·미시행과 합산하지 않습니다.',
                      '2004 코드의 재개발·주거환경개선 값은 과거기간 누계이므로 연간 추이·전년비 계산에서 제외합니다.',
                      '과거 지역명은 현재 표준 시도명으로 표시합니다. 행정구역 경계가 동일하다는 의미는 아닙니다.',
                      '현재 5개 세부유형 목록을 과거 3개 대분류 집계로 분해하거나 이어붙이지 않습니다.']}
    output.mkdir(parents=True,exist_ok=True)
    (output/'history_panel.json').write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    buffer=io.StringIO(newline='');writer=csv.DictWriter(buffer,fieldnames=COLUMNS)
    writer.writeheader();writer.writerows(records)
    (output/'history_panel.csv').write_bytes(buffer.getvalue().encode('utf-8-sig'))
    summary={k:v for k,v in payload.items() if k not in ['rows','columns']}
    summary.update({'url':'history_panel.json','csv_url':'history_panel.csv','record_count':len(records),'baseline_cells':sum(r['period_kind']!='annual' for r in records),'columns':COLUMNS})
    (output/'history_coverage.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(f'Historical panel built: {len(records):,} cells, {len(coverage)} official tables; cumulative base periods flagged separately')
    return summary
