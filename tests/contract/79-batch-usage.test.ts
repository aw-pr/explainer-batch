// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/79-batch-usage.md
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = fs.mkdtempSync(path.resolve('.usage79-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
process.env = {
  HOME: root, CODEX_HOME: root, EXPLAINER_STATE_FILE: path.join(root, 'state.json'),
  EXPLAINER_JOBS_DIR: root, EXPLAINER_INPUT_DIR: root, EXPLAINER_OUTPUT_DIR: path.join(root, 'out'),
  EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '', OPENAI_USE_LANES: '0',
  MODEL_BATCH: 'claude-opus-4-8', MODEL_SYNTHESIS: 'gpt-5.6-terra',
};
require('../../src/env').loadDotEnv = () => {};
globalThis.fetch = async () => { throw Error('offline'); };
require('../../src/html-export').exportHtmlForJsonFiles = async () => ({ failed: 0, failures: [] });
const { OpenAIProvider, ClaudeProvider } = require('../../src/providers');
const state = require('../../src/state');
const { pollAndRetrieve } = require('../../src/batch');
const { summariseLedger } = require('../../src/cost-ledger');
const rates = {
  'gpt-6.3-astra': {
    inPer1M: 8, outPer1M: 40, cachedInPer1M: 0.4, cacheWrite30mPer1M: 10, cacheWrite12hPer1M: 20,
    batchInPer1M: 4, batchOutPer1M: 20, batchCachedInPer1M: 0.2,
    batchCacheWrite30mPer1M: 5, batchCacheWrite12hPer1M: 10,
  },
  'claude-opus-5-5': {
    inPer1M: 4, outPer1M: 20, cachedInPer1M: 0.2, cacheWrite5mPer1M: 5, cacheWrite1hPer1M: 8,
    batchInPer1M: 2, batchOutPer1M: 10, batchCachedInPer1M: 0.1,
    batchCacheWrite5mPer1M: 2.5, batchCacheWrite1hPer1M: 4,
  },
};
let sequence = 0;
async function collect(ai: boolean, variant: string) {
  const provider = ai ? 'openai' : 'claude';
  const model = ai ? 'gpt-6.3-astra' : 'claude-opus-5-5';
  const id = 'batch79-' + ++sequence;
  const returned = variant === 'absent' ? undefined : variant === 'different'
    ? (ai ? 'claude-opus-5-5' : 'gpt-6.3-astra') : model;
  const split = variant !== 'unsplit';
  const usage = variant === 'missing' ? undefined : variant === 'zero' ? {
    input_tokens: 100000, output_tokens: 3000, ...(ai
      ? { input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 } }
      : { cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }),
  } : ai ? {
    input_tokens: variant === 'long' ? 272001 : 272000, output_tokens: 3000,
    input_tokens_details: { cached_tokens: 20000, cache_write_tokens: 12000,
      cache_write_tokens_details: split ? { ttl_30m_tokens: 5000, ttl_12h_tokens: 7000 } : undefined },
  } : {
    input_tokens: 100000, output_tokens: 3000, cache_read_input_tokens: 20000,
    cache_creation_input_tokens: 12000,
    cache_creation: split ? { ephemeral_5m_input_tokens: 5000, ephemeral_1h_input_tokens: 7000 } : undefined,
  };
  delete process.env.EXPLAINER_MODEL_REGISTRY;
  if (variant === 'rate') {
    const price: any = { ...rates[model] };
    delete price.batchCachedInPer1M;
    const file = path.join(root, id + '.json');
    fs.writeFileSync(file, JSON.stringify({ pricing: { [model]: price } }));
    process.env.EXPLAINER_MODEL_REGISTRY = file;
  }
  const text = JSON.stringify({
    hero: { title: 'Engine study ' + id, headline: 'Engines follow instructions', emphasis: null,
      subtitle: 'The paper describes the engine.' },
    top_block: { kind: 'takeaway', label: 'Finding', body: 'The procedure follows the supplied instructions.' },
    sections: ['Method', 'Limits'].map(label => ({
      label, paragraphs: ['The paper describes the procedure.'], list: null, table: null,
    })),
    charts: [], end_takeaway: null, figure_request: null,
    citation: { authors: [{ family: 'Turing', given: 'A.' }], year: 2023,
      title: 'A Model Account of Engines', venue: 'Computing Studies', url: 'https://example.org/study' },
  });
  const url = 'https://example.org/' + id;
  state.mergeBatch({ id, provider, model, synthesis_model: ai ? model : undefined,
    submitted_at: new Date().toISOString(), status: 'processing', editorialProfile: 'first-draft-v1',
    requests: { paper: { type: 'explainer', input: url, source: { kind: 'url', url },
      output: null, result: 'pending', error: null } } });
  const client = (ai ? OpenAIProvider : ClaudeProvider).prototype;
  client.retrieveBatch = async () => ({ status: 'ended', outputFileId: id,
    counts: { processing: 0, succeeded: 1, errored: 0 } });
  if (ai) {
    client.requireBatchAuth = () => {};
    client.requestText = async () => JSON.stringify({ custom_id: 'paper', response: { status_code: 200,
      body: { model: returned, status: 'completed', output_text: text, usage } } });
  } else {
    client.getClient = () => ({ messages: { batches: { results: async () => [
      { custom_id: 'paper', result: { type: 'succeeded', message: { model: returned, usage,
        stop_reason: 'end_turn', content: [{ type: 'text', text }] } } },
    ] } } });
  }
  await pollAndRetrieve(provider, id);
  const req = state.getBatchById(state.readState(), id).requests.paper;
  assert.equal(req.result, 'succeeded', req.error ?? id);
  assert.equal(req.ledger?.length, 1);
  const [e] = req.ledger;
  assert.deepEqual([e.provider, e.route, e.stage, e.model, e.call_id],
    [provider, 'batch-api', 'synthesis', model, id + ':paper:synthesis']);
  return { e, req, model };
}
function near(value: number, expected: number) {
  assert.ok(Number.isFinite(value) && Math.abs(value - expected) < 1e-10, value + ' vs ' + expected);
}
for (const ai of [true, false]) {
  const label = ai ? '79 Responses' : '79 Anthropic';
  test(label + ' disjoint cache usage and price', async () => {
    const { e, req, model } = await collect(ai, 'complete');
    const u = e.usage;
    assert.equal(u.cacheRead, 20000, label + ' cache read lost');
    assert.deepEqual([u.in, u.out, u.cacheWrite5m, u.cacheWrite1h, u.cacheWrite30m ?? 0, u.cacheWrite12h ?? 0, u.source],
      ai ? [240000, 3000, 0, 0, 5000, 7000, 'reported'] : [100000, 3000, 5000, 7000, 0, 0, 'reported']);
    assert.deepEqual([req.usage.input_tokens, req.usage.output_tokens], [ai ? 272000 : 132000, 3000]);
    assert.deepEqual([e.returned_model, e.model_status, e.pricing_status], [model, 'matched', 'priced']);
    for (const [key, price] of Object.entries(rates[model])) assert.equal(e.price_row[key], price, key);
    near(e.estimated_charge_usd, ai ? 1.119 : 0.2725);
    near(e.api_equivalent_usd, ai ? 2.238 : 0.545);
    near(e.saving_usd, ai ? 1.119 : 0.2725);
  });
  test(label + ' explicit zero cache without TTL split', async () => {
    const { e } = await collect(ai, 'zero');
    assert.deepEqual([e.usage.in, e.usage.cacheRead, e.usage.source, e.pricing_status], [100000, 0, 'reported', 'priced']);
    near(e.estimated_charge_usd, ai ? 0.46 : 0.23);
    near(e.api_equivalent_usd, ai ? 0.92 : 0.46);
  });
  for (const variant of ['absent', 'different', 'unsplit', 'rate', 'missing', ...(ai ? ['long'] : [])]) {
    test(label + ' unknown ' + variant, async () => {
      const { e } = await collect(ai, variant);
      const summary = summariseLedger([e]);
      assert.deepEqual([e.estimated_charge_usd, e.saving_usd, summary.estimated_charge_usd,
        summary.unpriced_call_ids], [null, null, null, [e.call_id]]);
      assert.ok(e.warnings.length > 0);
      if (variant === 'long') assert.deepEqual([e.usage.in, e.usage.cacheRead, e.model_status], [240001, 20000, 'matched']);
      if (variant === 'rate') {
        near(e.api_equivalent_usd, ai ? 2.238 : 0.545);
        assert.ok(e.warnings.some((w: any) => w.code === 'UNPRICED_TOKEN_CATEGORY' && w.category === 'cacheRead'));
      } else assert.equal(e.api_equivalent_usd, null);
      if (variant === 'missing') assert.deepEqual([e.usage.in, e.usage.out, e.usage.source], [null, null, 'unavailable']);
      if (variant === 'unsplit') {
        const u = e.usage;
        assert.deepEqual([u.cacheRead, u.cacheWriteUnallocated, u.source], [20000, 12000, 'partial']);
        assert.deepEqual(ai ? [u.cacheWrite30m, u.cacheWrite12h] : [u.cacheWrite5m, u.cacheWrite1h], [null, null]);
      }
      if (variant === 'absent' || variant === 'different') {
        assert.deepEqual([e.returned_model, e.model_status], variant === 'absent'
          ? [null, 'unknown'] : [ai ? 'claude-opus-5-5' : 'gpt-6.3-astra', 'mismatch']);
      }
    });
  }
}
// AUTOMETTA-CONTRACT-END
