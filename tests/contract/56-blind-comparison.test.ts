// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/56-blind-comparison.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { buildSystemPrompt } from '../../src/prompt';
import os from 'node:os';
import path from 'node:path';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-56-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
Object.assign(process.env, { EXPLAINER_OUTPUT_DIR: root, WEBSITE_REPO: root, EXPLAINER_OBSIDIAN_DIR: root, EXPLAINER_STATE_FILE: path.join(root, 'state.json') });

globalThis.fetch = async () => { throw new Error('offline only'); };
const source = 'One frozen research paper. The control uses robust regression.';
const orders = [['D', 'B', 'A', 'C'], ['B', 'A', 'C', 'D']];
function setup() {
  const seen: any[] = [];
  const generate = async (request: any) => {
    seen.push({ ...request });
    const wire = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
    wire.hero.title = seen.length === 1 ? 'Control study' : 'Treatment study';
    wire.sections[0].paragraphs = ['The authors use robust regression.'];
    return {
      provider: 'openai', route: 'subscription-cli', stage: 'synthesis', model: 'fixture-model',
      customId: 'paper', attemptId: 'private-' + seen.length, finishReason: 'stop', text: JSON.stringify(wire),
      usage: { in: 100, out: 50, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' },
    };
  };
  return { seen, options: { source, model: 'fixture-model', maxTokens: 4096, date: '2026-12-15', generate } };
}
function runner() {
  assert.ok(fs.existsSync('src/editorial-trial.ts'), '56: missing offline editorial comparison');
  return require('../../src/editorial-trial').comparePaper;
}
for (const labels of orders) test('56: matched evidence ' + labels.join(''), async () => {
  const { seen, options } = setup();
  const { blind, key } = await runner()({ ...options, labels });
  assert.deepEqual(fs.readdirSync(root), []);
  assert.equal(seen.length, 2);
  assert.notEqual(seen[0].system, seen[1].system);
  assert.deepEqual(seen.map(r => [r.system, r.source, r.model, r.maxTokens]), [
    [buildSystemPrompt(), source, 'fixture-model', 4096],
    [buildSystemPrompt('relaxed'), source, 'fixture-model', 4096],
  ]);
  assert.deepEqual(blind.map((r: any) => r.label), ['A','B','C','D']);
  assert.deepEqual(Object.keys(key).sort(), ['A','B','C','D']);
  for (const [i, label] of labels.entries()) {
    const row = blind.find((r: any) => r.label === label);
    assert.deepEqual(Object.keys(row).sort(), ['article', 'label']);
    const article = row.article;
    assert.deepEqual(Object.keys(article).sort(), ['charts','hero','references','sections','top_block']);
    assert.equal(article.hero.title, i < 2 ? 'Control study' : 'Treatment study');
    assert.equal(article.sections[0].paragraphs[0], 'The authors use robust regression.');
    assert.equal(article.references[0].title, 'Governed agent architectures');
    const audit = key[label];
    assert.equal(audit.prompt, i < 2 ? 'default' : 'relaxed');
    assert.equal(audit.policy, i % 2 ? 'advisory' : 'strict');
    assert.equal(audit.status, i % 2 ? 'succeeded' : 'needs_review');
    assert.match((i % 2 ? audit.warnings : audit.issues).join(' '), /banned-phrase/);
    assert.equal(audit.sourceSha256, createHash('sha256').update(source).digest('hex'));
    assert.equal(audit.attemptId, i < 2 ? 'private-1' : 'private-2');
    assert.deepEqual([audit.model, audit.maxTokens, audit.usage.in, audit.usage.out], ['fixture-model', 4096, 100, 50]);
  }
  assert.doesNotMatch(JSON.stringify(blind), /private-|fixture-model|banned-phrase|needs_review|sourceSha256|subscription-cli/);
});
test('56: repeated labels refuse before generation', async () => {
  const { seen, options } = setup();
  const compare = runner();
  await assert.rejects(async () => compare({ ...options, labels: ['A','A','C','D'] }), /label/i);
  assert.equal(seen.length, 0);
});
test('56: invalid second synthesis cannot yield a partial packet', async () => {
  const { seen, options } = setup();
  const compare = runner();
  await assert.rejects(async () => compare({ ...options, labels: orders[0], generate: async (r: any) => {
    const row = await options.generate(r);
    return seen.length === 2 ? { ...row, text: 'broken' } : row;
  } }), /INVALID_JSON/);
  assert.equal(seen.length, 2);
});
// AUTOMETTA-CONTRACT-END
