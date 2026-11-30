import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {typeNames,compareTypes,seriesSummary,panelSeries,selectHistory} from '../dashboard/analysis.mjs';
import {csvCell} from '../dashboard/core.mjs';

const page=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
const data=JSON.parse(page.match(/<script id="dataset" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const panel=JSON.parse(readFileSync(new URL('../docs/history_panel.json',import.meta.url),'utf8'));
const records=panel.rows.map(row=>Object.fromEntries(panel.columns.map((key,i)=>[key,row[i]])));
const manifest=JSON.parse(readFileSync(new URL('../data/history/manifest.json',import.meta.url),'utf8'));
test('Five type profiles partition all original rows and household values',()=>{
  const profiles=compareTypes(data.rows);
  assert.deepEqual(profiles.map(p=>p.type),typeNames);
  if(data.metadata.raw_sha256==='0fa3fbd498fbb45502e0d47190a6b9800ca56055639b0c76e10ca9f224815eb6')assert.deepEqual(profiles.map(p=>p.count),[575,311,400,76,204]);
  assert.equal(profiles.reduce((n,p)=>n+p.count,0),data.metadata.row_count);
  assert.equal(profiles.reduce((n,p)=>n+p.positive.n,0),data.statistics.positive.n);
  assert.equal(profiles.reduce((n,p)=>n+p.positive.sum,0),data.statistics.positive.sum);
  assert.equal(profiles.reduce((n,p)=>n+p.lateStageCount,0),data.rows.filter(r=>/^[67]\)/.test(r['현 사업추진단계'])).length);
  for(const p of profiles)assert.equal(p.regions.reduce((n,r)=>n+r.count,0),p.count);
  assert.ok(compareTypes([]).every(p=>p.count===0&&p.positive.median===null&&p.share===null));
});
test('All six historical input responses retain their recorded source checksums',()=>{
  for(const table of manifest.tables)for(const item of Object.values(table.responses)){
    const raw=readFileSync(new URL('../'+item.path,import.meta.url));
    assert.equal(createHash('sha256').update(raw).digest('hex'),item.sha256,item.path);
  }
});
test('Every normalized historical value is traceable to its original table cell',()=>{
  const originals=new Map(manifest.tables.map(t=>[t.table_id,JSON.parse(readFileSync(new URL('../'+t.responses.data.path,import.meta.url),'utf8')).data]));
  const expected=manifest.tables.reduce((total,t)=>total+originals.get(t.table_id).length*JSON.parse(readFileSync(new URL('../'+t.responses.columns.path,import.meta.url),'utf8')).data.filter(c=>c.DATA_DIV==='M').length,0);
  assert.equal(records.length,expected);
  for(const row of records){
    const [table,column]=row.metric_id.split(':').map(Number);
    assert.ok(originals.get(table).some(original=>String(original['0'])===String(row.year)&&String(original[String(column)]??'')===row.raw_value),row.metric_id+' '+row.year);
    assert.equal(row.value,row.raw_value===''||row.raw_value==='-'?null:Number(row.raw_value.replaceAll(',','')));
  }
  assert.equal(new Set(records.map(r=>JSON.stringify([r.year,r.region,r.type,r.scope,r.status,r.metric_id]))).size,records.length);
});
test('Initial cumulative periods are preserved but excluded from annual series',()=>{
  const base=records.filter(r=>r.period_kind==='historical_cumulative_base');
  assert.equal(base.length,9);assert.ok(base.every(r=>r.year===2004&&['재개발','주거환경개선'].includes(r.type)));
  assert.ok(selectHistory(records,{scope:'annual'}).every(r=>r.period_kind==='annual'));
  const sample=[{year:2004,value:577,period_kind:'historical_cumulative_base'},{year:2005,value:19,period_kind:'annual'}];
  const summary=seriesSummary(sample);assert.equal(summary.first.year,2005);assert.equal(summary.change,null);assert.equal(summary.cagr,null);
});
test('Regional panels keep 17 regions and the true unbalanced time coverage',()=>{
  const regional=selectHistory(records,{scope:'regional'}).filter(r=>r.region!=='전국'&&r.default_count);
  assert.equal(new Set(regional.map(r=>r.region)).size,17);
  assert.equal(panelSeries(regional).length,51);
  const coverage=data.history.coverage.filter(c=>c.scope==='regional');
  assert.equal(regional.length,coverage.reduce((n,c)=>n+c.year_count*c.region_count,0));
  const redevelopment=coverage.find(c=>c.type==='재개발');
  assert.equal(regional.filter(r=>r.type==='재개발').length,redevelopment.year_count*redevelopment.region_count);
  assert.equal(regional.filter(r=>r.type==='재개발'&&r.year<redevelopment.start).length,0);
  assert.equal(selectHistory(records,{scope:'regional',type:'재개발'}).filter(r=>r.default_count).length,redevelopment.year_count*redevelopment.region_count);
  assert.equal(regional.find(r=>r.type==='재건축').metric,'조합인가 > 조합');
});
test('Year changes require adjacent observations; zero bases and signed numbers are handled',()=>{
  assert.equal(seriesSummary([{year:2020,value:10},{year:2022,value:20}]).percent,null);
  assert.equal(seriesSummary([{year:2020,value:0},{year:2021,value:20}]).percent,null);
  assert.equal(seriesSummary([{year:2020,value:20},{year:2021,value:10}]).percent,-50);
  assert.equal(csvCell(-50),'-50');assert.equal(csvCell('-50'),"'-50");
});
test('Accessible main and nested tabs plus data download links are present',()=>{
  for(const id of ['tab-overview','tab-types','tab-panel','view-overview','view-types','view-panel','panel-tab-overall','panel-tab-region','panel-tab-type','panel-tab-region-type'])assert.ok(page.includes('id="'+id+'"'),id);
  assert.ok(page.includes('href="history_panel.csv"'));
  assert.equal(data.history.record_count,records.length);
  assert.equal(data.history.coverage.length,6);
});
