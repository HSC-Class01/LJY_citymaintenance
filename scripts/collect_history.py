#!/usr/bin/env python3
"""Discover the official annual urban renewal statistical tables."""
import json
import re
from html import unescape
from urllib.request import Request, urlopen

BASE = 'https://stat.molit.go.kr'


def get(url):
    with urlopen(Request(url, headers={'User-Agent':'LJY-citymaintenance/1.0 (public statistics research)'}), timeout=60) as r:
        data=r.read()
        for encoding in ['utf-8-sig','cp949']:
            try: return data.decode(encoding)
            except UnicodeDecodeError: pass
        raise ValueError('Unsupported source page encoding')


def main():
    urls=[
        BASE+'/portal/cate/statMetaView.do?hRsId=17&hFormId=6194',
        BASE+'/portal/cate/statView.do?hRsId=17&hFormId=6190&sStart=1970&sEnd=2025',
        BASE+'/portal/cate/statView.do?hRsId=17&hFormId=6189&sStart=1970&sEnd=2025',
    ]
    for url in urls:
        page=get(url)
        print('SOURCE',url,'CHARS',len(page))
        scripts=re.findall(r'<script[^>]+src=[\"\']([^\"\']+)',page,re.I)
        print('SCRIPTS',json.dumps(scripts,ensure_ascii=False))
        patterns=[r'.{0,200}(?:onclick|fileDown|FileDown|filePath|oFileName|rFileName|sStart|sEnd|ajax|\.do[\"\']).{0,240}']
        lines=[]
        for line in page.splitlines():
            if any(re.search(p,line,re.I) for p in patterns):lines.append(unescape(line.strip()))
        print('DETAILS','\n'.join(lines)[:24000])
        for marker in ['/portal/stat/columns.do','/portal/stat/data.do']:
            pos=page.find(marker)
            if pos>=0: print('API_CONTEXT',page[max(0,pos-3000):pos+7000])


if __name__=='__main__': main()
