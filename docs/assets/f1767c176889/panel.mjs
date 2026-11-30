import {panelSeries, selectHistory} from './analysis.mjs';
import {colors} from './core.mjs';

export function initPanelView({history,helpers}) {
  const {fmt,escape:esc,svgRoot,download,csvCell}=helpers,$=id=>document.getElementById(id);
  let records=null,loading=null,scope='overall',selected=[],series=[],page=1,tableRows=[],tableHeaders=[];
  const pageSize=50;
  const buttons=[...document.querySelectorAll('[data-panel-scope]')];
  const annual=()=>scope==='overall'||scope==='type';
  const finite=value=>typeof value==='number'&&Number.isFinite(value);
  const percentage=value=>value==null?'—':fmt(value,1)+'%';
  const allTypes=['재개발','재건축','주거환경개선'];
  function options(id,values,first=null){$(id).innerHTML=(first?`<option value="">${esc(first)}</option>`:'')+values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');}
  function context(){return records.filter(r=>r.period_kind==='annual'&&r.status==='계'&&r.scope===(annual()?'annual':'regional')&&(annual()?r.region==='전국':r.region!=='전국'));}
  function configure(){
    const pool=context(),years=[...new Set(pool.map(r=>r.year))].sort((a,b)=>a-b),regions=[...new Set(pool.map(r=>r.region))].sort((a,b)=>a.localeCompare(b,'ko'));
    options('panel-region',regions,annual()?null:'전체 지역');$('panel-region').disabled=annual();
    options('panel-type',allTypes,scope==='region'?null:'전체 대분류');$('panel-type').disabled=scope==='overall';
    if(scope==='region')$('panel-type').value='재개발';
    options('panel-start',years);options('panel-end',years);$('panel-start').value=String(years[0]);$('panel-end').value=String(years.at(-1));
    $('panel-format').value=scope==='overall'?'wide':'long';
    refreshMetrics();page=1;renderLoaded();
  }
  function refreshMetrics(){
    const old=$('panel-metric').value,type=$('panel-type').value;
    const names=[...new Set(context().filter(r=>!type||r.type===type).map(r=>r.metric))].sort((a,b)=>a.localeCompare(b,'ko'));
    $('panel-metric').innerHTML='<option value="default_count">기본 건수 (정의표 참조)</option><option value="default_households">기본 주택·가구수 (정의표 참조)</option>'+names.map(n=>`<option value="metric:${esc(n)}">${esc(n)}</option>`).join('');
    if([...$('panel-metric').options].some(o=>o.value===old))$('panel-metric').value=old;
  }
  function select(){
    const metric=$('panel-metric').value;
    const pool=context().filter(r=>metric==='default_count'?r.default_count:metric==='default_households'?r.default_households:r.metric===metric.slice(7));
    return selectHistory(pool,{region:$('panel-region').value,type:$('panel-type').value,start:$('panel-start').value,end:$('panel-end').value});
  }
  function displayedSeries(){
    if(series.length<=6)return series;
    if(scope==='region-type'&&!$('panel-type').value)return allTypes.flatMap(type=>series.filter(s=>s.rows[0].type===type).sort((a,b)=>(b.summary.last?.value??-1)-(a.summary.last?.value??-1)).slice(0,2));
    return series.slice().sort((a,b)=>(b.summary.last?.value??-1)-(a.summary.last?.value??-1)).slice(0,6);
  }
  function lineChart(){
    const display=displayedSeries();
    if(!selected.length){$('panel-line-chart').innerHTML='<p class="empty">이 조건에서 관측된 자료가 없습니다. 다른 기간·지표를 선택해 주세요.</p>';$('panel-line-legend').innerHTML='';return;}
    const width=Math.max(290,$('panel-line-chart').clientWidth),height=330,left=62,right=18,top=25,bottom=44;
    const first=Number($('panel-start').value),last=Number($('panel-end').value),values=display.flatMap(s=>s.rows.filter(r=>finite(r.value)).map(r=>r.value));
    const maximum=Math.max(...values,1),plotW=width-left-right,plotH=height-top-bottom;
    const x=year=>left+(last===first ? 0.5 : (year-first)/(last-first))*plotW,y=value=>top+(1-value/maximum)*plotH;
    let content='';
    for(let i=0;i<=4;i++){const value=maximum*i/4,py=y(value);content+=`<line x1="${left}" x2="${width-right}" y1="${py}" y2="${py}" stroke="#e3ecef"/><text x="${left-8}" y="${py+5}" text-anchor="end" font-size="14" fill="#607483">${fmt(value)}</text>`;}
    const step=Math.max(1,Math.ceil((last-first)/5));
    const ticks=[...new Set([...Array.from({length:Math.floor((last-first)/step)+1},(_,i)=>first+i*step),last])];
    ticks.forEach(year=>{content+=`<text x="${x(year)}" y="${height-12}" text-anchor="middle" font-size="14" fill="#607483">${year}</text>`;});
    display.forEach((s,i)=>{
      const points=s.rows.filter(r=>finite(r.value));let path='',previous=null;
      for(const point of points){path+=(previous&&point.year-previous.year===1?'L':'M')+x(point.year)+','+y(point.value)+' ';previous=point;}
      content+=`<path d="${path}" fill="none" stroke="${colors[i]}" stroke-width="2.5"/>`;
      for(const point of points)content+=`<circle cx="${x(point.year)}" cy="${y(point.value)}" r="3" fill="${colors[i]}"><title>${esc(s.label)} · ${point.year}: ${fmt(point.value)}${esc(point.unit)} · ${esc(point.metric)}</title></circle>`;
    });
    $('panel-line-chart').innerHTML=svgRoot(width,height,'공식 도시정비사업 장기 추이',content,'관측되지 않은 연도는 0으로 채우거나 선으로 연결하지 않습니다.');
    $('panel-line-legend').innerHTML=display.map((s,i)=>`<span><i style="background:${colors[i]}"></i>${esc(s.label)} · ${esc(s.rows[0].metric)} (${esc(s.rows[0].unit)})</span>`).join('');
    $('panel-chart-note').textContent=`${annual()?'전국 연도별 표':'시도별 누계 표'} · ${series.length>6?(scope==='region-type'&&!$('panel-type').value?'유형별 최근값 상위 2개 지역을 표시합니다. ':'최근값 상위 6개 계열을 표시합니다. '):''}전체 ${fmt(series.length)}개 계열은 아래 표·CSV에서 확인할 수 있습니다. 유형별 정의가 달라 건수를 합산하지 않습니다.`;
  }
  function prepareTable(){
    const start=Number($('panel-start').value),end=Number($('panel-end').value);
    if($('panel-format').value==='wide'){
      const years=Array.from({length:end-start+1},(_,i)=>start+i);
      tableHeaders=['지역','사업유형','원표 지표','단위',...years.map(String),'최근 전년비(%)'];
      tableRows=series.map(s=>{const r=s.rows[0],map=new Map(s.rows.map(p=>[p.year,p.value]));return[r.region,r.type,r.metric,r.unit,...years.map(year=>map.has(year)?map.get(year):null),s.summary.percent];});
    }else{
      tableHeaders=['연도','지역','사업유형','통계 구분','원표 지표','관측값','단위','전년 증감','전년비(%)'];
      const changes=new Map();
      for(const s of series){const byYear=new Map(s.rows.map(p=>[p.year,p]));for(const r of s.rows){const prev=byYear.get(r.year-1);changes.set(r,finite(r.value)&&finite(prev?.value)?[r.value-prev.value,prev.value!==0?(r.value/prev.value-1)*100:null]:[null,null]);}}
      tableRows=selected.slice().sort((a,b)=>a.year-b.year||a.region.localeCompare(b.region,'ko')||a.type.localeCompare(b.type,'ko')).map(r=>[String(r.year),r.region,r.type,r.scope==='annual'?'전국 연도별':'시도별 누계',r.metric,r.value,r.unit,...changes.get(r)]);
    }
  }
  function renderTable(){
    const pages=Math.max(1,Math.ceil(tableRows.length/pageSize));page=Math.min(page,pages);
    const view=tableRows.slice((page-1)*pageSize,page*pageSize);
    $('panel-data-table').innerHTML='<thead><tr>'+tableHeaders.map(h=>`<th scope="col">${esc(h)}</th>`).join('')+'</tr></thead><tbody>'+view.map(row=>'<tr>'+row.map(value=>`<td>${typeof value==='number'?fmt(value,Number.isInteger(value)?0:1):esc(value??'—')}</td>`).join('')+'</tr>').join('')+'</tbody>';
    $('panel-page-label').textContent=`${page} / ${pages} 페이지 · ${fmt(tableRows.length)}행`;
    $('panel-previous').disabled=page===1;$('panel-next').disabled=page>=pages;
    $('download-panel-selection').disabled=!selected.length;
  }
  function renderLoaded(){
    if(!records)return;
    if(Number($('panel-start').value)>Number($('panel-end').value))$('panel-end').value=$('panel-start').value;
    selected=select();series=panelSeries(selected);
    const nYears=Number($('panel-end').value)-Number($('panel-start').value)+1;
    const numeric=selected.filter(r=>finite(r.value)).length,missing=Math.max(0,series.length*nYears-numeric);
    const items=[['관측 지표 셀',fmt(numeric),'개','선택한 기간·유형·지역'],['계열 수',fmt(series.length),'개','지역 × 유형 × 원표 지표'],['선택 기간',`${$('panel-start').value}–${$('panel-end').value}`,'',`${nYears}개 연도`],['관측 미포함 셀',fmt(missing),'개','계열 × 연도 조합 기준']];
    $('panel-kpis').innerHTML=items.map(([label,value,unit,note],i)=>`<article class="kpi ${i===0?'accent':''}"><p class="label">${label}</p><p class="value"${i===2?' style="font-size:1.6rem"':''}>${value}<span class="unit">${unit}</span></p><p class="detail">${note}</p></article>`).join('');
    $('panel-filter-summary').textContent=`${annual()?'전국 연도별 자료':'시도별 누계 자료'} · ${fmt(selected.length)}개 관측 셀 · ${!selected.length?'관측 없음':missing?'비균형 관측 범위':'선택한 계열의 연도별 관측 있음'} · 누계 기초기간 제외`;
    $('panel-chart-title').textContent={overall:'전체 장기: 전국 연간 시계열',region:'지역별 장기: 같은 유형의 지역 비교',type:'사업유형별 장기: 전국 3개 대분류','region-type':'지역 × 사업유형별 장기 패널'}[scope];
    $('panel-table-note').textContent='공식 관측값만 표시합니다. —는 미관측·미제공이며, 숫자 0과 구분됩니다. 전년비는 선택 기간 안에 직전 연도가 있고 그 값이 0이 아닐 때만 계산합니다.';
    lineChart();prepareTable();renderTable();
  }
  function coverage(){
    $('history-source-note').innerHTML=`<p><strong>국토교통부 공식 연간 집계 패널 · 3개 대분류 · ${fmt(history.record_count)}개 원표 지표 셀</strong></p><p>현재 사업목록의 5개 세부분류와는 조사 범위·시점이 다릅니다. 이 탭은 개별 사업을 반복 추적한 자료가 아닌 연도 × 지역 × 대분류의 집계 자료입니다. 전국 연도별 표와 시도별 누계 표를 연결해 하나의 추이로 만들지 않습니다.</p><p>재개발·주거환경개선의 2004 코드는 과거기간 누계이므로 연간 그래프·증감률에서 제외합니다. 원값은 전체 CSV에 기간 구분과 함께 보존했습니다.</p>`;
    $('history-coverage-table').innerHTML='<thead><tr><th>원표</th><th>대분류</th><th>연간 비교 가능 기간</th><th>시도 수</th><th>기본 건수 지표</th><th>기본 주택·가구 지표</th></tr></thead><tbody>'+history.coverage.map(c=>`<tr><td><a href="${esc(c.source_url)}" target="_blank" rel="noopener">${esc(c.title)}</a></td><td>${esc(c.type)}</td><td>${c.start}–${c.end}</td><td>${c.region_count||'전국'}</td><td>${esc(c.default_count_metric)}</td><td>${esc(c.default_households_metric)}</td></tr>`).join('')+'</tbody>';
    $('history-source-links').innerHTML=history.period_sources.map(s=>`<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join('')+'<a href="history_coverage.json" download>수집 범위·주석 JSON</a>';
  }
  async function render(){
    if(records){renderLoaded();return;}
    if(loading)return loading;
    $('panel-line-chart').innerHTML='<p class="panel-empty">공식 장기 통계 자료를 불러오고 있습니다.</p>';
    loading=(async()=>{
      try{
        const response=await fetch(history.url,{cache:'no-cache'});if(!response.ok)throw new Error('HTTP '+response.status);
        const payload=await response.json();
        records=payload.rows.map(row=>Object.fromEntries(payload.columns.map((key,i)=>[key,row[i]])));
        if(records.length!==history.record_count)throw new Error('관측 셀 수가 수집 기록과 다릅니다.');
        configure();
      }catch(error){
        records=null;
        $('panel-line-chart').innerHTML='<p class="panel-empty">장기 자료를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p><button id="retry-history" class="button secondary" type="button">다시 불러오기</button>';
        $('retry-history').addEventListener('click',()=>{loading=null;render();});
      }finally{loading=null;}
    })();return loading;
  }
  buttons.forEach(button=>button.addEventListener('click',()=>{
    scope=button.dataset.panelScope;buttons.forEach(b=>{const active=b===button;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;});$('panel-content').setAttribute('aria-labelledby',button.id);
    if(records)configure();else render();
  }));
  for(const id of ['panel-region','panel-type','panel-metric','panel-start','panel-end','panel-format'])$(id).addEventListener('change',()=>{if(!records)return;if(id==='panel-type')refreshMetrics();page=1;renderLoaded();});
  $('panel-previous').addEventListener('click',()=>{page--;renderTable();});$('panel-next').addEventListener('click',()=>{page++;renderTable();});
  $('download-panel-selection').addEventListener('click',()=>download(({overall:'전체',region:'지역별',type:'사업유형별','region-type':'지역x사업유형별'}[scope])+'_장기패널_선택자료.csv','\ufeff'+[tableHeaders,...tableRows].map(row=>row.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8'));
  coverage();return {render};
}
