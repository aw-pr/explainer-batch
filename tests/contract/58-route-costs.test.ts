import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-58-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/58-route-costs.md
const file = path.join(tmp, 'state.json');
const terra = 'gpt-5.6-terra', luna = 'gpt-5.6-luna';
Object.assign(process.env, {
  HOME: tmp, CODEX_HOME: tmp, EXPLAINER_STATE_FILE: file, EXPLAINER_OUTPUT_DIR: path.join(tmp, 'out'),
  EXPLAINER_JOBS_DIR: path.join(tmp, 'jobs'), EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '',
  EXPLAINER_MODEL_REGISTRY: '', MCP_MODEL_REGISTRY: '', MODEL_REPAIR: luna,
  OPENAI_API_KEY: '', CODEX_API_KEY: '', OPENAI_USE_LANES: '0', FIGURE_RECREATE: '0',
});
globalThis.fetch = async () => { throw new Error('offline only'); };
require('../../src/html-export').exportHtmlForJsonFiles = async () => ({ ok: 1, failed: 0, failures: [] });
const api = require('../../src/providers').OpenAIProvider.prototype;
const createMessage = api.createMessage;
const { mergeBatch, readState } = require('../../src/state');
const { pollAndRetrieve, runSync, printStatus } = require('../../src/batch');

async function capture(action: () => unknown) {
  const log = console.log, lines: string[] = [];
  try {
    console.log = (...args) => lines.push(...args.join(' ').split('\n').map(s => s.trim()));
    await action();
  } finally { console.log = log; }
  return lines;
}

const paid = 'charge=$0.0980 equivalent=$0.1680 saving=$0.0700 known=$0.0980';
const free = 'charge=$0.0000 equivalent=$0.1680 saving=$0.1680 known=$0.0000';
const unknown = 'charge=unknown equivalent=unknown saving=unknown known=';
const cases = [
  ['batch', paid], ['subscription', free],
  ['missing-input', unknown + '$0.0280'], ['missing-repair-output', unknown + '$0.0840'],
  ['unpriced', unknown + '$0.0000'],
  ['unpriced-sub', 'charge=$0.0000 equivalent=unknown saving=unknown known=$0.0000'],
  ['invalid', 'charge=$0.0600 equivalent=$0.1200 saving=$0.0600 known=$0.0600'],
] as const;

async function complete(name: string) {
  const sub = name === 'subscription' || name === 'unpriced-sub';
  const model = name.startsWith('unpriced') ? 'unlisted-58' : terra;
  process.env.MODEL_SYNTHESIS = model;
  const input = 'https://example.org/' + name;
  const item = { customId: name, input, isUrl: true, source: { kind: 'url', url: input }, htmlContent: 'Paper' };
  const doc = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
  doc.hero.title = 'Accounting ' + name;
  doc.charts = [];
  const good = JSON.stringify(doc);
  doc.hero.subtitle = '';
  const broken = JSON.stringify(doc);
  const repairs = model === terra && name !== 'invalid';
  const synthesis = name === 'invalid' ? 'bad json' : repairs ? broken : good;
  const counts = { input_tokens: 10000, output_tokens: 10000 };
  const calls: string[] = [];
  let id = 'batch_' + name;
  api.authMode = () => sub ? 'codex_cli' : 'api_key';
  api.retrieveBatch = async () => ({ status: 'ended', outputFileId: 'stub',
    counts: { processing: 0, succeeded: 1, errored: 0 } });
  api.requestText = async () => JSON.stringify({ custom_id: name, response: { status_code: 200, body: {
    output_text: synthesis, usage: { ...counts, input_tokens:
      name === 'missing-input' ? undefined : name === 'invalid' ? 0 : 10000 },
  } } });
  api.requestJson = async (_method: string, _url: string, body: any) => {
    calls.push(body.model);
    return { output_text: calls.length === 1 ? broken : good,
      usage: name === 'missing-repair-output' && calls.length === 1 ? { input_tokens: 10000 } : counts };
  };
  api.createMessage = sub ? async (used: string) => {
    calls.push(used);
    return { text: calls.length === 1 ? synthesis : calls.length === 2 ? broken : good,
      inputTokens: 10000, outputTokens: 10000 };
  } : createMessage;
  const log = await capture(async () => {
    if (sub) id = await runSync('openai', [item]);
    else {
      mergeBatch({ id, provider: 'openai', model: luna, synthesis_model: model,
        submitted_at: new Date().toISOString(), status: 'processing',
        requests: { [name]: { type: 'explainer', input, source: item.source,
          output: null, result: 'pending', error: null } } });
      await pollAndRetrieve('openai', id);
    }
  });
  const req = readState().batches.find((b: any) => b.id === id).requests[name];
  assert.equal(req.result, name === 'invalid' ? 'errored' : 'succeeded', req.error);
  assert.deepEqual(calls, [...(sub ? [model] : []), ...(repairs ? [luna, luna] : [])]);
  assert.deepEqual([req.usage.input_tokens, req.usage.output_tokens], [
    name === 'invalid' ? 0 : name === 'missing-input' ? 20000 : repairs ? 30000 : 10000,
    name === 'missing-repair-output' ? 20000 : repairs ? 30000 : 10000,
  ]);
  return { id, req, input, log, sub, model, repairs };
}

function checkLines(lines: string[], expected: string[], inputs: string[] = []) {
  const money = lines.filter(s => /\$|charge=|\(effective\)|batch discount|\bsaved\b/i.test(s));
  assert.deepEqual(money.map(s => {
    const input = inputs.find(i => s.includes(i));
    if (!input) return s;
    const index = s.indexOf('Synthesis+repair ');
    assert.ok(index > s.indexOf(input), '58: missing scoped cost on ' + s);
    assert.doesNotMatch(s.slice(0, index), /\$|charge=/);
    return input + ' ' + s.slice(index);
  }), expected);
}

for (const [name, cost] of cases) {
  test('58: ' + name, async () => {
    fs.rmSync(file, { force: true });
    const { id, req, input, log, sub, model, repairs } = await complete(name);
    const status = await capture(() => printStatus('openai'));
    assert.ok(status.some(s => s.includes(input)));
    const entries = req.ledger;
    assert.ok(Array.isArray(entries), '58: persisted request lacks call ledger');
    assert.equal(entries.length, repairs ? 3 : 1);
    assert.equal(new Set(entries.map(e => e.call_id)).size, entries.length);
    for (const [i, e] of entries.entries()) {
      assert.match(e.call_id, /\S/);
      assert.equal(e.attempt_id, id + ':' + name);
      assert.equal(e.provider, 'openai');
      assert.equal(e.stage, i ? 'repair' : 'synthesis');
      assert.equal(e.model, i ? luna : model);
      assert.equal(e.route, sub ? 'subscription-cli' : i ? 'sync-api' : 'batch-api');
      assert.match(e.price_snapshot_digest, /^[a-f0-9]{64}$/);
      assert.ok(Number.isFinite(Date.parse(e.pricing_timestamp)));
      const missingIn = name === 'missing-input' && i === 0;
      const missingOut = name === 'missing-repair-output' && i === 1;
      const partial = missingIn || missingOut;
      const unpriced = model !== terra;
      assert.deepEqual([e.usage.in, e.usage.out, e.usage.source], [
        missingIn ? null : name === 'invalid' ? 0 : 10000, missingOut ? null : 10000,
        partial ? 'partial' : 'reported',
      ]);
      assert.equal(e.pricing_status, unpriced ? 'unpriced' : partial ? 'partial' : 'priced');
      if (unpriced || partial) assert.ok(e.warnings.some((w: any) =>
        w.code === (partial ? 'UNKNOWN_USAGE' : 'UNPRICED_MODEL') && w.call_id === e.call_id));
      const equivalent = unpriced || partial ? null : i ? 0.014 : name === 'invalid' ? 0.12 : 0.14;
      const charge = sub ? 0 : unpriced || partial ? null : i ? 0.014 : name === 'invalid' ? 0.06 : 0.07;
      assert.equal(e.api_equivalent_usd, equivalent);
      assert.equal(e.estimated_charge_usd, charge);
      assert.equal(e.saving_usd, sub ? equivalent : i ? partial ? null : 0 : charge);
    }
    for (const [i, key] of ['batch_cost_usd', 'standard_cost_usd', 'saving_usd'].entries()) {
      if (!(key in req.usage)) continue;
      const value = cost.split(' ')[i].split('=')[1];
      if (value === 'unknown') assert.equal(req.usage[key], null);
      else assert.ok(typeof req.usage[key] === 'number' && Math.abs(req.usage[key] - Number(value.slice(1))) < 1e-10);
    }
    const suffix = ' Synthesis+repair ' + cost;
    checkLines(log, ['Cost:' + suffix]);
    checkLines(status, ['Cost:' + suffix, input + suffix, 'All-time cost:' + suffix], [input]);
  });
}

test('58: a missing count cannot turn the priced subset into a batch total', async () => {
  fs.rmSync(file, { force: true });
  const first = await complete('batch');
  const second = await complete('missing-input');
  fs.rmSync(file, { force: true });
  mergeBatch({ id: 'combined', provider: 'openai', model: terra, status: 'ended',
    submitted_at: '2026-01-01', requests: { batch: first.req, 'missing-input': second.req } });
  const lines = await capture(() => printStatus('openai'));
  const partial = ' Synthesis+repair ' + unknown;
  checkLines(lines, ['Cost:' + partial + '$0.1260', first.input + ' Synthesis+repair ' + paid,
    second.input + partial + '$0.0280', 'All-time cost:' + partial + '$0.1260'], [first.input, second.input]);
});

test('58: mixed history keeps legacy tokens and excludes lane and other provider costs', async () => {
  fs.rmSync(file, { force: true });
  const { input } = await complete('batch');
  const old = { type: 'explainer', input: 'legacy.pdf', output: null, result: 'succeeded', error: null,
    usage: { input_tokens: 77, output_tokens: 88, batch_cost_usd: 99, standard_cost_usd: 100, saving_usd: 1 } };
  const history = { id: 'history', provider: 'openai', status: 'ended', model: terra,
    submitted_at: '2025-01-01', requests: { old, lane: { ...old, type: 'lane' } } };
  mergeBatch(history);
  mergeBatch({ ...history, id: 'other', provider: 'claude' });
  const before = fs.readFileSync(file, 'utf8');
  const lines = await capture(() => printStatus('openai'));
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.ok(lines.some(s => s.includes('legacy.pdf') && s.includes('77+88 tok')));
  assert.ok(!lines.some(s => s.includes('provider: claude')));
  const legacy = ' Synthesis+repair ' + unknown + '$0.0000';
  const priced = ' Synthesis+repair ' + paid;
  checkLines(lines, ['Cost:' + legacy, 'legacy.pdf' + legacy, 'Cost:' + priced, input + priced,
    'All-time cost: Synthesis+repair ' + unknown + '$0.0980'], ['legacy.pdf', input]);
});
// AUTOMETTA-CONTRACT-END
