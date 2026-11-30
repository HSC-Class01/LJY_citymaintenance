import {typeNames, compareTypes, typeProfile} from './analysis.mjs';
import {cleanLabel, codeOrder, colors, summarize} from './core.mjs';
import {initPanelView} from './panel.mjs';

export function bindTabKeys(container) {
  container.addEventListener('keydown',event=>{
    const buttons=[...container.querySelectorAll('[role="tab"]')],current=buttons.indexOf(event.target);
    if(current<0)return;
    let next=current;
    if(event.key==='ArrowRight')next=(current+1)%buttons.length;
    else if(event.key==='ArrowLeft')next=(current-1+buttons.length)%buttons.length;
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=buttons.length-1;
    else return;
    event.preventDefault();buttons[next].focus();buttons[next].click();
  });
}

export function initAdditionalViews({payload,helpers,getContextRows,onOverview,onTypeMode}) {
  const {fmt,pct,escape:esc,barChart,histogram,svgRoot,download}=helpers;
  const $=id=>document.getElementById(id);
  let mode='overview',activeType=typeNames[0];
  let profiles=[];
  const panel=initPanelView({history:payload.history,helpers});
  const mainButtons=[...document.querySelectorAll('[data-main-tab]')];
  $('type-subtabs').innerHTML=typeNames.map((type,i)=>`<button id="type-tab-${i}" type="button" role="tab" aria-controls="type-detail-content" aria-selected="${i===0}" tabindex="${i===0?0:-1}" data-detail-type="${esc(type)}">${esc(cleanLabel(type))}</button>`).join('');
  const typeButtons=[...$('type-subtabs').querySelectorAll('[role="tab"]')];

  function boxPlot(data) {
    const width=Math.max(290,$('type-box-chart').clientWidth),left=150,right=32,height=280,span=width-left-right;
    const maximum=Math.max(...data.map(p=>p.positive.max||0),1),x=v=>left+v/maximum*span;
    let content='';
    for(let i=0;i<=4;i++){const value=maximum*i/4,px=x(value);content+=`<line x1="${px}" x2="${px}" y1="20" y2="246" stroke="#e4ecef"/><text x="${px}" y="270" text-anchor="middle" fill="#607483" font-size="12">${fmt(value)}</text>`;}
    data.forEach((profile,i)=>{
      const y=42+i*46,s=profile.positive;
      content+=`<text x="${left-12}" y="${y+5}" text-anchor="end" font-size="14" fill="#456171">${esc(profile.label)}</text>`;
      if(!s.n){content+=`<text x="${left+10}" y="${y+5}" font-size="14" fill="#607483">양수값 없음</text>`;return;}
      content+=`<line x1="${x(s.min)}" x2="${x(s.max)}" y1="${y}" y2="${y}" stroke="${colors[i]}" stroke-width="2"/><line x1="${x(s.min)}" x2="${x(s.min)}" y1="${y-8}" y2="${y+8}" stroke="${colors[i]}"/><line x1="${x(s.max)}" x2="${x(s.max)}" y1="${y-8}" y2="${y+8}" stroke="${colors[i]}"/><rect x="${x(s.q1)}" y="${y-12}" width="${Math.max(x(s.q3)-x(s.q1),1)}" height="24" fill="${colors[i]}" fill-opacity=".25" stroke="${colors[i]}"><title>${esc(profile.label)}: 최소 ${fmt(s.min)}, Q1 ${fmt(s.q1,1)}, 중앙값 ${fmt(s.median,1)}, Q3 ${fmt(s.q3,1)}, 최대 ${fmt(s.max)}</title></rect><line x1="${x(s.median)}" x2="${x(s.median)}" y1="${y-13}" y2="${y+13}" stroke="${colors[i]}" stroke-width="3"/>`;
    });
    $('type-box-chart').innerHTML=svgRoot(width,height,'사업유형별 양수 공급 예정 세대수 분포',content);
  }
  function statsTable(id,headers,rows) {
    $(id).innerHTML='<thead><tr>'+headers.map((h,i)=>`<th scope="col"${i?' class="numeric"':''}>${esc(h)}</th>`).join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((c,i)=>`<${i?'td':'th scope="row"'}${i?' class="numeric"':''}>${esc(c)}</${i?'td':'th'}>`).join('')+'</tr>').join('')+'</tbody>';
  }
  function renderTypes() {
    if(mode!=='types')return;
    const context=getContextRows();profiles=compareTypes(context);
    statsTable('type-comparison-table',['사업유형','사업 행','비중','양수 기재율','양수 평균','양수 중앙값','1사분위','3사분위','최소','최대','표준편차','기재 세대수 합계','관리처분·착공 비중','0 기재','비수치'],profiles.map(p=>[p.label,fmt(p.count),p.share==null?'—':fmt(p.share*100,1)+'%',p.positiveCoverage==null?'—':fmt(p.positiveCoverage*100,1)+'%',fmt(p.positive.mean,1),fmt(p.positive.median,1),fmt(p.positive.q1,1),fmt(p.positive.q3,1),fmt(p.positive.min),fmt(p.positive.max),fmt(p.positive.std,1),fmt(p.positive.sum),p.lateStageShare==null?'—':fmt(p.lateStageShare*100,1)+'%',fmt(p.zeros),fmt(p.nonnumeric)]));
    boxPlot(profiles);
    const profile=typeProfile(context,activeType),data=context.filter(r=>r['사업유형']===activeType);
    $('detail-type-title').textContent=profile.label;
    $('detail-type-scope').textContent=`공통 검색조건 ${fmt(context.length)}행 중 ${fmt(profile.count)}행 · ${profile.regions.length}개 시도`;
    $('detail-kpis').innerHTML=[['선택한 유형의 사업',fmt(profile.count),'건',`전체 검색결과의 ${pct(profile.count,context.length)}`],['양수 세대수 기재율',profile.positiveCoverage==null?'—':fmt(profile.positiveCoverage*100,1),'%',`${fmt(profile.positive.n)}행 기준`],['양수 세대수 중앙값',fmt(profile.positive.median,1),'세대',`평균 ${fmt(profile.positive.mean,1)}세대`],['기재 세대수 합계',profile.positive.sum>=100000?fmt(profile.positive.sum/10000,2):fmt(profile.positive.sum),profile.positive.sum>=100000?'만 세대':'세대',`정확한 합계 ${fmt(profile.positive.sum)}세대`]].map(([label,value,unit,note],i)=>`<article class="kpi ${i===0?'accent':''}"><p class="label">${label}</p><p class="value">${value}<span class="unit">${unit}</span></p><p class="detail">${note}</p></article>`).join('');
    const insights=[];
    if(profile.count){
      const region=profile.regions[0],stage=profile.stages[0],operator=profile.operators[0];
      insights.push(`지역 집중도: ${region.label}가 ${fmt(region.count)}건(${pct(region.count,profile.count)})으로 가장 많으며, 상위 3개 시도의 비중은 ${fmt(profile.topThreeShare*100,1)}%입니다.`);
      insights.push(`현재 단계: ${cleanLabel(stage.label)} ${fmt(stage.count)}건(${pct(stage.count,profile.count)})이 가장 많습니다. 관리처분인가·착공으로 분류된 행은 ${fmt(profile.lateStageCount)}건(${pct(profile.lateStageCount,profile.count)})입니다. 이 비중은 사업 완료 확률이나 진행 속도를 의미하지 않습니다.`);
      if(profile.positive.n)insights.push(`사업 규모: 양수값 ${fmt(profile.positive.n)}행의 평균은 ${fmt(profile.positive.mean,1)}세대, 중앙값은 ${fmt(profile.positive.median,1)}세대입니다. 가운데 50%는 ${fmt(profile.positive.q1,1)}–${fmt(profile.positive.q3,1)}세대에 분포하며 최댓값은 ${fmt(profile.positive.max)}세대입니다.`);
      insights.push(`시행 주체·자료 범위: ${cleanLabel(operator.label)} ${fmt(operator.count)}건(${pct(operator.count,profile.count)})이 가장 많습니다. 세대수 0 기재 ${fmt(profile.zeros)}행, 비수치 ${fmt(profile.nonnumeric)}행, 시행자 미기재 ${fmt(profile.missingOperator)}행을 별도로 확인할 수 있습니다.`);
    }else insights.push('현재 공통 검색조건에 해당하는 이 유형의 사업이 없습니다. 지역·단계·검색 조건을 바꿔 보세요.');
    $('detail-insights').innerHTML=insights.map(s=>`<li>${esc(s)}</li>`).join('');
    barChart('detail-region-chart',profile.regions,profile.label+' 지역별 분포');
    barChart('detail-stage-chart',profile.stages.sort((a,b)=>codeOrder(a.label,b.label)),profile.label+' 현재 단계 분포',142,35);
    barChart('detail-operator-chart',profile.operators,profile.label+' 사업시행자 구성',168,35);
    histogram(data,'detail-household-chart');
    statsTable('detail-region-table',['시도','사업 행','유형 내 비중','양수 기재 행','기재 세대수 합계','양수 평균','양수 중앙값','0 기재','비수치'],profile.regions.map(region=>{const s=summarize(data.filter(r=>r['시도']===region.label));return[region.label,fmt(s.count),pct(s.count,profile.count),fmt(s.positive.n),fmt(s.positive.sum),fmt(s.positive.mean,1),fmt(s.positive.median,1),fmt(s.zeros),fmt(s.nonnumeric)];}));
    statsTable('detail-project-table',['구역명','시도','시군구','현재 단계','공급 예정 세대수'],profile.largest.map(r=>[r['구역명칭'],r['시도'],r['시군구'],cleanLabel(r['현 사업추진단계']),fmt(r.households)]));
  }
  function activate(next,writeHash=true) {
    if(!['overview','types','panel'].includes(next))next='overview';
    const changed=mode!==next;mode=next;
    mainButtons.forEach(button=>{const active=button.dataset.mainTab===mode;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;});
    for(const key of ['overview','types','panel'])$('view-'+key).hidden=key!==mode;
    $('snapshot-filters').hidden=mode==='panel';$('type-filter').hidden=mode==='types';
    if(mode==='types'&&changed)onTypeMode();
    if(writeHash)window.history.replaceState(null,'','#'+mode);
    if(mode==='overview')onOverview();else if(mode==='types')renderTypes();else panel.render();
  }
  mainButtons.forEach(button=>button.addEventListener('click',()=>activate(button.dataset.mainTab)));
  typeButtons.forEach(button=>button.addEventListener('click',()=>{activeType=button.dataset.detailType;typeButtons.forEach(b=>{const active=b===button;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;});$('type-detail-content').setAttribute('aria-labelledby',button.id);renderTypes();}));
  bindTabKeys(document.querySelector('.main-tabs'));bindTabKeys($('type-subtabs'));bindTabKeys($('panel-subtabs'));
  document.querySelectorAll('header nav a[href^="#"]').forEach(a=>a.addEventListener('click',()=>{activate(['#types','#panel'].includes(a.hash)?a.hash.slice(1):'overview',false);if(['#types','#panel'].includes(a.hash))document.querySelector('.main-tabs').scrollIntoView({behavior:'smooth',block:'start'});}));
  window.addEventListener('hashchange',()=>activate(['#types','#panel'].includes(location.hash)?location.hash.slice(1):'overview',false));
  $('download-type-comparison').addEventListener('click',()=>{
    const columns=['사업유형','사업행수','유형비중','양수세대수기재율','양수평균','양수중앙값','Q1','Q3','양수최소','양수최대','표준편차_n','기재세대수합계','관리처분인가_착공비중','0기재행','비수치행'];
    const lines=profiles.map(p=>[p.label,p.count,p.share,p.positiveCoverage,p.positive.mean,p.positive.median,p.positive.q1,p.positive.q3,p.positive.min,p.positive.max,p.positive.std,p.positive.sum,p.lateStageShare,p.zeros,p.nonnumeric]);
    download('5개_사업유형_비교통계.csv','\ufeff'+[columns,...lines].map(r=>r.map(helpers.csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
  });
  $('type-detail-content').setAttribute('aria-labelledby','type-tab-0');
  activate(['#types','#panel'].includes(location.hash)?location.hash.slice(1):'overview',false);
  return {update:()=>{if(mode==='types')renderTypes();},resize:()=>{if(mode==='types')renderTypes();else if(mode==='panel')panel.render();}};
}
