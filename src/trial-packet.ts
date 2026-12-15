import { createHash, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as env from './env';
import type { BlindRow, TrialAudit, TrialLabel, TrialRequest } from './editorial-trial';
import type { NormalizedResult } from './llm-contract';
import type { TrialGenerator, TrialProvider } from './trial-subscription';

export const TRIAL_CALLS = 2;
export const TRIAL_LABELS: readonly TrialLabel[] = ['A', 'B', 'C', 'D'];

export interface TrialArgs {
  provider: TrialProvider;
  model: string;
  sourcePath: string;
  maxTokens: number;
  out: string;
  execute: boolean;
}

export interface TrialSource {
  path: string;
  text: string;
  sha256: string;
}

export interface ReaderScore {
  clarity: null;
  specificity: null;
  repetition: null;
  usefulness: null;
  unsupportedClaims: [];
  missingCaveats: [];
  evidence: [];
}

export interface TrialPacket {
  articles: BlindRow[];
  scores: Record<TrialLabel, ReaderScore>;
  audit: { date: string; sourceSha256: string; receipts: NormalizedResult[]; key: Record<TrialLabel, TrialAudit> };
}

export interface TrialDeps {
  loadEnv: () => void;
  createGenerator: (provider: TrialProvider, model: string) => Promise<TrialGenerator>;
  shuffleLabels: () => TrialLabel[];
  today: () => string;
  productionDirs: () => Promise<string[]>;
}

export class TrialPacketError extends Error {
  constructor(readonly code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'TrialPacketError';
  }
}

const VALUE_FLAGS = ['--provider', '--model', '--source', '--max-tokens', '--out'] as const;
type ValueFlag = typeof VALUE_FLAGS[number];
const EXECUTE_FLAG = '--execute';

export function parseTrialArgs(argv: readonly string[]): TrialArgs {
  const values = new Map<ValueFlag, string>();
  let execute = false;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === EXECUTE_FLAG) {
      if (execute) throw new TrialPacketError('TRIAL_USAGE', `${EXECUTE_FLAG} was given more than once.`);
      execute = true;
      continue;
    }
    if (!(VALUE_FLAGS as readonly string[]).includes(flag)) {
      throw new TrialPacketError('TRIAL_USAGE', `unknown argument ${JSON.stringify(flag)}.`);
    }
    const name = flag as ValueFlag;
    if (values.has(name)) throw new TrialPacketError('TRIAL_USAGE', `${name} was given more than once.`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new TrialPacketError('TRIAL_USAGE', `${name} needs a value.`);
    values.set(name, value);
    i++;
  }
  const missing = VALUE_FLAGS.filter(flag => !values.has(flag));
  if (missing.length) throw new TrialPacketError('TRIAL_USAGE', `missing ${missing.join(', ')}.`);

  const provider = values.get('--provider')!;
  if (provider !== 'openai' && provider !== 'claude') {
    throw new TrialPacketError('INVALID_TRIAL_PROVIDER', '--provider must be openai or claude.');
  }
  const model = values.get('--model')!;
  if (model.trim() === '') throw new TrialPacketError('INVALID_TRIAL_MODEL', '--model must name a synthesis model.');
  const sourcePath = values.get('--source')!;
  if (sourcePath.trim() === '') throw new TrialPacketError('INVALID_TRIAL_SOURCE', '--source must name a text file.');
  const rawTokens = values.get('--max-tokens')!;
  const maxTokens = Number(rawTokens);
  if (!/^[1-9][0-9]*$/.test(rawTokens) || !Number.isSafeInteger(maxTokens)) {
    throw new TrialPacketError('INVALID_TRIAL_MAX_TOKENS', '--max-tokens must be a positive whole number.');
  }
  const out = values.get('--out')!;
  if (out.trim() === '') throw new TrialPacketError('TRIAL_USAGE', '--out must name a new directory.');
  return { provider, model, sourcePath: path.resolve(sourcePath), maxTokens, out: path.resolve(out), execute };
}

export function readTrialSource(sourcePath: string): TrialSource {
  let bytes: Buffer;
  try {
    if (!fs.statSync(sourcePath).isFile()) throw new Error('not a file');
    bytes = fs.readFileSync(sourcePath);
  } catch {
    throw new TrialPacketError('INVALID_TRIAL_SOURCE', `${sourcePath} is not a readable file.`);
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new TrialPacketError('INVALID_TRIAL_SOURCE', `${sourcePath} is not UTF-8 text.`);
  }
  if (text.includes('\u0000')) throw new TrialPacketError('INVALID_TRIAL_SOURCE', `${sourcePath} is not a text file.`);
  if (text.trim() === '') throw new TrialPacketError('INVALID_TRIAL_SOURCE', `${sourcePath} has no text.`);
  return { path: sourcePath, text, sha256: createHash('sha256').update(text, 'utf8').digest('hex') };
}

function pathExists(target: string): boolean {
  try {
    fs.lstatSync(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export function checkFreshDestination(out: string): void {
  if (pathExists(out)) throw new TrialPacketError('TRIAL_OUTPUT_EXISTS', `${out} already exists; choose a new directory.`);
  const parent = path.dirname(out);
  let parentIsDirectory = false;
  try {
    parentIsDirectory = fs.statSync(parent).isDirectory();
  } catch {
    parentIsDirectory = false;
  }
  if (!parentIsDirectory) throw new TrialPacketError('TRIAL_OUTPUT_PARENT', `${parent} is not an existing directory.`);
}

function canonical(target: string): string {
  let existing = path.resolve(target);
  const rest: string[] = [];
  while (!pathExists(existing) && path.dirname(existing) !== existing) {
    rest.unshift(path.basename(existing));
    existing = path.dirname(existing);
  }
  try {
    return path.join(fs.realpathSync(existing), ...rest);
  } catch {
    return path.resolve(target);
  }
}

function isWithin(child: string, parent: string): boolean {
  const relative = path.relative(canonical(parent), canonical(child));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function checkOutsideProduction(out: string, productionDirs: readonly string[]): void {
  const clash = productionDirs.find(dir => isWithin(out, dir));
  if (clash) {
    throw new TrialPacketError('TRIAL_OUTPUT_PRODUCTION', `${out} is inside a production destination (${clash}); choose a private directory.`);
  }
}

export function planText(args: TrialArgs, source: TrialSource): string {
  return [
    'Editorial trial plan (nothing sent, no login, nothing written):',
    `  provider:   ${args.provider} subscription, model ${args.model}`,
    `  source:     ${source.path} (${source.text.length} characters, sha256 ${source.sha256})`,
    `  generation: ${TRIAL_CALLS} synthesis calls (default and relaxed prompts), text only, no repair or vision`,
    `  ceiling:    ${args.maxTokens} output tokens per call (advisory, passed to the subscription CLI, not a hard cap)`,
    `  treatments: each draft finalised under strict and advisory style policy, giving 4 blind labels A-D`,
    `  output:     ${args.out}/reader (share) and ${args.out}/private (keep until scoring ends)`,
    'Re-run with --execute to spend subscription capacity on these calls.',
  ].join('\n');
}

export function cryptoShuffle<T>(items: readonly T[]): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function blankScore(): ReaderScore {
  return {
    clarity: null, specificity: null, repetition: null, usefulness: null,
    unsupportedClaims: [], missingCaveats: [], evidence: [],
  };
}

export const defaultTrialDeps: TrialDeps = {
  loadEnv: () => env.loadDotEnv(),
  createGenerator: async (provider, model) => (await import('./trial-subscription')).createTrialGenerator(provider, model),
  shuffleLabels: () => cryptoShuffle(TRIAL_LABELS),
  today: () => new Date().toISOString().slice(0, 10),
  productionDirs: async () => {
    const output = await import('./output');
    return [output.OUTPUT_DIR, output.INPUT_DIR, output.WEBSITE_REPO_ROOT, output.OBSIDIAN_MIRROR_DIR]
      .filter((dir): dir is string => typeof dir === 'string');
  },
};

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(code) ? code : 'TRIAL_FAILED';
}

async function generatePacket(args: TrialArgs, source: TrialSource, deps: TrialDeps): Promise<TrialPacket> {
  let generator: TrialGenerator;
  try {
    generator = await deps.createGenerator(args.provider, args.model);
  } catch (error) {
    const code = errorCode(error);
    const reason = error instanceof Error ? error.message.replace(new RegExp(`^${code}: `), '') : 'admission failed.';
    throw new TrialPacketError(code === 'TRIAL_FAILED' ? 'TRIAL_ADMISSION_REFUSED' : code, reason);
  }
  const { comparePaper } = await import('./editorial-trial');
  const { checkResult } = await import('./llm-contract');
  const receipts: NormalizedResult[] = [];
  const date = deps.today();

  const generate = async (request: TrialRequest): Promise<NormalizedResult> => {
    if (receipts.length >= TRIAL_CALLS) throw new TrialPacketError('TRIAL_EXTRA_CALL', 'the trial asked for more than two generations.');
    if (request.source !== source.text) throw new TrialPacketError('TRIAL_SOURCE_CHANGED', 'a generation request carried altered source text.');
    const receipt = checkResult(await generator(request));
    receipts.push(receipt);
    if (receipt.finishReason !== 'stop') {
      throw new TrialPacketError('TRIAL_INCOMPLETE_RECEIPT', `a generation ended with ${receipt.finishReason}.`);
    }
    return receipt;
  };

  const { blind, key } = await comparePaper({
    source: source.text, model: args.model, maxTokens: args.maxTokens, date,
    generate, labels: deps.shuffleLabels(), expectedProvider: args.provider,
  });

  const attempts = new Set(receipts.map(receipt => receipt.attemptId));
  const complete = receipts.length === TRIAL_CALLS && attempts.size === TRIAL_CALLS
    && receipts.every(receipt => receipt.finishReason === 'stop')
    && TRIAL_LABELS.every(label => attempts.has(key[label]?.attemptId))
    && blind.map(row => row.label).join('') === TRIAL_LABELS.join('');
  if (!complete) throw new TrialPacketError('TRIAL_RECEIPT_INCOMPLETE', 'the trial needs two complete, distinct generation receipts.');

  return {
    articles: blind,
    scores: Object.fromEntries(TRIAL_LABELS.map(label => [label, blankScore()])) as Record<TrialLabel, ReaderScore>,
    audit: { date, sourceSha256: source.sha256, receipts, key },
  };
}

function writeJson(file: string, value: unknown, mode: number): void {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode });
  fs.chmodSync(file, mode);
}

function stagePacket(staging: string, packet: TrialPacket): void {
  const reader = path.join(staging, 'reader');
  const privateDir = path.join(staging, 'private');
  fs.mkdirSync(reader, { mode: 0o755 });
  fs.mkdirSync(privateDir, { mode: 0o700 });
  fs.chmodSync(reader, 0o755);
  fs.chmodSync(privateDir, 0o700);
  writeJson(path.join(reader, 'articles.json'), packet.articles, 0o644);
  writeJson(path.join(reader, 'scores.json'), packet.scores, 0o644);
  writeJson(path.join(privateDir, 'audit.json'), packet.audit, 0o600);
  fs.chmodSync(staging, 0o755);
}

/**
 * Reserves the fresh destination, generates the packet in a sibling staging
 * directory and moves it into place only when everything is written. Any
 * failure or interrupt removes the reservation and the staging directory, so
 * a failed run leaves nothing behind.
 */
export async function executeTrial(args: TrialArgs, source: TrialSource, deps: TrialDeps = defaultTrialDeps): Promise<void> {
  deps.loadEnv();
  checkOutsideProduction(args.out, await deps.productionDirs());
  checkFreshDestination(args.out);

  try {
    fs.mkdirSync(args.out, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new TrialPacketError('TRIAL_OUTPUT_EXISTS', `${args.out} already exists; choose a new directory.`);
    }
    throw error;
  }
  let staging: string | null = null;
  let published = false;
  const cleanup = () => {
    if (published) return;
    if (staging) fs.rmSync(staging, { recursive: true, force: true });
    try { fs.rmdirSync(args.out); } catch { /* reservation already gone or no longer ours */ }
  };
  const interrupted = () => {
    cleanup();
    process.exit(130);
  };
  process.once('SIGINT', interrupted);
  process.once('SIGTERM', interrupted);
  try {
    staging = fs.mkdtempSync(path.join(path.dirname(args.out), `.${path.basename(args.out)}.staging-`));
    const packet = await generatePacket(args, source, deps);
    stagePacket(staging, packet);
    fs.renameSync(staging, args.out);
    published = true;
  } finally {
    process.removeListener('SIGINT', interrupted);
    process.removeListener('SIGTERM', interrupted);
    cleanup();
  }
}

export interface TrialIo {
  log: (line: string) => void;
  error: (line: string) => void;
}

const consoleIo: TrialIo = { log: line => console.log(line), error: line => console.error(line) };

/**
 * CLI body for `npm run trial`. Validates every argument, the source and the
 * destination before anything else; without --execute it only prints the
 * plan. Returns the process exit code.
 */
export async function runTrialCli(argv: readonly string[], deps: TrialDeps = defaultTrialDeps, io: TrialIo = consoleIo): Promise<number> {
  let args: TrialArgs;
  let source: TrialSource;
  try {
    args = parseTrialArgs(argv);
    source = readTrialSource(args.sourcePath);
    checkFreshDestination(args.out);
  } catch (error) {
    io.error(`editorial trial refused: ${error instanceof TrialPacketError ? error.message : errorCode(error)}`);
    io.error('usage: npm run trial -- --provider openai|claude --model <id> --source <text file> --max-tokens <n> --out <new dir> [--execute]');
    return 1;
  }

  io.log(planText(args, source));
  if (!args.execute) return 0;

  try {
    await executeTrial(args, source, deps);
  } catch (error) {
    io.error(`editorial trial failed: ${error instanceof TrialPacketError ? error.message : errorCode(error)}`);
    return 1;
  }
  io.log(`Reader packet: ${path.join(args.out, 'reader')} (labels A-D, blank scores)`);
  io.log(`Private key and receipts: ${path.join(args.out, 'private', 'audit.json')} (do not share until scoring ends)`);
  return 0;
}
