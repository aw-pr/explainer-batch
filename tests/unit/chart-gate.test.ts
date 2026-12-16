import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ExplainerV2 } from '../../contract/explainer-v2';
import { chartVerdict, PageLoader, sweepCharts } from '../../src/chart-gate';

const FIXTURE = path.join(__dirname, 'fixtures', 'v2', 'alenezi-agentic-ai-architecture.stored.json');
const TABLE_PAGE = [
  'Table 2: Task results',
  'Task         Score   Baseline',
  'Reading      75.8    61.2',
  'Reasoning    30.3    28.4',
  'Translation  62.4    55.9',
  'Grammar      81.7    70.3',
];

function series(name: string, values: number[], source: Record<string, unknown> = { kind: 'table', ref: 'Table 2', page: 7 }) {
  return { name, values, source };
}

function chart(...list: ReturnType<typeof series>[]) {
  return {
    kind: 'bar', title: 'Scores', caption: 'Test scores.',
    x: { type: 'category', label: 'Task', values: ['Reading', 'Reasoning', 'Translation', 'Grammar'] },
    y: { label: 'Score', scale: 'linear', unit: 'points' },
    series: list,
  };
}

const SCORE = series('Score', [75.8, 30.3, 62.4, 81.7]);
const BASELINE = series('Baseline', [61.2, 28.4, 55.9, 70.3]);
const BASELINE_EXCHANGED = series('Baseline', [28.4, 61.2, 55.9, 70.3]);

function workspace(t: { after(fn: () => void): void }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chart-gate-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const articles = path.join(root, 'articles');
  const pdfs = path.join(root, 'pdfs');
  fs.mkdirSync(articles);
  fs.mkdirSync(pdfs);
  fs.writeFileSync(path.join(pdfs, 'paper.pdf'), '%PDF-fixture');
  const add = (name: string, charts: unknown[], source: unknown = { kind: 'pdf', ref: 'paper.pdf' }) => {
    const doc = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
    delete doc.lead_figure;
    doc.metadata.slug = `2026-05-01_${name}_explainer`;
    if (source === null) delete doc.metadata.source;
    else doc.metadata.source = source;
    doc.charts = charts;
    fs.writeFileSync(path.join(articles, `${doc.metadata.slug}.json`), JSON.stringify(ExplainerV2.parse(doc)));
  };
  return { root, articles, pdfs, add };
}

function recordingLoader(lines: string[] | null = TABLE_PAGE, usable = true) {
  const calls: { file: string; page: number }[] = [];
  const loadPage: PageLoader = (file, page) => {
    calls.push({ file, page });
    return lines && page === 7 ? { page, lines, usable } : null;
  };
  return { calls, loadPage };
}

test('chart-gate: every series is reported in order and one mismatch fails the chart', t => {
  const w = workspace(t);
  w.add('multi', [chart(SCORE, BASELINE), chart(SCORE, BASELINE_EXCHANGED)]);
  const { loadPage, calls } = recordingLoader();
  const rows = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage });

  assert.deepEqual(rows.map(r => [r.file, r.index, r.verdict]), [
    ['2026-05-01_multi_explainer.json', 0, 'matched'],
    ['2026-05-01_multi_explainer.json', 1, 'mismatch'],
  ]);
  assert.deepEqual(rows[0].series.map(s => s.pass), [true, true]);
  assert.deepEqual(rows[1].series.map(s => s.pass), [true, false]);
  assert.equal(rows[1].series[1].page, 7);
  assert.deepEqual(rows[1].hits, []);
  assert.ok(calls.every(call => call.file === path.join(w.pdfs, 'paper.pdf')));
});

test('chart-gate: structural hits are rejected before any page is read', t => {
  const w = workspace(t);
  w.add('uniform', [chart(series('Score', [11, 11, 11, 11]))]);
  const { loadPage, calls } = recordingLoader();
  const [row] = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage });
  assert.equal(row.verdict, 'rejected');
  assert.ok(row.hits.includes('no-variation'));
  assert.deepEqual(row.series, []);
  assert.equal(calls.length, 0);
});

test('chart-gate: URL, absent and escaped source references are unavailable without a page read', t => {
  const w = workspace(t);
  const outside = path.join(w.root, 'outside.pdf');
  fs.writeFileSync(outside, '%PDF-outside');
  fs.symlinkSync(outside, path.join(w.pdfs, 'linked.pdf'));
  fs.mkdirSync(path.join(w.pdfs, 'sub'));
  fs.writeFileSync(path.join(w.pdfs, 'sub', 'nested.pdf'), '%PDF-nested');
  fs.mkdirSync(path.join(w.pdfs, 'folder.pdf'));
  const sources: [string, unknown][] = [
    ['a-url', { kind: 'url', ref: 'https://example.org/paper.pdf' }],
    ['b-dotdot', { kind: 'pdf', ref: '../outside.pdf' }],
    ['c-absolute', { kind: 'pdf', ref: outside }],
    ['d-symlink', { kind: 'pdf', ref: 'linked.pdf' }],
    ['e-nested', { kind: 'pdf', ref: 'sub/nested.pdf' }],
    ['f-backslash', { kind: 'pdf', ref: '..\\outside.pdf' }],
    ['g-directory', { kind: 'pdf', ref: 'folder.pdf' }],
    ['h-not-pdf', { kind: 'pdf', ref: 'paper.txt' }],
    ['i-missing', { kind: 'pdf', ref: 'absent.pdf' }],
    ['j-no-source', null],
  ];
  for (const [name, source] of sources) w.add(name, [chart(SCORE)], source);
  const { loadPage, calls } = recordingLoader();
  const rows = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage });

  assert.equal(rows.length, sources.length);
  for (const row of rows) {
    assert.equal(row.verdict, 'unavailable', row.file);
    assert.deepEqual(row.series.map(s => s.pass), [false]);
  }
  assert.equal(calls.length, 0);
  assert.ok(!JSON.stringify(rows).includes(w.root));
});

test('chart-gate: an unusable or absent text layer is unavailable, never matched', t => {
  const w = workspace(t);
  w.add('layer', [chart(SCORE)]);
  const garbled = recordingLoader(['@@ ## %% ~~', '¤¤ ¦¦ ¨¨'], false);
  const [noisy] = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage: garbled.loadPage });
  assert.equal(noisy.verdict, 'unavailable');
  assert.equal(noisy.series[0].pass, false);
  assert.ok(garbled.calls.some(call => call.page === 7));

  const [unusablePass] = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage: recordingLoader(TABLE_PAGE, false).loadPage });
  assert.equal(unusablePass.series[0].pass, true);
  assert.equal(unusablePass.verdict, 'unavailable');

  const neighbour: PageLoader = (_file, page) => page === 7 ? { page, lines: ['Results discussed below.'], usable: true }
    : page === 8 ? { page, lines: TABLE_PAGE, usable: false } : null;
  const [neighbourPass] = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage: neighbour });
  assert.deepEqual([neighbourPass.series[0].pass, neighbourPass.series[0].page], [true, 8]);
  assert.equal(neighbourPass.verdict, 'unavailable');

  const [blank] = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage: recordingLoader(null).loadPage });
  assert.equal(blank.verdict, 'unavailable');
});

test('chart-gate: mismatch with usable evidence outranks a series without evidence', t => {
  const w = workspace(t);
  const supplied = series('Supplied', [1.5, 2.5, 4.5, 9.5], { kind: 'supplied', ref: 'author data' });
  w.add('mixed', [chart(BASELINE_EXCHANGED, supplied), chart(SCORE, supplied)]);
  const rows = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage: recordingLoader().loadPage });
  assert.deepEqual(rows.map(r => r.verdict), ['mismatch', 'unavailable']);
  assert.deepEqual(rows[1].series.map(s => s.pass), [true, false]);

  assert.equal(chartVerdict([]), 'unavailable');
  assert.equal(chartVerdict([{ match: { pass: true, unmatched: [] }, usable: true }]), 'matched');
});

test('chart-gate: rows are ordered by basename and chart index; unrelated files and empty charts give no rows', t => {
  const w = workspace(t);
  w.add('zeta', [chart(SCORE)]);
  w.add('alpha', [chart(SCORE), chart(BASELINE)]);
  w.add('empty', []);
  fs.writeFileSync(path.join(w.articles, 'notes.txt'), 'not an article');
  fs.writeFileSync(path.join(w.articles, 'other.json'), '{"broken":');
  fs.mkdirSync(path.join(w.articles, 'nested'));
  const rows = sweepCharts({ articlesDir: w.articles, pdfDir: w.pdfs, loadPage: recordingLoader().loadPage });
  assert.deepEqual(rows.map(r => [r.file, r.index]), [
    ['2026-05-01_alpha_explainer.json', 0],
    ['2026-05-01_alpha_explainer.json', 1],
    ['2026-05-01_zeta_explainer.json', 0],
  ]);
});

function runCli(args: string[]) {
  return spawnSync(process.execPath, ['--require', 'ts-node/register', 'scripts/chart-gate-sweep.ts', ...args], {
    cwd: path.join(__dirname, '..', '..'),
    encoding: 'utf8',
    timeout: 20000,
    env: { ...process.env, TS_NODE_TRANSPILE_ONLY: '1', PDFTOTEXT_BIN: path.join(os.tmpdir(), 'no-such-pdftotext') },
  });
}

test('chart-gate CLI: malformed articles and bad arguments exit nonzero with no JSON', t => {
  const w = workspace(t);
  w.add('good', [chart(SCORE)]);
  const snapshot = () => fs.readdirSync(w.articles).sort().map(f => [f, fs.readFileSync(path.join(w.articles, f), 'utf8')]);

  fs.writeFileSync(path.join(w.articles, '2026-05-02_broken_explainer.json'), '{"version":');
  const before = snapshot();
  const badJson = runCli(['--articles', w.articles, '--pdf-dir', w.pdfs]);
  assert.equal(badJson.status, 1);
  assert.equal(badJson.stdout, '');
  assert.match(badJson.stderr, /2026-05-02_broken_explainer\.json: not valid JSON/);
  assert.ok(!badJson.stderr.includes(w.root));
  assert.deepEqual(snapshot(), before);

  fs.writeFileSync(path.join(w.articles, '2026-05-02_broken_explainer.json'), JSON.stringify({ version: 2, charts: [] }));
  const badSchema = runCli(['--articles', w.articles, '--pdf-dir', w.pdfs]);
  assert.equal(badSchema.status, 1);
  assert.equal(badSchema.stdout, '');
  assert.match(badSchema.stderr, /not a stored v2 article/);

  fs.rmSync(path.join(w.articles, '2026-05-02_broken_explainer.json'));
  fs.symlinkSync(path.join(w.articles, '2026-05-01_good_explainer.json'), path.join(w.articles, '2026-05-03_link_explainer.json'));
  const linked = runCli(['--articles', w.articles, '--pdf-dir', w.pdfs]);
  assert.equal(linked.status, 1);
  assert.equal(linked.stdout, '');

  for (const args of [[], ['--articles', w.articles], ['--articles', w.articles, '--pdf-dir'], ['--pdf-dir', w.pdfs, '--url', 'x']]) {
    const usage = runCli(args);
    assert.equal(usage.status, 2, args.join(' '));
    assert.equal(usage.stdout, '');
  }
  const missingDir = runCli(['--articles', path.join(w.root, 'nope'), '--pdf-dir', w.pdfs]);
  assert.equal(missingDir.status, 1);
  assert.equal(missingDir.stdout, '');
});

test('chart-gate CLI: a run without pdftotext reports unavailable and exits 0', t => {
  const w = workspace(t);
  w.add('offline', [chart(SCORE)]);
  const run = runCli(['--articles', w.articles, '--pdf-dir', w.pdfs]);
  assert.equal(run.status, 0, run.stderr);
  const rows = JSON.parse(run.stdout);
  assert.deepEqual(rows.map((r: { verdict: string }) => r.verdict), ['unavailable']);
  assert.ok(!run.stdout.includes(w.root));
});
