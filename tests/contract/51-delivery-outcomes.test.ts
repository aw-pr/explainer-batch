import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-51-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/51-delivery-outcomes.md
const file = path.join(tmp, 'state.json');
const out = path.join(tmp, 'out');
const site = path.join(tmp, 'site');
const mirror = path.join(tmp, 'mirror');
Object.assign(process.env, {
  HOME: tmp, EXPLAINER_STATE_FILE: file, EXPLAINER_OUTPUT_DIR: out,
  EXPLAINER_OBSIDIAN_DIR: mirror, WEBSITE_REPO: site, EXPLAINER_JOBS_DIR: path.join(tmp, 'jobs'),
  ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', CLAUDE_CODE_OAUTH_TOKEN: 'offline-fixture',
  OPENAI_USE_LANES: '0', FIGURE_RECREATE: '0',
});
globalThis.fetch = async () => { throw new Error('offline only'); };
function paper(customId: string) {
  const input = 'https://example.org/' + customId;
  return { customId, input, isUrl: true, source: { kind: 'url', url: input }, htmlContent: 'Paper text' };
}
function response(title: string, review = false) {
  const doc = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
  doc.hero.title = title;
  doc.charts = [];
  if (review) doc.sections = Array(6).fill(doc.sections[0]);
  return { text: JSON.stringify(doc), inputTokens: 10, outputTokens: 20 };
}
const providers = require('../../src/providers');
const exported: string[] = [];
require('../../src/html-export').exportHtmlForJsonFiles = async (paths: string[]) => {
  exported.push(...paths);
  return { ok: paths.length, failed: 0, failures: [] };
};
const { runSync, printStatus } = require('../../src/batch');
const staging = path.join(site, 'explainers-new');

for (const mode of ['ready', 'review', 'site-failure', 'mirror-failure']) {
  test('51: ' + mode, async () => {
    for (const dir of [staging, mirror]) fs.rmSync(dir, { force: true, recursive: true });
    fs.mkdirSync(site, { recursive: true });
    if (mode === 'site-failure') fs.writeFileSync(staging, 'blocked');
    if (mode === 'mirror-failure') fs.writeFileSync(mirror, 'blocked');
    const review = mode === 'review';
    providers.ClaudeProvider.prototype.createMessageViaCli = async () => response(mode, review);
    exported.length = 0;
    const id = await runSync('claude', [paper(mode)]);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')).batches.find((b: any) => b.id === id).requests[mode];
    assert.equal(saved.result, 'succeeded');
    assert.equal(saved.output.startsWith('review/'), review);
    assert.ok(fs.existsSync(path.join(out, saved.output)));
    assert.deepEqual(exported, review ? [] : [path.join(out, saved.output)]);
    const expected = {
      output: 'written',
      staging: review ? 'skipped' : mode === 'site-failure' ? 'failed' : 'written',
      mirror: review ? 'skipped' : mode === 'mirror-failure' ? 'failed' : 'written',
    };
    assert.equal(fs.existsSync(path.join(staging, saved.output)), expected.staging === 'written');
    assert.equal(fs.existsSync(path.join(mirror, saved.output)), expected.mirror === 'written');
    const lines: string[] = [];
    const log = console.log;
    try {
      console.log = (...args) => { lines.push(args.join(' ')); };
      printStatus('claude');
    } finally { console.log = log; }
    const summary = lines.find(line => line.includes('Explainers:'));
    assert.ok(summary, 'missing explainer summary');
    const row = lines.find(line => line.includes(paper(mode).input));
    assert.ok(row, 'status must identify the input');
    const editorial = review ? 'needs_review' : 'succeeded';
    assert.equal(saved.editorial, editorial, '51: editorial decision missing from state');
    assert.deepEqual(saved.destinations, expected);
    assert.match(summary, review ? /\b0 ready, 1 needs_review\b/ : /\b1 ready, 0 needs_review\b/);
    assert.ok(summary.includes((mode.endsWith('failure') ? '1' : '0') + ' delivery failures'));
    for (const field of ['editorial=' + editorial, 'staging=' + expected.staging, 'mirror=' + expected.mirror]) {
      assert.ok(row.includes(field), field + ' absent from ' + row);
    }
  });
}
// AUTOMETTA-CONTRACT-END
