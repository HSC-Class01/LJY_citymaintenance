import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {describe, quantile, summarize, group, deduplicate, selectRows, csvCell} from '../dashboard/core.mjs';

const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const data = JSON.parse(page.match(/<script id="dataset" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const {rows, statistics:reference} = data;
test('Python and browser statistics agree for every nationwide metric', () => {
  const result = summarize(rows);
  for (const key of ['count','regions','zeros','nonnumeric','duplicates','missingOperator']) assert.equal(result[key], reference[key], key);
  for (const sample of ['numeric','positive']) for (const key of Object.keys(reference[sample])) assert.ok(Math.abs(result[sample][key] - reference[sample][key]) < 1e-7, `${sample}.${key}`);
  assert.equal(rows.length, data.metadata.row_count);
});
test('Every grouping partitions all selected rows', () => {
  for (const field of ['시도','사업유형','현 사업추진단계']) assert.equal(group(rows, field).reduce((n, g) => n+g.count,0), rows.length);
});
test('Region, type, stage, search and deduplication compose', () => {
  const target=rows.find(r=>r['시도']==='서울특별시');
  const filters={region:target['시도'],type:target['사업유형'],stage:target['현 사업추진단계'],query:target['구역명칭']};
  const result=selectRows(rows,filters);
  assert.ok(result.length);
  assert.ok(result.every(r=>r['시도']===filters.region&&r['사업유형']===filters.type&&r['현 사업추진단계']===filters.stage&&r['구역명칭'].includes(filters.query)));
  assert.equal(selectRows(rows,{query:'__NO_MATCH__'}).length,0);
  assert.equal(selectRows(rows,{unique:true}).length,rows.length-reference.duplicates);
  assert.equal(deduplicate([...rows, rows[0]]).length,deduplicate(rows).length);
});
test('Zero, nonnumeric and empty groups have distinct semantics', () => {
  assert.deepEqual(describe([]),{n:0,sum:0,mean:null,median:null,min:null,max:null,q1:null,q3:null,std:null});
  assert.equal(describe([null,0,100]).n,2);
  assert.equal(describe([null,0,100]).mean,50);
  assert.equal(quantile([0,10,20,30],.25),7.5);
  const empty=summarize([]); assert.equal(empty.positive.median,null); assert.equal(empty.count,0);
  assert.equal(summarize(rows).zeros,reference.zeros);
});
test('Downloaded CSV quotes delimiters and neutralizes formula-like cells', () => {
  assert.equal(csvCell('A,B'),'"A,B"');
  assert.equal(csvCell('"x"'),'"""x"""');
  assert.equal(csvCell(null),''); assert.equal(csvCell(0),'0');
  assert.equal(csvCell('=SUM(A1)'),"'=SUM(A1)");
});
