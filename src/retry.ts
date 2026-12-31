import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { readState, getBatchById, type BatchState, type RequestState, type State } from './state';
import { plannedSyncModels, requestToInputItem, runSync } from './batch';
import { INPUT_DIR } from './output';
import type { InputItem } from './preprocess';
import type { ProviderName } from './providers';

/**
 * Explicit retry of the failed local PDFs of one ended subscription sync run.
 * Only rows that the run itself recorded as errored, with no saved artefact
 * and a recorded PDF digest, are retried, from the same recorded filenames,
 * ids and directives, into one new child run that carries `retryOf`.
 */

export type RetryRefusalCode = 'RETRY_INELIGIBLE' | 'RETRY_SOURCE_CHANGED' | 'RETRY_ALREADY_STARTED';

export class RetryRefusal extends Error {
  constructor(readonly code: RetryRefusalCode, detail: string) {
    super(`${code}: ${detail}`);
    this.name = 'RetryRefusal';
  }
}

const SHA256_HEX = /^[0-9a-f]{64}$/;

export type RetryRow = readonly [customId: string, request: RequestState];

export function retryChildOf(state: State, parentId: string): BatchState | undefined {
  return state.batches.find(batch => batch.retryOf === parentId);
}

function refuseStartedChild(state: State, parentId: string): void {
  const child = retryChildOf(state, parentId);
  if (child) {
    throw new RetryRefusal('RETRY_ALREADY_STARTED',
      `${parentId} already has retry run ${child.id} (${child.status}); a run is retried at most once.`);
  }
}

function isRetryable(req: RequestState): boolean {
  return req.type === 'explainer' && req.result === 'errored' && req.output === null
    && req.editorial === undefined && req.destinations === undefined;
}

/** Selects the rows to retry from a recorded run, or refuses the whole run. */
export function selectRetryRows(parent: BatchState | undefined, provider: ProviderName, parentId: string): RetryRow[] {
  const ineligible = (why: string) => new RetryRefusal('RETRY_INELIGIBLE', `${parentId} ${why}`);
  if (!parent) throw ineligible('is not a recorded run in state.');
  if (parent.status !== 'ended') throw ineligible(`is ${parent.status}, not ended; its outcome is not yet known.`);
  if (parent.provider !== provider) {
    throw ineligible(`was recorded for provider ${parent.provider ?? '(unrecorded)'}, not ${provider}.`);
  }
  if (parent.subscription_sync !== true) {
    throw ineligible('is not recorded as an admitted subscription sync run; older and API runs are not retried.');
  }
  const rows = Object.entries(parent.requests);
  if (rows.some(([, req]) => req.type === 'lane') || parent.lane_model !== undefined) {
    throw ineligible('used OpenAI lanes; only lane-free runs are retried.');
  }
  const pending = rows.filter(([, req]) => req.result === 'pending').map(([id]) => id);
  if (pending.length) throw ineligible(`still has pending requests (${pending.join(', ')}).`);
  const remote = rows.filter(([, req]) => req.source?.kind !== 'local_pdf').map(([id]) => id);
  if (remote.length) throw ineligible(`contains requests that are not local PDFs (${remote.join(', ')}); URLs are never retried.`);

  const selected = rows.filter(([, req]) => isRetryable(req));
  if (!selected.length) throw ineligible('has no failed local PDF without a saved article.');
  const digestless = selected.filter(([, req]) => !SHA256_HEX.test(req.pdfSha256 ?? '')).map(([id]) => id);
  if (digestless.length) {
    throw ineligible(`has failed requests with no recorded PDF digest (${digestless.join(', ')}); refusing the whole run.`);
  }
  return selected;
}

/** Refuses when the current configuration would not reproduce the recorded run's settings. */
export function assertNoSettingsDrift(parent: BatchState, provider: ProviderName): void {
  const planned = plannedSyncModels(provider);
  if (planned.lanes) {
    throw new RetryRefusal('RETRY_INELIGIBLE',
      `${parent.id} ran without lanes but OPENAI_USE_LANES is on; unset it to retry.`);
  }
  const drift = (['model', 'synthesis_model', 'lane_model'] as const)
    .filter(field => parent[field] !== planned[field])
    .map(field => `${field} ${parent[field] ?? '(none)'} → ${planned[field] ?? '(none)'}`);
  if (drift.length) {
    throw new RetryRefusal('RETRY_INELIGIBLE',
      `${parent.id} was recorded with different models (${drift.join('; ')}); restore the recorded models to retry.`);
  }
}

function isInside(dir: string, target: string): boolean {
  const relative = path.relative(dir, target);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** Resolves a recorded filename to a file directly inside `inputDir`, never elsewhere. */
export function resolveRecordedPdf(customId: string, req: RequestState, inputDir: string): string {
  const filename = req.source?.filename ?? req.input;
  const escape = () => new RetryRefusal('RETRY_INELIGIBLE',
    `${customId} records ${JSON.stringify(filename)}, which is not a PDF filename inside the input directory.`);
  if (typeof filename !== 'string' || filename !== req.input || filename !== path.basename(filename)
    || filename.includes('\\') || !/\.pdf$/i.test(filename)) {
    throw escape();
  }
  const root = path.resolve(inputDir);
  const filePath = path.resolve(root, filename);
  if (!isInside(root, filePath)) throw escape();
  let real: string;
  try {
    real = fs.realpathSync(filePath);
  } catch {
    throw new RetryRefusal('RETRY_SOURCE_CHANGED', `${customId}: ${filename} is missing from the input directory.`);
  }
  if (!isInside(fs.realpathSync(root), real)) throw escape();
  if (!fs.statSync(real).isFile()) {
    throw new RetryRefusal('RETRY_SOURCE_CHANGED', `${customId}: ${filename} is no longer a file.`);
  }
  return filePath;
}

/**
 * Reads every selected PDF once and checks it against its recorded digest
 * before any work is reserved. Claude is sent exactly these bytes; the Codex
 * route is sent the path and reads the file itself when the paper runs.
 */
export function loadRetrySources(rows: readonly RetryRow[], inputDir: string): InputItem[] {
  const resolved = rows.map(([customId, req]) => ({ customId, req, filePath: resolveRecordedPdf(customId, req, inputDir) }));
  return resolved.map(({ customId, req, filePath }) => {
    let bytes: Buffer;
    try {
      bytes = fs.readFileSync(filePath);
    } catch {
      throw new RetryRefusal('RETRY_SOURCE_CHANGED', `${customId}: ${req.input} could not be read.`);
    }
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    if (digest !== req.pdfSha256) {
      throw new RetryRefusal('RETRY_SOURCE_CHANGED',
        `${customId}: ${req.input} has changed since the recorded run (sha256 ${digest} ≠ ${req.pdfSha256}).`);
    }
    return {
      ...requestToInputItem(customId, req),
      source: { kind: 'local_pdf' as const, filename: req.input, filePath },
      filePath,
      base64Data: bytes.toString('base64'),
    };
  });
}

function sameSelection(a: readonly RetryRow[], b: readonly RetryRow[]): boolean {
  return a.length === b.length && a.every(([id, req], i) => b[i][0] === id && b[i][1].pdfSha256 === req.pdfSha256);
}

/** Validates a retry against current state and sources without reserving anything. */
export function planRetry(state: State, provider: ProviderName, parentId: string, inputDir: string = INPUT_DIR): {
  rows: RetryRow[];
  items: InputItem[];
  guard: (fresh: State) => void;
} {
  refuseStartedChild(state, parentId);
  const parent = getBatchById(state, parentId);
  const rows = selectRetryRows(parent, provider, parentId);
  assertNoSettingsDrift(parent!, provider);
  const items = loadRetrySources(rows, inputDir);
  const guard = (fresh: State) => {
    refuseStartedChild(fresh, parentId);
    const current = selectRetryRows(getBatchById(fresh, parentId), provider, parentId);
    if (!sameSelection(rows, current)) {
      throw new RetryRefusal('RETRY_INELIGIBLE', `${parentId} changed while the retry was being prepared; run it again.`);
    }
  };
  return { rows, items, guard };
}

/**
 * Retries the failed local PDFs of `parentId` in a new child run. The child
 * is reserved under the state lock before any model call, so a second
 * launcher (or one after a crash) sees it and refuses.
 */
export async function retryFailedPdfs(provider: ProviderName, parentId: string): Promise<string> {
  const { items, guard } = planRetry(readState(), provider, parentId);
  console.log(`  Retrying ${items.length} failed PDF(s) from ${parentId}: ${items.map(item => item.input).join(', ')}`);
  return runSync(provider, items, { parentId, guard });
}
