import {initAdditionalViews} from './views.mjs';
import {fields, colors, cleanLabel, codeOrder, group, selectRows, summarize, csvCell} from './core.mjs';

const payload = JSON.parse(document.getElementById('dataset').textContent);
const rows = payload.rows, meta = payload.metadata;
const $ = id => document.getElementById(id);
const fmt = (value, places = 0) => value == null ? '—' : new Intl.NumberFormat('ko-KR', {maximumFractionDigits: places, minimumFractionDigits: places}).format(value);
const pct = (part, total) => total ? fmt(part / total * 100, 1) + '%' : '—';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
let selected = rows, page = 1, additionalViews = null;
const pageSize = 25;

function svgRoot(width, height, title, content, description = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(title)}" style="font-family:Inter,'Noto Sans KR','Malgun Gothic',sans-serif;background:#fff"><title>${escape(title)}</title><desc>${escape(description)}</desc><rect width="100%" height="100%" fill="#fff"/>${content}</svg>`;
}
function emptyChart(id) { $(id).innerHTML = '<p class="empty">선택한 조건에 해당하는 데이터가 없습니다.</p>'; }
function barChart(id, items, title, left = 132, heightPerRow = 29) {
  if (!items.length) return emptyChart(id);
  const width = Math.max(280, $(id).clientWidth), height = items.length * heightPerRow + 35;
  const usable = Math.max(50, width - left - 57), maximum = Math.max(...items.map(v => v.count), 1);
  const count = items.reduce((a, b) => a + b.count, 0);
  let content = `<text x="${width - 4}" y="13" text-anchor="end" font-size="12" fill="#718592">단위: 건</text>`;
  items.forEach((item, i) => {
    const y = i * heightPerRow + 24;
    content += `<text x="${left - 12}" y="${y + 14}" text-anchor="end" font-size="14" fill="#456171">${escape(cleanLabel(item.label))}</text><rect x="${left}" y="${y}" width="${usable}" height="19" rx="3" fill="#f0f5f6"/><rect x="${left}" y="${y}" width="${item.count / maximum * usable}" height="19" rx="3" fill="${i === 0 ? '#087f8c' : '#78b5bc'}"><title>${escape(item.label)}: ${fmt(item.count)}건 (${pct(item.count, count)})</title></rect><text x="${width - 2}" y="${y + 14}" text-anchor="end" font-size="14" fill="#23495d">${fmt(item.count)}</text>`;
  });
  $(id).innerHTML = svgRoot(width, height, title, content, items.map(v => `${v.label} ${v.count}건`).join(', '));
}
function donutChart(data) {
  const items = group(data, '사업유형').sort((a, b) => codeOrder(a.label, b.label));
  if (!items.length) { emptyChart('type-chart'); $('type-legend').innerHTML = ''; return; }
  const size = 280, radius = 94, circumference = 2 * Math.PI * radius;
  let offset = 0, content = `<circle cx="140" cy="140" r="${radius}" fill="none" stroke="#eff4f6" stroke-width="35"/>`;
  items.forEach((v, i) => {
    const length = v.count / data.length * circumference;
    content += `<circle cx="140" cy="140" r="${radius}" fill="none" stroke="${colors[(parseInt(v.label, 10) - 1) % colors.length]}" stroke-width="35" stroke-dasharray="${Math.max(0, length - 2)} ${circumference}" stroke-dashoffset="${-offset}" transform="rotate(-90 140 140)"><title>${escape(cleanLabel(v.label))}: ${fmt(v.count)}건 (${pct(v.count, data.length)})</title></circle>`;
    offset += length;
  });
  content += `<text x="140" y="135" text-anchor="middle" fill="#163343" font-weight="700" font-size="36">${fmt(data.length)}</text><text x="140" y="163" text-anchor="middle" fill="#607483" font-size="15">선택한 사업 행</text>`;
  $('type-chart').innerHTML = svgRoot(size, size, '사업유형별 구성', content, items.map(v => `${v.label} ${v.count}건`).join(', '));
  $('type-legend').innerHTML = items.map(v => `<div class="legend-row"><i class="legend-dot" style="background:${colors[(parseInt(v.label, 10) - 1) % colors.length]}"></i><span class="legend-name">${escape(cleanLabel(v.label))}</span><span class="legend-number">${fmt(v.count)}건</span><span class="legend-percent">${pct(v.count, data.length)}</span></div>`).join('');
}
function histogram(data, target = 'household-chart') {
  const values = data.map(r => r.households).filter(v => v > 0);
  if (!values.length) return emptyChart(target);
  const bins = [0, 0, 0, 0, 0];
  values.forEach(v => { bins[v < 500 ? 0 : v < 1000 ? 1 : v < 2000 ? 2 : v < 5000 ? 3 : 4]++; });
  const labels = [['1–499'], ['500–999'], ['1,000–', '1,999'], ['2,000–', '4,999'], ['5,000', '이상']];
  const width = Math.max(280, $(target).clientWidth), height = 280;
  const left = 38, right = 10, top = 32, bottom = 63, plotH = height - top - bottom, plotW = width - left - right;
  const maximum = Math.max(...bins, 1), step = plotW / 5, barW = Math.min(62, step * .6);
  let content = '<text x="0" y="14" font-size="12" fill="#718592">사업 수 (건)</text>';
  for (let i = 0; i <= 4; i++) {
    const y = top + plotH * (1 - i / 4);
    content += `<line x1="${left}" x2="${width - right}" y1="${y}" y2="${y}" stroke="#e4ecef"/><text x="${left - 8}" y="${y + 5}" text-anchor="end" fill="#718592" font-size="12">${fmt(maximum * i / 4)}</text>`;
  }
  bins.forEach((count, i) => {
    const x = left + step * (i + .5), barH = count / maximum * plotH;
    content += `<rect x="${x - barW / 2}" y="${top + plotH - barH}" width="${barW}" height="${barH}" rx="4" fill="${i === bins.indexOf(maximum) ? '#087f8c' : '#8dbec4'}"><title>${labels[i].join(' ')}세대: ${count}건</title></rect><text x="${x}" y="${top + plotH - barH - 9}" text-anchor="middle" font-size="14" fill="#23495d">${fmt(count)}</text>`;
    labels[i].forEach((label, j) => {content += `<text x="${x}" y="${height - bottom + 24 + j * 18}" text-anchor="middle" fill="#607483" font-size="14">${escape(label)}</text>`;});
  });
  $(target).innerHTML = svgRoot(width, height, '양수로 기재된 공급 예정 세대수 분포', content, bins.map((n, i) => `${labels[i].join(' ')}세대 ${n}건`).join(', '));
}
function heatmap(data) {
  const regions = group(data, '시도'), types = group(data, '사업유형').sort((a, b) => codeOrder(a.label, b.label));
  if (!data.length) { $('heatmap').innerHTML = '<caption>선택한 조건에 해당하는 데이터가 없습니다.</caption>'; return; }
  const counts = new Map();
  for (const r of data) {const key = JSON.stringify([r['시도'], r['사업유형']]); counts.set(key, (counts.get(key) || 0) + 1);}
  const max = Math.max(...counts.values(), 1);
  $('heatmap').innerHTML = '<caption class="visually-hidden">지역별 사업유형 건수</caption><thead><tr><th scope="col">시도</th>' + types.map(t => `<th scope="col">${escape(cleanLabel(t.label))}</th>`).join('') + '<th scope="col">합계</th></tr></thead><tbody>' + regions.map(region => '<tr><th scope="row">' + escape(region.label) + '</th>' + types.map(type => { const n = counts.get(JSON.stringify([region.label, type.label])) || 0, alpha = n ? .1 + Math.sqrt(n / max) * .85 : .035; return `<td style="background:rgba(8,127,140,${alpha});color:${alpha > .6 ? '#fff' : '#275263'}" title="${escape(region.label + ' · ' + cleanLabel(type.label))}: ${fmt(n)}건">${fmt(n)}</td>`; }).join('') + `<td style="background:#f0f4f6;color:#23495d">${fmt(region.count)}</td></tr>`).join('') + '</tbody>';
}
function renderCharts(data) {
  barChart('region-chart', group(data, '시도'), '시도별 사업 수');
  donutChart(data);
  barChart('stage-chart', group(data, '현 사업추진단계').sort((a, b) => codeOrder(a.label, b.label)), '현재 추진단계별 사업 수', 142, 35);
  histogram(data);
  heatmap(data);
}
function renderStats(data) {
  const stats = summarize(data), numeric = stats.numeric, positive = stats.positive;
  const allCount = rows.length;
  $('filter-summary').textContent = `${fmt(stats.count)} / ${fmt(allCount)}행 선택 · ${$('unique').checked ? '완전 중복 제외' : '원본 행 기준'}`;
  const kpis = [
    {label:'선택한 사업', value:fmt(stats.count), unit:'건', detail:`${fmt(stats.regions)}개 시도 · ${$('unique').checked ? '중복 제외' : '중복 행 포함'}`, accent:true},
    {label:'기재 세대수 합계', value:positive.sum >= 100000 ? fmt(positive.sum / 10000, 2) : fmt(positive.sum), unit:positive.sum >= 100000 ? '만 세대' : '세대', detail:`양수 ${fmt(positive.n)}행 · 합계 ${fmt(positive.sum)}세대`},
    {label:'평균 공급 예정 세대수', value:fmt(positive.mean, 1), unit:'세대', detail:'양수값이 기재된 사업 기준'},
    {label:'중앙값 공급 예정 세대수', value:fmt(positive.median, 1), unit:'세대', detail:'양수값 기준 · 규모의 가운데 값'}
  ];
  $('kpis').innerHTML = kpis.map(k => `<article class="kpi ${k.accent ? 'accent' : ''}"><p class="label">${k.label}</p><p class="value">${k.value}<span class="unit">${k.unit}</span></p><p class="detail">${k.detail}</p></article>`).join('');
  const region = group(data, '시도')[0], type = group(data, '사업유형')[0];
  $('insight-text').textContent = data.length ? `${region.label} ${fmt(region.count)}건(${pct(region.count, data.length)})이 가장 많고, 사업유형은 ${cleanLabel(type.label)} ${fmt(type.count)}건(${pct(type.count, data.length)})이 가장 많습니다. 공급 예정 세대수가 양수로 기재된 행은 ${pct(positive.n, data.length)}입니다.` : '조건에 해당하는 사업이 없습니다. 검색어나 필터를 바꿔 보세요.';
  const columns = [['n','관측 수'], ['sum','합계'], ['mean','평균'], ['median','중앙값'], ['min','최솟값'], ['q1','1사분위수'], ['q3','3사분위수'], ['max','최댓값'], ['std','표준편차']];
  $('statistics-table').innerHTML = '<thead><tr><th scope="col">대상</th>' + columns.map(([, label]) => `<th scope="col" class="numeric">${label}</th>`).join('') + '</tr></thead><tbody>' + [[numeric,'숫자값 전체 (0 포함)'], [positive,'양수값만 (0 제외)']].map(([sample, label]) => `<tr><th scope="row">${label}</th>` + columns.map(([key]) => `<td class="numeric">${fmt(sample[key], ['mean','median','q1','q3','std'].includes(key) ? 1 : 0)}</td>`).join('') + '</tr>').join('') + '</tbody>';
  const quality = [
    ['0으로 기재된 행', stats.zeros, '숫자값 전체 통계에 포함'],
    ['비수치·해당없음', stats.nonnumeric, '숫자 통계에서 제외'],
    ['사업시행자 미기재', stats.missingOperator, '유형·단계별 집계에는 포함'],
    ['완전히 같은 중복 행', stats.duplicates, $('unique').checked ? '중복 제외 조건 적용 후' : '원본 그대로 포함 · 위에서 제외 가능']
  ];
  $('quality').innerHTML = quality.map(([label, count, note]) => `<article class="quality-card"><p>${label}</p><strong>${fmt(count)} <small>건</small></strong><p class="quality-note">${note}</p></article>`).join('');
}
function renderTable() {
  let sorted = selected.slice(), mode = $('sort').value;
  if (mode === 'households-desc') sorted.sort((a, b) => (b.households ?? -1) - (a.households ?? -1));
  if (mode === 'name') sorted.sort((a, b) => a['구역명칭'].localeCompare(b['구역명칭'], 'ko'));
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  page = Math.min(page, pages);
  const slice = sorted.slice((page - 1) * pageSize, page * pageSize);
  $('project-body').innerHTML = slice.length ? slice.map(row => '<tr>' + fields.map((field, index) => `<td${index === 6 ? ' class="numeric"' : ''}>${escape(index === 3 || index === 4 || index === 5 ? cleanLabel(row[field]) : row[field] || '미기재')}</td>`).join('') + '</tr>').join('') : '<tr><td colspan="7" class="empty">조건에 해당하는 사업이 없습니다.</td></tr>';
  $('table-count').textContent = `${fmt(sorted.length)}건 중 ${sorted.length ? fmt((page - 1) * pageSize + 1) : '0'}–${fmt(Math.min(page * pageSize, sorted.length))}건 표시`;
  $('page-label').textContent = `${fmt(page)} / ${fmt(pages)} 페이지`;
  $('previous').disabled = page === 1;
  $('next').disabled = page >= pages;
  $('download-csv').disabled = !selected.length;
}
function render() {
  selected = selectRows(rows, {region:$('region').value, type:$('type').value, stage:$('stage').value, query:$('query').value, unique:$('unique').checked});
  page = 1;
  renderStats(selected); renderCharts(selected); renderTable(); additionalViews?.update();
}
function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
for (const [id, field] of [['region','시도'], ['type','사업유형'], ['stage','현 사업추진단계']]) {
  const values = [...new Set(rows.map(r => r[field]))].sort(id === 'region' ? (a,b) => a.localeCompare(b,'ko') : codeOrder);
  for (const value of values) {const option = document.createElement('option'); option.value = value; option.textContent = cleanLabel(value); $(id).appendChild(option);}
  $(id).addEventListener('change', render);
}
$('query').addEventListener('input', render);
$('unique').addEventListener('change', render);
$('sort').addEventListener('change', () => {page = 1; renderTable();});
$('previous').addEventListener('click', () => {page--; renderTable();});
$('next').addEventListener('click', () => {page++; renderTable();});
$('reset').addEventListener('click', () => {for (const id of ['region','type','stage','query']) $(id).value = ''; $('unique').checked = false; $('sort').value = 'original'; render();});
$('download-csv').addEventListener('click', () => {
  const columns = [...fields, '공급예정세대수_수치'];
  const csv = [columns.map(csvCell).join(','), ...selected.map(r => [...fields.map(f => r[f]), r.households].map(csvCell).join(','))].join('\r\n');
  download('도시정비사업_선택데이터.csv', '\ufeff' + csv, 'text/csv;charset=utf-8');
});
for (const button of document.querySelectorAll('.export-svg')) button.addEventListener('click', () => {
  const svg = $(button.dataset.target).querySelector('svg'); if (!svg) return;
  download(button.dataset.name + '.svg', '<?xml version="1.0" encoding="UTF-8"?>\n' + svg.outerHTML, 'image/svg+xml;charset=utf-8');
});
const date = String(meta.release.file_label_date || '');
$('source-date').textContent = /^\d{8}$/.test(date) ? `${date.slice(0,4)}.${date.slice(4,6)}.${date.slice(6,8)}` : '미표시';
$('collected-date').textContent = meta.collected_at_kst.slice(0,10).replaceAll('-', '.');
let resizeTimer;
window.addEventListener('resize', () => {clearTimeout(resizeTimer); resizeTimer = setTimeout(() => {renderCharts(selected); additionalViews?.resize();}, 150);});
render();

additionalViews = initAdditionalViews({payload,
  helpers:{fmt,pct,escape,barChart,histogram,svgRoot,download,csvCell},
  getContextRows:()=>selectRows(rows,{region:$('region').value,stage:$('stage').value,query:$('query').value,unique:$('unique').checked}),
  onOverview:()=>renderCharts(selected),
  onTypeMode:()=>{if($('type').value){$('type').value='';render();}}
});
