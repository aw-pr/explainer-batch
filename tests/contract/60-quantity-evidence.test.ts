// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/60-quantity-evidence.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finalizeResult, type FinalizeContext } from '../../src/finalize';

const headline = 'hero.headline';
const lead = 'top_block.pills[0].lead';
const text = 'top_block.pills[1].text';

function fixture(path: string, claim: string, evidence: string) {
  const wire = JSON.parse(readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
  wire.end_takeaway = { label: wire.top_block.label, body: wire.top_block.body };
  wire.top_block = { kind: 'pills', pills: [
    { lead: path === lead ? claim : 'Policy', text: 'Limits execution' },
    { lead: 'Evidence', text: path === text ? claim : 'Measured results' },
  ] };
  if (path === headline) wire.hero.headline = claim;
  wire.sections[0].paragraphs = [evidence];
  return wire;
}

function receipt(wire: unknown, repair = false) {
  return {
    provider: 'openai', route: repair ? 'sync-api' : 'batch-api', stage: repair ? 'repair' : 'synthesis',
    model: 'gpt-5.6-terra', customId: 'cid-60', attemptId: repair ? 'repair-60' : 'attempt-60',
    finishReason: 'stop', text: JSON.stringify(wire),
    usage: { in: 1000, out: 500, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' },
  } as const;
}

async function run(wire: unknown, advisory: boolean, repair?: FinalizeContext['repair']) {
  const saves: string[] = [];
  const result = await finalizeResult('offline-60', receipt(wire), {
    stamp: { expectedDate: '2026-12-15' }, ...(advisory ? { stylePolicy: 'advisory' as const } : {}),
    checkpoints: { get: () => undefined, put: () => {} }, repair,
    persist: async (_, { kind }) => {
      saves.push(kind);
      return { jsonPath: 'offline.json', destinations: { output: 'written', staging: 'skipped', mirror: 'skipped' } };
    },
  });
  if (result.status === 'errored') assert.fail(result.message);
  assert.deepEqual(result.article.metadata.quality.issues, result.issues);
  assert.deepEqual(saves, [result.status === 'succeeded' ? 'success' : 'review']);
  return result;
}

const cases = [
  [headline, 'Coverage reached 20%', 'We recruited 20 people.', 'Coverage reached 20%.'],
  [lead, '20 people', 'Coverage reached 20%.', 'We recruited 20 people.'],
  [lead, '+20%', 'Change was -20%.', 'Change was +20%.'],
  [headline, 'Change was -20%', 'Change was +20%.', 'Change was -20%.'],
  [text, 'Latency was 20 ms', 'Latency was 20 s.', 'Latency was 20 ms.'],
  [text, 'Latency was 91 ms', 'Latency was 90 ms.', 'Latency was 91 ms.'],
  [headline, 'Gain was 20% vs Alpha', 'Gain was 20% vs Beta. Gain was 10% vs Alpha.', 'Gain was 10% vs Beta. Gain was 20% vs Alpha.'],
] as const;

for (const advisory of [false, true]) {
  const mode = advisory ? 'advisory' : 'strict';
  for (const [path, claim, bad, good] of cases) {
    test(`60: ${mode} rejects ${path} "${claim}" against "${bad}"`, async () => {
      const result = await run(fixture(path, claim, bad), advisory);
      assert.equal(result.status, 'needs_review');
      assert.deepEqual(result.warnings, []);
      assert.equal(result.issues.length, 1);
      assert.ok(result.issues[0].startsWith('style (number-not-in-body) at ' + path + ': '));
    });
    test(`60: ${mode} accepts ${path} "${claim}" against "${good}"`, async () => {
      const result = await run(fixture(path, claim, good), advisory);
      assert.equal(result.status, 'succeeded');
      assert.deepEqual(result.issues, []);
      assert.deepEqual(result.warnings, []);
    });
  }
}

test('60: advisory preserves robust regression with matching table evidence', async () => {
  const claim = 'A robust regression took 1,200 ms';
  const wire = fixture(text, claim, 'We measured runtime.');
  wire.sections[0].table = { caption: 'Runtime', columns: ['Case', 'Time'], rows: [['A', '1200 ms']], source: null };
  const result = await run(wire, true, async () => assert.fail('unexpected repair'));
  assert.equal(result.status, 'succeeded');
  assert.deepEqual(result.issues, []);
  if (result.article.top_block.kind !== 'pills') assert.fail('lost pills');
  assert.equal(result.article.top_block.pills[1].text, claim);
  assert.equal(result.warnings.length, 1);
  assert.ok(result.warnings[0].startsWith('style (banned-phrase) at ' + text + ':'));
});

test('60: advisory repair can remove an unsupported quantity without swapping digits', async () => {
  const wire = fixture(headline, 'Agents take 98765 ms', 'We recruited 20 people.');
  const calls: string[] = [];
  const result = await run(wire, true, async (instruction, payload) => {
    calls.push(instruction);
    const corrected = JSON.parse(payload);
    corrected.hero.headline = 'Agents separate planning from execution';
    return receipt(corrected, true);
  });
  assert.equal(calls.length, 1);
  assert.equal(result.status, 'succeeded');
  assert.equal(result.article.hero.headline, 'Agents separate planning from execution');
  assert.deepEqual(result.issues, []);
  assert.match(calls[0], /number-not-in-body.*hero\.headline.*98765/);
  assert.doesNotMatch(calls[0], /(?:^|[.:!]\s+)(?:change this text to a number|(?:replace|swap|substitute)[^.]*?(?:any|another) (?:body )?number)/i);
  assert.match(calls[0], /\b(?:remove|omit|drop|delete|withdraw|retract)\b/i);
});
// AUTOMETTA-CONTRACT-END
