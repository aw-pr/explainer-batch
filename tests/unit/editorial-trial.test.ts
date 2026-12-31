import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NormalizedResult } from '../../src/llm-contract';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-editorial-trial-'));
Object.assign(process.env, {
  EXPLAINER_OUTPUT_DIR: temporary,
  EXPLAINER_OBSIDIAN_DIR: temporary,
  EXPLAINER_STATE_FILE: path.join(temporary, 'state.json'),
  WEBSITE_REPO: temporary,
});
globalThis.fetch = (async () => { throw new Error('No network in editorial trial unit tests'); }) as typeof fetch;
const { comparePaper } = require('../../src/editorial-trial') as typeof import('../../src/editorial-trial');
after(() => fs.rmSync(temporary, { recursive: true, force: true }));

const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/v2/governed-agents.model-output.json'), 'utf8');

function result(wire: unknown, attemptId: string): NormalizedResult {
  return {
    provider: 'openai', route: 'subscription-cli', stage: 'synthesis', model: 'receipt-model',
    customId: 'paper', attemptId, finishReason: 'stop', text: JSON.stringify(wire),
    usage: { in: 10, out: 5, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' },
  };
}

function options(generate: (request: unknown) => Promise<NormalizedResult>, labels = ['C', 'A', 'D', 'B']) {
  return { source: 'Paper text.', model: 'requested-model', maxTokens: 2048, date: '2026-12-15', generate, labels };
}

test('editorial trial keeps a closing takeaway and nothing outside the reader article', async () => {
  let calls = 0;
  const { blind, key } = await comparePaper(options(async () => {
    const wire = JSON.parse(fixture);
    wire.top_block = { kind: 'pills', pills: [{ lead: 'Controls', text: 'Policy gates.' }, { lead: 'Audit', text: 'Recorded decisions.' }] };
    wire.end_takeaway = { label: 'Bottom line', body: 'Policy gates make agent decisions easier to inspect.' };
    return result(wire, `attempt-${++calls}`);
  }));
  for (const row of blind) {
    assert.deepEqual(Object.keys(row.article).sort(), ['charts', 'end_takeaway', 'hero', 'references', 'sections', 'top_block']);
    assert.equal(row.article.end_takeaway?.label, 'Bottom line');
  }
  assert.deepEqual([key.C.prompt, key.C.policy, key.A.policy, key.D.prompt, key.B.attemptId],
    ['default', 'strict', 'advisory', 'relaxed', 'attempt-2']);
  assert.equal(key.A.model, 'requested-model');
  assert.deepEqual(fs.readdirSync(temporary), []);
});

test('editorial trial refuses labels that are not a permutation of A to D', async () => {
  let calls = 0;
  const generate = async () => { calls++; return result(JSON.parse(fixture), 'attempt'); };
  for (const labels of [['A', 'B', 'C', 'E'], ['A', 'B', 'C'], ['A', 'B', 'C', 'D', 'D']]) {
    await assert.rejects(comparePaper(options(generate, labels)), /label/i);
  }
  assert.equal(calls, 0);
});

test('editorial trial raises the error code of a failed synthesis', async () => {
  let calls = 0;
  await assert.rejects(comparePaper(options(async () => {
    calls++;
    return {
      ...result({}, 'attempt'), finishReason: 'length', text: undefined,
      error: { code: 'OUTPUT_LIMIT', message: 'Output budget exhausted.', retryable: false },
    } as NormalizedResult;
  })), /OUTPUT_LIMIT/);
  assert.equal(calls, 1);
});

test('editorial trial without an expected provider records the actual receipt and accepts it', async () => {
  let calls = 0;
  const { key } = await comparePaper(options(async () => ({
    ...result(JSON.parse(fixture), `attempt-${++calls}`), provider: 'claude', route: 'sync-api',
  })));
  assert.equal(calls, 2);
  assert.deepEqual([key.C.provider, key.C.route, key.C.model], ['claude', 'sync-api', 'requested-model']);
  assert.equal(key.C.promptSha256, key.A.promptSha256);
  assert.notEqual(key.C.promptSha256, key.D.promptSha256);
  assert.match(key.D.promptSha256, /^[0-9a-f]{64}$/);
});

test('editorial trial with an expected provider still raises the provider error of a failed synthesis', async () => {
  let calls = 0;
  await assert.rejects(comparePaper({ ...options(async () => {
    calls++;
    return {
      ...result({}, 'attempt'), finishReason: 'length', text: undefined,
      error: { code: 'OUTPUT_LIMIT', message: 'Output budget exhausted.', retryable: false },
    } as NormalizedResult;
  }), expectedProvider: 'openai' }), /OUTPUT_LIMIT/);
  assert.equal(calls, 1);
});

test('editorial trial with an expected provider refuses a mismatched receipt without writing output', async () => {
  let calls = 0;
  await assert.rejects(comparePaper({ ...options(async () => {
    calls++;
    return { ...result(JSON.parse(fixture), `attempt-${calls}`), model: 'requested-model' };
  }), expectedProvider: 'claude' }), { code: 'TRIAL_RECEIPT_MISMATCH' });
  assert.equal(calls, 1);
  assert.deepEqual(fs.readdirSync(temporary), []);
});
