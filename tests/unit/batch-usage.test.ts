import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { anthropicUsage, compareReturnedModel, responsesUsage, returnedModelId } from '../../src/batch-usage';
import { costCall, inputTokenTotal, knownInputTokens, type CallInput } from '../../src/cost-ledger';
import { checkResult, type TokenUsage } from '../../src/llm-contract';
import { DEFAULT_PRICE_ROWS, loadModelRegistry } from '../../src/model-registry';

const AT = new Date('2026-12-17T12:00:00Z');
const SNAPSHOT = path.join(__dirname, '..', '..', 'config', 'models.snapshot.json');

function registry(local?: unknown) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-batch-usage-'));
  fs.mkdirSync(path.join(root, 'config'));
  fs.copyFileSync(SNAPSHOT, path.join(root, 'config', 'models.snapshot.json'));
  if (local !== undefined) fs.writeFileSync(path.join(root, 'config', 'models.json'), JSON.stringify(local));
  return loadModelRegistry({ env: {}, repoRoot: root });
}

function call(model: string, provider: 'openai' | 'claude', usage: TokenUsage, extra: Partial<CallInput> = {}): CallInput {
  return {
    callId: 'b:x:synthesis', attemptId: 'b:x', stage: 'synthesis', provider, route: 'batch-api', model, usage, at: AT,
    returnedModel: model, modelStatus: 'matched', ...extra,
  };
}

function near(actual: number | null, expected: number) {
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-10, `${actual} vs ${expected}`);
}

test('Responses usage subtracts reads and writes once from inclusive input', () => {
  const u = responsesUsage({ input_tokens: 1000, output_tokens: 5, input_tokens_details: {
    cached_tokens: 100, cache_write_tokens: 30, cache_write_tokens_details: { ttl_30m_tokens: 10, ttl_12h_tokens: 20 } } });
  assert.deepEqual(u, { in: 870, out: 5, cacheRead: 100, cacheWrite5m: 0, cacheWrite1h: 0,
    cacheWrite30m: 10, cacheWrite12h: 20, source: 'reported' });
  assert.equal(inputTokenTotal(u), 1000);
});

test('absent cache keys are reported zeros; a body without usage is unavailable', () => {
  assert.deepEqual(responsesUsage({ input_tokens: 10, output_tokens: 2 }), { in: 10, out: 2, cacheRead: 0,
    cacheWrite5m: 0, cacheWrite1h: 0, cacheWrite30m: 0, cacheWrite12h: 0, source: 'reported' });
  assert.deepEqual(anthropicUsage({ input_tokens: 10, output_tokens: 2 }), { in: 10, out: 2, cacheRead: 0,
    cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' });
  for (const usage of [responsesUsage(undefined), anthropicUsage(null)]) {
    assert.deepEqual(usage, { in: null, out: null, cacheRead: null, cacheWrite5m: null, cacheWrite1h: null, source: 'unavailable' });
  }
});

test('a write split that does not add up stays unallocated, and a null read stays unknown', () => {
  const claude = anthropicUsage({ input_tokens: 10, output_tokens: 2, cache_read_input_tokens: null,
    cache_creation_input_tokens: 9, cache_creation: { ephemeral_5m_input_tokens: 4, ephemeral_1h_input_tokens: 4 } });
  assert.deepEqual(claude, { in: 10, out: 2, cacheRead: null, cacheWrite5m: null, cacheWrite1h: null,
    cacheWriteUnallocated: 9, source: 'partial' });
  assert.equal(inputTokenTotal(claude), null);
  assert.equal(knownInputTokens(claude), 19);
  const split = anthropicUsage({ input_tokens: 1, output_tokens: 1, cache_creation: {
    ephemeral_5m_input_tokens: 2, ephemeral_1h_input_tokens: 3 } });
  assert.deepEqual([split.cacheWrite5m, split.cacheWrite1h, split.source], [2, 3, 'reported']);
});

test('Responses cache counts above inclusive input leave plain input unknown', () => {
  const u = responsesUsage({ input_tokens: 10, output_tokens: 1, input_tokens_details: { cached_tokens: 11 } });
  assert.deepEqual([u.in, u.cacheRead, u.source], [null, 11, 'partial']);
});

test('returned model ids compare exactly with the persisted selection', () => {
  assert.equal(returnedModelId('  '), null);
  assert.equal(returnedModelId(7), null);
  assert.equal(compareReturnedModel('gpt-6.3-astra', 'gpt-6.3-astra'), 'matched');
  assert.equal(compareReturnedModel('gpt-6.3-astra ', 'gpt-6.3-astra'), 'mismatch');
  assert.equal(compareReturnedModel(null, 'gpt-6.3-astra'), 'unknown');
  assert.equal(compareReturnedModel('gpt-6.3-astra', undefined), 'unknown');
});

test('optional usage fields survive the result contract and stay absent on old receipts', () => {
  const base = { provider: 'openai', route: 'batch-api', stage: 'synthesis', model: 'm', customId: 'c',
    attemptId: 'a', finishReason: 'stop', text: 't' };
  const usage = responsesUsage({ input_tokens: 5, output_tokens: 1,
    input_tokens_details: { cached_tokens: 0, cache_write_tokens: 2 } });
  assert.deepEqual(checkResult({ ...base, usage }).usage, usage);
  const old = { in: 1, out: 1, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' };
  assert.deepEqual(checkResult({ ...base, usage: old }).usage, old);
  assert.equal(checkResult({ ...base, usage: { ...old, cacheWrite30m: -1 } }).usage.cacheWrite30m, null);
});

test('the raw input ceiling is inclusive', () => {
  const reg = registry();
  const usage = (input: number) => responsesUsage({ input_tokens: input, output_tokens: 0 });
  near(costCall(reg, call('gpt-6.3-astra', 'openai', usage(272000))).estimated_charge_usd, 1.088);
  const over = costCall(reg, call('gpt-6.3-astra', 'openai', usage(272001)));
  assert.deepEqual([over.estimated_charge_usd, over.api_equivalent_usd, over.pricing_status], [null, null, 'partial']);
  assert.ok(over.warnings.some(w => w.code === 'PRICE_THRESHOLD_EXCEEDED'));
});

test('a matched model qualifies only on its own provider and the batch route', () => {
  const reg = registry();
  const usage = anthropicUsage({ input_tokens: 1000, output_tokens: 0 });
  near(costCall(reg, call('claude-opus-5-5', 'claude', usage)).estimated_charge_usd, 0.002);
  for (const extra of [{ provider: 'openai' as const }, { route: 'sync-api' as const }, { modelStatus: 'mismatch' as const }]) {
    const e = costCall(reg, { ...call('claude-opus-5-5', 'claude', usage), ...extra });
    assert.deepEqual([e.estimated_charge_usd, e.api_equivalent_usd], [null, null], JSON.stringify(extra));
    assert.ok(e.warnings.some(w => w.code === 'MODEL_UNVERIFIED'));
  }
  const astra = responsesUsage({ input_tokens: 1000, output_tokens: 0 });
  near(costCall(reg, call('gpt-6.3-astra', 'openai', astra)).estimated_charge_usd, 0.004);
  const foreign = costCall(reg, call('gpt-6.3-astra', 'claude', astra));
  assert.deepEqual([foreign.estimated_charge_usd, foreign.api_equivalent_usd], [null, null]);
  const ownerless = costCall(registry({ pricing: { 'no-owner-79': { inPer1M: 1, outPer1M: 1, batchInPer1M: 1 } } }),
    call('no-owner-79', 'openai', astra));
  assert.ok(ownerless.warnings.some(w => w.code === 'MODEL_UNVERIFIED'));
  const unchecked = costCall(reg, { ...call('claude-opus-5-5', 'claude', usage), modelStatus: undefined, returnedModel: undefined });
  assert.equal('model_status' in unchecked, false);
  near(unchecked.estimated_charge_usd, 0.002);
});

test('offline default rows supersede the snapshot and yield to a local override', () => {
  assert.deepEqual(registry().pricing['claude-opus-5-5'], { ...DEFAULT_PRICE_ROWS['claude-opus-5-5'] });
  const local = registry({ pricing: { 'claude-opus-5-5': { inPer1M: 1, outPer1M: 2 } } });
  assert.deepEqual(local.pricing['claude-opus-5-5'], { inPer1M: 1, outPer1M: 2 });
});
