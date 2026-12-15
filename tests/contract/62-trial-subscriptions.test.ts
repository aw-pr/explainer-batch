// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/62-trial-subscriptions.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-62-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const authFile = path.join(root, 'auth.json');
const source = '  Frozen paper Ω\r\nSecond paragraph.\n';
const maxTokens = 4137;
let dotenv: Record<string, string>[] = [];
let exhausted = false;
const calls: any[] = [];
const builds: any[] = [];
const forbidden: string[] = [];
function offline() {
  forbidden.push('external transport');
  throw new Error('62: offline only');
}
process.env = { HOME: root, CODEX_HOME: root };
globalThis.fetch = offline;
for (const name of ['spawn', 'exec', 'execFile', 'spawnSync', 'execSync', 'execFileSync', 'fork']) {
  require('node:child_process')[name] = offline;
}
require('../../src/env').loadedDotEnvSources = () => dotenv;
const policy = require('../../src/sync-policy');
const { comparePaper } = require('../../src/editorial-trial');
const { buildSystemPrompt } = require('../../src/prompt');
const article = fs.readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8');
const usage = { in: 91, out: 42, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' };
const failure = { code: 'BUDGET_LIMIT', message: 'synthetic subscription exhausted', retryable: false };

for (const [moduleName, name] of [
  ['claude-subscription', 'createClaudeSubscriptionProvider'],
  ['codex-subscription', 'createCodexSubscriptionProvider'],
]) {
  const adapter = require('../../src/providers/' + moduleName);
  const create = adapter[name];
  adapter[name] = (options: any) => {
    const real = create(options);
    return {
      ...real,
      async buildRequest(stage: string, item: any, plan: any) {
        builds.push({ tier: { ...plan.tiers[stage] }, system: options.systemPrompt(stage),
          source: item.source, authFile: options.authFile });
        return real.buildRequest(stage, item, plan);
      },
      async complete(req: any) {
        const { provider, route, stage, model, customId, attemptId } = req;
        const base = { provider, route, stage, model, customId, attemptId, usage };
        calls.push(structuredClone(req));
        return exhausted ? { ...base, finishReason: 'error', error: { ...failure } }
          : { ...base, finishReason: 'stop', text: article };
      },
      submitBatch: offline, getBatch: offline, results: offline,
    };
  };
}

for (const provider of ['claude', 'openai']) {
  const claude = provider === 'claude';
  const model = claude ? 'claude-opus-4-8' : 'gpt-5.6-terra';
  const key = claude ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY';
  const reset = (login = true) => {
    process.env = { HOME: root, CODEX_HOME: root };
    fs.rmSync(authFile, { force: true });
    dotenv = [];
    exhausted = false;
    calls.length = builds.length = 0;
    if (login && claude) process.env.CLAUDE_CODE_OAUTH_TOKEN = 'fixture';
    if (login && !claude) fs.writeFileSync(authFile, JSON.stringify({
      auth_mode: 'chatgpt', tokens: { access_token: 'fixture' },
    }));
  };
  test('62: ' + provider + ' subscription trial', async () => {
    reset(false);
    assert.ok(fs.existsSync('src/trial-subscription.ts'), '62: missing opt-in subscription generator');
    const { createTrialGenerator } = require('../../src/trial-subscription');
    assert.equal(typeof createTrialGenerator, 'function');
    for (const scenario of ['missing', 'mixed', 'masked', 'pin']) {
      reset(scenario !== 'missing');
      if (scenario === 'mixed') process.env[key] = 'fixture-paid';
      if (scenario === 'masked') {
        process.env[key] = '';
        dotenv = [{ [key]: 'fixture-paid' }];
      }
      if (scenario === 'pin') process.env.REPAIR_ROUTE = 'sync-api';
      await assert.rejects(async () => createTrialGenerator(provider, model), policy.SyncAdmissionError, scenario);
      assert.equal(calls.length, 0, scenario);
    }

    reset();
    await assert.rejects(async () => createTrialGenerator(undefined, model));
    assert.equal(calls.length, 0);
    const generate = await createTrialGenerator(provider, model);
    assert.equal(typeof generate, 'function');
    assert.equal(calls.length, 0);
    const { blind, key: audit } = await comparePaper({
      generate, expectedProvider: provider, source, model, maxTokens,
      date: '2026-12-15', labels: ['A', 'B', 'C', 'D'],
    });
    assert.equal(blind.length, 4);
    assert.equal(calls.length, 2);
    assert.equal(builds.length, 2);
    assert.notEqual(calls[0].attemptId, calls[1].attemptId);
    for (const [i, req] of calls.entries()) {
      const system = buildSystemPrompt(i ? 'relaxed' : undefined);
      const built = builds[i];
      assert.deepEqual(built.tier, { provider, route: 'subscription-cli', model, maxOutputTokens: maxTokens });
      assert.equal(built.system, system);
      assert.equal(built.source.text, source);
      assert.equal(built.source.pdf, undefined);
      assert.deepEqual(built.source.images, []);
      assert.deepEqual([req.provider, req.route, req.stage, req.model], [provider, 'subscription-cli', 'synthesis', model]);
      assert.match(req.attemptId, /\S/);
      for (const label of i ? ['C', 'D'] : ['A', 'B']) {
        assert.equal(audit[label].attemptId, req.attemptId);
        assert.deepEqual(audit[label].usage, usage);
      }
      const payload = req.payload;
      assert.deepEqual(payload.schema, JSON.parse(fs.readFileSync('contract/generated/model-output.' + provider + '.json', 'utf8')));
      if (claude) {
        assert.equal(payload.systemPrompt, system);
        assert.ok(payload.content.every((block: any) => block.type === 'text'));
        assert.equal(payload.content[0].text, source);
        assert.equal(payload.content.map((b: any) => b.text).join('').split(source).length, 2);
      } else {
        assert.equal(built.authFile, authFile);
        assert.deepEqual(payload.images, []);
        assert.ok(payload.prompt.startsWith(system + '\n\n'));
        assert.ok(payload.prompt.endsWith('Source text:\n' + source));
        assert.equal(payload.prompt.split(source).length, 2);
      }
    }

    reset();
    const run = await createTrialGenerator(provider, model);
    const request = { source, system: 'Synthetic prompt', model, maxTokens };
    await assert.rejects(async () => run({ ...request, model: model + '-changed' }));
    assert.equal(calls.length, 0);
    exhausted = true;
    const result = await run(request);
    assert.equal(result.finishReason, 'error');
    assert.deepEqual(result.error, failure);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].route, 'subscription-cli');
    assert.equal(policy.activeSubscriptionPolicy(), null);
    assert.deepEqual(forbidden, []);
  });
}
// AUTOMETTA-CONTRACT-END
