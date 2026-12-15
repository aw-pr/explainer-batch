// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/55-advisory-style.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finalizeResult, type FinalizeContext } from '../../src/finalize';
import { ExplainerV2 } from '../../contract/explainer-v2';

function fixture() {
  return JSON.parse(readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
}
function receipt(wire: unknown, repair = false) {
  return {
    provider: 'openai', route: repair ? 'sync-api' : 'batch-api', stage: repair ? 'repair' : 'synthesis',
    model: 'gpt-5.6-terra', customId: 'cid-55', attemptId: repair ? 'repair-55' : 'attempt-55',
    finishReason: 'stop', text: JSON.stringify(wire),
    usage: { in: 1000, out: 500, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' },
  } as const;
}
function harness() {
  const cache = new Map<string, string>();
  const saves: string[] = [];
  const ctx: FinalizeContext = {
    stamp: { expectedDate: '2026-12-15' },
    checkpoints: {
      get: key => cache.has(key) ? JSON.parse(cache.get(key)!) : undefined,
      put: (key, value) => { cache.set(key, JSON.stringify(value)); },
    },
    persist: async (article, { kind }) => {
      assert.deepEqual(ExplainerV2.parse(article), article);
      saves.push(kind);
      return { jsonPath: 'offline.json', destinations: { output: 'written', staging: 'skipped', mirror: 'skipped' } };
    },
  };
  return { saves, run: (wire: unknown, options: Partial<FinalizeContext> = {}) =>
    finalizeResult('offline-55', receipt(wire), { ...ctx, ...options }) };
}
const advisory = { stylePolicy: 'advisory' } as const;
const wording = 'The system uses color — a robust choice.';
function cosmetic() {
  const wire = fixture();
  wire.sections[0].paragraphs = [wording];
  return wire;
}
function checkWarnings(lines: string[]) {
  for (const check of ['dash', 'spelling', 'banned-phrase']) {
    assert.equal(lines.filter(line => line.startsWith('style (' + check + ') at sections[0].paragraphs[0]: ')).length, 1, check);
  }
  assert.equal(lines.length, 3);
}

test('55: default review and clean advisory control', async () => {
  const strict = harness();
  const result = await strict.run(cosmetic());
  assert.equal(result.status, 'needs_review');
  checkWarnings(result.issues);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(strict.saves, ['review']);
  const clean = await harness().run(fixture(), advisory);
  assert.equal(clean.status, 'succeeded');
  assert.deepEqual(clean.warnings, []);
});

test('55: cosmetic-only saves original without regeneration', async () => {
  const { run, saves } = harness();
  let calls = 0;
  const result = await run(cosmetic(), { ...advisory, repair: async () => { calls++; return receipt(fixture(), true); } });
  assert.equal(calls, 0, '55: cosmetic regeneration');
  assert.equal(result.status, 'succeeded');
  assert.equal(result.repairAttempts, 0);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.article.metadata.quality, { issues: [], dropped: [] });
  assert.equal(result.article.sections[0].paragraphs[0], wording);
  checkWarnings(result.warnings);
  assert.deepEqual(saves, ['success']);
});

test('55: unsupported numbers still block', async () => {
  const wire = cosmetic();
  wire.hero.headline = 'Agents take 98765 ms';
  wire.top_block = { kind: 'pills', pills: [{ lead: '87654 ms', text: 'elapsed time' }, { lead: 'Policy', text: 'limits execution' }] };
  wire.end_takeaway = fixture().top_block;
  delete wire.end_takeaway.kind;
  const { run, saves } = harness();
  const result = await run(wire, advisory);
  assert.equal(result.status, 'needs_review');
  assert.deepEqual(saves, ['review']);
  assert.deepEqual(result.article.metadata.quality.issues, result.issues);
  assert.equal(result.issues.length, 2);
  for (const path of ['hero.headline', 'top_block.pills[0].lead']) {
    assert.ok(result.issues.some(i => i.startsWith('style (number-not-in-body) at ' + path + ':')));
  }
  checkWarnings(result.warnings);
});

test('55: structural failures cannot save', async () => {
  const broken = harness();
  const bad = await broken.run({ ...fixture(), sections: [] }, advisory);
  assert.equal(bad.status, 'errored');
  assert.equal(bad.code, 'INVALID_ARTICLE');
  assert.deepEqual(broken.saves, []);
});

test('55: mixed repair retains warning evidence and original charts through replay', async () => {
  const wire = cosmetic();
  wire.hero.headline = 'Agents take 98765 ms';
  const { run, saves } = harness();
  const calls: string[] = [];
  const repair = async (instruction: string, payload: string) => {
    calls.push(instruction);
    assert.deepEqual(JSON.parse(payload).charts, []);
    return receipt({ ...fixture(), charts: [] }, true);
  };
  const result = await run(wire, { ...advisory, repair });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /number-not-in-body.*hero\.headline/);
  assert.equal(result.status, 'succeeded');
  assert.equal(result.repairAttempts, 1);
  assert.deepEqual(result.receipts, [receipt(wire), receipt({ ...fixture(), charts: [] }, true)]);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.article.metadata.quality.issues, []);
  assert.equal(result.article.hero.headline, fixture().hero.headline);
  assert.deepEqual(result.article.charts[0].series[0].values, [12.5, 30.1, 7.2, 44, 18, 26]);
  assert.equal(result.article.charts[0].series[0].source.ref, 'Table 2');
  const replay = await run(wire, { ...advisory, repair });
  assert.doesNotMatch(calls[0], /style \((dash|spelling|banned-phrase)\)/);
  checkWarnings(result.warnings);
  assert.deepEqual(replay, result);
  assert.equal(calls.length, 1);
  assert.deepEqual(saves, ['success', 'success']);
});

test('55: same receipt cannot inherit the default review checkpoint', async () => {
  const { run } = harness();
  assert.equal((await run(cosmetic())).status, 'needs_review');
  assert.equal((await run(cosmetic(), advisory)).status, 'succeeded');
});
// AUTOMETTA-CONTRACT-END
