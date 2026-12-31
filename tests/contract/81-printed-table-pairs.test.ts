// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/81-printed-table-pairs.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditChart } from '../../src/chart-gate';
import type { Chart } from '../../contract/explainer-v2';

function audit(chart: Chart, page: number, lines: string[][]) {
  const result = auditChart('sample_explainer.json', 0, chart, 'sample.pdf', (_, n) =>
    lines[n - page] ? { page: n, usable: true, lines: lines[n - page] } : null);
  assert.deepEqual(result.hits, []);
  assert.equal(result.series.length, 1);
  return result;
}
function requireMatch(r: ReturnType<typeof audit>, page: number) {
  assert.equal(r.verdict, 'matched', r.series[0].reason);
  assert.equal(r.series[0].page, page);
  assert.equal(r.series[0].tier, 'A');
  assert.deepEqual(r.series[0].unmatched, []);
}
const header = 'Repository                Stars    S     Bounds    Cov. Low Commit       Agent target     Licence';
const first = [
  'Table S29: Assessment results listed alphabetically by repository',
  'rather than by rank. The headline score S and its bounds appear alongside the evidence.',
  'The table uses a low flag for coverage below 70% or fewer than 20 counted capabilities.',
  'The commit is abbreviated. The last columns give the target and the licence.',
  '', header,
  'garden/ash                1,843 28.7 25.8–40.1 61.0 yes  f32d9d223f62 alpha         MIT',
  'garden/birch             22,168 32.5 31.9–32.5 80.0      5e432a2ce717 core/birch    MIT',
  'garden/copper-            7,443 31.4 28.0–31.4 80.0      af11649690e5 tree          Apache-2.0',
  'beech                                                            /beech', '', '', '                     12',
];
const continued = [
  'Table S29: (continued)', '', header.replace('Stars    S', 'Stars   S'),
  'garden/willow              9,183 46.5 45.2–46.5 97.4          d315bfd32e7d deep      MIT',
  'garden/conifer            11,543 52.3 49.4–53.1 92.5          3e4b2c735704 trees     MIT',
  'garden/elm                20,745 39.6 31.9–39.6 79.5          b903ef02d2ca elm       MIT',
  '', 'Table S30: Unrelated scores', header,
  'garden/elm                20,745 46.5 45.2–46.5 92.5          b903ef02d2ca elm       MIT',
];
const pairs = [[61,28.7],[80,32.5],[80,31.4],[97.4,46.5],[92.5,52.3],[79.5,39.6]];
for (const [label,score,unit] of [
  ['Applicable capabilities assessed','Overall engineering score','points out of 100'],
  ['Coverage: share of applicable capabilities assessed','Headline score S (0 to 100)','points'],
]) {
  function assess(rows = pairs, lines = [first, continued], x = label) {
    return audit({kind:'scatter',title:'Coverage and score',caption:'Releases with recorded evidence.',
      x:{label:x,unit:'%',type:'linear',values:[]},y:{label:score,unit,scale:'linear'},
      series:[{name:'Releases',points:rows.map(([x,y])=>({x,y})),source:{kind:'table',ref:'Table S29',page:12}}]},
      12, lines);
  }
  test('81: coverage note and wrapped repository for ' + label,()=>requireMatch(assess(),12));
  test('81: wrong pair, axis, continuation or percentage context for ' + label,()=>{
    assert.equal(assess(pairs.map((p,i)=>i===3?[92.5,46.5]:p)).verdict,'mismatch');
    assert.equal(assess(pairs,[first,continued],'Unrelated capabilities score').verdict,'mismatch');
    assert.equal(assess(pairs,[first,continued.slice(1)]).verdict,'mismatch');
    assert.equal(assess(pairs,[first.map(l=>l.replace('coverage below 70%', 'revenue below 70%')),continued]).verdict,'mismatch');
  });
}
const labels=['Naming conventions','Code hygiene','Code complexity','Logic errors','Concurrency','API usage'];
const delta=[21.32,16.15,15.34,2.09,-1.95,-4.35];
const rows=[
 'Table 17: Change in monthly new warnings by category.                      The next section discusses the examples.',
 'The averages describe the period before and after adoption. See          Other results follow.',
 'Table 18 for the definition of each category.                            See also Table 22.',
 '                                                                          More discussion.',

 '  Category                         Pre Mean   Post Mean   Change          Discussion of other measures',
 '  Naming Conventions                   12.15      33.48   +21.32 ↑        16.15 elsewhere',
 '  Code Hygiene                          6.58      22.72   +16.15 ↑        21.32 elsewhere',
 '  Code Complexity                       7.59      22.92   +15.34 ↑        3.51 elsewhere',
 '  Logic Error                           7.57       9.66    +2.09 ↑',
 '  Concurrency                           5.00       3.05    −1.95 ↓',
 '  API Usage                            17.77      13.42    −4.35 ↓',
];
function changes(values=delta, lines=rows, names=labels, unit='warnings per repository per month') {
  return audit({kind:'bar',title:'Warning changes',caption:'Changes in the monthly average.',
    x:{type:'category',label:'Warning category',values:names},y:{label:'Change in new warnings',unit,scale:'linear'},
    series:[{name:'Change in monthly warnings',values,source:{kind:'table',ref:'Table 17',page:9}}]},9,[lines]);
}
test('81: signed changes in a table beside running prose',()=>requireMatch(changes(),9));
test('81: standalone table without cross-reference',()=>requireMatch(changes(delta,rows.filter((_,i)=>i!==2)),9));
test('81: preserve category, sign, column, units and table identity',()=>{
  assert.equal(changes([16.15,21.32,...delta.slice(2)]).verdict,'mismatch');
  assert.equal(changes([...delta.slice(0,5),4.35]).verdict,'mismatch');
  assert.equal(changes([33.48,...delta.slice(1)]).verdict,'mismatch');
  assert.equal(changes(delta,rows,['Unknown conventions',...labels.slice(1)]).verdict,'mismatch');
  assert.equal(changes(delta,rows,labels,'milliseconds').verdict,'mismatch');
  assert.equal(changes(delta,[...rows.slice(0,-1),'Table 18: Other categories',rows[4],rows[10]]).verdict,'mismatch');
});
// AUTOMETTA-CONTRACT-END
