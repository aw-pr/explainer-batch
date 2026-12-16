import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FinalizeContext } from '../../src/finalize';
import type { NormalizedResult } from '../../src/llm-contract';

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'unit-figure-source-')));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));
const INPUT = path.join(ROOT, 'input');
fs.mkdirSync(INPUT);
for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_USE_LANES',
  'MODEL', 'MODEL_BATCH', 'MODEL_SYNTHESIS', 'MODEL_LANE', 'MODEL_REPAIR', 'STRUCTURED_OUTPUT', 'MIN_CHART_POINTS']) {
  delete process.env[key];
}
Object.assign(process.env, {
  HOME: path.join(ROOT, 'home'),
  EXPLAINER_STATE_FILE: path.join(ROOT, 'state.json'),
  EXPLAINER_INPUT_DIR: INPUT,
  EXPLAINER_OUTPUT_DIR: path.join(ROOT, 'output'),
  EXPLAINER_JOBS_DIR: path.join(ROOT, 'jobs'),
  EXPLAINER_OBSIDIAN_DIR: '',
  WEBSITE_REPO: '',
  FIGURE_RECREATE: '0',
});
(require('../../src/env') as { loadDotEnv: unknown }).loadDotEnv = () => {};
globalThis.fetch = (async () => { throw new Error('unit: figure-source tests are offline'); }) as typeof fetch;
(require('../../src/html-export') as { exportHtmlForJsonFiles: unknown }).exportHtmlForJsonFiles =
  async () => ({ ok: 0, failed: 0, failures: [] });

type Recorded = Array<{ source: Record<string, unknown>; label?: unknown; pinned: boolean }>;
const native: Recorded = [];
const fallback: Array<Record<string, any>> = [];
(require('../../src/figure-locator/pdf-embedded') as Record<string, unknown>).locateEmbeddedFigure =
  (request: Recorded[number]) => { native.push(request); return null; };
(require('../../src/figure-vlm') as Record<string, unknown>).extractFigureViaVlm =
  async (request: Record<string, any>) => { fallback.push(request); return null; };

const providers = require('../../src/providers') as typeof import('../../src/providers');
const stateMod = require('../../src/state') as typeof import('../../src/state');
const output = require('../../src/output') as typeof import('../../src/output');
const { finalizeResult, effectiveFigureRequest } = require('../../src/finalize') as typeof import('../../src/finalize');
const batch = require('../../src/batch') as typeof import('../../src/batch');

const PIN = 'A sidecar pins Figure 6 as the lead figure';
const items = ['pinned', 'plain'].map(id => ({
  customId: `explainer-url-${id}`, input: `https://example.invalid/${id}`, isUrl: true,
  source: { kind: 'url' as const, url: `https://example.invalid/${id}` },
  htmlContent: 'Offline page text.',
  imageOverride: id === 'pinned' ? { source_figure: 'Figure 6' } : undefined,
}));

let authMode: 'api_key' | 'codex_cli' = 'api_key';
const jsonl: string[] = [];
const results = new Map<string, string[]>();
const messages: Array<Array<{ content: Array<{ text?: string }> }>> = [];
const openai = providers.OpenAIProvider.prototype as unknown as Record<string, unknown>;
Object.assign(openai, {
  authMode: () => authMode,
  requireBatchAuth: () => {},
  uploadJsonl: async (lines: string) => `file-${jsonl.push(lines)}`,
  createBatch: async (fileId: string) => {
    const id = `openai-batch-${fileId}`;
    const lines = jsonl[Number(fileId.slice('file-'.length)) - 1].split('\n').map(line => JSON.parse(line));
    const laneIds = lines.map(line => line.custom_id).filter(customId => !items.some(item => item.customId === customId));
    results.set(id, laneIds);
    return { id, status: 'in_progress' };
  },
  retrieveBatch: async () => ({ status: 'ended', counts: { processing: 0, succeeded: 1, errored: 0 } }),
  iterateBatchResults: async function* (id: string) {
    for (const customId of results.get(id) ?? []) {
      yield { customId, type: 'succeeded', text: 'Lane notes.', inputTokens: 1, outputTokens: 1 };
    }
  },
  createMessage: async (_model: string, _max: number, _system: string, input: typeof messages[number]) => {
    messages.push(input);
    return { text: 'Lane notes.', inputTokens: 1, outputTokens: 1 };
  },
});

function lines(file: number): Array<Record<string, any>> {
  return jsonl[file].split('\n').map(line => JSON.parse(line));
}

function assertPinOnlyWhereSet(instruction: (id: string) => string): void {
  assert.match(instruction('explainer-url-pinned'), new RegExp(PIN));
  assert.match(instruction('explainer-url-plain'), /figure_request/);
  assert.doesNotMatch(instruction('explainer-url-plain'), /sidecar pins/);
}

function withLanes(t: { after(fn: () => void): void }, enabled: boolean): void {
  if (enabled) process.env.OPENAI_USE_LANES = '1';
  else delete process.env.OPENAI_USE_LANES;
  t.after(() => { delete process.env.OPENAI_USE_LANES; });
}

test('OpenAI single-stage batch synthesis carries the pin only where set', async t => {
  withLanes(t, false);
  authMode = 'api_key';
  const before = jsonl.length;
  await batch.submitBatch('openai', items);
  const submitted = lines(before);
  assertPinOnlyWhereSet(id => submitted.find(line => line.custom_id === id)!.body.input[0].content.at(-1).text);
});

test('OpenAI lane batch keeps the pin out of lanes and puts it in synthesis', async t => {
  withLanes(t, true);
  authMode = 'api_key';
  const before = jsonl.length;
  const id = await batch.submitBatch('openai', items);
  for (const lane of lines(before)) assert.doesNotMatch(lane.body.input[0].content.at(-1).text, /sidecar pins/);
  await batch.pollAndRetrieve('openai', id);
  const synthesis = lines(before + 1);
  assert.deepEqual(synthesis.map(line => line.custom_id).sort(), items.map(item => item.customId).sort());
  assertPinOnlyWhereSet(customId => synthesis.find(line => line.custom_id === customId)!.body.input[0].content[0].text);
});

for (const lanes of [false, true]) {
  test(`OpenAI sync synthesis carries the pin only where set (lanes ${lanes ? 'on' : 'off'})`, async t => {
    withLanes(t, lanes);
    authMode = 'api_key';
    messages.length = 0;
    await batch.runSync('openai', items);
    const synthesis = messages.filter(input => !lanes || /extracted lane notes/.test(input[0].content[0].text ?? ''));
    assert.equal(synthesis.length, 2);
    assertPinOnlyWhereSet(customId => synthesis[items.findIndex(item => item.customId === customId)][0].content.at(-1)!.text!);
  });
}

test('OpenAI codex local batch synthesis carries the pin only where set', async t => {
  withLanes(t, false);
  authMode = 'codex_cli';
  messages.length = 0;
  const id = await batch.submitBatch('openai', items);
  assert.match(id, /^codexbatch_/);
  await batch.pollAndRetrieve('openai', id);
  assert.equal(messages.length, 2);
  assertPinOnlyWhereSet(customId => messages[items.findIndex(item => item.customId === customId)][0].content.at(-1)!.text!);
});

const wire = (label: string | null) => ({
  hero: { title: 'Engine study', headline: 'Engines follow a procedure', emphasis: null, subtitle: 'The paper describes it.' },
  sections: [], charts: [],
  figure_request: label === null ? null : { label, why: 'The diagram shows the procedure.' },
}) as unknown as Parameters<typeof output.locateLeadFigure>[0];

const localPdf = path.join(ROOT, 'paper.pdf');
const cachedPdf = path.join(ROOT, 'cached.pdf');
const decoyPdf = path.join(INPUT, 'gone.pdf');
for (const file of [localPdf, cachedPdf, decoyPdf]) fs.writeFileSync(file, '%PDF-1.4\n%%EOF');
const snapshot = [{ imgSrc: 'https://example.invalid/plot.png', label: 'Figure 2' }];

async function locate(model: string | null, request: Parameters<typeof output.locateLeadFigure>[2]) {
  native.length = 0;
  fallback.length = 0;
  const asset = await output.locateLeadFigure(wire(model), 'explainer-url-x', request);
  return { asset, native: [...native], fallback: [...fallback] };
}

test('the locator reads only the originating request, never a later batch sharing the ID', async () => {
  stateMod.mergeBatch({
    id: 'decoy', model: 'm', submitted_at: '2026-12-15T00:00:00Z', status: 'ended',
    requests: { 'explainer-url-x': {
      type: 'explainer', input: 'https://example.invalid/later', output: null, result: 'pending', error: null,
      source: { kind: 'url', url: 'https://example.invalid/later', cachedPdfPath: decoyPdf },
      imageOverride: { source_figure: 'Figure 9' }, figureCandidates: [{ imgSrc: 'https://example.invalid/later.png' }],
    } },
  });

  const local = await locate('Figure 2', { source: { kind: 'local_pdf', filePath: localPdf }, imageOverride: { source_figure: 'Figure 7' } });
  assert.equal(local.asset, null);
  assert.deepEqual(local.native.map(r => [r.source.pdfPath, r.label, r.pinned]), [[localPdf, { noun: 'Figure', number: '7' }, true]]);
  assert.deepEqual(local.fallback.map(r => [r.pdfPath, r.url, r.override.source_figure]), [[localPdf, null, 'Figure 7']]);

  const cached = await locate('Figure 2', { source: { kind: 'url', url: 'https://example.invalid/x', cachedPdfPath: cachedPdf }, figureCandidates: snapshot });
  assert.deepEqual(cached.native.map(r => [r.source.pdfPath, r.pinned]), [[cachedPdf, false]]);
  assert.deepEqual(cached.fallback.map(r => [r.pdfPath, r.url, r.snapshotCandidates, r.override.source_figure]),
    [[cachedPdf, null, undefined, 'Figure 2']]);

  const web = await locate('Figure 2', {
    source: { kind: 'url', url: 'https://example.invalid/x', cachedPdfPath: path.join(ROOT, 'evicted.pdf') }, figureCandidates: snapshot,
  });
  assert.deepEqual(web.native.map(r => r.source), [{}]);
  assert.deepEqual(web.fallback.map(r => [r.pdfPath, r.url, r.snapshotCandidates, r.override.source_figure]),
    [[null, 'https://example.invalid/x', snapshot, 'Figure 2']]);
});

test('a missing local source yields no figure even when a namesake exists', async () => {
  const missing = await locate('Figure 2', {
    source: { kind: 'local_pdf', filename: 'gone.pdf', filePath: path.join(ROOT, 'moved', 'gone.pdf') },
    imageOverride: { source_figure: 'Figure 4' },
  });
  assert.deepEqual(missing, { asset: null, native: [], fallback: [] });
  assert.deepEqual(await locate(null, { source: { kind: 'local_pdf', filePath: localPdf } }), { asset: null, native: [], fallback: [] });
});

test('an explicit pin wins over a different or null model label; unpinned choices pass through', () => {
  const model = { label: 'Figure 2', why: 'The diagram shows the procedure.' };
  assert.deepEqual(effectiveFigureRequest(model, 'Figure 7'), { label: 'Figure 7', why: '' });
  assert.deepEqual(effectiveFigureRequest(null, 'Figure 4'), { label: 'Figure 4', why: '' });
  assert.deepEqual(effectiveFigureRequest(model, 'Fig. 2'), { label: 'Fig. 2', why: model.why });
  assert.equal(effectiveFigureRequest(model, undefined), model);
  assert.equal(effectiveFigureRequest(model, '  '), model);
  assert.equal(effectiveFigureRequest(null, undefined), null);
});

const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/v2/governed-agents.model-output.json'), 'utf8');
function receipt(document: unknown, attemptId: string): NormalizedResult {
  return {
    provider: 'openai', route: 'subscription-cli', stage: 'synthesis', model: 'receipt-model',
    customId: attemptId, attemptId, finishReason: 'stop', text: JSON.stringify(document),
    usage: { in: 1, out: 1, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' },
  };
}

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000020000000108020000007b40e8dd' +
  '0000000d49444154789c63f8cfc000440008fe01ffc69e79f70000000049454e44ae426082', 'hex',
);

async function finalizeWith(model: Record<string, string> | null, figurePin: string | undefined, key: string, found = false) {
  const document = JSON.parse(fixture);
  document.figure_request = model;
  const hook: Array<unknown> = [];
  const values = new Map<string, unknown>();
  const context: FinalizeContext = {
    stamp: { expectedDate: '2026-12-15' },
    checkpoints: { get: k => values.get(k), put: (k, v) => { values.set(k, v); } },
    figurePin,
    figure: async figureWire => {
      hook.push(figureWire.figure_request);
      const label = figureWire.figure_request!.label;
      return found ? { label, caption: 'The procedure.', alt_text: 'A procedure diagram.', bytes: PNG, provenance: 'vlm-crop' } : null;
    },
    persist: async () => ({ jsonPath: path.join(ROOT, 'fake.json'), destinations: { output: 'written', staging: 'skipped', mirror: 'skipped' } }),
  };
  const outcome = await finalizeResult(key, receipt(document, key), context);
  assert.notEqual(outcome.status, 'errored', JSON.stringify(outcome));
  if (outcome.status === 'errored') throw new Error(outcome.message);
  return { hook, stored: outcome.article.figure_request, lead: outcome.article.lead_figure?.label };
}

test('the seam hands the hook the effective request and stores the model request', async () => {
  const model = { label: 'Figure 2', why: 'The diagram shows the procedure.' };
  assert.deepEqual(await finalizeWith(model, 'Figure 7', 'conflict'), { hook: [{ label: 'Figure 7', why: '' }], stored: model, lead: undefined });
  assert.deepEqual(await finalizeWith(null, 'Figure 4', 'pinned-null'), { hook: [{ label: 'Figure 4', why: '' }], stored: undefined, lead: undefined });
  assert.deepEqual(await finalizeWith(model, undefined, 'unpinned'), { hook: [model], stored: model, lead: undefined });
  assert.deepEqual(await finalizeWith(null, undefined, 'unpinned-null'), { hook: [], stored: undefined, lead: undefined });
});

test('a located pinned figure saves beside a null or different model request', async () => {
  const model = { label: 'Figure 2', why: 'The diagram shows the procedure.' };
  assert.deepEqual(await finalizeWith(null, 'Figure 4', 'found-null', true),
    { hook: [{ label: 'Figure 4', why: '' }], stored: undefined, lead: 'Figure 4' });
  assert.deepEqual(await finalizeWith(model, 'Figure 7', 'found-conflict', true),
    { hook: [{ label: 'Figure 7', why: '' }], stored: model, lead: 'Figure 7' });
});
