import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'unit-subscription-sync-')));
process.on('exit', () => fs.rmSync(ROOT, { recursive: true, force: true }));
for (const dir of ['home/.codex', 'bin', 'input', 'output', 'jobs']) {
  fs.mkdirSync(path.join(ROOT, dir), { recursive: true });
}
const HOME = path.join(ROOT, 'home');
const AUTH_FILE = path.join(HOME, '.codex', 'auth.json');
const LOGIN = { auth_mode: 'chatgpt', tokens: { access_token: 'unit-login', refresh_token: 'unit-refresh' } };
const FAKE_CONFIG = path.join(ROOT, 'fake-codex.json');
const CAPTURES = path.join(ROOT, 'captures.jsonl');
const IMAGE = path.join(ROOT, 'image.png');
fs.writeFileSync(IMAGE, Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));

const PAID = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'GEMINI_API_KEY'];
for (const key of [...PAID, 'CLAUDE_CODE_OAUTH_TOKEN', 'CODEX_HOME', 'FIGURE_VLM_PROVIDER', 'VISION_PROVIDER',
  'FIGURE_VLM_ROUTE', 'VISION_ROUTE', 'REPAIR_ROUTE', 'ROUTE_PREFERENCE', 'VISION_ROUTE_PREFERENCE',
  'MODEL', 'MODEL_BATCH', 'MODEL_SYNTHESIS', 'MODEL_LANE', 'MODEL_REPAIR', 'OPENAI_USE_LANES']) {
  delete process.env[key];
}
Object.assign(process.env, {
  HOME,
  PATH: `${path.join(ROOT, 'bin')}${path.delimiter}${process.env.PATH ?? ''}`,
  EXPLAINER_STATE_FILE: path.join(ROOT, 'state.json'),
  EXPLAINER_INPUT_DIR: path.join(ROOT, 'input'),
  EXPLAINER_OUTPUT_DIR: path.join(ROOT, 'output'),
  EXPLAINER_JOBS_DIR: path.join(ROOT, 'jobs'),
  EXPLAINER_OBSIDIAN_DIR: '',
  WEBSITE_REPO: '',
});

// The child environment is an allowlist, so the fake reads its behaviour from a fixed file.
fs.writeFileSync(path.join(ROOT, 'bin', 'codex'), `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const cfg = JSON.parse(fs.readFileSync(${JSON.stringify(FAKE_CONFIG)}, 'utf8'));
const args = process.argv.slice(2);
const authPath = path.join(process.env.CODEX_HOME || '', 'auth.json');
fs.appendFileSync(${JSON.stringify(CAPTURES)}, JSON.stringify({ args, env: process.env,
  auth: fs.existsSync(authPath) ? JSON.parse(fs.readFileSync(authPath, 'utf8')) : null }) + '\\n');
if (cfg.fail) {
  process.stderr.write(cfg.fail);
  process.exit(1);
}
fs.writeFileSync(args[args.indexOf('--output-last-message') + 1], cfg.output);
process.stdout.write(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 3, output_tokens: 2 } }) + '\\n');
`, { mode: 0o755 });

const policyMod = require('../../src/sync-policy') as typeof import('../../src/sync-policy');
const providers = require('../../src/providers') as typeof import('../../src/providers');
const vision = require('../../src/vision') as typeof import('../../src/vision');
const stateMod = require('../../src/state') as typeof import('../../src/state');
(require('../../src/html-export') as { exportHtmlForJsonFiles: unknown }).exportHtmlForJsonFiles =
  async () => ({ ok: 0, failed: 0, failures: [] });
const batch = require('../../src/batch') as typeof import('../../src/batch');
const { admitSubscriptionSync, installSubscriptionPolicy, SyncAdmissionError } = policyMod;

let fetchCalls = 0;
globalThis.fetch = (async () => {
  fetchCalls += 1;
  throw new Error('unit: metered API must not be called');
}) as typeof fetch;
const claudeProto = providers.ClaudeProvider.prototype as unknown as Record<string, unknown>;
let claudeApiCalls = 0;
for (const method of ['createMessage', 'createMessageWithContent', 'createBatch']) {
  claudeProto[method] = async () => {
    claudeApiCalls += 1;
    throw new Error('unit: Anthropic API must not be called');
  };
}

function writeLogin(auth: unknown = LOGIN, file = AUTH_FILE): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof auth === 'string' ? auth : JSON.stringify(auth));
}

function fakeCodex(cfg: { output?: string; fail?: string }): void {
  fs.writeFileSync(FAKE_CONFIG, JSON.stringify({ output: '{"ok":true}', ...cfg }));
  fs.rmSync(CAPTURES, { force: true });
}

function captures(): Array<{ args: string[]; env: Record<string, string>; auth: Record<string, unknown> | null }> {
  if (!fs.existsSync(CAPTURES)) return [];
  return fs.readFileSync(CAPTURES, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
}

type SdkOptions = { env?: Record<string, string | undefined> };
function fakeClaudeSdk(result: Record<string, unknown>): SdkOptions[] {
  const calls: SdkOptions[] = [];
  providers.claudeAgentSdk.load = async () => ({
    query: ({ options }: { options?: Record<string, unknown> }) => {
      calls.push(options as SdkOptions);
      return (async function* () {
        if (!result.is_error) {
          yield { type: 'assistant', message: { content: [{ type: 'text', text: String(result.text) }] } };
        }
        yield { type: 'result', subtype: 'success', usage: { input_tokens: 1, output_tokens: 1 }, ...result };
      })();
    },
  });
  return calls;
}

function withEnv(t: { after(fn: () => void): void }, vars: Record<string, string | undefined>): void {
  const saved = Object.fromEntries(Object.keys(vars).map(key => [key, process.env[key]]));
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    installSubscriptionPolicy(null);
    writeLogin();
  });
}

function refusal(provider: 'claude' | 'openai', env: Record<string, string | undefined>, expected: RegExp): void {
  assert.throws(() => admitSubscriptionSync(provider, { HOME, ...env }), (error: unknown) => {
    assert.ok(error instanceof SyncAdmissionError, String(error));
    assert.match(error.message, expected);
    assert.match(error.message, /npm run process -- --provider \w+ +\(omit --sync/);
    assert.doesNotMatch(error.message, /unit-(paid|login|oauth|refresh)/);
    return true;
  });
}

const item = {
  customId: 'explainer-unit', input: 'https://example.invalid/paper',
  source: { kind: 'url' as const, url: 'https://example.invalid/paper' },
  isUrl: true, htmlContent: 'Offline unit text.', publishedOn: '2024-03',
};

writeLogin();

test('admission binds the effective Codex login and the run provider for vision', () => {
  const policy = admitSubscriptionSync('openai', { HOME });
  assert.equal(policy.provider, 'openai');
  assert.equal(policy.visionProvider, 'openai');
  assert.equal(policy.codexAuthFile, AUTH_FILE);
  assert.deepEqual(Object.keys(policy.bindings), ['openai']);
  assert.ok(Object.isFrozen(policy));

  const codexHome = path.join(ROOT, 'codex-home');
  writeLogin(LOGIN, path.join(codexHome, 'auth.json'));
  assert.equal(admitSubscriptionSync('openai', { HOME, CODEX_HOME: codexHome }).codexAuthFile,
    path.join(codexHome, 'auth.json'));
  refusal('openai', { CODEX_HOME: path.join(ROOT, 'empty-codex-home') }, /codex login/);
});

test('admission refuses paid, missing or malformed OpenAI credentials', t => {
  t.after(() => writeLogin());
  refusal('openai', { OPENAI_API_KEY: 'unit-paid' }, /OPENAI_API_KEY/);
  refusal('openai', { CODEX_API_KEY: 'unit-paid' }, /CODEX_API_KEY/);
  writeLogin({ ...LOGIN, OPENAI_API_KEY: 'unit-paid' });
  refusal('openai', {}, /auth file that holds OPENAI_API_KEY/);
  writeLogin({ auth_mode: 'apikey', OPENAI_API_KEY: 'unit-paid' });
  refusal('openai', {}, /auth file that holds OPENAI_API_KEY/);
  writeLogin({ ...LOGIN, tokens: { access_token: '  ' } });
  refusal('openai', {}, /ChatGPT-mode Codex login/);
  writeLogin('{not json');
  refusal('openai', {}, /ChatGPT-mode Codex login/);
  fs.rmSync(AUTH_FILE);
  refusal('openai', {}, /codex login/);
});

test('admission refuses Claude API credentials and missing OAuth', () => {
  const oauth = { CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth' };
  assert.deepEqual(Object.keys(admitSubscriptionSync('claude', oauth).bindings), ['claude']);
  refusal('claude', {}, /CLAUDE_CODE_OAUTH_TOKEN/);
  refusal('claude', { ...oauth, ANTHROPIC_API_KEY: 'unit-paid' }, /ANTHROPIC_API_KEY/);
  refusal('claude', { ...oauth, ANTHROPIC_AUTH_TOKEN: 'unit-paid' }, /ANTHROPIC_AUTH_TOKEN/);
  refusal('claude', { ...oauth, CLAUDE_CODE_OAUTH_TOKEN: ' ' }, /CLAUDE_CODE_OAUTH_TOKEN/);
});

test('admission refuses paid keys declared in dotenv files even when a shell value masks them', t => {
  const envMod = require('../../src/env') as typeof import('../../src/env');
  const dir = fs.mkdtempSync(path.join(ROOT, 'dotenv-'));
  fs.writeFileSync(path.join(dir, '.env.local'), 'OPENAI_API_KEY=\nCLAUDE_CODE_OAUTH_TOKEN=unit-oauth\n');
  fs.writeFileSync(path.join(dir, '.env'), 'OPENAI_API_KEY=unit-paid\nANTHROPIC_API_KEY="unit-paid"\nCODEX_API_KEY=unit-paid\n');
  withEnv(t, { OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '', CODEX_API_KEY: undefined, CLAUDE_CODE_OAUTH_TOKEN: undefined });
  envMod.loadDotEnv(dir);
  assert.equal(process.env.OPENAI_API_KEY, '');
  assert.equal(process.env.ANTHROPIC_API_KEY, '');
  assert.ok(envMod.loadedDotEnvSources().some(source => source.ANTHROPIC_API_KEY === 'unit-paid'));

  const sources = ['.env.local', '.env'].map(name => envMod.parseEnvFile(path.join(dir, name)));
  const masked = { HOME, OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '', CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth' };
  for (const [provider, expected] of [
    ['openai', /OpenAI sync refuses OPENAI_API_KEY and CODEX_API_KEY/],
    ['claude', /Claude sync refuses ANTHROPIC_API_KEY/],
  ] as const) {
    assert.throws(() => admitSubscriptionSync(provider, masked, sources), (error: unknown) => {
      assert.ok(error instanceof SyncAdmissionError, String(error));
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /unit-(paid|login|oauth|refresh)/);
      return true;
    });
  }
  assert.throws(() => admitSubscriptionSync('openai', { ...masked, VISION_PROVIDER: 'claude' }, [sources[1]]),
    /Claude figure vision refuses ANTHROPIC_API_KEY/);
  assert.equal(admitSubscriptionSync('openai', masked, [sources[0]]).provider, 'openai');
});

test('admission refuses metered stage pins, paid vision providers and preferences without subscription', () => {
  for (const [env, expected] of [
    [{ REPAIR_ROUTE: 'sync-api' }, /REPAIR_ROUTE/],
    [{ VISION_ROUTE: 'batch-api' }, /VISION_ROUTE/],
    [{ FIGURE_VLM_ROUTE: 'api' }, /FIGURE_VLM_ROUTE/],
    [{ ROUTE_PREFERENCE: 'batch,api' }, /ROUTE_PREFERENCE excludes/],
    [{ VISION_ROUTE_PREFERENCE: 'api' }, /VISION_ROUTE_PREFERENCE excludes/],
    [{ ROUTE_PREFERENCE: 'subscription,subscription' }, /not a valid route preference/],
    [{ VISION_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'unit-paid' }, /Claude figure vision/],
    [{ FIGURE_VLM_PROVIDER: 'claude', CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth', ANTHROPIC_API_KEY: 'unit-paid' }, /ANTHROPIC_API_KEY/],
    [{ VISION_PROVIDER: 'claude', FIGURE_VLM_PROVIDER: 'openai' }, /disagree/],
    [{ VISION_PROVIDER: 'gemini' }, /unknown provider/],
  ] as const) {
    refusal('openai', env, expected);
  }
  refusal('claude', { CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth', VISION_PROVIDER: 'openai', OPENAI_API_KEY: 'unit-paid' },
    /OpenAI figure vision refuses OPENAI_API_KEY/);

  const narrowed = admitSubscriptionSync('openai', {
    HOME, ROUTE_PREFERENCE: 'batch,subscription', VISION_ROUTE_PREFERENCE: 'api,subscription',
    REPAIR_ROUTE: 'subscription-cli', VISION_ROUTE: 'subscription-cli', FIGURE_VLM_ROUTE: 'subscription',
  });
  assert.equal(narrowed.provider, 'openai');
  const mixed = admitSubscriptionSync('openai', { HOME, VISION_PROVIDER: 'claude', CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth' });
  assert.equal(mixed.visionProvider, 'claude');
  assert.deepEqual(Object.keys(mixed.bindings).sort(), ['claude', 'openai']);
});

test('Codex children keep the admitted login when a paid key appears after admission', async t => {
  withEnv(t, {});
  installSubscriptionPolicy(admitSubscriptionSync('openai'));
  withEnv(t, { OPENAI_API_KEY: 'unit-paid', CODEX_API_KEY: 'unit-paid', ANTHROPIC_API_KEY: 'unit-paid',
    CODEX_HOME: path.join(ROOT, 'late-codex-home') });
  fakeCodex({ output: 'codex answer' });
  fetchCalls = 0;

  const client = new providers.OpenAIProvider();
  assert.equal(client.authMode(), 'codex_cli');
  const response = await client.createMessage('gpt-unit', 10, 'Instructions.',
    [{ role: 'user', content: [{ type: 'input_text', text: 'Payload.' }] }]);
  assert.equal(response.text, 'codex answer');
  const visionResult = await vision.runVision({ provider: vision.resolveVisionProvider(), model: 'gpt-unit',
    maxTokens: 10, system: 'System.', prompt: 'Pick.', imagePaths: [IMAGE] });
  assert.equal(visionResult.route, 'subscription');

  const calls = captures();
  assert.equal(calls.length, 2);
  assert.ok(calls[1].args.includes('--image'));
  for (const call of calls) {
    for (const key of PAID) assert.equal(call.env[key], undefined, key);
    assert.deepEqual(Object.keys(call.env).filter(key => !['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'TZ', 'CODEX_HOME', '__CF_USER_TEXT_ENCODING'].includes(key)), []);
    assert.notEqual(call.env.CODEX_HOME, path.join(ROOT, 'late-codex-home'));
    assert.notEqual(call.env.CODEX_HOME, path.dirname(AUTH_FILE));
    assert.equal(fs.existsSync(call.env.CODEX_HOME), false, 'isolated CODEX_HOME is removed after the call');
    assert.deepEqual(call.auth, { ...LOGIN, OPENAI_API_KEY: null });
  }
  assert.equal(fetchCalls, 0);
});

test('a Codex login that gains an API key after admission fails closed before any child or API call', async t => {
  withEnv(t, {});
  installSubscriptionPolicy(admitSubscriptionSync('openai'));
  writeLogin({ ...LOGIN, OPENAI_API_KEY: 'unit-paid' });
  fakeCodex({});
  fetchCalls = 0;

  const client = new providers.OpenAIProvider();
  assert.equal(client.authMode(), 'none');
  await assert.rejects(client.createMessage('gpt-unit', 10, 'Instructions.', []), /no longer valid/);
  await assert.rejects(client.createVisionViaCodex('gpt-unit', 'Pick.', [IMAGE]), /changed since admission/);
  await assert.rejects(batch.runSync('openai', [item]), /no longer valid/);
  assert.deepEqual(captures(), []);
  assert.equal(fetchCalls, 0);
});

test('a Codex quota failure errors the item without a paid fallback', async t => {
  withEnv(t, {});
  installSubscriptionPolicy(admitSubscriptionSync('openai'));
  withEnv(t, { OPENAI_API_KEY: 'unit-paid' });
  fakeCodex({ fail: 'ERROR: usage limit reached (429 Too Many Requests)' });
  fetchCalls = 0;

  const id = await batch.runSync('openai', [item]);
  const saved = stateMod.getBatchById(stateMod.readState(), id);
  assert.equal(saved?.requests[item.customId].result, 'errored');
  assert.match(String(saved?.requests[item.customId].error), /codex exec failed \(1\).*usage limit/);
  await assert.rejects(vision.runVision({ provider: 'openai', model: 'gpt-unit', maxTokens: 10,
    system: 'System.', prompt: 'Pick.', imagePaths: [IMAGE] }), /usage limit/);
  assert.equal(captures().length, 2);
  for (const call of captures()) assert.equal(call.env.OPENAI_API_KEY, undefined);
  assert.equal(fetchCalls, 0);
});

test('vision refuses a provider the policy did not admit', async t => {
  withEnv(t, {});
  installSubscriptionPolicy(admitSubscriptionSync('openai'));
  withEnv(t, { ANTHROPIC_API_KEY: 'unit-paid', CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth' });
  const sdkCalls = fakeClaudeSdk({ text: 'never' });
  claudeApiCalls = 0;
  assert.equal(vision.resolveVisionProvider(), 'openai');
  await assert.rejects(vision.runVision({ provider: 'claude', model: 'claude-unit', maxTokens: 10,
    system: 'System.', prompt: 'Pick.', imagePaths: [IMAGE] }), /not admitted/);
  await assert.rejects(new providers.ClaudeProvider().createMessageViaCli('claude-unit', 'System.', 'Payload.'), /not admitted/);
  assert.deepEqual(sdkCalls, []);
  assert.equal(claudeApiCalls, 0);
});

test('a Claude-only policy leaves OpenAI with no usable auth, even with a key present', async t => {
  withEnv(t, { CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth' });
  installSubscriptionPolicy(admitSubscriptionSync('claude'));
  withEnv(t, { OPENAI_API_KEY: 'unit-paid' });
  fetchCalls = 0;
  const client = new providers.OpenAIProvider();
  assert.equal(client.authMode(), 'none');
  await assert.rejects(client.createMessage('gpt-unit', 10, 'Instructions.', []), /subscription sync stops/);
  await assert.rejects(client.uploadFile(Buffer.from('x'), 'x.pdf', 'user_data'), /batch mode requires/);
  assert.equal(fetchCalls, 0);
});

test('Claude children receive only the admitted OAuth token after credentials change', async t => {
  withEnv(t, { CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth-admitted' });
  installSubscriptionPolicy(admitSubscriptionSync('claude'));
  withEnv(t, { CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth-changed', ANTHROPIC_API_KEY: 'unit-paid',
    ANTHROPIC_AUTH_TOKEN: 'unit-paid', OPENAI_API_KEY: 'unit-paid' });
  const sdkCalls = fakeClaudeSdk({ text: 'claude answer' });
  claudeApiCalls = 0;

  const response = await new providers.ClaudeProvider().createMessageViaCli('claude-unit', 'System.', 'Payload.');
  assert.equal(response.text, 'claude answer');
  const visionResult = await vision.runVision({ provider: vision.resolveVisionProvider(), model: 'claude-unit',
    maxTokens: 10, system: 'System.', prompt: 'Pick.', imagePaths: [IMAGE] });
  assert.deepEqual([visionResult.provider, visionResult.route], ['claude', 'subscription']);
  assert.equal(sdkCalls.length, 2);
  for (const options of sdkCalls) {
    const env = options.env ?? {};
    assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, 'unit-oauth-admitted');
    for (const key of PAID) assert.equal(env[key], undefined, key);
    assert.deepEqual(Object.keys(env).filter(key => !['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'TZ', 'CLAUDE_CODE_OAUTH_TOKEN', '__CF_USER_TEXT_ENCODING'].includes(key)), []);
  }
  assert.equal(claudeApiCalls, 0);
});

test('a Claude quota failure errors the item without touching the Anthropic API', async t => {
  withEnv(t, { CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth' });
  installSubscriptionPolicy(admitSubscriptionSync('claude'));
  withEnv(t, { ANTHROPIC_API_KEY: 'unit-paid' });
  const sdkCalls = fakeClaudeSdk({ is_error: true, subtype: 'error_during_execution', message: 'rate_limit_error: usage limit reached' });
  claudeApiCalls = 0;
  fetchCalls = 0;

  const id = await batch.runSync('claude', [item]);
  const saved = stateMod.getBatchById(stateMod.readState(), id);
  assert.equal(saved?.requests[item.customId].result, 'errored');
  assert.match(String(saved?.requests[item.customId].error), /usage limit/);
  assert.equal(sdkCalls.length, 1);
  assert.equal(sdkCalls[0].env?.ANTHROPIC_API_KEY, undefined);
  assert.equal(claudeApiCalls, 0);
  assert.equal(fetchCalls, 0);
});

test('subscription children outside a sync policy still never inherit paid keys', async t => {
  installSubscriptionPolicy(null);
  withEnv(t, { CLAUDE_CODE_OAUTH_TOKEN: 'unit-oauth', ANTHROPIC_API_KEY: 'unit-paid', OPENAI_API_KEY: 'unit-paid',
    CODEX_API_KEY: 'unit-paid' });
  const sdkCalls = fakeClaudeSdk({ text: 'claude answer' });
  await new providers.ClaudeProvider().createMessageViaCli('claude-unit', 'System.', 'Payload.');
  assert.equal(sdkCalls[0].env?.CLAUDE_CODE_OAUTH_TOKEN, 'unit-oauth');
  for (const key of PAID) assert.equal(sdkCalls[0].env?.[key], undefined, key);

  fakeCodex({ output: 'vision answer' });
  await new providers.OpenAIProvider().createVisionViaCodex('gpt-unit', 'Pick.', [IMAGE]);
  for (const key of PAID) assert.equal(captures()[0].env[key], undefined, key);
});
