// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/67-figure-source.md
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eb-67-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const input = path.join(tmp, 'input');
fs.mkdirSync(input);
Object.assign(process.env, {
  EXPLAINER_STATE_FILE: path.join(tmp, 'state.json'), EXPLAINER_INPUT_DIR: input,
  EXPLAINER_OUTPUT_DIR: path.join(tmp, 'out'), EXPLAINER_JOBS_DIR: path.join(tmp, 'jobs'),
  EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '', FIGURE_RECREATE: '0',
});
for (const key of ['MODEL', 'MODEL_BATCH', 'MODEL_REPAIR', 'ANTHROPIC_API_KEY']) delete process.env[key];
require('../../src/env').loadDotEnv = () => {};
globalThis.fetch = async () => { throw Error('67: offline'); };
require('../../src/html-export').exportHtmlForJsonFiles = async () => ({ failed: 0, failures: [] });

const local = path.join(input, 'Original paper.pdf');
const cached = path.join(tmp, 'saved.pdf');
const url = 'https://example.org/original';
const snapshot = [{ imgSrc: 'https://example.org/plot.png', label: 'Figure 2' }];
const rows = [
  { id: 'local', pdf: local, pin: 'Figure 7', model: 'Figure 2' },
  { id: 'null', pdf: local, pin: 'Figure 4', model: null },
  { id: 'url-cache', cache: cached, pin: 'Figure 5', model: 'Figure 2' },
  { id: 'url-web', model: 'Figure 2' },
  { id: 'plain', pdf: local, model: null },
  { id: 'missing', pdf: path.join(tmp, 'gone.pdf'), model: 'Figure 2' },
];
for (const file of [local, cached, ...rows.map(r => path.join(input, r.id + '.pdf'))])
  fs.writeFileSync(file, '%PDF-1.4\n%%EOF');
const submissions: any[][] = [];
const calls: Record<string, { hook: unknown[], native: any[], fallback: any[] }> = {};
let current = '';
const client = require('../../src/providers').ClaudeProvider.prototype;
client.createBatch = async (requests: any[]) => ({
  id: 'synthetic-' + submissions.push(requests), status: 'in_progress',
});
client.retrieveBatch = async () => ({
  status: 'ended', counts: { processing: 0, succeeded: rows.length, errored: 0 },
});
client.iterateBatchResults = async function* () {
  for (const { id, model } of rows) {
    current = id;
    calls[id] = { hook: [], native: [], fallback: [] };
    const wire = {
      hero: { title: 'Engine study ' + id, headline: 'Engines follow a stated procedure',
        emphasis: null, subtitle: 'The paper describes how the engine works.' },
      top_block: { kind: 'takeaway', label: 'Finding', body: 'The procedure follows the supplied instructions.' },
      sections: ['Method', 'Limits'].map(label => ({
        label, paragraphs: ['The paper describes the procedure.'], list: null, table: null,
      })),
      charts: [], end_takeaway: null,
      figure_request: model && { label: model, why: 'The diagram shows the procedure.' },
      citation: { authors: [{ family: 'Turing', given: 'A.' }], year: 2023,
        title: 'A Model Account of Engines', venue: 'Computing Studies', url },
    };
    yield { customId: 'explainer-' + id, type: 'succeeded', text: JSON.stringify(wire),
      inputTokens: 10, outputTokens: 20 };
  }
};
require('../../src/figure-locator/pdf-embedded').locateEmbeddedFigure = (request: any) => {
  calls[current].native.push(request);
  return null;
};
require('../../src/figure-vlm').extractFigureViaVlm = async (request: any) => {
  calls[current].fallback.push(request);
  return null;
};
const spawnSync = require('node:child_process').spawnSync;
require('node:child_process').spawnSync = (command: string, ...args: any[]) =>
  command === 'pdftotext' ? { status: 0, stdout: '' } : spawnSync(command, ...args);
after(() => { require('node:child_process').spawnSync = spawnSync; });
const output = require('../../src/output');
const locate = output.locateLeadFigure;
output.locateLeadFigure = (wire: any, ...args: any[]) => {
  calls[current].hook.push(wire.figure_request?.label);
  return locate(wire, ...args);
};
const batch = require('../../src/batch');
before(async () => {
  const items = rows.map(({ id, pdf, cache, pin }) => ({
    customId: 'explainer-' + id, input: pdf ? path.basename(pdf) : url, isUrl: !pdf,
    source: pdf ? { kind: 'local_pdf', filePath: pdf, filename: path.basename(pdf) }
      : { kind: 'url', url, cachedPdfPath: cache },
    base64Data: pdf ? 'JVBERg==' : undefined, htmlContent: pdf ? undefined : 'Paper text',
    figureCandidates: pdf ? undefined : snapshot, imageOverride: pin ? { source_figure: pin } : undefined,
  }));
  const original = await batch.submitBatch('claude', items);
  await batch.submitBatch('claude', items.map(item => ({
    ...item, imageOverride: { source_figure: 'Figure 9' },
    source: { kind: 'url', url: 'https://example.org/later', cachedPdfPath: item.customId === 'explainer-url-web' ? undefined : path.join(input, 'plain.pdf') },
    figureCandidates: [{ imgSrc: 'https://example.org/later.png' }],
  })));
  await batch.pollAndRetrieve('claude', original);
  const state = require('../../src/state');
  const requests = state.getBatchById(state.readState(), original).requests;
  for (const { id } of rows) assert.equal(requests['explainer-' + id].result, 'succeeded', id);
});

test('67: synthesis receives the pin only where set', () => {
  const instruction = (id: string) => submissions[0].find(r => r.customId === 'explainer-' + id).content.at(-1).text;
  assert.match(instruction('plain'), /figure_request/);
  assert.doesNotMatch(instruction('plain'), /sidecar pins/);
  assert.match(instruction('local'), /sidecar pins Figure 7\b/);
});
for (const [id, pdf, number] of [['local', local, '7'], ['null', local, '4'], ['url-cache', cached, '5']]) {
  test('67: originating PDF and pin for ' + id, () => {
    const { hook, native, fallback } = calls[id];
    assert.deepEqual(native.map(r => [r.source.pdfPath, r.label, r.pinned]),
      [[pdf, { noun: 'Figure', number }, true]]);
    assert.deepEqual(hook, ['Figure ' + number]);
    assert.deepEqual(fallback.map(r => [r.pdfPath, r.override.source_figure]), [[pdf, 'Figure ' + number]]);
  });
}
test('67: web fallback uses original snapshot and unpinned model choice', () => {
  assert.deepEqual(calls['url-web'].hook, ['Figure 2']);
  assert.deepEqual(calls['url-web'].fallback.map(r => [r.pdfPath ?? null, r.url, r.snapshotCandidates, r.override.source_figure]),
    [[null, url, snapshot, 'Figure 2']]);
});
test('67: no pin and null bypass the hook', () => {
  assert.deepEqual(calls.plain, { hook: [], native: [], fallback: [] });
});
test('67: absent PDF cannot borrow an ID match', () => {
  assert.deepEqual([calls.missing.native, calls.missing.fallback], [[], []]);
});
// AUTOMETTA-CONTRACT-END
