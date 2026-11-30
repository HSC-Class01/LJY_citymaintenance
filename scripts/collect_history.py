#!/usr/bin/env python3
"""Collect the official portal's public annual statistical table responses."""
import hashlib
import json
import re
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import HTTPCookieProcessor, Request, build_opener
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parents[1]
BASE='https://stat.molit.go.kr'
TABLES=[
    (6187,'주거환경개선','annual','연도별 주거환경개선사업 현황'),
    (6188,'주거환경개선','regional','시도별 주거환경개선사업 현황 누계'),
    (6189,'재개발','annual','연도별 재개발사업 현황'),
    (6190,'재개발','regional','시도별 재개발사업 현황 누계'),
    (6191,'재건축','annual','연도별 재건축사업 현황'),
    (6192,'재건축','regional','시도별 재건축사업 현황 누계'),
]


def fetch(opener,url):
    for attempt in range(3):
        try:
            with opener.open(Request(url,headers={'User-Agent':'LJY-citymaintenance/1.0 (public statistics research)','X-Requested-With':'XMLHttpRequest','Referer':BASE+'/portal/cate/statView.do?hRsId=17'}),timeout=60) as response:
                return response.read()
        except Exception:
            if attempt==2:raise
            time.sleep(2**attempt)


def main():
    opener=build_opener(HTTPCookieProcessor())
    result=[]
    staged={}
    for table_id,type_name,scope,title in TABLES:
        page_url=BASE+'/portal/cate/statView.do?'+urlencode({'hRsId':17,'hFormId':table_id})
        page=fetch(opener,page_url).decode('utf-8-sig')
        select=re.search(r'<select\b[^>]*\bid=[\"\']sStart[\"\'][^>]*>(.*?)</select>',page,re.S|re.I)
        years=sorted({int(v) for v in re.findall(r'<option\b[^>]*value=[\"\'](\d{4})[\"\']',select.group(1))}) if select else []
        if not years:raise ValueError(f'Available years missing in official table {table_id}')
        urls={
            'columns':BASE+'/portal/stat/columns.do?'+urlencode({'formId':table_id,'styleNum':1}),
            'data':BASE+'/portal/stat/data.do?'+urlencode({'formId':table_id,'styleNum':1,'apprYn':'Y','startDate':years[0],'endDate':years[-1]}),
        }
        table={'table_id':table_id,'type':type_name,'scope':scope,'title':title,'source_url':page_url,'available_years':years,'responses':{}}
        for kind,url in urls.items():
            chunks=[]
            if kind=='data':
                observations=[]
                # The official endpoint rejects overly long query periods.
                for offset in range(0,len(years),4):
                    chunk_years=years[offset:offset+4]
                    chunk_url=BASE+'/portal/stat/data.do?'+urlencode({'formId':table_id,'styleNum':1,'apprYn':'Y','startDate':chunk_years[0],'endDate':chunk_years[-1]})
                    chunk_raw=fetch(opener,chunk_url)
                    answer=json.loads(chunk_raw.decode('utf-8-sig'))
                    if answer.get('result') is False:raise ValueError(f'Table {table_id}: {answer.get("msg")}')
                    if not isinstance(answer.get('data'),list):raise ValueError(f'Table {table_id}: missing data array')
                    chunk_path=f'data/history/raw/chunks/table_{table_id}_{chunk_years[0]}_{chunk_years[-1]}.json'
                    staged[chunk_path]=chunk_raw
                    chunks.append({'url':chunk_url,'path':chunk_path,'sha256':hashlib.sha256(chunk_raw).hexdigest()})
                    observations.extend(answer['data'])
                obj={'result':True,'data':observations}
                raw=(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n').encode('utf-8')
                url=BASE+'/portal/stat/data.do'
            else:
                raw=fetch(opener,url)
                obj=json.loads(raw.decode('utf-8-sig'))
                if obj.get('result') is False:raise ValueError(f'Table {table_id}/{kind}: {obj.get("msg")}')
            if not obj:raise ValueError(f'Empty official table response: {table_id}/{kind}')
            relative=f'data/history/raw/table_{table_id}_{kind}.json'
            staged[relative]=raw
            table['responses'][kind]={'url':url,'path':relative,'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'chunks':chunks}
            print('TABLE',table_id,kind,'YEARS',years[0],years[-1],'BYTES',len(raw),'KEYS',list(obj))
            for key,value in obj.items():
                if isinstance(value,list):print('SAMPLE',table_id,kind,key,json.dumps(value[:2],ensure_ascii=False)[:7000])
        result.append(table)
    manifest={'provider':'국토교통부 국토교통 통계누리','statistic':'도시정비사업현황','statistic_id':17,'tables':result,
              'note':'연도별 표와 시도별 누계 표를 구분합니다. 주택·도시정비 및 공동·단독주택의 5개 세부유형은 이 연간 집계표에서 직접 제공되지 않습니다.'}
    path=ROOT/'data/history/manifest.json'
    previous=json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    old={k:v for k,v in previous.items() if k!='collected_at_kst'}
    manifest['collected_at_kst']=previous.get('collected_at_kst') if old==manifest else datetime.now(ZoneInfo('Asia/Seoul')).isoformat(timespec='seconds')
    staged['data/history/manifest.json']=(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n').encode('utf-8')
    for relative,raw in staged.items():
        target=ROOT/relative;target.parent.mkdir(parents=True,exist_ok=True)
        if not target.exists() or target.read_bytes()!=raw:target.write_bytes(raw)
    print('Collected',len(result),'official annual statistical tables')


if __name__=='__main__':main()
