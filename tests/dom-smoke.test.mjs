import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// A small DOM test double exercises production event handlers without a browser.
// It does not test browser layout or SVG rendering.
test('Production modules switch tabs, render all types and filter the historical panel',async()=>{
  const html=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
  const source=html.slice(0,html.indexOf('<script id="dataset"'));
  const dataset=html.match(/<script id="dataset" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const current=JSON.parse(dataset);
  const historical=JSON.parse(readFileSync(new URL('../docs/history_panel.json',import.meta.url),'utf8'));
  const historyRows=historical.rows.map(row=>Object.fromEntries(historical.columns.map((key,i)=>[key,row[i]])));
  const expectedRegional=historyRows.filter(r=>r.period_kind==='annual'&&r.status==='계'&&r.scope==='regional'&&r.region!=='전국'&&r.default_count);
  const nodes=new Map();
  const decode=s=>s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
  const attributes=s=>Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],decode(m[2])]));
  class Element{
    constructor(tag='div',attrs={}){this.tag=tag;this.attrs={};this.dataset={};this.events={};this.children=[];this.options=[];this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.clientWidth=620;this._html='';this.textContent='';for(const[k,v]of Object.entries(attrs))this.setAttribute(k,v);}
    setAttribute(k,v){this.attrs[k]=String(v);if(k==='id'){this.id=v;nodes.set(v,this);}if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=v;if(k==='href')this.hash=v.startsWith('#')?v:'';}
    getAttribute(k){return this.attrs[k]??null;}
    addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
    fire(name,event={}){for(const fn of this.events[name]||[])fn({target:this,preventDefault(){},...event});}
    click(){if(!this.disabled)this.fire('click');}
    focus(){}scrollIntoView(){}remove(){}
    appendChild(child){this.children.push(child);if(this.tag==='select'){this.options.push(child);if(this.options.length===1)this.value=child.value;}return child;}
    set innerHTML(value){this._html=value;this.children=[];
      if(this.tag==='select'){this.options=[];for(const m of value.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)){const attrs=attributes(m[1]),option=new Element('option',attrs);option.value=attrs.value??decode(m[2]);option.textContent=decode(m[2]);this.appendChild(option);}if(!this.options.length)this.value='';}
      if(this.id==='type-subtabs')this.children=parseButtons(value);
    }
    get innerHTML(){return this._html;}
    querySelectorAll(selector){if(selector==='[role="tab"]')return this.children.filter(c=>c.attrs.role==='tab');return [];}
    querySelector(selector){if(selector==='svg'&&this.innerHTML.includes('<svg'))return {outerHTML:this.innerHTML};return null;}
  }
  function parseButtons(markup){return [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(m=>{const attrs=attributes(m[1]);const el=attrs.id&&nodes.get(attrs.id)||new Element('button',attrs);for(const[k,v]of Object.entries(attrs))el.setAttribute(k,v);el.textContent=decode(m[2]);return el;});}
  for(const m of source.matchAll(/<([\w-]+)\b([^>]*\bid="[^"]+"[^>]*)>/g))new Element(m[1],attributes(m[2]));
  for(const m of source.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)){const attrs=attributes(m[1]);nodes.get(attrs.id).innerHTML=m[2];}
  const buttons=parseButtons(source),mainTabs=new Element();mainTabs.children=buttons.filter(b=>b.dataset.mainTab);
  nodes.get('panel-subtabs').children=buttons.filter(b=>b.dataset.panelScope);
  const anchors=[...source.matchAll(/<a\b([^>]*)>/g)].map(m=>new Element('a',attributes(m[1]))).filter(a=>a.hash);
  const script=new Element('script',{id:'dataset'});script.textContent=dataset;
  const document={getElementById:id=>nodes.get(id)||null,body:new Element('body'),createElement:tag=>new Element(tag),
    querySelector:selector=>selector==='.main-tabs'?mainTabs:null,
    querySelectorAll:selector=>selector==='[data-main-tab]'?mainTabs.children:selector==='[data-panel-scope]'?buttons.filter(b=>b.dataset.panelScope):selector==='.export-svg'?buttons.filter(b=>(b.attrs.class||'').split(' ').includes('export-svg')):selector.startsWith('header nav')?anchors:[]};
  const location={hash:''};
  Object.assign(globalThis,{document,location,window:{addEventListener(){},history:{replaceState(_state,_unused,url){location.hash=url;}},location}});
  let exportedBlob=null;
  URL.createObjectURL=blob=>{exportedBlob=blob;return 'blob:dom-smoke';};URL.revokeObjectURL=()=>{};
  globalThis.fetch=async url=>{assert.equal(url,'history_panel.json');return {ok:true,json:async()=>historical};};
  await import('../dashboard/app.js');
  const $=id=>nodes.get(id);
  assert.ok($('kpis').innerHTML.includes(current.rows.length.toLocaleString('ko-KR')));
  $('tab-types').click();
  assert.equal($('view-overview').hidden,true);assert.equal($('view-types').hidden,false);
  assert.ok($('type-comparison-table').innerHTML.includes('재개발(주택정비)'));
  $('type-tab-3').click();
  assert.equal($('detail-type-title').textContent,'재건축(단독주택)');assert.ok($('detail-type-scope').textContent.includes(current.rows.filter(r=>r['사업유형']==='4)재건축(단독주택)').length+'행'));
  assert.match($('detail-stage-chart').innerHTML,/<svg/);
  $('region').value='서울특별시';$('region').fire('change');
  assert.match($('detail-type-scope').textContent,/1개 시도/);
  $('tab-panel').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal($('snapshot-filters').hidden,true);
  assert.match($('panel-chart-title').textContent,/전국 연간/);
  assert.match($('panel-line-chart').innerHTML,/<svg/);
  $('panel-tab-region-type').click();
  assert.ok($('panel-filter-summary').textContent.includes(expectedRegional.length+'개 관측 셀'));
  assert.match($('panel-filter-summary').textContent,/비균형/);
  $('panel-start').value='2019';$('panel-start').fire('change');
  assert.ok($('panel-filter-summary').textContent.includes(expectedRegional.filter(r=>r.year>=2019).length+'개 관측 셀'));
  $('panel-type').value='재개발';$('panel-type').fire('change');
  assert.ok($('panel-filter-summary').textContent.includes(expectedRegional.filter(r=>r.year>=2019&&r.type==='재개발').length+'개 관측 셀'));
  $('panel-format').value='wide';$('panel-format').fire('change');
  assert.match($('panel-data-table').innerHTML,/>2019</);assert.doesNotMatch($('panel-data-table').innerHTML,/NaN|undefined/);
  $('download-panel-selection').click();
  const exported=await exportedBlob.text();assert.match(exported,/원표 지표/);assert.equal(exported.trim().split('\r\n').length,18);
  $('tab-overview').click();$('reset').click();assert.ok($('kpis').innerHTML.includes(current.rows.length.toLocaleString('ko-KR')));
});
