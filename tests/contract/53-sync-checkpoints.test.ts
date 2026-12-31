import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-53-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/53-sync-checkpoints.md
const file = path.join(tmp, 'state.json');
const out = path.join(tmp, 'out');
const site = path.join(tmp, 'site');
const mirror = path.join(tmp, 'mirror');
Object.assign(process.env, {
  HOME: tmp, EXPLAINER_STATE_FILE: file, EXPLAINER_OUTPUT_DIR: out,
  EXPLAINER_OBSIDIAN_DIR: mirror, WEBSITE_REPO: site, EXPLAINER_JOBS_DIR: path.join(tmp, 'jobs'),
  ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', CLAUDE_CODE_OAUTH_TOKEN: 'offline-fixture',
  OPENAI_USE_LANES: '0', FIGURE_RECREATE: '0',
});
globalThis.fetch = async () => { throw new Error('offline only'); };
function paper(customId: string) {
  const input = 'https://example.org/' + customId;
  return { customId, input, isUrl: true, source: { kind: 'url', url: input }, htmlContent: 'Paper text' };
}
function response(title: string) {
  const doc = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
  doc.hero.title = title;
  doc.charts = [];
  return { text: JSON.stringify(doc), inputTokens: 10, outputTokens: 20 };
}
const providers = require('../../src/providers');
require('../../src/html-export').exportHtmlForJsonFiles = async () => ({ ok: 2, failed: 0, failures: [] });
const { runSync } = require('../../src/batch');
const { stateLockPath } = require('../../src/state-v2');
const { mergeBatch, mergeOpenAIFileCache } = require('../../src/state');
const held = () => fs.existsSync(stateLockPath(file));
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));

for (const provider of ['claude', 'openai']) {
  test('53: ' + provider + ' publishes progress before the next call', async () => {
    const snapshots: any[] = [];
    const invoke = async () => {
      snapshots.push({ held: held(), ...read().batches.at(-1) });
      if (snapshots.length === 2) throw new Error('offline paper failure');
      return response(provider + ' paper ' + snapshots.length);
    };
    providers.ClaudeProvider.prototype.createMessageViaCli = invoke;
    providers.OpenAIProvider.prototype.authMode = () => 'codex_cli';
    providers.OpenAIProvider.prototype.createMessage = invoke;
    const id = await runSync(provider, ['first', 'second', 'last'].map(paper));
    const end = read().batches.find((b: any) => b.id === id);
    assert.equal(end.status, 'ended');
    assert.equal(snapshots.length, 3);
    assert.deepEqual(snapshots.map(s => [s.id, s.status, s.held]), Array(3).fill([id, 'processing', false]));
    const results = (s: any) => ['first', 'second', 'last'].map(k => s.requests[k].result);
    assert.deepEqual(results(end), ['succeeded', 'errored', 'succeeded']);
    assert.match(end.requests.second.error, /offline paper failure/);
    assert.ok(fs.existsSync(path.join(out, end.requests.first.output)));
    assert.deepEqual(snapshots.map(results), [
      ['pending', 'pending', 'pending'], ['succeeded', 'pending', 'pending'], ['succeeded', 'errored', 'pending'],
    ], '53: next call sees stale pending items');
    assert.deepEqual(snapshots[1].requests.first, end.requests.first);
    assert.deepEqual(snapshots[2].requests.second, end.requests.second);
  });
}

test('53: both legacy merges hold the shared lock for read and replacement', () => {
  const sentinel = { id: 'existing', requests: {}, status: 'ended', submitted_at: '2026-01-01' };
  fs.writeFileSync(file, JSON.stringify({ batches: [sentinel] }));
  const originalRead = fs.readFileSync, originalRename = fs.renameSync;
  const events: string[] = [];
  try {
    fs.readFileSync = ((p: any, opts: any) => {
      if (p === file) events.push('read:' + held());
      return originalRead(p, opts);
    }) as typeof fs.readFileSync;
    fs.renameSync = (from, to) => {
      if (to === file) events.push('rename:' + held());
      originalRename(from, to);
    };
    mergeBatch({ ...sentinel, id: 'added' });
    mergeOpenAIFileCache({ paper: { file_id: 'f1', sha256: 'a'.repeat(64), size_bytes: 1, updated_at: '2026-01-01' } });
  } finally { fs.readFileSync = originalRead; fs.renameSync = originalRename; }
  assert.equal(held(), false);
  assert.deepEqual(read().batches.map((b: any) => b.id), ['existing', 'added']);
  assert.equal(read().openai_file_cache.paper.file_id, 'f1');
  assert.deepEqual(events, ['read:true', 'rename:true', 'read:true', 'rename:true'], '53: unlocked state merge');
});
// AUTOMETTA-CONTRACT-END
