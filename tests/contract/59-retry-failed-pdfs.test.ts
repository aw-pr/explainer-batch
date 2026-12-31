// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/59-retry-failed-pdfs.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function offlineCli() {
  const env = require('./src/env');
  const load = env.loadDotEnv;
  env.loadDotEnv = () => load(process.env.HOME);
  const denied = () => { console.log('@unexpected'); throw Error('offline'); };
  globalThis.fetch = denied;
  require('node:net').Socket.prototype.connect = denied;
  require('node:child_process').spawn = denied;
  const api = require('./src/providers');
  api.ClaudeProvider.prototype.createMessage = denied;
  api.ClaudeProvider.prototype.createMessageWithContent = denied;
  const reply = (name: string) => {
    console.log('@request ' + name);
    if (name === 'failed' && process.argv[2] === 'process') throw Error('fixture failure');
    const doc = require('./tests/unit/fixtures/v2/governed-agents.model-output.json');
    doc.hero.title = name;
    doc.charts = [];
    return { text: JSON.stringify(doc), inputTokens: 20, outputTokens: 3 };
  };
  api.ClaudeProvider.prototype.createMessageViaCli = async (_model: string, _system: string, content: any) =>
    reply(Buffer.from(content[0].source.data, 'base64').toString().slice(5));
  api.OpenAIProvider.prototype.createMessage = async (_model: string, _max: number, _system: string, input: any) => {
    const found = JSON.stringify(input).match(/(failed|saved|unrelated)\.pdf/);
    return found ? reply(found[1]) : denied();
  };
  require('./src/index');
}

for (const provider of ['claude','openai']) test('59: ' + provider + ' retries only the recorded failure once', t => {
  const home = fs.mkdtempSync(path.resolve('.retry-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  for (const dir of ['input','output','jobs','.codex']) fs.mkdirSync(path.join(home, dir));
  const state = path.join(home, 'state.json');
  const put = (name: string, text = name) => fs.writeFileSync(path.join(home,'input',name + '.pdf'), '%PDF-' + text);
  put('failed'); put('saved');
  if (provider === 'openai') fs.writeFileSync(path.join(home,'.codex','auth.json'),
    JSON.stringify({ auth_mode: 'chatgpt', tokens: { access_token: 'offline-only' } }));
  const cli = (args: string[], extra = {}) => {
    const child = spawnSync(process.execPath, ['--require','ts-node/register','-e',
      '(' + offlineCli.toString() + ')()', 'src/index.ts', ...args], {
      encoding: 'utf8', timeout: 20000,
      env: { HOME: home, TMPDIR: home, PATH: home, TS_NODE_TRANSPILE_ONLY: '1',
        EXPLAINER_STATE_FILE: state, EXPLAINER_INPUT_DIR: home + '/input',
        EXPLAINER_OUTPUT_DIR: home + '/output', EXPLAINER_JOBS_DIR: home + '/jobs',
        EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '', OPENAI_USE_LANES: '0',
        ...(provider === 'claude' ? { CLAUDE_CODE_OAUTH_TOKEN: 'offline-only' } : {}), ...extra },
    });
    assert.ifError(child.error);
    const log = child.stdout + child.stderr;
    assert.doesNotMatch(log, /@unexpected|offline-only/);
    return { status: child.status, calls: log.match(/^@request .+$/gm) ?? [], log };
  };
  const start = cli(['process','--provider',provider,'--sync']);
  assert.equal(start.status, 0, start.log);
  assert.deepEqual(start.calls.sort(), ['@request failed','@request saved']);
  const read = () => JSON.parse(fs.readFileSync(state,'utf8')).batches;
  const [parent] = read();
  assert.equal(parent.status, 'ended');
  assert.equal(parent.requests['explainer-failed'].result, 'errored');
  assert.equal(parent.requests['explainer-saved'].result, 'succeeded');
  const cmd = ['retry', '--provider', provider, parent.id];
  const refuse = (why: string, extra = {}, args = cmd) => {
    const bytes = fs.readFileSync(state);
    const r = cli(args, extra);
    assert.equal(r.status, 1, r.log);
    assert.deepEqual(r.calls, []);
    assert.deepEqual(fs.readFileSync(state), bytes);
    return r.log.includes(why);
  };
  put('unrelated');
  put('failed', 'different bytes');
  const changed = refuse('RETRY_SOURCE_CHANGED');
  put('failed');
  const mixed = refuse('Refusing', { [provider === 'claude' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY']: 'offline-only' });
  const history = fs.readFileSync(state);
  const pending = structuredClone(parent);
  pending.status = 'processing';
  pending.requests['explainer-failed'].result = 'pending';
  fs.writeFileSync(state, JSON.stringify({ batches: [pending] }));
  const uncertain = refuse('RETRY_INELIGIBLE');
  fs.writeFileSync(state, history);
  const noDigest = structuredClone(parent);
  delete noDigest.requests['explainer-failed'].pdfSha256;
  fs.writeFileSync(state, JSON.stringify({ batches: [noDigest] }));
  const legacy = refuse('RETRY_INELIGIBLE');
  fs.writeFileSync(state, history);
  const savedOnly = structuredClone(parent);
  delete savedOnly.requests['explainer-failed'];
  fs.writeFileSync(state, JSON.stringify({ batches: [savedOnly] }));
  const none = refuse('RETRY_INELIGIBLE');
  fs.writeFileSync(state, history);
  const retried = cli(cmd);
  assert.equal(retried.status, 0, '59: retry command did not run the eligible PDF: ' + retried.log.slice(0,120));
  assert.deepEqual([changed,mixed,uncertain,legacy,none], [true,true,true,true,true]);
  assert.equal(parent.requests['explainer-failed'].pdfSha256,
    require('node:crypto').createHash('sha256').update('%PDF-failed').digest('hex'));
  assert.equal(JSON.parse(fs.readFileSync('package.json','utf8')).scripts.retry, 'ts-node src/index.ts retry');
  assert.deepEqual(retried.calls, ['@request failed']);
  const rows = read();
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0],parent);
  const child = rows[1];
  assert.equal(child.retryOf, parent.id);
  assert.notEqual(child.id, parent.id);
  assert.equal(child.status, 'ended');
  assert.deepEqual(Object.keys(child.requests), ['explainer-failed']);
  assert.equal(child.requests['explainer-failed'].result, 'succeeded');
  assert.equal(refuse('RETRY_ALREADY_STARTED'), true);
});
// AUTOMETTA-CONTRACT-END
