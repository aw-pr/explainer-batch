// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/61-matched-receipts.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { comparePaper } from '../../src/editorial-trial';
import { buildSystemPrompt } from '../../src/prompt';

const text = readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8');
function scenario(second: Record<string, unknown> = {}, first: Record<string, unknown> = {}) {
  let calls = 0;
  const model = 'paper-model';
  const opts = {
    source: 'The same paper.', model, expectedProvider: 'openai' as const,
    date: '2026-12-15', labels: ['C', 'A', 'D', 'B'], maxTokens: 4096,
    async generate() {
      calls++;
      return {
        provider: 'openai', route: 'subscription-cli', model, stage: 'synthesis',
        customId: 'trial', attemptId: 'call-' + calls, finishReason: 'stop', text,
        usage: { in: 42, out: 17, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' },
        ...(calls === 1 ? first : second),
      } as const;
    },
  };
  return { run: () => comparePaper(opts), count: () => calls };
}

test('61: two actual attempts, exact prompts and separate reader output', async () => {
  const trial = scenario();
  const { blind, key } = await trial.run();
  assert.equal(trial.count(), 2);
  assert.deepEqual(blind.map(row => row.label), ['A','B','C','D']);
  assert.doesNotMatch(JSON.stringify(blind), /paper-model|call-[12]|promptSha256|subscription-cli/);
  const prompts = [buildSystemPrompt(), buildSystemPrompt('relaxed')];
  assert.notEqual(prompts[0], prompts[1]);
  for (const label of ['C','A','D','B'] as const) {
    const n = label === 'C' || label === 'A' ? 0 : 1;
    const row = key[label];
    assert.equal(row.attemptId, n ? 'call-2' : 'call-1');
    assert.equal(row.provider, 'openai', '61: receipt provider missing from private key');
    assert.equal(row.route, 'subscription-cli');
    assert.equal(row.promptSha256, createHash('sha256').update(prompts[n]).digest('hex'));
  }
});

for (const [name, second, first, count] of [
  ['wrong model first', {}, { model: 'other' }, 1],
  ['different second provider', { provider: 'claude' }, {}, 2],
  ['batch receipt', { route: 'batch-api' }, {}, 2],
  ['paid sync receipt', {}, { route: 'sync-api' }, 1],
  ['repair receipt', { stage: 'repair' }, {}, 2],
  ['vision receipt', { stage: 'vision' }, {}, 2],
  ['second model drift', { model: 'other' }, {}, 2],
  ['reused attempt', { attemptId: 'call-1' }, {}, 2],
] as const) test('61: reject ' + name, async () => {
  const trial = scenario(second, first);
  await assert.rejects(trial.run(), { code: 'TRIAL_RECEIPT_MISMATCH' });
  assert.equal(trial.count(), count);
});
// AUTOMETTA-CONTRACT-END
