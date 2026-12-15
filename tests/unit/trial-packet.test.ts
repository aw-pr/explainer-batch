import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NormalizedResult } from '../../src/llm-contract';
import type { TrialDeps } from '../../src/trial-packet';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-trial-packet-'));
const production = path.join(temporary, 'production');
Object.assign(process.env, {
  EXPLAINER_OUTPUT_DIR: production,
  EXPLAINER_OBSIDIAN_DIR: production,
  EXPLAINER_STATE_FILE: path.join(production, 'state.json'),
  WEBSITE_REPO: production,
});
globalThis.fetch = (async () => { throw new Error('No network in trial packet unit tests'); }) as typeof fetch;
const { runTrialCli, cryptoShuffle, TRIAL_LABELS } = require('../../src/trial-packet') as typeof import('../../src/trial-packet');
after(() => fs.rmSync(temporary, { recursive: true, force: true }));

const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/v2/governed-agents.model-output.json'), 'utf8');
let round = 0;

function workspace(sourceText: string | Buffer = 'Synthetic paper text.\n') {
  const dir = fs.mkdtempSync(path.join(temporary, `case-${++round}-`));
  const source = path.join(dir, 'paper.txt');
  fs.writeFileSync(source, sourceText);
  const out = path.join(dir, 'packet');
  const args = ['--provider', 'openai', '--model', 'unit-model', '--source', source, '--max-tokens', '2048', '--out', out];
  return { dir, source, out, args };
}

function receipt(n: number, overrides: Partial<NormalizedResult> = {}): NormalizedResult {
  return {
    provider: 'openai', route: 'subscription-cli', stage: 'synthesis', model: 'unit-model',
    customId: 'unit', attemptId: `unit-attempt-${n}`, finishReason: 'stop', text: fixture,
    usage: { in: 3, out: 4, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' },
    ...overrides,
  } as NormalizedResult;
}

function harness(respond: (n: number) => Promise<NormalizedResult> = async n => receipt(n)) {
  const seen = { factory: 0, calls: 0, envLoads: 0, lines: [] as string[] };
  const deps: TrialDeps = {
    loadEnv: () => { seen.envLoads++; },
    createGenerator: async () => {
      seen.factory++;
      return async () => respond(++seen.calls);
    },
    shuffleLabels: () => ['C', 'A', 'D', 'B'],
    today: () => '2026-12-15',
    productionDirs: async () => [production],
  };
  const io = { log: (line: string) => { seen.lines.push(line); }, error: (line: string) => { seen.lines.push(line); } };
  return { seen, run: (argv: string[]) => runTrialCli(argv, deps, io) };
}

test('trial plan reports two calls and the advisory ceiling without login or writes', async () => {
  const { out, args } = workspace();
  const { seen, run } = harness();
  assert.equal(await run(args), 0);
  const log = seen.lines.join('\n');
  assert.match(log, /2 synthesis calls/);
  assert.match(log, /2048 output tokens per call \(advisory/);
  assert.match(log, /--execute/);
  assert.deepEqual([seen.factory, seen.calls, seen.envLoads], [0, 0, 0]);
  assert.equal(fs.existsSync(out), false);
});

test('trial refuses a blank, missing or non-UTF-8 source before any call', async () => {
  for (const text of ['', '  \n\t\n', Buffer.from([0xff, 0xfe, 0x00, 0x41])]) {
    const { out, args } = workspace(text);
    const { seen, run } = harness();
    assert.equal(await run([...args, '--execute']), 1);
    assert.match(seen.lines.join('\n'), /INVALID_TRIAL_SOURCE/);
    assert.deepEqual([seen.factory, seen.envLoads], [0, 0]);
    assert.equal(fs.existsSync(out), false);
  }
  const { dir, args } = workspace();
  const { seen, run } = harness();
  assert.equal(await run([...args.slice(0, 5), path.join(dir, 'absent.txt'), ...args.slice(6), '--execute']), 1);
  assert.match(seen.lines.join('\n'), /INVALID_TRIAL_SOURCE/);
  assert.equal(seen.factory, 0);
});

test('trial refuses an invalid provider, unknown or duplicate flags and bad limits', async () => {
  const { out, args } = workspace();
  const cases: Array<[string[], RegExp]> = [
    [[...args.slice(0, 1), 'gemini', ...args.slice(2)], /INVALID_TRIAL_PROVIDER/],
    [args.slice(2), /TRIAL_USAGE: missing --provider/],
    [[...args, '--model', 'other'], /TRIAL_USAGE: --model was given more than once/],
    [[...args, '--execute', '--execute'], /TRIAL_USAGE/],
    [[...args, '--dry-run'], /TRIAL_USAGE: unknown argument/],
    [[...args.slice(0, 7), '-5', ...args.slice(8)], /INVALID_TRIAL_MAX_TOKENS|TRIAL_USAGE/],
    [[...args.slice(0, 7), '1.5', ...args.slice(8)], /INVALID_TRIAL_MAX_TOKENS/],
    [[...args.slice(0, 3), '  ', ...args.slice(4)], /INVALID_TRIAL_MODEL/],
  ];
  for (const [argv, expected] of cases) {
    const { seen, run } = harness();
    assert.equal(await run([...argv, '--execute']), 1, argv.join(' '));
    assert.match(seen.lines.join('\n'), expected);
    assert.equal(seen.factory, 0);
    assert.equal(fs.existsSync(out), false);
  }
});

test('trial refuses an existing destination, a missing parent and a production directory', async () => {
  const { dir, out, args } = workspace();
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'keep.txt'), 'operator file');
  const existing = harness();
  assert.equal(await existing.run([...args, '--execute']), 1);
  assert.match(existing.seen.lines.join('\n'), /TRIAL_OUTPUT_EXISTS/);
  assert.equal(existing.seen.factory, 0);
  assert.deepEqual(fs.readdirSync(out), ['keep.txt']);

  const empty = path.join(dir, 'empty');
  fs.mkdirSync(empty);
  const emptyRun = harness();
  assert.equal(await emptyRun.run([...args.slice(0, 9), empty, '--execute']), 1);
  assert.match(emptyRun.seen.lines.join('\n'), /TRIAL_OUTPUT_EXISTS/);

  const orphan = harness();
  assert.equal(await orphan.run([...args.slice(0, 9), path.join(dir, 'no', 'packet'), '--execute']), 1);
  assert.match(orphan.seen.lines.join('\n'), /TRIAL_OUTPUT_PARENT/);

  fs.mkdirSync(production, { recursive: true });
  const inside = path.join(production, 'packet');
  const prod = harness();
  assert.equal(await prod.run([...args.slice(0, 9), inside, '--execute']), 1);
  assert.match(prod.seen.lines.join('\n'), /TRIAL_OUTPUT_PRODUCTION/);
  assert.equal(prod.seen.factory, 0);
  assert.equal(fs.existsSync(inside), false);
  fs.rmSync(production, { recursive: true, force: true });
});

test('trial reports an admission refusal and removes the reservation', async () => {
  const { dir, out, args } = workspace();
  const lines: string[] = [];
  const deps: TrialDeps = {
    loadEnv: () => {}, shuffleLabels: () => ['A', 'B', 'C', 'D'], today: () => '2026-12-15',
    productionDirs: async () => [production],
    createGenerator: async () => { throw new Error('openai sync needs a Codex ChatGPT login.'); },
  };
  const io = { log: (line: string) => { lines.push(line); }, error: (line: string) => { lines.push(line); } };
  assert.equal(await runTrialCli([...args, '--execute'], deps, io), 1);
  assert.match(lines.join('\n'), /TRIAL_ADMISSION_REFUSED: openai sync needs a Codex ChatGPT login/);
  assert.equal(fs.existsSync(out), false);
  assert.deepEqual(fs.readdirSync(dir), ['paper.txt']);
});

test('trial leaves nothing behind when the second generation fails after the first result', async () => {
  const { dir, out, args } = workspace();
  const { seen, run } = harness(async n => {
    if (n === 2) throw Object.assign(new Error('quota exhausted for unit-attempt-1'), { code: 'SUBSCRIPTION_LIMIT' });
    return receipt(n);
  });
  assert.equal(await run([...args, '--execute']), 1);
  const log = seen.lines.join('\n');
  assert.match(log, /SUBSCRIPTION_LIMIT/);
  assert.doesNotMatch(log, /unit-attempt|Governed/);
  assert.equal(seen.calls, 2);
  assert.equal(fs.existsSync(out), false);
  assert.deepEqual(fs.readdirSync(dir), ['paper.txt']);
});

test('trial refuses an incomplete or reused receipt and stops early on truncation', async () => {
  const truncated = workspace();
  const cut = harness(async n => receipt(n, {
    finishReason: 'length', text: undefined, error: { code: 'OUTPUT_TRUNCATED', message: 'cut', retryable: false },
  } as Partial<NormalizedResult>));
  assert.equal(await cut.run([...truncated.args, '--execute']), 1);
  assert.match(cut.seen.lines.join('\n'), /TRIAL_INCOMPLETE_RECEIPT/);
  assert.equal(cut.seen.calls, 1);
  assert.equal(fs.existsSync(truncated.out), false);

  const reused = workspace();
  const twice = harness(async () => receipt(1));
  assert.equal(await twice.run([...reused.args, '--execute']), 1);
  assert.match(twice.seen.lines.join('\n'), /TRIAL_RECEIPT_MISMATCH/);
  assert.doesNotMatch(twice.seen.lines.join('\n'), /unit-attempt/);
  assert.equal(fs.existsSync(reused.out), false);
});

test('trial writes a blind reader packet and a restricted private audit', async () => {
  const { dir, out, args } = workspace();
  const { seen, run } = harness();
  assert.equal(await run([...args, '--execute']), 0);
  assert.equal(seen.envLoads, 1);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['packet', 'paper.txt']);
  assert.deepEqual(fs.readdirSync(out).sort(), ['private', 'reader']);
  assert.deepEqual(fs.readdirSync(path.join(out, 'private')), ['audit.json']);
  assert.equal(fs.statSync(path.join(out, 'private')).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(out, 'private', 'audit.json')).mode & 0o777, 0o600);
  const audit = JSON.parse(fs.readFileSync(path.join(out, 'private', 'audit.json'), 'utf8'));
  assert.equal(audit.date, '2026-12-15');
  assert.deepEqual(audit.receipts.map((r: NormalizedResult) => r.attemptId), ['unit-attempt-1', 'unit-attempt-2']);
  assert.deepEqual([audit.key.C.prompt, audit.key.C.policy, audit.key.B.prompt, audit.key.B.policy],
    ['default', 'strict', 'relaxed', 'advisory']);
  const reader = fs.readFileSync(path.join(out, 'reader', 'articles.json'), 'utf8')
    + fs.readFileSync(path.join(out, 'reader', 'scores.json'), 'utf8');
  assert.doesNotMatch(reader, /unit-model|unit-attempt|subscription-cli|strict|advisory|relaxed|sha256/i);
  assert.doesNotMatch(seen.lines.join('\n'), /unit-attempt|Governed/);
});

test('label shuffle is a fresh permutation of A to D', () => {
  const orders = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const labels = cryptoShuffle(TRIAL_LABELS);
    assert.deepEqual([...labels].sort(), ['A', 'B', 'C', 'D']);
    orders.add(labels.join(''));
  }
  assert.ok(orders.size > 1);
  assert.deepEqual(TRIAL_LABELS, ['A', 'B', 'C', 'D']);
});
