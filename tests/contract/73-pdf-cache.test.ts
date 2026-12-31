// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/73-pdf-cache.md
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = fs.mkdtempSync(path.resolve('.cache73-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const stateFile = path.join(root, 'state.json');
process.env = {
  HOME: root, EXPLAINER_STATE_FILE: stateFile, EXPLAINER_JOBS_DIR: root,
  EXPLAINER_OUTPUT_DIR: root, EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '',
};
globalThis.fetch = async () => { throw Error('offline'); };
const state = require('../../src/state');
const policy = require('../../src/sync-policy');
const providers = require('../../src/providers');
let uploads: string[], probes: string[], messages: any[];
let rows: any[], claude: any[], mode: string, sequence = 0;
let duringUpload: () => void;
providers.OpenAIProvider = class {
  authMode() { return mode; }
  async fileExists(id: string) {
    probes.push(id);
    if (id === 'unknown') throw Error('probe unavailable');
    return id !== 'expired';
  }
  async uploadFile(data: Buffer) {
    uploads.push(data.toString());
    duringUpload();
    return 'file-' + uploads.length;
  }
  async uploadJsonl(lines: string) {
    rows = lines.trim().split('\n').map(line => JSON.parse(line));
    return 'jsonl';
  }
  async createBatch() { return { id: 'batch-' + ++sequence, status: 'processing' }; }
  async createMessage(_model: string, _limit: number, _system: string, input: any[]) {
    messages.push(input[0].content);
    throw Error('stop before generation');
  }
};
providers.ClaudeProvider = class {
  async createBatch(requests: any[]) {
    claude = requests;
    return { id: 'claude-' + ++sequence, status: 'processing' };
  }
};
const { submitBatch, runSync } = require('../../src/batch');
beforeEach(() => {
  fs.rmSync(stateFile, { force: true });
  uploads = []; probes = []; messages = [];
  rows = []; claude = []; mode = 'api_key';
  duringUpload = () => {};
  process.env.OPENAI_USE_LANES = '0';
  policy.installSubscriptionPolicy(null);
});

const original = '%PDF-one';
function pdf(customId: string, input = customId + '.pdf', bytes = original) {
  const filePath = path.join(root, input);
  fs.writeFileSync(filePath, bytes);
  return { customId, input, filePath, isUrl: false, focusHint: 'angle-' + customId,
    base64Data: Buffer.from(bytes).toString('base64'), source: { kind: 'local_pdf', filename: input, filePath } };
}
function entry(file_id: string | undefined, data = original) {
  return { file_id, sha256: createHash('sha256').update(data).digest('hex'),
    size_bytes: Buffer.byteLength(data), updated_at: '2025-01-01T00:00:00.000Z' };
}
const cache = () => state.readState().openai_file_cache;
const batch = (id: string) => state.getBatchById(state.readState(), id);
const content = (row: any) => row.body.input[0].content;
const ids = (parts: any[]) => parts.filter(x => x.type === 'input_file').map(x => x.file_id);
function checkArticles(id: string, items: ReturnType<typeof pdf>[], parts: any[][], file: string) {
  const requests = batch(id).requests;
  assert.deepEqual(Object.keys(requests).sort(), items.map(i => i.customId).sort());
  assert.equal(parts.length, items.length);
  for (const item of items) {
    const req = requests[item.customId];
    assert.deepEqual(req.source, item.source);
    assert.equal(req.focusHint, item.focusHint);
    const matches = parts.filter(p => p.some(x => x.text?.includes(item.focusHint)));
    assert.equal(matches.length, 1);
    assert.deepEqual(ids(matches[0]), file ? [file] : []);
  }
}

test('73: aliases and repeated path retain separate requests and focus', async () => {
  const items = [pdf('a'), pdf('b'), pdf('c', 'a.pdf')];
  const id = await submitBatch('openai', items);
  assert.deepEqual(rows.map(r => r.custom_id).sort(), ['a','b','c']);
  for (const row of rows) assert.ok(JSON.stringify(content(row)).includes('angle-' + row.custom_id));
  assert.deepEqual(uploads, [original]);
  assert.deepEqual(probes, []);
  checkArticles(id, items, rows.map(content), 'file-1');
  const saved: any = Object.values(cache()).find((v: any) => v.file_id === 'file-1');
  assert.ok(saved && Number.isFinite(Date.parse(saved.updated_at)));
  assert.deepEqual([saved.sha256, saved.size_bytes], [entry('x').sha256, original.length]);
});

test('73: batch upload survives rename into internal API sync and repeated requests', async () => {
  const prior = await submitBatch('openai', [pdf('first')]);
  const items = [pdf('second'), pdf('third', 'second.pdf')];
  const id = await runSync('openai', items);
  assert.equal(messages.length, 2);
  assert.equal(batch(id).status, 'ended');
  assert.ok(batch(prior).requests.first);
  assert.deepEqual(uploads, [original]);
  assert.deepEqual(probes, ['file-1']);
  checkArticles(id, items, messages, 'file-1');
  for (const item of items) assert.equal(batch(id).requests[item.customId].result, 'errored');
});

test('73: legacy hit across names with all lane requests', async () => {
  state.mergeOpenAIFileCache({ 'old.pdf': entry('live') });
  process.env.OPENAI_USE_LANES = '1';
  const id = await submitBatch('openai', [pdf('a'), pdf('b')]);
  const expected = ['a','b'].flatMap(k => ['methods','results','limitations','implications'].map(l => k + '::lane::' + l));
  assert.deepEqual(rows.map(r => r.custom_id).sort(), expected.sort());
  for (const key of ['a','b']) assert.equal(batch(id).requests[key].focusHint, 'angle-' + key);
  assert.deepEqual(probes, ['live']);
  assert.deepEqual(uploads, []);
  for (const row of rows) assert.deepEqual(ids(content(row)), ['live']);
});

for (const old of ['expired', undefined, '', '  ']) test('73: replace ' + JSON.stringify(old) + ' once', async () => {
  state.mergeOpenAIFileCache({ 'a.pdf': entry(old) });
  await submitBatch('openai', [pdf('a'), pdf('b')]);
  assert.equal(rows.length, 2);
  assert.deepEqual(probes, old === 'expired' ? ['expired'] : []);
  assert.deepEqual(uploads, [original]);
  for (const row of rows) assert.deepEqual(ids(content(row)), ['file-1']);
  await submitBatch('openai', [pdf('renamed')]);
  assert.deepEqual(ids(content(rows[0])), ['file-1']);
  assert.deepEqual(uploads, [original]);
  assert.ok(probes.includes('file-1'));
});

test('73: same filename with changed bytes', async () => {
  await submitBatch('openai', [pdf('a')]);
  await submitBatch('openai', [pdf('a', 'a.pdf', '%PDF-two')]);
  assert.deepEqual(uploads, [original, '%PDF-two']);
  assert.deepEqual(ids(content(rows[0])), ['file-2']);
});

test('73: indeterminate probe is not a miss', async () => {
  state.mergeOpenAIFileCache({ 'a.pdf': entry('unknown') });
  await assert.rejects(submitBatch('openai', [pdf('a')]), /probe unavailable/);
  assert.deepEqual(probes, ['unknown']);
  assert.deepEqual(uploads, []);
  assert.deepEqual(rows, []);
});

for (const run of [submitBatch, runSync]) test('73: preserve concurrent edit in ' + run.name, async () => {
  const newer = entry('new', 'other');
  state.mergeOpenAIFileCache({ 'other.pdf': entry('old', 'other') });
  duringUpload = () => {
    state.mergeOpenAIFileCache({ 'other.pdf': newer });
    assert.deepEqual(cache()['other.pdf'], newer);
  };
  const id = await run('openai', [pdf('a')]);
  assert.ok(batch(id).requests.a);
  assert.deepEqual(uploads, [original]);
  assert.deepEqual(cache()['other.pdf'], newer);
  assert.ok(Object.values(cache()).some((v: any) => v.file_id === 'file-1'));
});

test('73: URL, Claude and subscription retain requests without Files traffic', async () => {
  state.mergeOpenAIFileCache({ 'a.pdf': entry('live') });
  const before = cache();
  const url = 'https://example.org/paper';
  await submitBatch('openai', [{ customId: 'web', input: url, isUrl: true, source: { kind: 'url', url } }]);
  assert.equal(rows[0].custom_id, 'web');
  assert.deepEqual(ids(content(rows[0])), []);
  const items = [pdf('a'), pdf('b')];
  await submitBatch('claude', items);
  assert.deepEqual(claude.map(r => r.customId).sort(), ['a','b']);
  mode = 'codex_cli';
  policy.installSubscriptionPolicy({ provider: 'openai', visionProvider: 'openai', bindings: {} });
  const id = await runSync('openai', items);
  assert.equal(batch(id).subscription_sync, true);
  checkArticles(id, items, messages, '');
  assert.deepEqual([probes, uploads], [[], []]);
  assert.deepEqual(cache(), before);
});
// AUTOMETTA-CONTRACT-END
