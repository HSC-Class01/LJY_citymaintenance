import {summarize, group, cleanLabel} from './core.mjs';

export const typeNames = ['1)재개발(주택정비)', '2)재개발(도시정비)', '3)재건축(공동주택)', '4)재건축(단독주택)', '5)주거환경개선'];
export function typeProfile(rows, type) {
  const selected = rows.filter(r => r['사업유형'] === type);
  const stats = summarize(selected);
  const regions = group(selected, '시도');
  const lateStageCount = selected.filter(r => /^[67]\)/.test(r['현 사업추진단계'])).length;
  return {...stats, type, label:cleanLabel(type), share:rows.length ? selected.length / rows.length : null,
    positiveCoverage:selected.length ? stats.positive.n / selected.length : null,
    lateStageCount, lateStageShare:selected.length ? lateStageCount / selected.length : null,
    topThreeShare:selected.length ? regions.slice(0,3).reduce((s,r)=>s+r.count,0)/selected.length : null,
    regions, stages:group(selected,'현 사업추진단계'), operators:group(selected,'사업시행자'),
    largest:selected.filter(r=>r.households>0).sort((a,b)=>b.households-a.households).slice(0,10)};
}
export const compareTypes = rows => typeNames.map(type=>typeProfile(rows,type));
export function seriesSummary(points) {
  const sorted=points.filter(p=>Number.isFinite(p.value)&&(!p.period_kind||p.period_kind==='annual')).sort((a,b)=>a.year-b.year);
  if(!sorted.length)return {first:null,last:null,change:null,percent:null,cagr:null,years:0};
  const first=sorted[0],last=sorted.at(-1),previous=sorted.at(-2),span=last.year-first.year;
  const adjacent=previous && last.year-previous.year===1;
  return {first,last,years:sorted.length,change:adjacent?last.value-previous.value:null,
    percent:adjacent&&previous.value!==0?(last.value/previous.value-1)*100:null,
    cagr:span>0&&first.value>0&&last.value>0?((last.value/first.value)**(1/span)-1)*100:null};
}
export function panelSeries(records) {
  const map=new Map();
  for(const row of records){const key=JSON.stringify([row.scope,row.region,row.type,row.status||'계',row.metric,row.unit]);
    if(!map.has(key))map.set(key,{key,label:[row.region,row.type].filter(v=>v!=='전국').join(' · ')||'전국',rows:[]});
    map.get(key).rows.push(row);
  }
  return [...map.values()].map(s=>({...s,rows:s.rows.sort((a,b)=>a.year-b.year),summary:seriesSummary(s.rows)}));
}
export function selectHistory(records,filters={}){
  return records.filter(r=>(filters.includeBase||!r.period_kind||r.period_kind==='annual')&&(filters.includeStatuses||!r.status||r.status==='계')&&(!filters.scope||r.scope===filters.scope)&&(!filters.region||r.region===filters.region)
    &&(!filters.type||r.type===filters.type)&&(!filters.metric||r.metric===filters.metric)
    &&(!filters.start||r.year>=Number(filters.start))&&(!filters.end||r.year<=Number(filters.end)));
}
