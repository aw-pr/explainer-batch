import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'unit-retry-failed-pdfs-')));
process.on('exit', () => fs.rmSync(ROOT, { recursive: true, force: true }));
const INPUT = path.join(ROOT, 'input');
const OUTSIDE = path.join(ROOT, 'outside');
for (const dir of ['home', 'input', 'outside', 'output', 'jobs']) fs.mkdirSync(path.join(ROOT, dir));
const STATE_FILE = path.join(ROOT, 'state.json');

for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'GEMINI_API_KEY',
  'CODEX_HOME', 'FIGURE_VLM_PROVIDER', 'VISION_PROVIDER', 'FIGURE_VLM_ROUTE', 'VISION_ROUTE', 'REPAIR_ROUTE',
  'ROUTE_PREFERENCE', 'VISION_ROUTE_PREFERENCE', 'MODEL', 'MODEL_BATCH', 'MODEL_SYNTHESIS', 'MODEL_LANE',
  'MODEL_REPAIR', 'OPENAI_USE_LANES', 'PROVIDER']) {
  delete process.env[key];
}
Object.assign(process.env, {
  HOME: path.join(ROOT, 'home'),
  CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth',
  EXPLAINER_STATE_FILE: STATE_FILE,
  EXPLAINER_INPUT_DIR: INPUT,
  EXPLAINER_OUTPUT_DIR: path.join(ROOT, 'output'),
  EXPLAINER_JOBS_DIR: path.join(ROOT, 'jobs'),
  EXPLAINER_OBSIDIAN_DIR: '',
  WEBSITE_REPO: '',
  FIGURE_RECREATE: '0',
});
globalThis.fetch = async () => { throw new Error('offline only'); };

const providers = require('../../src/providers') as typeof import('../../src/providers');
(require('../../src/html-export') as { exportHtmlForJsonFiles: unknown }).exportHtmlForJsonFiles =
  async () => ({ ok: 0, failed: 0, failures: [] });
const retry = require('../../src/retry') as typeof import('../../src/retry');
const batch = require('../../src/batch') as typeof import('../../src/batch');
const stateMod = require('../../src/state') as typeof import('../../src/state');
const policyMod = require('../../src/sync-policy') as typeof import('../../src/sync-policy');
const { stateLockPath } = require('../../src/state-v2') as typeof import('../../src/state-v2');

type BatchState = import('../../src/state').BatchState;
type RequestState = import('../../src/state').RequestState;

const calls: string[] = [];
let onCall: () => void = () => {};
function modelOutput(title: string): string {
  const doc = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
  doc.hero.title = title;
  doc.charts = [];
  return JSON.stringify(doc);
}
providers.ClaudeProvider.prototype.createMessageViaCli = (async (_model: string, _system: string, content: any) => {
  const name = Buffer.from(content[0].source.data, 'base64').toString().slice(5);
  calls.push(name);
  onCall();
  return { text: modelOutput(name), inputTokens: 5, outputTokens: 2 };
}) as any;
providers.OpenAIProvider.prototype.createMessage = (async () => {
  calls.push('openai');
  return { text: modelOutput('openai'), inputTokens: 5, outputTokens: 2 };
}) as any;

const sha = (text: string) => crypto.createHash('sha256').update(text).digest('hex');
function putPdf(name: string, text = name, dir = INPUT): void {
  fs.writeFileSync(path.join(dir, name + '.pdf'), '%PDF-' + text);
}

function pdfRow(name: string, overrides: Partial<RequestState> = {}): RequestState {
  const filename = name + '.pdf';
  return {
    type: 'explainer', input: filename,
    source: { kind: 'local_pdf', filename, filePath: path.join(INPUT, filename) },
    pdfSha256: sha('%PDF-' + name), output: null, result: 'errored', error: 'fixture failure',
    focusHint: 'focus on ' + name, ...overrides,
  };
}

function parentRun(provider: 'claude' | 'openai', requests: Record<string, RequestState>, extra: Partial<BatchState> = {}): BatchState {
  const { lanes: _lanes, ...models } = batch.plannedSyncModels(provider);
  return JSON.parse(JSON.stringify({
    id: `sync_${provider}_1000`, provider, ...models, submitted_at: '2026-12-01T00:00:00.000Z',
    status: 'ended', subscription_sync: true, requests, ...extra,
  }));
}

function writeState(batches: BatchState[]): Buffer {
  fs.writeFileSync(STATE_FILE, JSON.stringify({ batches }, null, 2));
  return fs.readFileSync(STATE_FILE);
}

function admit(provider: 'claude' | 'openai' = 'claude'): void {
  policyMod.installSubscriptionPolicy(policyMod.admitSubscriptionSync(provider, process.env));
}

async function refused(code: string, reason: RegExp, provider: 'claude' | 'openai', parentId: string, before: Buffer): Promise<void> {
  await assert.rejects(retry.retryFailedPdfs(provider, parentId), (error: any) => {
    assert.equal(error.code, code, error.message);
    assert.match(error.message, reason);
    return true;
  });
  assert.deepEqual(calls, [], 'refusal dispatched a model call');
  assert.deepEqual(fs.readFileSync(STATE_FILE), before, 'refusal changed state');
}

beforeEach(() => {
  calls.length = 0;
  onCall = () => {};
  for (const dir of [INPUT, OUTSIDE]) {
    for (const file of fs.readdirSync(dir)) fs.rmSync(path.join(dir, file), { recursive: true, force: true });
  }
  delete process.env.OPENAI_USE_LANES;
  delete process.env.MODEL_SYNTHESIS;
  admit();
});

test('59 unit: sync runs record the PDF digest and the subscription marker', async () => {
  writeState([]);
  putPdf('alpha');
  const item = {
    customId: 'explainer-alpha', input: 'alpha.pdf', isUrl: false,
    source: { kind: 'local_pdf' as const, filename: 'alpha.pdf', filePath: path.join(INPUT, 'alpha.pdf') },
    filePath: path.join(INPUT, 'alpha.pdf'), base64Data: fs.readFileSync(path.join(INPUT, 'alpha.pdf')).toString('base64'),
  };
  const id = await batch.runSync('claude', [item]);
  const run = stateMod.getBatchById(stateMod.readState(), id)!;
  assert.equal(run.subscription_sync, true);
  assert.equal(run.retryOf, undefined);
  assert.equal(run.requests['explainer-alpha'].pdfSha256, sha('%PDF-alpha'));

  policyMod.installSubscriptionPolicy(null);
  const unadmitted = await batch.runSync('claude', [item]);
  assert.equal(stateMod.getBatchById(stateMod.readState(), unadmitted)!.subscription_sync, undefined);
});

test('59 unit: only errored rows without a saved artefact are selected; review and failed-copy rows are skipped', () => {
  const saved = { output: 'saved.json', result: 'succeeded' as const, error: null };
  const parent = parentRun('claude', {
    'explainer-failed': pdfRow('failed'),
    'explainer-review': pdfRow('review', { ...saved, editorial: 'needs_review' }),
    'explainer-copy': pdfRow('copy', { ...saved, editorial: 'succeeded',
      destinations: { output: 'written', staging: 'failed', mirror: 'failed' } }),
    'explainer-errored-with-output': pdfRow('stale', { output: 'stale.json' }),
    'explainer-errored-with-delivery': pdfRow('delivered', {
      destinations: { output: 'written', staging: 'skipped', mirror: 'skipped' } }),
  });
  const rows = retry.selectRetryRows(parent, 'claude', parent.id);
  assert.deepEqual(rows.map(([id]) => id), ['explainer-failed']);
});

test('59 unit: competing reservations insert exactly one child under the state lock', () => {
  putPdf('failed');
  const parent = parentRun('claude', { 'explainer-failed': pdfRow('failed') });
  writeState([parent]);
  const snapshot = stateMod.readState();
  const first = retry.planRetry(snapshot, 'claude', parent.id);
  const second = retry.planRetry(snapshot, 'claude', parent.id);
  const child = (id: string): BatchState => ({ ...parent, id, status: 'processing', retryOf: parent.id, requests: {} });

  const lockHeld: boolean[] = [];
  stateMod.insertBatchUnder(child('child-a'), fresh => {
    lockHeld.push(fs.existsSync(stateLockPath(STATE_FILE)));
    first.guard(fresh);
  });
  const afterFirst = fs.readFileSync(STATE_FILE);
  assert.throws(() => stateMod.insertBatchUnder(child('child-b'), fresh => {
    lockHeld.push(fs.existsSync(stateLockPath(STATE_FILE)));
    second.guard(fresh);
  }), (error: any) => error.code === 'RETRY_ALREADY_STARTED');
  assert.deepEqual(lockHeld, [true, true]);
  assert.deepEqual(fs.readFileSync(STATE_FILE), afterFirst);
  assert.deepEqual(stateMod.readState().batches.map(b => b.id), [parent.id, 'child-a']);
});

test('59 unit: an in-progress child left by a crash is preserved and blocks another retry', async () => {
  putPdf('failed');
  const parent = parentRun('claude', { 'explainer-failed': pdfRow('failed') });
  const crashed: BatchState = { ...parent, id: 'sync_claude_2000', status: 'processing', retryOf: parent.id,
    requests: { 'explainer-failed': pdfRow('failed', { result: 'pending', error: null }) } };
  const before = writeState([parent, crashed]);
  await refused('RETRY_ALREADY_STARTED', /already has retry run/, 'claude', parent.id, before);
  assert.deepEqual(stateMod.getBatchById(stateMod.readState(), crashed.id), crashed);
});

test('59 unit: the child is reserved before the first model call and a second launcher then refuses', async () => {
  putPdf('failed');
  putPdf('unrelated');
  const parent = parentRun('claude', {
    'explainer-failed': pdfRow('failed', { imageOverride: { source_figure: 'Figure 2' } }),
    'explainer-saved': pdfRow('saved', { output: 'saved.json', result: 'succeeded', error: null, editorial: 'succeeded' }),
  });
  writeState([parent]);
  const seen: Array<string | undefined> = [];
  onCall = () => {
    const state = stateMod.readState();
    const child = retry.retryChildOf(state, parent.id);
    seen.push(child?.status);
    assert.throws(() => retry.planRetry(state, 'claude', parent.id), (error: any) => error.code === 'RETRY_ALREADY_STARTED');
  };
  const childId = await retry.retryFailedPdfs('claude', parent.id);
  assert.deepEqual(calls, ['failed']);
  assert.deepEqual(seen, ['processing']);
  const state = stateMod.readState();
  assert.deepEqual(stateMod.getBatchById(state, parent.id), parent);
  const child = stateMod.getBatchById(state, childId)!;
  assert.equal(child.retryOf, parent.id);
  assert.equal(child.status, 'ended');
  assert.deepEqual(Object.keys(child.requests), ['explainer-failed']);
  const row = child.requests['explainer-failed'];
  assert.equal(row.result, 'succeeded');
  assert.equal(row.focusHint, 'focus on failed');
  assert.deepEqual(row.imageOverride, { source_figure: 'Figure 2' });
  assert.equal(row.pdfSha256, sha('%PDF-failed'));
  assert.equal(row.source?.filePath, path.join(INPUT, 'failed.pdf'));
});

test('59 unit: a run recorded for the other provider is refused', async () => {
  putPdf('failed');
  const parent = parentRun('openai', { 'explainer-failed': pdfRow('failed') });
  const before = writeState([parent]);
  await refused('RETRY_INELIGIBLE', /recorded for provider openai, not claude/, 'claude', parent.id, before);
});

test('59 unit: lane drift and lane runs are refused', async () => {
  putPdf('failed');
  admit('claude');
  const laneRun = parentRun('claude', {
    'explainer-failed': pdfRow('failed'),
    'explainer-failed__lane__methods': { ...pdfRow('failed'), type: 'lane', lane: 'methods' },
  });
  await refused('RETRY_INELIGIBLE', /used OpenAI lanes/, 'claude', laneRun.id, writeState([laneRun]));

  process.env.OPENAI_USE_LANES = '1';
  const openaiRun = { ...parentRun('openai', { 'explainer-failed': pdfRow('failed') }),
    model: batch.plannedSyncModels('openai').synthesis_model!, lane_model: undefined };
  await refused('RETRY_INELIGIBLE', /OPENAI_USE_LANES is on/, 'openai', openaiRun.id, writeState([openaiRun]));
});

test('59 unit: synthesis model drift is refused', async () => {
  putPdf('failed');
  const parent = parentRun('claude', { 'explainer-failed': pdfRow('failed') });
  const before = writeState([parent]);
  process.env.MODEL_SYNTHESIS = 'claude-drifted-model';
  await refused('RETRY_INELIGIBLE', /different models/, 'claude', parent.id, before);
});

test('59 unit: URL rows, failed or saved, make the run ineligible', async () => {
  putPdf('failed');
  const url = (overrides: Partial<RequestState>): RequestState => ({
    type: 'explainer', input: 'https://example.org/paper', source: { kind: 'url', url: 'https://example.org/paper' },
    output: null, result: 'errored', error: 'fixture failure', ...overrides,
  });
  const remote = parentRun('claude', { 'explainer-url-example': url({}) });
  await refused('RETRY_INELIGIBLE', /not local PDFs/, 'claude', remote.id, writeState([remote]));
  const mixed = parentRun('claude', {
    'explainer-failed': pdfRow('failed'),
    'explainer-url-example': url({ output: 'x.json', result: 'succeeded', error: null }),
  });
  await refused('RETRY_INELIGIBLE', /not local PDFs/, 'claude', mixed.id, writeState([mixed]));
});

test('59 unit: a missing recorded PDF refuses the whole retry', async () => {
  putPdf('present');
  const parent = parentRun('claude', { 'explainer-present': pdfRow('present'), 'explainer-gone': pdfRow('gone') });
  await refused('RETRY_SOURCE_CHANGED', /gone\.pdf is missing from the input directory/, 'claude', parent.id, writeState([parent]));
});

test('59 unit: recorded filenames that escape the input directory are refused', async () => {
  putPdf('outside', 'outside', OUTSIDE);
  const traversal = parentRun('claude', { 'explainer-escape': pdfRow('outside', {
    input: '../outside/outside.pdf', source: { kind: 'local_pdf', filename: '../outside/outside.pdf' } }) });
  await refused('RETRY_INELIGIBLE', /not a PDF filename inside the input directory/, 'claude', traversal.id, writeState([traversal]));

  const absolute = path.join(OUTSIDE, 'outside.pdf');
  const pinned = parentRun('claude', { 'explainer-escape': pdfRow('outside', {
    input: absolute, source: { kind: 'local_pdf', filename: absolute } }) });
  await refused('RETRY_INELIGIBLE', /not a PDF filename inside the input directory/, 'claude', pinned.id, writeState([pinned]));

  fs.symlinkSync(absolute, path.join(INPUT, 'linked.pdf'));
  const linked = parentRun('claude', { 'explainer-linked': pdfRow('linked', { pdfSha256: sha('%PDF-outside') }) });
  await refused('RETRY_INELIGIBLE', /not a PDF filename inside the input directory/, 'claude', linked.id, writeState([linked]));
});

test('59 unit: unknown, unmarked, pending and empty runs are refused', async () => {
  putPdf('failed');
  const marked = parentRun('claude', { 'explainer-failed': pdfRow('failed') });
  const before = writeState([marked]);
  await refused('RETRY_INELIGIBLE', /is not a recorded run/, 'claude', 'sync_claude_missing', before);

  const { subscription_sync: _marker, ...unmarked } = marked;
  await refused('RETRY_INELIGIBLE', /not recorded as an admitted subscription sync run/, 'claude', marked.id, writeState([unmarked]));

  const pendingRow = parentRun('claude', { 'explainer-failed': pdfRow('failed'),
    'explainer-other': pdfRow('other', { result: 'pending', error: null }) });
  await refused('RETRY_INELIGIBLE', /still has pending requests \(explainer-other\)/, 'claude', marked.id, writeState([pendingRow]));

  const empty = parentRun('claude', {});
  await refused('RETRY_INELIGIBLE', /has no failed local PDF/, 'claude', marked.id, writeState([empty]));
});

test('59 unit: the retry CLI needs an explicit provider and exactly one run id before reading state', () => {
  const { spawnSync } = require('node:child_process') as typeof import('node:child_process');
  const missingState = path.join(ROOT, 'cli-state.json');
  for (const [args, extra] of [
    [[], {}],
    [['--provider', 'claude'], {}],
    [['a', 'b', '--provider', 'claude'], {}],
    [['--provider', 'gemini', 'x'], {}],
    [['x', '--provider', 'claude', '--sync'], {}],
    [['x'], { PROVIDER: 'claude' }],
  ] as Array<[string[], Record<string, string>]>) {
    const child = spawnSync(process.execPath, ['--require', 'ts-node/register', 'src/index.ts', 'retry', ...args], {
      encoding: 'utf8', timeout: 20000,
      env: { ...process.env, TS_NODE_TRANSPILE_ONLY: '1', EXPLAINER_STATE_FILE: missingState, ...extra },
    });
    assert.equal(child.status, 1, JSON.stringify(args) + child.stdout + child.stderr);
    assert.match(child.stderr, /Usage: npm run retry -- --provider claude\|openai SYNC_ID/);
    assert.equal(fs.existsSync(missingState), false);
  }
});
