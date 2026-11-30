export const fields = ['시도', '시군구', '구역명칭', '현 사업추진단계', '사업유형', '사업시행자', '공급 예정 세대수'];
export const colors = ['#087f8c', '#3159a7', '#d38d35', '#8659a6', '#698377', '#b45262', '#557e9a'];
export const cleanLabel = value => String(value ?? '').replace(/^\d+\)\s*/, '') || '미기재';
export const codeOrder = (a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || a.localeCompare(b, 'ko');
export function quantile(sorted, probability) {
  if (!sorted.length) return null;
  const index = (sorted.length - 1) * probability;
  const lower = Math.floor(index);
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
}
export function describe(values) {
  const sorted = values.filter(v => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return {n: 0, sum: 0, mean: null, median: null, min: null, max: null, q1: null, q3: null, std: null};
  const sum = sorted.reduce((a, b) => a + b, 0), mean = sum / n;
  return {n, sum, mean, median: quantile(sorted, .5), min: sorted[0], max: sorted[n - 1], q1: quantile(sorted, .25), q3: quantile(sorted, .75), std: Math.sqrt(sorted.reduce((a, b) => a + (b - mean) ** 2, 0) / n)};
}
export function group(rows, key) {
  const counts = new Map();
  for (const row of rows) counts.set(row[key] || '미기재', (counts.get(row[key] || '미기재') || 0) + 1);
  return [...counts].map(([label, count]) => ({label, count})).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));
}
export function rowKey(row) { return JSON.stringify(fields.map(f => row[f])); }
export function deduplicate(rows) {
  const seen = new Set();
  return rows.filter(row => { const key = rowKey(row); if (seen.has(key)) return false; seen.add(key); return true; });
}
export function selectRows(rows, filters = {}) {
  const term = (filters.query || '').trim().toLocaleLowerCase();
  const selected = rows.filter(row => (!filters.region || row['시도'] === filters.region)
    && (!filters.type || row['사업유형'] === filters.type)
    && (!filters.stage || row['현 사업추진단계'] === filters.stage)
    && (!term || fields.map(f => row[f] || '').join(' ').toLocaleLowerCase().includes(term)));
  return filters.unique ? deduplicate(selected) : selected;
}
export function summarize(rows) {
  const numeric = rows.map(r => r.households).filter(v => typeof v === 'number' && Number.isFinite(v));
  return {count: rows.length, regions: new Set(rows.map(r => r['시도'])).size, numeric: describe(numeric), positive: describe(numeric.filter(v => v > 0)), zeros: numeric.filter(v => v === 0).length, nonnumeric: rows.length - numeric.length, missingOperator: rows.filter(r => !r['사업시행자']).length, duplicates: rows.length - deduplicate(rows).length};
}
export function csvCell(value) {
  // Keep downloaded CSV cells from being interpreted as spreadsheet formulas.
  let s = value == null ? '' : String(value);
  if (typeof value === 'string' && /^[=+@\-\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}
