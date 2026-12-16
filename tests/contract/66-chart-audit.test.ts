// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/66-chart-audit.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ExplainerV2 } from '../../contract/explainer-v2';

function probe() {
  const fs = require('node:fs');
  const path = require('node:path');
  globalThis.fetch = async () => { throw Error('offline'); };
  require('./src/page-text').pageText = (file: string, page: number) => {
    const pdf = path.join(process.env.HOME, 'pdfs', 'paper.pdf');
    if (path.resolve(file) !== pdf) throw Error('unexpected PDF');
    fs.appendFileSync(path.join(process.env.HOME, 'pages'), page + ' ');
    return page !== 7 ? null : { page, usable: true, lines: [
      'Table 2: Task results', 'Task         Score', 'Reading      75.8',
      'Reasoning    30.3', 'Translation  62.4', 'Grammar      81.7',
    ] };
  };
  require('./scripts/chart-gate-sweep');
}

test('66: read-only evidence report', t => {
  const home = fs.mkdtempSync(path.resolve('.audit-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const articles = path.join(home,'articles'), pdfs = path.join(home,'pdfs');
  fs.mkdirSync(articles);
  fs.mkdirSync(pdfs);
  fs.writeFileSync(path.join(pdfs,'paper.pdf'), '%PDF-fixture');
  const chart = {
    kind: 'bar', title: 'Scores', caption: 'Test scores.',
    x: { type: 'category', label: 'Task', values: ['Reading','Reasoning','Translation','Grammar'] },
    y: { label: 'Score', scale: 'linear', unit: 'points' },
    series: [{ name: 'Score', values: [75.8,30.3,62.4,81.7], source: { kind: 'table', ref: 'Table 2', page: 7 } }],
  };
  const swapped = structuredClone(chart);
  swapped.series[0].values = [30.3,75.8,62.4,81.7];
  const uniform = structuredClone(chart);
  uniform.series[0].values = [11,11,11,11];
  function add(name: string, charts: unknown[], ref = 'paper.pdf') {
    const doc = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/alenezi-agentic-ai-architecture.stored.json','utf8'));
    delete doc.lead_figure;
    doc.metadata.slug = '2026-05-01_' + name + '_explainer';
    doc.metadata.source = { kind: 'pdf', ref };
    doc.charts = charts;
    fs.writeFileSync(path.join(articles,doc.metadata.slug + '.json'), JSON.stringify(ExplainerV2.parse(doc)));
  }
  add('missing',[chart],'absent.pdf');
  add('pair',[chart,swapped,uniform]);
  add('empty',[]);
  const snapshot = () => [articles,pdfs].flatMap(dir => fs.readdirSync(dir).sort().map(f =>
    [f, fs.readFileSync(path.join(dir,f),'utf8')]));
  const before = snapshot();
  assert.equal(before.length, 4);
  assert.ok(fs.existsSync('scripts/chart-gate-sweep.ts'), '66: offline chart audit missing');
  const run = spawnSync(process.execPath, ['--require','ts-node/register','-e',
    '(' + probe.toString() + ')()', 'scripts/chart-gate-sweep.ts', '--articles', articles, '--pdf-dir', pdfs],
    { encoding: 'utf8', timeout: 20000, env: { HOME: home, PATH: home, TMPDIR: home, DISABLE_V8_COMPILE_CACHE: '1', TS_NODE_TRANSPILE_ONLY: '1',
      EXPLAINER_OUTPUT_DIR: articles, EXPLAINER_STATE_FILE: path.join(home,'state.json'), WEBSITE_REPO: '', EXPLAINER_OBSIDIAN_DIR: '' } });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(snapshot(),before);
  assert.deepEqual(fs.readdirSync(home).sort(),['articles','pages','pdfs']);
  assert.match(fs.readFileSync(path.join(home,'pages'),'utf8'), /\b7\b/);
  assert.ok(!run.stdout.includes(home));
  const rows = JSON.parse(run.stdout);
  assert.deepEqual(rows.map((r: any) => [r.file,r.index,r.verdict]), [
    ['2026-05-01_missing_explainer.json',0,'unavailable'],
    ['2026-05-01_pair_explainer.json',0,'matched'],
    ['2026-05-01_pair_explainer.json',1,'mismatch'],
    ['2026-05-01_pair_explainer.json',2,'rejected'],
  ]);
  assert.equal(rows[1].series[0].page,7);
  assert.equal(rows[1].series[0].pass,true);
  assert.equal(rows[2].series[0].pass,false);
  assert.ok(rows[3].hits.includes('no-variation'));
});
// AUTOMETTA-CONTRACT-END
