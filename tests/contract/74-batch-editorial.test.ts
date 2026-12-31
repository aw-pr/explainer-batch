// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/74-batch-editorial.md
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = fs.mkdtempSync(path.resolve('.draft74-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const out = path.join(root, 'out');
process.env = {
  HOME: root, CODEX_HOME: root, EXPLAINER_STATE_FILE: path.join(root, 'state.json'),
  EXPLAINER_JOBS_DIR: root, EXPLAINER_INPUT_DIR: root, EXPLAINER_OUTPUT_DIR: out,
  EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '', OPENAI_USE_LANES: '0',
  MAX_TOKENS: '14001', SYNTHESIS_MAX_TOKENS: '14002',
  MODEL_BATCH: 'claude-opus-4-8', MODEL_SYNTHESIS: 'gpt-5.6-terra',
};
require('../../src/env').loadDotEnv = () => {};
globalThis.fetch = async () => { throw Error('offline'); };
require('../../src/html-export').exportHtmlForJsonFiles = async () => ({ failed: 0, failures: [] });
const child = require('node:child_process');
const spawn = child.spawnSync;
child.spawnSync = (cmd: string, ...args: any[]) =>
  cmd === 'pdftotext' ? { status: 0, stdout: '' } : spawn(cmd, ...args);
after(() => { child.spawnSync = spawn; });

const profile = 'first-draft-v1';
const cosmetic = 'The system uses color — a robust choice.';
const cases = ['cosmetic', 'numeric', 'broken', 'hit', 'miss'];
let current = '', sequence = 0, traffic = 0;
let repairs: string[], embedded: string[], fallback: string[], rows: any[];
function item(customId: string) {
  const input = customId + '.pdf', filePath = path.join(root, input);
  fs.writeFileSync(filePath, '%PDF-' + customId);
  return { customId, input, filePath, base64Data: fs.readFileSync(filePath).toString('base64'),
    isUrl: false, focusHint: 'focus-' + customId, source: { kind: 'local_pdf', filename: input, filePath } };
}
function draft(id: string) {
  return JSON.stringify({
    hero: { title: 'Engine study ' + id, headline: id === 'numeric' ? 'Agents take 98765 ms' : 'Engines follow instructions',
      emphasis: null, subtitle: 'The paper describes the engine.' },
    top_block: { kind: 'takeaway', label: 'Finding', body: 'The procedure follows the supplied instructions.' },
    sections: id === 'broken' ? [] : ['Method', 'Limits'].map(label => ({
      label, paragraphs: [id === 'cosmetic' ? cosmetic : 'The paper describes the procedure.'], list: null, table: null,
    })),
    charts: [], end_takeaway: null,
    figure_request: ['hit', 'miss'].includes(id) ? { label: 'Figure 2', why: 'It shows the procedure.' } : null,
    citation: { authors: [{ family: 'Turing', given: 'A.' }], year: 2023,
      title: 'A Model Account of Engines', venue: 'Computing Studies', url: 'https://example.org/study' },
  });
}
require('../../src/figure-locator/pdf-embedded').locateEmbeddedFigure = () => {
  embedded.push(current);
  return current === 'hit' ? { label: { noun: 'Figure', number: '2' }, captionText: 'The procedure.',
    bytes: Buffer.from('89504e470d0a1a0a', 'hex'), page: 2, provenance: 'pdf-embedded' } : null;
};
require('../../src/figure-vlm').extractFigureViaVlm = async () => { fallback.push(current); return null; };
const providers = require('../../src/providers');
const claude = providers.ClaudeProvider.prototype;
claude.getClient = () => ({ messages: { batches: { create: async ({ requests }: any) => {
  traffic++;
  rows = requests;
  return { id: 'batch-' + ++sequence, processing_status: 'in_progress' };
} } } });
providers.OpenAIProvider = class {
  authMode() { return 'api_key'; }
  requireBatchAuth() {}
  async fileExists() { return true; }
  async uploadFile() { return 'file-' + ++traffic; }
  async uploadJsonl(data: string) {
    traffic++;
    rows = data.trim().split('\n').map(line => JSON.parse(line));
    return 'jsonl';
  }
  async createBatch() { return { id: 'batch-' + ++sequence, status: 'processing' }; }
};
for (const client of [claude, providers.OpenAIProvider.prototype]) {
  client.retrieveBatch = async () => ({ status: 'ended', counts: { processing: 0, succeeded: cases.length, errored: 0 } });
  client.iterateBatchResults = async function* () {
    for (current of cases) yield { customId: current, type: 'succeeded', text: draft(current), inputTokens: 10, outputTokens: 20 };
  };
  client.createMessage = async () => {
    repairs.push(current);
    return { text: draft(current), inputTokens: 10, outputTokens: 20 };
  };
}
const { submitBatch, pollAndRetrieve } = require('../../src/batch');
const state = require('../../src/state');
const saved = (id: string) => state.getBatchById(state.readState(), id);
const article = (req: any) => JSON.parse(fs.readFileSync(path.join(out, req.output), 'utf8'));

for (const provider of ['openai', 'claude']) {
  const ai = provider === 'openai';
  for (const enabled of [true, false]) {
    const label = '74 ' + provider + (enabled ? ' first draft' : ' default');
    const model = ai ? enabled ? 'gpt-6.3-astra' : 'gpt-5.6-terra' : enabled ? 'claude-opus-5-5' : 'claude-opus-4-8';
    function select(on: boolean) {
      if (on) process.env.BATCH_EDITORIAL_PROFILE = profile;
      else delete process.env.BATCH_EDITORIAL_PROFILE;
    }
    test(label + ' outgoing payload and pin', async () => {
      select(enabled);
      rows = [];
      const id = await submitBatch(provider, cases.map(item));
      assert.deepEqual(rows.map(r => r.custom_id), cases);
      for (const row of rows) {
        const body = ai ? row.body : row.params;
        assert.equal(body.model, model, label + ' model');
        assert.equal(ai ? body.max_output_tokens : body.max_tokens, ai ? 14002 : 14001);
        const prompt = ai ? body.instructions : body.system[0].text;
        assert.match(prompt, enabled ? /## Editorial brief/ : /## Headline rules/);
        if (enabled) {
          assert.doesNotMatch(prompt, /## Headline rules/);
          assert.match(prompt, /vary the structure, rhythm and order/);
        }
        assert.ok(JSON.stringify(ai ? body.input : body.messages).includes('focus-' + row.custom_id));
        if (ai) {
          assert.equal(row.url, '/v1/responses');
          assert.equal(body.text.format.type, 'json_schema');
          assert.deepEqual(body.reasoning, enabled ? { effort: 'high' } : undefined);
        } else {
          assert.ok(body.tools[0].input_schema.properties.hero);
          assert.deepEqual(body.thinking, enabled ? { type: 'adaptive' } : undefined);
          assert.equal(body.output_config?.effort, enabled ? 'high' : undefined);
          if (enabled) assert.equal(body.tool_choice.type, 'auto');
        }
      }
      assert.equal(saved(id).editorialProfile, enabled ? profile : undefined);
      assert.equal(saved(id).model, model);
      if (ai) assert.equal(saved(id).synthesis_model, model);
    });
    test(label + ' poll under opposite setting', async () => {
      select(enabled);
      const id = await submitBatch(provider, cases.map(item));
      select(!enabled);
      fs.rmSync(out, { recursive: true, force: true });
      repairs = []; embedded = []; fallback = [];
      await pollAndRetrieve(provider, id);
      const batch = saved(id), r = batch.requests;
      assert.equal(batch.status, 'ended');
      assert.equal(r.cosmetic.editorial, enabled ? 'succeeded' : 'needs_review', label + ' cosmetics');
      assert.equal(article(r.cosmetic).sections[0].paragraphs[0], cosmetic);
      assert.equal(r.numeric.editorial, 'needs_review');
      assert.match(article(r.numeric).metadata.quality.issues.join('\n'), /number-not-in-body/);
      assert.equal(r.broken.result, 'errored');
      assert.match(r.broken.error, /INVALID_ARTICLE/);
      assert.equal(r.broken.output, null);
      assert.deepEqual([...new Set(repairs)].sort(), enabled ? [] : ['broken', 'cosmetic', 'numeric']);
      for (const key of cases) {
        const ledger = r[key].ledger;
        assert.deepEqual([ledger[0].stage, ledger[0].route, ledger[0].model], ['synthesis', 'batch-api', model]);
        if (enabled) assert.equal(ledger.length, 1);
      }
      assert.deepEqual(embedded, ['hit', 'miss']);
      assert.deepEqual(fallback, enabled ? [] : ['miss']);
      assert.equal(article(r.hit).lead_figure.provenance, 'pdf-embedded');
      assert.ok(!article(r.miss).lead_figure);
      assert.equal(batch.editorialProfile, enabled ? profile : undefined);
    });
  }
  test('74 ' + provider + ' refuses unknown profile before transport', async () => {
    process.env.BATCH_EDITORIAL_PROFILE = 'typo';
    const before = traffic;
    await assert.rejects(submitBatch(provider, [item('unknown')]), /BATCH_EDITORIAL_PROFILE/);
    assert.equal(traffic, before);
  });
}
// AUTOMETTA-CONTRACT-END
