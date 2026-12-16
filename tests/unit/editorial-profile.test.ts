import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as embedded from '../../src/figure-locator/pdf-embedded';
import * as locator from '../../src/figure-locator';
import * as vlm from '../../src/figure-vlm';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'editorial-profile-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
Object.assign(process.env, {
  EXPLAINER_STATE_FILE: path.join(root, 'state.json'), EXPLAINER_JOBS_DIR: root,
  EXPLAINER_INPUT_DIR: root, EXPLAINER_OUTPUT_DIR: path.join(root, 'out'), EXPLAINER_OBSIDIAN_DIR: '',
  WEBSITE_REPO: '',
});
(require('../../src/env') as { loadDotEnv: unknown }).loadDotEnv = () => {};

const { selectedEditorialProfile, savedEditorialProfile } =
  require('../../src/editorial-profile') as typeof import('../../src/editorial-profile');
const providers = require('../../src/providers') as typeof import('../../src/providers');
const { submitBatch } = require('../../src/batch') as typeof import('../../src/batch');
const state = require('../../src/state') as typeof import('../../src/state');
const output = require('../../src/output') as typeof import('../../src/output');

function withProfile<T>(value: string | undefined, run: () => T): T {
  const before = process.env.BATCH_EDITORIAL_PROFILE;
  if (value === undefined) delete process.env.BATCH_EDITORIAL_PROFILE;
  else process.env.BATCH_EDITORIAL_PROFILE = value;
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env.BATCH_EDITORIAL_PROFILE;
    else process.env.BATCH_EDITORIAL_PROFILE = before;
  }
}

test('unset and empty select no profile; only the exact preset name selects one', () => {
  assert.equal(withProfile(undefined, selectedEditorialProfile), undefined);
  assert.equal(withProfile('', selectedEditorialProfile), undefined);
  assert.equal(withProfile('first-draft-v1', selectedEditorialProfile)?.name, 'first-draft-v1');
  for (const typo of ['First-Draft-V1', ' first-draft-v1', 'first-draft-v2', 'toString']) {
    assert.throws(() => withProfile(typo, selectedEditorialProfile), /BATCH_EDITORIAL_PROFILE/);
  }
});

test('the preset is immutable and a saved name resolves without the environment', () => {
  const profile = withProfile('first-draft-v1', selectedEditorialProfile)!;
  assert.throws(() => { (profile.models as Record<string, string>).openai = 'other'; }, TypeError);
  assert.throws(() => { (profile as { effort: string }).effort = 'low'; }, TypeError);
  const saved = withProfile('typo', () => savedEditorialProfile({ id: 'b', editorialProfile: 'first-draft-v1' }));
  assert.equal(saved, profile);
  assert.equal(savedEditorialProfile({ id: 'b' }), undefined);
  assert.throws(() => savedEditorialProfile({ id: 'b', editorialProfile: 'first-draft-v0' }), /unknown editorial profile/);
});

test('Claude batch thinking forces auto tool choice even for a model that accepts a forced tool', async t => {
  const sent: any[] = [];
  const client = { messages: { batches: { create: async ({ requests }: any) => {
    sent.push(...requests);
    return { id: 'b', processing_status: 'in_progress' };
  } } } };
  t.mock.method(providers.ClaudeProvider.prototype as any, 'getClient', () => client);
  const claude = new providers.ClaudeProvider();
  const base = { model: 'claude-opus-4-8', maxTokens: 100, system: 'S', content: 'C', jsonSchema: { type: 'object' } };
  await claude.createBatch([{ customId: 'plain', ...base }, { customId: 'thinking', ...base, effort: 'high' }]);
  const [plain, thinking] = sent.map(row => row.params);
  assert.deepEqual(plain.tool_choice, { type: 'tool', name: 'emit_explainer' });
  assert.ok(!('thinking' in plain) && !('output_config' in plain));
  assert.deepEqual(thinking.tool_choice, { type: 'auto' });
  assert.deepEqual(thinking.thinking, { type: 'adaptive' });
  assert.deepEqual(thinking.output_config, { effort: 'high' });
});

function pdfItem(customId: string) {
  const input = `${customId}.pdf`;
  const filePath = path.join(root, input);
  fs.writeFileSync(filePath, `%PDF-${customId}`);
  return { customId, input, filePath, isUrl: false, source: { kind: 'local_pdf' as const, filename: input, filePath } };
}

function stubOpenAI(t: any, auth: 'api_key' | 'codex_cli'): any[] {
  const rows: any[] = [];
  const proto = providers.OpenAIProvider.prototype as any;
  t.mock.method(proto, 'authMode', () => auth);
  t.mock.method(proto, 'fileExists', async () => false);
  t.mock.method(proto, 'uploadFile', async () => 'file-1');
  t.mock.method(proto, 'uploadJsonl', async (data: string) => {
    rows.push(...data.trim().split('\n').map(line => JSON.parse(line)));
    return 'jsonl';
  });
  t.mock.method(proto, 'createBatch', async () => ({ id: `batch-${Date.now()}-${Math.random()}`, status: 'validating' }));
  return rows;
}

async function submitUnder(profile: string, lanes: string, run: () => Promise<string>): Promise<string> {
  const before = process.env.OPENAI_USE_LANES;
  process.env.OPENAI_USE_LANES = lanes;
  try {
    return await withProfile(profile, run);
  } finally {
    if (before === undefined) delete process.env.OPENAI_USE_LANES;
    else process.env.OPENAI_USE_LANES = before;
  }
}

test('OpenAI lane batches ignore the variable, even an unknown value', async t => {
  const rows = stubOpenAI(t, 'api_key');
  const id = await submitUnder('typo', '1', () => submitBatch('openai', [pdfItem('lanes')]));
  const batch = state.getBatchById(state.readState(), id)!;
  assert.equal(batch.editorialProfile, undefined);
  assert.ok(rows.length > 1 && rows.every(row => row.body.reasoning === undefined));
  assert.ok(rows.every(row => !/## Editorial brief/.test(row.body.instructions)));
});

test('local Codex batches ignore the variable, even an unknown value', async t => {
  const rows = stubOpenAI(t, 'codex_cli');
  const id = await submitUnder('typo', '0', () => submitBatch('openai', [pdfItem('codex')]));
  const batch = state.getBatchById(state.readState(), id)!;
  assert.match(id, /^codexbatch_/);
  assert.equal(batch.editorialProfile, undefined);
  assert.equal(rows.length, 0);
});

test('an empty value submits an OpenAI single-stage batch with the default controls', async t => {
  const rows = stubOpenAI(t, 'api_key');
  const id = await submitUnder('', '0', () => submitBatch('openai', [pdfItem('empty')]));
  const batch = state.getBatchById(state.readState(), id)!;
  assert.equal(batch.editorialProfile, undefined);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].body.reasoning, undefined);
  assert.match(rows[0].body.instructions, /## Headline rules/);
});

const wire = { figure_request: { label: 'Figure 2', why: 'x' }, hero: { headline: 'h', subtitle: 's' }, sections: [], charts: [] } as any;

test('embedded-only capture drops a miss without the vector region or a vision call', async t => {
  t.mock.method(embedded, 'locateEmbeddedFigure', () => null);
  const vector = t.mock.method(locator, 'locateVectorFigure', () => ({ ok: false, reason: 'unused' }));
  const vision = t.mock.method(vlm, 'extractFigureViaVlm', async () => null);
  t.mock.method(require('node:child_process'), 'spawnSync', () => ({ status: 1, stdout: '' }));
  const pdf = pdfItem('figure').filePath;
  const miss = output.captureLocalFigure(wire, pdf, undefined, true);
  assert.ok('miss' in miss && /no single embedded image/.test(miss.miss));
  const located = await output.locateLeadFigure(wire, 'figure', { source: { kind: 'local_pdf', filePath: pdf }, embeddedOnly: true });
  assert.equal(located, null);
  const url = await output.locateLeadFigure(wire, 'url', {
    source: { kind: 'url', url: 'https://example.org/paper' }, embeddedOnly: true,
    figureCandidates: [{ imgSrc: 'https://example.org/f.png' }],
  });
  assert.equal(url, null);
  assert.equal(vector.mock.callCount(), 0);
  assert.equal(vision.mock.callCount(), 0);
});
