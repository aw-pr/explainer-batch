import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { auxiliaryCostLines } from '../../src/auxiliary-costs';
import { costCall, type LedgerEntry } from '../../src/cost-ledger';
import { loadModelRegistry } from '../../src/model-registry';
import type { BatchState, RequestState } from '../../src/state';

const providers = require('../../src/providers');
const vision = require('../../src/vision');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-aux-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const registry = loadModelRegistry({ env: {} });
const luna = 'gpt-5.6-luna';

function entry(callId: string, stage: 'vision' | 'lane', route: 'batch-api' | 'sync-api' | 'subscription-cli',
  usageIn: number | null, usageOut: number | null): LedgerEntry {
  const known = [usageIn, usageOut].filter(v => v !== null).length;
  return costCall(registry, {
    callId, attemptId: 'b:r', stage, provider: 'openai', route, model: luna,
    usage: { in: usageIn, out: usageOut, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0,
      source: known === 2 ? 'reported' : known === 1 ? 'partial' : 'unavailable' },
    at: new Date('2026-12-15T00:00:00Z'),
  });
}

function row(type: 'explainer' | 'lane', extra: Partial<RequestState>): RequestState {
  return { type, input: 'p.pdf', output: null, result: 'succeeded', error: null, ...extra };
}

function batch(id: string, provider: 'openai' | 'claude', requests: Record<string, RequestState>): BatchState {
  return { id, provider, model: luna, submitted_at: '2026-12-15', status: 'ended', requests };
}

test('auxiliary lines count each stored receipt once and keep unknown counts out of known sums', () => {
  const seen = entry('v1', 'vision', 'sync-api', 10000, 10000);
  const partial = entry('l1', 'lane', 'batch-api', null, 10000);
  const batches = [
    batch('a', 'openai', {
      x: row('explainer', { vision_ledger: [seen, JSON.parse(JSON.stringify(seen))] }),
      'x::lane::methods': row('lane', { ledger: [partial] }),
    }),
    batch('b', 'openai', {
      legacy: row('explainer', { usage: { input_tokens: 5, output_tokens: 5 } }),
      'legacy::lane::methods': row('lane', { usage: { input_tokens: 7, output_tokens: 7, standard_cost_usd: 1 } }),
    }),
  ];
  assert.deepEqual(auxiliaryCostLines(batches, 'openai'), [
    'Vision calls=1 known_in=10000 known_out=10000 charge=$0.0140 equivalent=$0.0140 saving=$0.0000 known=$0.0140',
    'Lanes calls=1 known_in=0 known_out=10000 charge=unknown equivalent=unknown saving=unknown known=$0.0000',
  ]);
  assert.deepEqual(auxiliaryCostLines(batches, 'claude'), []);
  assert.equal(auxiliaryCostLines(batches).length, 2);
});

test('auxiliary lines omit an empty scope and never place lane receipts under vision', () => {
  const lane = entry('l1', 'lane', 'subscription-cli', 0, 0);
  const lines = auxiliaryCostLines([batch('a', 'openai', { 'x::lane::results': row('lane', { ledger: [lane] }) })]);
  assert.deepEqual(lines, ['Lanes calls=1 known_in=0 known_out=0 charge=$0.0000 equivalent=$0.0000 saving=$0.0000 known=$0.0000']);
});

test('a returned vision call is observed before its text is parsed; calls outside a scope are not', async () => {
  const image = path.join(tmp, 'page.png');
  fs.writeFileSync(image, Buffer.alloc(64));
  const priorRoute = process.env.FIGURE_VLM_ROUTE;
  const priorMode = providers.parseOpenAIAuthMode;
  const priorCodex = providers.OpenAIProvider.prototype.createVisionViaCodex;
  process.env.FIGURE_VLM_ROUTE = 'subscription';
  providers.parseOpenAIAuthMode = () => 'codex_cli';
  providers.OpenAIProvider.prototype.createVisionViaCodex = async () =>
    ({ text: 'not json', inputTokens: 3, outputTokens: null });
  try {
    const opts = { provider: 'openai', model: luna, maxTokens: 10, system: 's', prompt: 'p', imagePaths: [image] };
    const seen: unknown[] = [];
    const text = await vision.observeVisionCalls((call: unknown) => { seen.push(call); }, async () => {
      const result = await vision.runVision(opts);
      return result.text;
    });
    assert.equal(text, 'not json');
    assert.deepEqual(seen, [{ provider: 'openai', route: 'subscription', model: luna,
      response: { text: 'not json', inputTokens: 3, outputTokens: null } }]);
    await vision.runVision(opts);
    assert.equal(seen.length, 1);
  } finally {
    if (priorRoute === undefined) delete process.env.FIGURE_VLM_ROUTE;
    else process.env.FIGURE_VLM_ROUTE = priorRoute;
    providers.parseOpenAIAuthMode = priorMode;
    providers.OpenAIProvider.prototype.createVisionViaCodex = priorCodex;
  }
});

test('an incomplete batch body keeps its reported counts; a row-level error carries none', async () => {
  const api = providers.OpenAIProvider.prototype;
  const prior = { retrieve: api.retrieveBatch, text: api.requestText };
  api.retrieveBatch = async () => ({ status: 'ended', outputFileId: 'out', counts: { processing: 0, succeeded: 0, errored: 2 } });
  api.requestText = async () => [
    { custom_id: 'cut', response: { status_code: 200, body: { status: 'incomplete', output_text: 'x',
      usage: { input_tokens: 4, output_tokens: 6 } } } },
    { custom_id: 'gone', error: { message: 'expired' } },
  ].map(r => JSON.stringify(r)).join('\n');
  try {
    const rows: any[] = [];
    for await (const r of new providers.OpenAIProvider().iterateBatchResults('b')) rows.push(r);
    assert.deepEqual(rows.map(r => [r.customId, r.type, r.inputTokens, r.outputTokens]),
      [['cut', 'errored', 4, 6], ['gone', 'errored', undefined, undefined]]);
  } finally {
    api.retrieveBatch = prior.retrieve;
    api.requestText = prior.text;
  }
});
