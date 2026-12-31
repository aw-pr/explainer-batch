// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/75-source-figures.md
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ExplainerV2 } from '../../contract/explainer-v2';

const root = fs.mkdtempSync(path.resolve('.offline75-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const env = { HOME: root, PATH: process.env.PATH, TS_NODE_TRANSPILE_ONLY: '1',
  EXPLAINER_STATE_FILE: root + '/state.json', EXPLAINER_INPUT_DIR: root + '/input',
  EXPLAINER_OUTPUT_DIR: root + '/out', EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '' };
Object.assign(process.env, env);
require('../../src/env').loadDotEnv = () => {};
global.fetch = async () => { throw Error('offline'); };
const vision: any[] = [];
require('../../src/figure-vlm').extractFigureViaVlm = async (r: any) => { vision.push(r); return null; };
const crops = require('../../src/figure-locator/pdf-crop');
const crop = crops.cropPdfRegion;
const trace: any[] = [];
crops.cropPdfRegion = (...args: any[]) => {
  const result = crop(...args);
  trace.push({ args, result });
  return result;
};
const { locateLeadFigure } = require('../../src/output');
const { locateRegion } = require('../../src/figure-locator/region');
const wire = { ...require('../unit/fixtures/v2/governed-agents.model-output.json'),
  figure_request: { label: 'Figure 1', why: 'Comparison.' } };

function paper(name: string, left: string, duplicate = false) {
  const text = (x: number, y: number, s: string) => `BT /F 10 Tf ${x} ${y} Td (${s}) Tj ET`;
  const prose = (x: number) => [560,548,536].map(y =>
    text(x, y, 'Nearby prose about the study and its methods.')).join('\n');
  const stream = [prose(40), prose(330), left, text(40, 390, 'Figure 2: Paired results.'),
    '340 410 180 110 re S 340 410 m 520 520 l S',
    text(330,390, duplicate ? 'Figure 2: Other.' : 'Figure 1: Other.')].join('\n');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((obj, i) => {
    const offset = pdf.length;
    pdf += `${i+1} 0 obj\n${obj}\nendobj\n`;
    return String(offset).padStart(10,'0') + ' 00000 n \n';
  });
  const file = path.join(root, name + '.pdf');
  fs.writeFileSync(file, pdf + 'xref\n0 6\n0000000000 65535 f \n' + offsets.join('') +
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`);
  return file;
}
const panels = '50 410 75 105 re S 50 410 m 125 515 l S 140 410 80 105 re S 140 515 m 220 410 l S';
const pair = paper('pair', panels);
const split = paper('split', '50 410 75 42 re S 140 475 80 42 re S');
const blank = paper('blank', '');
const repeated = paper('repeated', panels, true);
const bounds = (box: any, expected: number[]) => {
  const actual = [box.x0, box.y0, box.x1, box.y1];
  assert.ok(actual.every((v,i) => Number.isFinite(v) && Math.abs(v - expected[i]) <= 7),
    'crop edges in points: ' + actual);
};
const leftEdges = [50,285,220,390];

test('75: fixture geometry reaches real Poppler and the shared region seam', () => {
  const r = locateRegion(pair, 'Figure 2');
  assert.equal(r.ok, true);
  assert.equal(r.ambiguous, false);
  bounds(r.cropBox, leftEdges);
  bounds(locateRegion(pair, "Figure 1").cropBox, [340,280,520,390]);
  assert.ok(crop(pair, 1, r.cropBox)?.bytes.length);
  assert.equal(locateRegion(split, 'Figure 2').ambiguous, true);
  assert.equal(locateRegion(blank, 'Figure 2').reason, 'region-too-small');
  assert.equal(require('../../src/figure-locator/captions').buildCaptionIndex(repeated)
    .filter((c: any) => c.label === 'Figure 2').length, 2);
});

for (const [name, pdf, pin, edges] of [
  ['pinned adjacent panels', pair, 'Figure 2', leftEdges],
  ['cached PDF right column', pair, undefined, [340,280,520,390]],
  ['ambiguous bands', split, 'Figure 2'], ['no graphic', blank, 'Figure 2'],
  ['duplicate caption', repeated, 'Figure 2'], ['absent pin', pair, 'Figure 9'],
  ['panel only', pair, 'Figure 2a'],
] as const) test('75: ' + name, async () => {
  trace.length = vision.length = 0;
  const result = await locateLeadFigure(wire, 'explainer-same', {
    source: pin ? { kind: 'local_pdf', filePath: pdf, filename: path.basename(pdf) }
      : { kind: 'url', url: 'https://example.invalid', cachedPdfPath: pdf },
    imageOverride: pin ? { source_figure: pin, pageHint: 4, caption: 'Pinned.' } : undefined,
  });
  if (!edges) {
    assert.equal(result, null);
    assert.deepEqual(vision.map(r => [r.pdfPath, r.override.source_figure]), [[pdf, pin]]);
    return;
  }
  assert.equal(vision.length, 0, 'supported local figure must precede vision');
  assert.equal(trace.length, 1);
  const { args, result: rendered } = trace[0];
  assert.deepEqual(args.slice(0,2), [pdf,1]);
  bounds(args[2], [...edges]);
  assert.ok(rendered.bytes.length > 0 && rendered.bytes.equals(result.bytes));
  assert.equal(result.provenance, 'pdf-vector-crop');
  assert.equal(result.label, pin ?? 'Figure 1');
  assert.equal(result.page, 1);
  assert.equal(result.caption, pin ? 'Pinned.' : 'Figure 1: Other.');
  assert.equal(result.alt_text, pin ? 'Figure 2: Paired results.' : 'Figure 1: Other.');
});

const harness = `
  require('./src/env').loadDotEnv = () => {};
  global.fetch = require('./src/figure-vlm').extractFigureViaVlm = () => process.exit(86);
  const crops = require('./src/figure-locator/pdf-crop');
  const crop = crops.cropPdfRegion;
  crops.cropPdfRegion = (...args) => {
    const result = crop(...args);
    console.log('REGION ' + JSON.stringify([...args.slice(0,3),
      require('node:crypto').createHash('sha256').update(result.bytes).digest('hex')]));
    return result;
  };
  require(process.argv[1]);
`;
for (const pdf of [pair, split, blank]) test('75: native refresh ' + path.basename(pdf), () => {
  const slug = '2026-12-15_smith_governed-agents_explainer';
  const dir = fs.mkdtempSync(root + '/chosen-');
  const json = path.join(dir, slug + '.json');
  const article = JSON.parse(JSON.stringify({ ...wire, citation: undefined, version: 2,
    references: [{ ...wire.citation, origin: 'model' }],
    metadata: { date_created: '2026-12-15', slug, model: 'fixture', provider: 'openai', route: 'sync',
      contract_revision: 1, quality: { issues: [], dropped: [] },
      source: { kind: 'pdf', ref: path.basename(pdf) } },
  }, (_, v) => v === null ? undefined : v));
  ExplainerV2.parse(article);
  fs.writeFileSync(json, JSON.stringify(article));
  const run = spawnSync(process.execPath, ['-r', 'ts-node/register', '-e', harness,
    './scripts/reextract-figure.ts', json, pdf, 'Fig. 2', '--page', '4', '--alt', 'Pinned alt.'],
    { encoding: 'utf8', timeout: 20000, env });
  assert.ifError(run.error);
  if (pdf !== pair) {
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, /Refusing v2 refresh.*Figure 2|Refusing v2 refresh.*Fig\. 2/);
    assert.deepEqual(fs.readdirSync(dir), [path.basename(json)]);
    assert.equal(fs.readFileSync(json, 'utf8'), JSON.stringify(article));
    return;
  }
  assert.equal(run.status, 0, run.stderr);
  const records = run.stdout.split('\n').filter(s => s.startsWith('REGION '));
  assert.equal(records.length, 1);
  const [source, page, box, digest] = JSON.parse(records[0].slice(7));
  assert.deepEqual([source,page], [pdf,1]);
  bounds(box, leftEdges);
  const saved = JSON.parse(fs.readFileSync(json, 'utf8'));
  ExplainerV2.parse(saved);
  const { lead_figure: lead, ...rest } = saved;
  assert.deepEqual(rest, article);
  assert.equal(lead.label, 'Figure 2');
  assert.equal(lead.page, 1);
  assert.equal(lead.provenance, 'pdf-vector-crop');
  assert.equal(lead.caption, 'Figure 2: Paired results.');
  assert.equal(lead.alt_text, 'Pinned alt.');
  assert.equal(lead.asset, slug + '/figure-2.jpg');
  const bytes = fs.readFileSync(path.join(dir, lead.asset));
  assert.ok(bytes.length > 0);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest);
  assert.equal(lead.sha256, digest);
});
// AUTOMETTA-CONTRACT-END
