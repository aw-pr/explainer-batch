// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/52-subscription-only.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function cliFixture() {
  const env = require('./src/env');
  const load = env.loadDotEnv;
  env.loadDotEnv = () => load(process.env.HOME);
  const forbidden = () => { console.log('@paid'); throw Error('offline'); };
  globalThis.fetch = forbidden;
  require('node:net').Socket.prototype.connect = forbidden;
  require('node:child_process').spawn = forbidden;
  const providers = require('./src/providers');
  const claude = providers.ClaudeProvider.prototype;
  claude.createMessage = claude.createMessageWithContent = forbidden;
  const openai = providers.OpenAIProvider.prototype;
  const wire = require('./tests/unit/fixtures/v2/alenezi-agentic-ai-architecture.model-output.json');
  function answer(route: string, instruction: string) {
    if (route === 'oauth') wire.figure_request = null;
    const lane = instruction.match(/Focus lane: (\w+)/);
    const synthesis = instruction === require('./src/prompt').buildSystemPrompt();
    console.log('@' + route + ':' + (lane?.[1] ?? (synthesis ? 'synthesis' : 'repair')));
    const text = lane ? '- note' : JSON.stringify(synthesis
      ? { ...wire, hero: { ...wire.hero, subtitle: '' } } : wire);
    return { text, inputTokens: 5, outputTokens: 5 };
  }
  openai.createMessage = async function (_model: string, _max: number, instruction: string) {
    return this.authMode() === 'codex_cli' ? answer('codex', instruction) : forbidden();
  };
  claude.createMessageViaCli = async (_model: string, instruction: string) => answer('oauth', instruction);
  openai.createVisionViaCodex = async () => {
    console.log('@codex:vision');
    return { text: 'fixture', inputTokens: 1, outputTokens: 1 };
  };
  require('./src/output').locateLeadFigure = async () => {
    const vision = require('./src/vision');
    await vision.runVision({ provider: vision.resolveVisionProvider(), model: 'gpt-5.6-luna',
      maxTokens: 50, system: 'fixture', prompt: 'fixture', imagePaths: [process.env.HOME + '/image.png'] });
    return null;
  };
  require('./src/html-export').exportHtmlForJsonFiles = async () => ({ ok: 1, failed: 0, failures: [] });
  require('./src/preprocess').preprocessInputs = async () => {
    console.log('@preprocess');
    if (process.env.LATE_KEY) {
      process.env.OPENAI_API_KEY = 'fixture-paid';
      console.log('@changed');
    }
    if (!process.env.WITH_ITEM) return [];
    const input = 'https://example.invalid/paper';
    return [{ customId: 'explainer-routing', input, source: { kind: 'url', url: input },
      isUrl: true, htmlContent: 'Offline fixture text.', publishedOn: '2024-03' }];
  };
  require('./src/index');
}

const login = { auth_mode: 'chatgpt', tokens: { access_token: 'fixture-login' } };
const key = { OPENAI_API_KEY: 'fixture-paid' };
const oauth = { CLAUDE_CODE_OAUTH_TOKEN: 'fixture-oauth' };
const api = { ANTHROPIC_API_KEY: 'fixture-paid' };

function run(provider: string, vars: Record<string, string>, auth?: object, sync = true, dotenv = '') {
  const home = fs.mkdtempSync(path.resolve('.routing-'));
  try {
    for (const dir of ['.codex', 'input', 'output', 'jobs']) fs.mkdirSync(path.join(home, dir));
    if (auth) fs.writeFileSync(path.join(home, '.codex/auth.json'), JSON.stringify(auth));
    fs.writeFileSync(path.join(home, '.env.local'), dotenv);
    fs.writeFileSync(path.join(home, 'image.png'), Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    const result = spawnSync(process.execPath, ['--require', 'ts-node/register', '-e',
      '(' + cliFixture.toString() + ')()', 'src/index.ts', 'process', '--provider', provider,
      ...(sync ? ['--sync'] : [])], {
      encoding: 'utf8', timeout: 20000,
      env: { HOME: home, TMPDIR: home, PATH: home, TS_NODE_TRANSPILE_ONLY: '1',
        EXPLAINER_STATE_FILE: home + '/state.json', EXPLAINER_INPUT_DIR: home + '/input',
        EXPLAINER_OUTPUT_DIR: home + '/output', EXPLAINER_JOBS_DIR: home + '/jobs',
        EXPLAINER_OBSIDIAN_DIR: '', WEBSITE_REPO: '', ...vars },
    });
    assert.ifError(result.error);
    const log = result.stdout + result.stderr;
    assert.doesNotMatch(log, /fixture-(login|paid|oauth)|@paid/, log);
    return { status: result.status, log, events: log.match(/^@.+$/gm) ?? [],
      state: fs.existsSync(home + '/state.json') };
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
}

const refusals: [string, string, Record<string, string>, object?, string?][] = [
  ['key alone', 'openai', key],
  ['mixed shell', 'openai', key, login],
  ['mixed file', 'openai', {}, { ...login, ...key }],
  ['mixed dotenv', 'openai', {}, login, 'OPENAI_API_KEY=fixture-paid'],
  ['no login', 'openai', {}],
  ['blank login', 'openai', {}, { ...login, tokens: { access_token: ' ' } }],
  ['API figure pin', 'openai', { FIGURE_VLM_ROUTE: 'api' }, login],
  ['vision pin', 'openai', { VISION_ROUTE: 'sync-api' }, login],
  ['paid vision provider', 'openai', { ...api, FIGURE_VLM_PROVIDER: 'claude' }, login],
  ['repair pin', 'openai', { REPAIR_ROUTE: 'sync-api' }, login],
  ['Claude key', 'claude', api],
  ['Claude mixed', 'claude', { ...api, ...oauth }],
  ['Claude paid vision', 'claude', { ...oauth, ...key, VISION_PROVIDER: 'openai' }],
];
for (const [name, provider, vars, auth, dotenv] of refusals) {
  test('52 refuses before preprocessing: ' + name, () => {
    const r = run(provider, vars, auth, true, dotenv);
    assert.equal(r.status, 1, r.log);
    assert.match(r.log, /subscription|oauth|chatgpt|codex|--sync|sync mode/i);
    assert.deepEqual(r.events, []);
    assert.equal(r.state, false);
  });
}

for (const [provider, vars] of [['openai', key], ['claude', api]] as const) {
  test('52 admits API batch for ' + provider, () => {
    const r = run(provider, vars, undefined, false);
    assert.equal(r.status, 0, r.log);
    assert.deepEqual(r.events, ['@preprocess']);
  });
}

test('52 admits OAuth sync', () => {
  const r = run('claude', { ...oauth, WITH_ITEM: '1' });
  assert.equal(r.status, 0, r.log);
  assert.deepEqual(new Set(r.events), new Set(['@preprocess', '@oauth:synthesis', '@oauth:repair']), r.log);
});

test('52 never switches to a paid key introduced after admission', () => {
  const r = run('openai', { WITH_ITEM: '1', LATE_KEY: '1' }, login);
  assert.deepEqual(r.events.slice(0, 2), ['@preprocess', '@changed'], r.log);
  assert.ok(r.status === 0 || r.status === 1);
});

test('52 runs optional lanes, synthesis, repair and figure vision on Codex', () => {
  const r = run('openai', { WITH_ITEM: '1', OPENAI_USE_LANES: '1' }, login);
  assert.equal(r.status, 0, r.log);
  assert.deepEqual([...new Set(r.events)].sort(), ['@preprocess', '@codex:methods', '@codex:results',
    '@codex:limitations', '@codex:implications', '@codex:synthesis', '@codex:repair', '@codex:vision'].sort(), r.log);
});
// AUTOMETTA-CONTRACT-END
