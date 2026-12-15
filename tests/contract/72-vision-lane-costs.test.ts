import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/72-vision-lane-costs.md
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eb72-'));
const file = path.join(tmp, 'state.json'), pdf = path.join(tmp, 'paper.pdf');
fs.writeFileSync(pdf, '%PDF-1.4\n%%EOF');
const terra = 'gpt-5.6-terra', luna = 'gpt-5.6-luna';
Object.assign(process.env, {
  HOME: tmp, CODEX_HOME: tmp, EXPLAINER_STATE_FILE: file, EXPLAINER_INPUT_DIR: tmp,
  EXPLAINER_OUTPUT_DIR: path.join(tmp, 'out'), EXPLAINER_JOBS_DIR: path.join(tmp, 'jobs'),
  EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '', EXPLAINER_MODEL_REGISTRY: '', MCP_MODEL_REGISTRY: '',
  OPENAI_API_KEY: '', CODEX_API_KEY: '', OPENAI_USE_LANES: '1', MODEL_LANE: luna, MODEL_SYNTHESIS: terra,
  FIGURE_RECREATE: '0', FIGURE_VLM_PROVIDER: 'openai', FIGURE_VLM_ROUTE: 'auto',
  FIGURE_VLM_MODEL: terra, FIGURE_VLM_VERIFY_MODEL: luna, FIGURE_VLM_VERIFY: '1', FIGURE_VLM_ATTEMPTS: '2',
});
globalThis.fetch = async () => { throw Error('offline'); };
require('../../src/env').loadDotEnv = () => {};
require('../../src/html-export').exportHtmlForJsonFiles = async () => ({ ok: 1, failed: 0, failures: [] });
const cp = require('node:child_process'), original = cp.spawnSync;
after(() => { cp.spawnSync = original; fs.rmSync(tmp, { recursive: true, force: true }); });
cp.spawnSync = (cmd: string, args: string[]) => {
  if (cmd === 'pdftoppm') fs.writeFileSync(args.at(-1) + '-1.png', Buffer.alloc(512));
  return { status: cmd === 'sips' ? 1 : 0, stdout: cmd === 'pdfinfo' ? 'Pages: 1\nPage size: 600 x 800 pts' : '' };
};
const providers = require('../../src/providers'), api = providers.OpenAIProvider.prototype;
let mode = 'api_key';
providers.parseOpenAIAuthMode = api.authMode = () => mode;
api.retrieveBatch = async () => ({ status: 'ended', outputFileId: 'stub',
  counts: { processing: 0, succeeded: 1, errored: 0 } });
const { mergeBatch, readState } = require('../../src/state');
const batch = require('../../src/batch');
const key = 'explainer-url-paper', input = 'https://example.org/paper';
const source = { kind: 'url', url: input, cachedPdfPath: pdf };
const lanes = ['methods', 'results', 'limitations', 'implications'].map(l => key + '::lane::' + l);
const doc = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
doc.charts = [];
doc.figure_request = { label: 'Figure 2', why: 'Shows the method.' };
const pending = { type: 'explainer', input, source, result: 'pending', output: null, error: null };

async function collect(id: string, rows: any[], requests: any) {
  fs.rmSync(file, { force: true });
  mode = 'api_key';
  mergeBatch({ id, requests, provider: 'openai', model: terra, synthesis_model: terra, lane_model: luna,
    submitted_at: '2026-12-15', status: 'processing' });
  api.requestText = async () => rows.map(([custom_id, body]) =>
    JSON.stringify({ custom_id, response: { status_code: 200, body } })).join('\n');
  await batch.pollAndRetrieve('openai', id);
  return readState().batches[0].requests;
}

function report(expected: string[]) {
  const log = console.log, before = fs.readFileSync(file, 'utf8');
  const lines: string[] = [];
  try {
    console.log = (...args) => lines.push(...args.join(' ').trim().split('\n'));
    batch.printAuxiliaryCosts('claude');
    assert.deepEqual(lines, []);
    batch.printAuxiliaryCosts('openai');
    assert.deepEqual(lines, expected);
  } finally { console.log = log; }
  assert.equal(fs.readFileSync(file, 'utf8'), before);
}

function receipts(entries: any[], attempt: string, stage: string, route: string, models: string[]) {
  assert.equal(entries?.length, models.length, stage + ' receipt count');
  assert.equal(new Set(entries.map(e => e.call_id)).size, models.length);
  for (const [i, e] of entries.entries()) {
    assert.match(e.call_id, /\S/);
    assert.match(e.price_snapshot_digest, /^[a-f0-9]{64}$/);
    assert.deepEqual([e.attempt_id, e.stage, e.route, e.provider, e.model],
      [attempt, stage, route, 'openai', models[i]]);
  }
}

for (const native of [false, true]) test('72: batch PDF ' + (native ? 'embedded' : 'vision'), async () => {
  let probes = 0;
  require('../../src/figure-locator/pdf-embedded').locateEmbeddedFigure = () => {
    probes++;
    return native ? { label: { noun: 'Figure', number: '2' }, page: 1, captionText: 'Method',
      bytes: Buffer.alloc(512), provenance: 'pdf-embedded' } : null;
  };
  const calls: string[] = [];
  const answers = ['invalid', '{"page":1,"bbox":[0.1,0.1,0.8,0.8],"source_figure":"Figure 2"}',
    '{"found":false}', '{"ok":false}', '{"ok":true}'];
  api.requestJson = async (_method: string, _url: string, body: any) => {
    calls.push(body.model);
    return { output_text: answers.shift(), usage: { input_tokens: 10000, output_tokens: 10000 } };
  };
  const req = (await collect('batch_pdf', [[key, { output_text: JSON.stringify(doc),
    usage: { input_tokens: 10000, output_tokens: 10000 } }]], { [key]: pending }))[key];
  assert.equal(req.result, 'succeeded', req.error);
  assert.equal(probes, 1);
  assert.deepEqual(calls, native ? [] : [terra, terra, terra, luna, luna]);
  assert.deepEqual(req.ledger.map((e: any) => e.stage), ['synthesis']);
  assert.deepEqual([req.usage.input_tokens, req.usage.output_tokens], [10000, 10000]);
  if (native) {
    assert.deepEqual(req.vision_ledger ?? [], []);
    return report([]);
  }
  receipts(req.vision_ledger, 'batch_pdf:' + key, 'vision', 'sync-api', calls);
  assert.deepEqual(req.vision_ledger.map((e: any) => e.estimated_charge_usd), [0.14, 0.14, 0.14, 0.014, 0.014]);
  const saved = readState().batches[0];
  saved.requests[key].vision_ledger.push(req.vision_ledger[0]);
  mergeBatch(saved);
  report(['Vision calls=5 known_in=50000 known_out=50000 charge=$0.4480 equivalent=$0.4480 saving=$0.0000 known=$0.4480']);
});

test('72: subscription lanes and dropped vision', async () => {
  fs.rmSync(file, { force: true });
  mode = 'codex_cli';
  require('../../src/figure-locator/pdf-embedded').locateEmbeddedFigure = () => null;
  const calls: string[] = [];
  api.createMessage = async (model: string) => {
    calls.push(model);
    return { text: model === luna ? 'notes' : JSON.stringify(doc), inputTokens: 10000, outputTokens: 10000 };
  };
  api.createVisionViaCodex = async (model: string) => {
    calls.push('vision ' + model);
    return { text: '{"found":false}', inputTokens: 0, outputTokens: null };
  };
  const id = await batch.runSync('openai', [{ customId: key, input, source, isUrl: true, htmlContent: 'Paper' }]);
  const rows = readState().batches[0].requests;
  assert.equal(rows[key].result, 'succeeded', rows[key].error);
  assert.deepEqual(calls, [luna, luna, luna, luna, terra, 'vision ' + terra]);
  for (const lane of lanes) receipts(rows[lane].ledger, id + ':' + lane, 'lane', 'subscription-cli', [luna]);
  const vision = rows[key].vision_ledger;
  receipts(vision, id + ':' + key, 'vision', 'subscription-cli', [terra]);
  assert.deepEqual([vision[0].usage.in, vision[0].usage.out, vision[0].usage.source], [0, null, 'partial']);
  assert.equal(new Set(Object.values(rows).flatMap((r: any) =>
    [...r.ledger, ...(r.vision_ledger ?? [])].map(e => e.call_id))).size, 6);
  report(['Vision calls=1 known_in=0 known_out=0 charge=$0.0000 equivalent=unknown saving=unknown known=$0.0000',
    'Lanes calls=4 known_in=40000 known_out=40000 charge=$0.0000 equivalent=$0.0560 saving=$0.0560 known=$0.0000']);
});

test('72: failed batch lane retains returned usage', async () => {
  const rows = await collect('batch_lanes', lanes.map((lane, i) => [lane, {
    output_text: 'notes', status: i === 3 ? 'incomplete' : 'completed',
    usage: { input_tokens: i === 1 ? undefined : 10000, output_tokens: 10000 },
  }]), { [key]: pending, ...Object.fromEntries(lanes.map(l => [l, { ...pending, type: 'lane', lane: l.split('::')[2] }])) });
  assert.equal(rows[key].result, 'errored');
  assert.deepEqual(lanes.map(l => rows[l].result), ['succeeded', 'succeeded', 'succeeded', 'errored']);
  await batch.pollAndRetrieve('openai', 'batch_lanes');
  const replay = readState().batches[0].requests;
  assert.equal(replay[lanes[3]].result, 'errored');
  for (const lane of lanes) receipts(rows[lane].ledger, 'batch_lanes:' + lane, 'lane', 'batch-api', [luna]);
  assert.deepEqual(lanes.map(l => rows[l].usage.input_tokens), [10000, 0, 10000, 10000]);
  const partial = rows[lanes[1]].ledger[0];
  assert.deepEqual([partial.usage.in, partial.usage.out, partial.usage.source], [null, 10000, 'partial']);
  assert.deepEqual(lanes.map(l => rows[l].ledger[0].estimated_charge_usd), [0.007, null, 0.007, 0.007]);
  assert.ok(partial.warnings.some((w: any) => w.code === 'UNKNOWN_USAGE'));
  for (const lane of lanes) assert.deepEqual(replay[lane].ledger.map((e: any) => e.call_id), [rows[lane].ledger[0].call_id]);
  report(['Lanes calls=4 known_in=30000 known_out=40000 charge=unknown equivalent=unknown saving=unknown known=$0.0210']);
});
// AUTOMETTA-CONTRACT-END
