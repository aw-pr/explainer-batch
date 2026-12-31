import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type Anthropic from '@anthropic-ai/sdk';
import {
  readState, mergeBatch, insertBatchUnder, mergeOpenAIFileCache, getBatchById, getLatestPendingBatchByProvider,
  type BatchState, type RequestState, type State,
} from './state';
import { buildSystemPrompt, buildUserInstruction } from './prompt';
import { saveRawOutput, OUTPUT_DIR, locateLeadFigure } from './output';
import { finalizeResult, type FinalizeContext } from './finalize';
import type { ModelStatus, NormalizedResult, Route, TokenUsage } from './llm-contract';
import { exportHtmlForJsonFiles } from './html-export';
import { calcCost, formatUsd } from './pricing';
import { costCall, knownInputTokens, summariseLedger, type LedgerEntry } from './cost-ledger';
import { compareReturnedModel } from './batch-usage';
import { auxiliaryCostLines } from './auxiliary-costs';
import { observeVisionCalls, type ReturnedVisionCall } from './vision';
import { loadModelRegistry } from './model-registry';
import { getModelConfig, OPENAI_LANES, laneCustomId, parseLaneCustomId, type OpenAILane } from './model-config';
import type { InputItem } from './preprocess';
import { ClaudeProvider, OpenAIProvider, detectClaudeAuthMode, isFatalHttpError, openAIJsonSchemaFormat, type ClaudeAuthMode, type ProviderName, type ProviderMessageResponse, type ProviderBatchStatus } from './providers';
import { wireSchema, structuredOutputEnabled } from './wire-schema';
import { activeSubscriptionPolicy } from './sync-policy';
import { savedEditorialProfile, selectedEditorialProfile, type EditorialProfile } from './editorial-profile';

// Optional shared batch-dashboard integration. Defaults to `<repo>/jobs`;
// override with EXPLAINER_JOBS_DIR. Job-file writes are best-effort: if the
// directory cannot be created/written (e.g. not using the dashboard), the
// pipeline continues unaffected.
const JOBS_DIR = process.env.EXPLAINER_JOBS_DIR
  ? path.resolve(process.env.EXPLAINER_JOBS_DIR)
  : path.join(__dirname, '..', 'jobs');

// Polling: check once immediately (a re-poll of a finished batch should not
// wait), then a longer initial window, then every 30s. Providers allow up to
// 24h per batch; the total budget stops a stuck loop holding a terminal
// forever - the batch id stays in state.json, so polling can simply re-run.
const POLL_INITIAL_WAIT_MS = 3 * 60_000;
const POLL_INTERVAL_MS = 30_000;
const POLL_SYNTH_INITIAL_WAIT_MS = 90_000; // synthesis batches are smaller/faster
const POLL_MAX_TOTAL_MS = 12 * 60 * 60_000;
const POLL_MAX_CONSECUTIVE_ERRORS = 5;
const POLL_ERROR_BACKOFF_CAP_MS = 8 * 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export async function pollUntilEnded(
  label: string,
  initialWaitMs: number,
  fetchStatus: () => Promise<ProviderBatchStatus>,
): Promise<void> {
  const startedAt = Date.now();
  let consecutiveErrors = 0;
  let checkedOnce = false;

  while (true) {
    if (Date.now() - startedAt > POLL_MAX_TOTAL_MS) {
      throw new Error(
        `${label} polling gave up after ${Math.round(POLL_MAX_TOTAL_MS / 3_600_000)}h; ` +
        're-run poll later to resume (the batch id is saved in state.json).'
      );
    }

    try {
      const snapshot = await fetchStatus();
      consecutiveErrors = 0;
      const counts = snapshot.counts;
      console.log(`  ${label} status: ${snapshot.status} (processing: ${counts.processing}, succeeded: ${counts.succeeded}, errored: ${counts.errored})`);
      if (snapshot.status === 'ended') return;
    } catch (error) {
      consecutiveErrors += 1;
      const message = error instanceof Error ? error.message : String(error);
      if (isFatalHttpError(error)) {
        throw new Error(`${label} status polling failed and cannot succeed on retry: ${message}`);
      }
      if (consecutiveErrors > POLL_MAX_CONSECUTIVE_ERRORS) {
        throw new Error(`${label} status polling failed ${consecutiveErrors} times in a row: ${message}`);
      }
      const backoffMs = Math.min(POLL_INTERVAL_MS * 2 ** (consecutiveErrors - 1), POLL_ERROR_BACKOFF_CAP_MS);
      console.warn(`  ${label} status check failed (${consecutiveErrors}/${POLL_MAX_CONSECUTIVE_ERRORS}): ${message}; retrying in ${Math.round(backoffMs / 1000)}s`);
      await sleep(backoffMs);
      continue;
    }

    const waitMs = checkedOnce ? POLL_INTERVAL_MS : initialWaitMs;
    checkedOnce = true;
    console.log(`  Next ${label} poll in ${Math.round(waitMs / 1000)}s…`);
    await sleep(waitMs);
  }
}

function dateFromIso(value: string): string {
  return value.slice(0, 10);
}

async function exportSavedHtml(savedPaths: string[]): Promise<void> {
  const summary = await exportHtmlForJsonFiles(savedPaths);
  if (summary.ok > 0) {
    console.log(`\nHTML export: ${summary.ok} file(s) written to ${path.basename(OUTPUT_DIR)}/`);
  }
  if (summary.failed === 0) return;

  const slugs = summary.failures.map((failure) => path.basename(failure.jsonPath));
  for (const failure of summary.failures) {
    console.error(`  ! HTML export failed for ${path.basename(failure.jsonPath)} — ${failure.error}`);
  }
  // JSON is already saved at this point — the failure must not disappear into
  // the run's console output. Throwing surfaces it as the run's final,
  // non-zero-exit error instead of a silent skip.
  throw new Error(
    `HTML export failed for ${summary.failed} file(s): ${slugs.join(', ')} — see errors above.`,
  );
}

function buildClaudeRequestContent(item: InputItem, userInstruction: string): Anthropic.MessageParam['content'] {
  if (item.isUrl && item.htmlContent) {
    return [{ type: 'text', text: `Page content from ${item.input}:\n\n${item.htmlContent}\n\n${userInstruction}` }];
  }
  const docBlock: Anthropic.DocumentBlockParam = item.isUrl
    ? { type: 'document', source: { type: 'url', url: item.input } }
    : { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: item.base64Data! } };

  return [docBlock, { type: 'text', text: userInstruction }];
}

function writeJobFile(batch: BatchState, items: InputItem[]): void {
  try {
    if (!fs.existsSync(JOBS_DIR)) fs.mkdirSync(JOBS_DIR, { recursive: true });
    const job = {
      type: 'explainer',
      batchId: batch.id,
      provider: batch.provider ?? 'claude',
      model: batch.model,
      laneModel: batch.lane_model,
      synthesisModel: batch.synthesis_model,
      papers: items.map(i => i.input),
      outputDir: OUTPUT_DIR,
      submittedAt: batch.submitted_at,
    };
    fs.writeFileSync(path.join(JOBS_DIR, `${batch.id}.json`), JSON.stringify(job, null, 2));
  } catch {
    // Shared dashboard integration is optional — ignore if jobs dir is unavailable.
  }
}

function removeJobFile(batchId: string): void {
  try {
    const file = path.join(JOBS_DIR, `${batchId}.json`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    // best-effort
  }
}

function getClaudeClient(): ClaudeProvider {
  return new ClaudeProvider(process.env.ANTHROPIC_API_KEY);
}

function getOpenAIClient(): OpenAIProvider {
  return new OpenAIProvider();
}

function laneInstruction(lane: OpenAILane): string {
  return [
    'You are extracting structured evidence from one research paper.',
    `Focus lane: ${lane}.`,
    'Return concise plain text only. Include direct quantitative findings when available.',
    'Do not produce HTML.',
  ].join('\n');
}

function lanePrompt(lane: OpenAILane): string {
  return [
    `Extract the "${lane}" lane from this paper.`,
    'Write 4-8 short bullets as plain text.',
    'Prioritize empirical evidence and key results where relevant.',
  ].join('\n');
}

function useOpenAILanes(): boolean {
  const raw = process.env.OPENAI_USE_LANES?.toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

function missingLanes(laneMap: Partial<Record<OpenAILane, string>> | undefined): OpenAILane[] {
  return OPENAI_LANES.filter(lane => !laneMap || !(lane in laneMap));
}

function sourceReferenceText(item: InputItem): string {
  if (item.source.kind === 'url') {
    return `Paper reference URL: ${item.source.url ?? item.input}`;
  }
  const filePath = item.source.filePath ?? item.filePath ?? path.join(__dirname, '..', 'input', item.input);
  return [
    `Local PDF path: ${filePath}`,
    'Read this local PDF file directly from disk and base the analysis only on this source.',
  ].join('\n');
}

function buildOpenAIInput(
  item: InputItem,
  uploadedFileId: string | null,
  userInstruction: string,
  lane?: OpenAILane
): Array<Record<string, unknown>> {
  const content: Array<Record<string, unknown>> = [];
  if (uploadedFileId) {
    content.push({ type: 'input_file', file_id: uploadedFileId });
  } else if (item.isUrl && item.htmlContent) {
    content.push({ type: 'input_text', text: `Page content from ${item.input}:\n\n${item.htmlContent}` });
  } else {
    content.push({ type: 'input_text', text: sourceReferenceText(item) });
  }
  content.push({ type: 'input_text', text: lane ? lanePrompt(lane) : userInstruction });
  return content;
}

type OpenAIFileCacheEntry = NonNullable<State['openai_file_cache']>[string];

function usableFileId(entry: { file_id?: unknown } | undefined): string | null {
  const id = entry?.file_id;
  return typeof id === 'string' && id.trim() !== '' ? id : null;
}

// Digest-keyed entries come first so a stale filename-keyed legacy entry for the
// same bytes is only probed when nothing newer has replaced it.
function cachedFileIdsFor(digest: string): string[] {
  const entries = Object.entries(readState().openai_file_cache ?? {});
  const matching = entries
    .filter(([key, entry]) => entry?.sha256 === digest || (entry?.sha256 === undefined && key === digest))
    .sort(([a], [b]) => Number(b === digest) - Number(a === digest));
  return [...new Set(matching.map(([, entry]) => usableFileId(entry)).filter((id): id is string => id !== null))];
}

/**
 * Resolves one Files API id per local PDF content digest for an API-key OpenAI run.
 * A cached id is reused only once fileExists confirms it; a probe error propagates.
 * Each new upload is merged into state as a single digest-keyed entry.
 */
async function resolveOpenAIFileIds(client: OpenAIProvider, items: InputItem[]): Promise<Map<string, string | null>> {
  const fileIds = new Map<string, string | null>();
  const resolvedByDigest = new Map<string, string>();
  const probed = new Map<string, boolean>();
  for (const item of items) {
    if (item.isUrl) {
      fileIds.set(item.customId, null);
      continue;
    }
    const filePath = item.filePath ?? path.join(__dirname, '..', 'input', item.input);
    const buffer = fs.readFileSync(filePath);
    const digest = crypto.createHash('sha256').update(buffer).digest('hex');
    let fileId = resolvedByDigest.get(digest);
    if (fileId === undefined) {
      for (const candidate of cachedFileIdsFor(digest)) {
        if (!probed.has(candidate)) probed.set(candidate, await client.fileExists(candidate));
        if (probed.get(candidate)) {
          fileId = candidate;
          console.log(`  ↺ Reusing OpenAI file: ${item.input} (${fileId})`);
          break;
        }
      }
    }
    if (fileId === undefined) {
      fileId = await client.uploadFile(buffer, path.basename(filePath), 'user_data');
      const entry: OpenAIFileCacheEntry = {
        file_id: fileId,
        sha256: digest,
        size_bytes: buffer.length,
        updated_at: new Date().toISOString(),
      };
      mergeOpenAIFileCache({ [digest]: entry });
    }
    resolvedByDigest.set(digest, fileId);
    fileIds.set(item.customId, fileId);
  }
  return fileIds;
}

export function requestToInputItem(customId: string, req: RequestState): InputItem {
  const fallbackIsUrl = /^https?:\/\//i.test(req.input);
  const source = req.source ?? (
    fallbackIsUrl
      ? { kind: 'url' as const, url: req.input }
      : { kind: 'local_pdf' as const, filename: req.input, filePath: path.join(__dirname, '..', 'input', req.input) }
  );

  return {
    customId,
    input: req.input,
    source,
    isUrl: source.kind === 'url',
    filePath: source.filePath,
    focusHint: req.focusHint,
    imageOverride: req.imageOverride,
    figureCandidates: req.figureCandidates,
    recreate: req.recreate,
    detectedCitation: req.detectedCitation,
    publishedOn: req.publishedOn,
  };
}

function provenanceFields(item: InputItem, expectedDate: string): Pick<RequestState, 'expectedDate' | 'detectedCitation' | 'publishedOn'> {
  return {
    expectedDate,
    detectedCitation: item.detectedCitation,
    publishedOn: item.publishedOn,
  };
}

type CompletionMode = 'batch-api' | 'api_key' | 'claude_cli' | 'codex_cli';
type CompletionReceipt = NormalizedResult & { provider: ProviderName; finishReason: 'stop' };

function completionRoute(mode: CompletionMode): Route {
  return mode === 'batch-api' ? 'batch-api' : mode === 'api_key' ? 'sync-api' : 'subscription-cli';
}

function reportedUsage(response: ProviderMessageResponse): TokenUsage {
  const known = [response.inputTokens, response.outputTokens].filter(count => count !== null).length;
  return {
    in: response.inputTokens, out: response.outputTokens,
    cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0,
    source: known === 2 ? 'reported' : known === 1 ? 'partial' : 'unavailable',
  };
}

export function buildResultReceipt(
  provider: ProviderName,
  mode: CompletionMode,
  batchId: string,
  customId: string,
  model: string,
  response: ProviderMessageResponse,
): CompletionReceipt {
  return {
    provider,
    route: completionRoute(mode),
    stage: 'synthesis', model, customId, attemptId: `${batchId}:${customId}`,
    finishReason: 'stop', text: response.text, usage: reportedUsage(response),
  };
}

function createRepairAdapter(
  client: ClaudeProvider | OpenAIProvider,
  authMode: ClaudeAuthMode | 'codex_cli',
  repairModel: string,
  repairMaxTokens: number,
): (instruction: string, payload: string) => Promise<ProviderMessageResponse> {
  return async (instruction, payload) => {
    if (client instanceof ClaudeProvider) {
      if (authMode === 'claude_cli') {
        return client.createMessageViaCli(repairModel, instruction, payload);
      }
      return client.createMessage(repairModel, repairMaxTokens, instruction, payload, false, wireSchema('claude'));
    }
    return client.createMessage(
      repairModel, repairMaxTokens, instruction,
      [{ role: 'user', content: [{ type: 'input_text', text: payload }] }],
      false, wireSchema('openai'),
    );
  };
}

type RepairCall = (instruction: string, payload: string) => Promise<ProviderMessageResponse>;

interface ModelCheck {
  returnedModel: string | null;
  modelStatus: ModelStatus;
}

type ReturnedBatchItem = {
  type: string;
  text?: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  returnedModel?: string | null;
  usage?: TokenUsage;
};

/**
 * A first-draft batch result keeps the selected model on its receipt and
 * carries the iterator's cache-aware usage; the returned model is checked
 * against the batch's persisted selection before its synthesis call is priced.
 */
function firstDraftResult(
  provider: ProviderName,
  batchId: string,
  customId: string,
  model: string,
  persistedModel: string | undefined,
  entry: ReturnedBatchItem,
): { receipt: CompletionReceipt; modelCheck: ModelCheck } {
  const receipt = buildResultReceipt(provider, 'batch-api', batchId, customId, model,
    { text: entry.text ?? '', inputTokens: entry.inputTokens ?? null, outputTokens: entry.outputTokens ?? null });
  const returnedModel = entry.returnedModel ?? null;
  const modelStatus = compareReturnedModel(returnedModel, persistedModel);
  if (modelStatus !== 'matched') {
    console.warn(`  ⚠ ${customId}: returned model ${returnedModel ?? 'unknown'} does not confirm selected ${persistedModel ?? 'unknown'}; cost left unknown.`);
  }
  return { receipt: entry.usage ? { ...receipt, usage: entry.usage } : receipt, modelCheck: { returnedModel, modelStatus } };
}

/** A null `repair` makes no repair call; a profile sets the style policy and figure route. */
async function saveThroughSeam(
  receipt: CompletionReceipt,
  req: RequestState,
  expectedDate: string,
  repairModel: string,
  repair: RepairCall | null,
  profile?: EditorialProfile,
  modelCheck?: ModelCheck,
): Promise<string | null> {
  const checkpoints = new Map<string, unknown>();
  const visionCalls: ReturnedVisionCall[] = [];
  const citation = req.detectedCitation;
  const source = requestToInputItem(receipt.customId, req).source;
  const context: FinalizeContext = {
    stamp: {
      expectedDate: req.expectedDate ?? expectedDate,
      detectedReference: citation ? {
        authors: citation.authors.map(author => ({ family: author.family, given: author.given })),
        year: citation.year, title: citation.title, venue: citation.venue, url: citation.url,
      } : undefined,
      publishedOn: req.publishedOn,
      source: source.kind === 'url'
        ? { kind: 'url', ref: source.url ?? req.input }
        : { kind: 'pdf', ref: path.basename(source.filename ?? source.filePath ?? req.input) },
    },
    checkpoints: { get: key => checkpoints.get(key), put: (key, value) => { checkpoints.set(key, value); } },
    figurePin: req.imageOverride?.source_figure,
    figure: wire => observeVisionCalls(call => { visionCalls.push(call); }, () => locateLeadFigure(wire, receipt.customId, {
      source, imageOverride: req.imageOverride, figureCandidates: req.figureCandidates,
      ...(profile?.figure === 'embedded-only' ? { embeddedOnly: true } : {}),
    })),
    ...(repair ? {
      repair: async (instruction: string, payload: string) => {
        const response = await repair(instruction, payload);
        return {
          ...receipt, route: receipt.route === 'batch-api' ? 'sync-api' as const : receipt.route,
          stage: 'repair' as const, model: repairModel, text: response.text, usage: reportedUsage(response),
        };
      },
    } : {}),
    ...(profile ? { stylePolicy: profile.stylePolicy } : {}),
  };
  let outcome: Awaited<ReturnType<typeof finalizeResult>>;
  try {
    outcome = await finalizeResult(receipt.customId, receipt, context);
  } finally {
    appendVisionLedger(req, priceVisionCalls(receipt.attemptId, visionCalls));
  }
  applyLedger(req, priceReceipts(outcome.receipts, modelCheck));

  if (outcome.status === 'errored') {
    req.result = 'errored';
    req.output = null;
    req.error = `${outcome.code}: ${outcome.message}`;
    delete req.editorial;
    delete req.destinations;
    saveRawOutput(receipt.customId, receipt.text);
    console.error(`  ✗ ${receipt.customId}: ${req.error}`);
    return null;
  }
  req.result = 'succeeded';
  req.output = path.relative(OUTPUT_DIR, outcome.jsonPath);
  req.error = null;
  req.editorial = outcome.status;
  req.destinations = outcome.destinations;
  console.log(`  ✓ ${receipt.customId} → ${req.output}`);
  return outcome.status === 'succeeded' ? outcome.jsonPath : null;
}

function priceReceipts(receipts: readonly NormalizedResult[], modelCheck?: ModelCheck): LedgerEntry[] {
  const registry = loadModelRegistry();
  const at = new Date();
  let repairs = 0;
  return receipts.map(receipt => costCall(registry, {
    callId: `${receipt.attemptId}:${receipt.stage === 'repair' ? `repair-${++repairs}` : receipt.stage}`,
    attemptId: receipt.attemptId, stage: receipt.stage, provider: receipt.provider,
    route: receipt.route, model: receipt.model, usage: receipt.usage, at,
    ...(modelCheck && receipt.stage === 'synthesis' ? modelCheck : {}),
  }));
}

// Each returned call is a new paid call, so ids are unique per call and a
// re-collected request appends its fresh vision calls rather than replacing them.
function priceVisionCalls(attemptId: string, calls: readonly ReturnedVisionCall[]): LedgerEntry[] {
  if (calls.length === 0) return [];
  const registry = loadModelRegistry();
  return calls.map(call => costCall(registry, {
    callId: `${attemptId}:vision:${crypto.randomUUID()}`,
    attemptId, stage: 'vision', provider: call.provider,
    route: call.route === 'api' ? 'sync-api' : 'subscription-cli',
    model: call.model, usage: reportedUsage(call.response), at: new Date(),
  }));
}

function appendVisionLedger(req: RequestState, entries: LedgerEntry[]): void {
  if (entries.length === 0) return;
  req.vision_ledger = [...(req.vision_ledger ?? []), ...entries];
}

// One returned extraction call per lane row; the id is stable per batch, so
// replaying a batch's results replaces the receipt instead of adding one.
function recordLaneCall(
  req: RequestState,
  batchId: string,
  laneId: string,
  mode: CompletionMode,
  model: string,
  response: ProviderMessageResponse,
): void {
  const attemptId = `${batchId}:${laneId}`;
  const entry = costCall(loadModelRegistry(), {
    callId: `${attemptId}:lane`, attemptId, stage: 'lane', provider: 'openai',
    route: completionRoute(mode), model, usage: reportedUsage(response), at: new Date(),
  });
  req.ledger = [entry];
  applyLaneUsage(req, model, response.inputTokens ?? 0, response.outputTokens ?? 0, mode === 'batch-api');
}

function returnedBatchResponse(entry: { type: string; text?: string; inputTokens?: number | null; outputTokens?: number | null }): ProviderMessageResponse | null {
  if (entry.type !== 'succeeded' && entry.inputTokens === undefined && entry.outputTokens === undefined) return null;
  return { text: entry.text ?? '', inputTokens: entry.inputTokens ?? null, outputTokens: entry.outputTokens ?? null };
}

// Replaces rather than appends: a re-collected request reprices the same call ids.
function applyLedger(req: RequestState, ledger: LedgerEntry[]): void {
  req.ledger = ledger;
  req.usage = {
    input_tokens: ledger.reduce((sum, entry) => sum + knownInputTokens(entry.usage), 0),
    output_tokens: ledger.reduce((sum, entry) => sum + (entry.usage.out ?? 0), 0),
  };
}

function applyLaneUsage(req: RequestState, model: string, inputTokens: number, outputTokens: number, isBatch: boolean): void {
  const cost = calcCost('openai', model, inputTokens, outputTokens, isBatch);
  req.usage = {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    standard_cost_usd: cost.standard_cost_usd,
    batch_cost_usd: cost.batch_cost_usd,
    saving_usd: cost.saving_usd,
  };
}

async function submitClaudeBatch(items: InputItem[]): Promise<BatchState> {
  const profile = selectedEditorialProfile();
  const modelConfig = getModelConfig('claude');
  const model = profile?.models.claude ?? modelConfig.batchModel;
  const client = getClaudeClient();
  const submittedAt = new Date().toISOString();
  const expectedDate = dateFromIso(submittedAt);
  const systemPrompt = buildSystemPrompt(profile?.prompt);

  const requests = items.map(item => ({
    customId: item.customId,
    model,
    maxTokens: modelConfig.maxTokens,
    system: systemPrompt,
    content: buildClaudeRequestContent(item, buildUserInstruction(expectedDate, item.focusHint, item.imageOverride?.source_figure, item.detectedCitation !== undefined)),
    jsonSchema: wireSchema('claude'),
    ...(profile ? { effort: profile.effort } : {}),
  }));

  console.log(`  Submitting batch of ${items.length} request(s) using ${model}${profile ? ` (editorial profile ${profile.name})` : ''}…`);
  const batch = await client.createBatch(requests);

  console.log(`  ✓ Batch submitted: ${batch.id}`);
  console.log(`    Processing status: ${batch.status}`);

  return {
    id: batch.id,
    provider: 'claude',
    model,
    submitted_at: submittedAt,
    status: 'processing',
    ...(profile ? { editorialProfile: profile.name } : {}),
    requests: Object.fromEntries(
      items.map(item => [item.customId, {
        type: 'explainer' as const,
        input: item.input,
        source: item.source,
        output: null,
        result: 'pending' as const,
        error: null,
        focusHint: item.focusHint,
        imageOverride: item.imageOverride,
        figureCandidates: item.figureCandidates,
        recreate: item.recreate,
        ...provenanceFields(item, expectedDate),
      } satisfies RequestState])
    ),
  };
}

async function submitOpenAIBatch(items: InputItem[]): Promise<BatchState> {
  const modelConfig = getModelConfig('openai');
  const client = getOpenAIClient();
  const submittedAt = new Date().toISOString();
  const expectedDate = dateFromIso(submittedAt);
  const lanesEnabled = useOpenAILanes();
  const requests: Record<string, RequestState> = {};
  for (const item of items) {
    requests[item.customId] = {
      type: 'explainer',
      input: item.input,
      source: item.source,
      output: null,
      result: 'pending',
      error: null,
      focusHint: item.focusHint,
      imageOverride: item.imageOverride,
      figureCandidates: item.figureCandidates,
      recreate: item.recreate,
      ...provenanceFields(item, expectedDate),
    };
    if (lanesEnabled) {
      for (const lane of OPENAI_LANES) {
        requests[laneCustomId(item.customId, lane)] = {
          type: 'lane',
          lane,
          input: item.input,
          source: item.source,
          output: null,
          result: 'pending',
          error: null,
          focusHint: item.focusHint,
          imageOverride: item.imageOverride,
        };
      }
    }
  }
  const authMode = client.authMode();
  // Only an API-key single-stage batch reads the profile; lanes and local Codex keep their behaviour.
  const profile = authMode === 'api_key' && !lanesEnabled ? selectedEditorialProfile() : undefined;
  const synthesisModel = profile?.models.openai ?? modelConfig.synthesisModel;
  if (authMode === 'api_key') {
    const uploadedFileIds = await resolveOpenAIFileIds(client, items);

    const lines: string[] = [];
    for (const item of items) {
      const userInstruction = buildUserInstruction(expectedDate, item.focusHint, item.imageOverride?.source_figure, item.detectedCitation !== undefined);
      if (lanesEnabled) {
        for (const lane of OPENAI_LANES) {
          const customId = laneCustomId(item.customId, lane);
          const body = {
            model: modelConfig.laneModel,
            max_output_tokens: modelConfig.laneMaxTokens,
            instructions: laneInstruction(lane),
            input: [{ role: 'user' as const, content: buildOpenAIInput(item, uploadedFileIds.get(item.customId) ?? null, userInstruction, lane) }],
          };
          lines.push(JSON.stringify({
            custom_id: customId,
            method: 'POST',
            url: '/v1/responses',
            body,
          }));
        }
      } else {
        lines.push(JSON.stringify({
          custom_id: item.customId,
          method: 'POST',
          url: '/v1/responses',
          body: {
            model: synthesisModel,
            max_output_tokens: modelConfig.synthesisMaxTokens,
            instructions: buildSystemPrompt(profile?.prompt),
            input: [{ role: 'user' as const, content: buildOpenAIInput(item, uploadedFileIds.get(item.customId) ?? null, userInstruction) }],
            ...(structuredOutputEnabled()
              ? { text: { format: openAIJsonSchemaFormat(wireSchema('openai')) } }
              : {}),
            ...(profile ? { reasoning: { effort: profile.effort } } : {}),
          },
        }));
      }
    }

    if (lanesEnabled) {
      console.log(`  Submitting OpenAI lane batch: ${items.length} paper(s) × ${OPENAI_LANES.length} lanes using ${modelConfig.laneModel}…`);
    } else {
      console.log(`  Submitting OpenAI single-stage batch: ${items.length} paper(s) using ${synthesisModel}${profile ? ` (editorial profile ${profile.name})` : ''}…`);
    }
    const inputFileId = await client.uploadJsonl(lines.join('\n'));
    const batch = await client.createBatch(inputFileId);
    console.log(`  ✓ Batch submitted: ${batch.id}`);
    console.log(`    Processing status: ${batch.status}`);

    return {
      id: batch.id,
      provider: 'openai',
      model: lanesEnabled ? modelConfig.laneModel : synthesisModel,
      lane_model: lanesEnabled ? modelConfig.laneModel : undefined,
      synthesis_model: synthesisModel,
      submitted_at: submittedAt,
      status: 'processing',
      ...(profile ? { editorialProfile: profile.name } : {}),
      requests,
    };
  }

  if (authMode === 'codex_cli') {
    const localBatchId = `codexbatch_${Date.now()}`;
    console.log(`  OpenAI API key not found; using codex auth local batch mode (${localBatchId}).`);
    console.log('  Run "npm run poll -- --provider openai <batch-id>" to execute lane extraction and synthesis.');
    return {
      id: localBatchId,
      provider: 'openai',
      model: lanesEnabled ? modelConfig.laneModel : modelConfig.synthesisModel,
      lane_model: lanesEnabled ? modelConfig.laneModel : undefined,
      synthesis_model: modelConfig.synthesisModel,
      submitted_at: submittedAt,
      status: 'processing',
      requests,
    };
  }

  throw new Error('OpenAI auth not configured. Set OPENAI_API_KEY or log in with codex chatgpt auth.');
}

export async function submitBatch(provider: ProviderName, items: InputItem[]): Promise<string> {
  const batchState = provider === 'claude'
    ? await submitClaudeBatch(items)
    : await submitOpenAIBatch(items);

  mergeBatch(batchState);
  writeJobFile(batchState, items);
  return batchState.id;
}

async function pollBatchStatus(provider: ProviderName, batchId: string) {
  if (provider === 'claude') {
    const client = getClaudeClient();
    return client.retrieveBatch(batchId);
  }
  const client = getOpenAIClient();
  return client.retrieveBatch(batchId);
}

async function collectClaude(batchState: BatchState): Promise<void> {
  const modelConfig = getModelConfig('claude');
  const client = getClaudeClient();
  const freshState = readState();
  const freshBatch = getBatchById(freshState, batchState.id);
  if (!freshBatch) return;
  const profile = savedEditorialProfile(freshBatch);
  freshBatch.status = 'ended';
  const savedResults: string[] = [];
  const expectedDate = dateFromIso(freshBatch.submitted_at);

  for await (const entry of client.iterateBatchResults(batchState.id)) {
    const req = freshBatch.requests[entry.customId];
    if (!req) continue;

    if (entry.type === 'errored') {
      req.result = 'errored';
      req.error = entry.error ?? 'Unknown error';
      console.error(`  ✗ ${entry.customId} — ${req.error}`);
      continue;
    }

    try {
      const model = freshBatch.model || modelConfig.batchModel;
      const firstDraft = profile
        ? firstDraftResult('claude', batchState.id, entry.customId, model, freshBatch.model, entry) : null;
      const saved = await saveThroughSeam(
        firstDraft?.receipt ?? buildResultReceipt('claude', 'batch-api', batchState.id, entry.customId, model,
          { text: entry.text ?? '', inputTokens: entry.inputTokens ?? null, outputTokens: entry.outputTokens ?? null }),
        req, expectedDate, modelConfig.repairModel,
        profile ? null : createRepairAdapter(client, 'api_key', modelConfig.repairModel, modelConfig.repairMaxTokens),
        profile, firstDraft?.modelCheck,
      );
      if (saved) savedResults.push(saved);
    } catch (error) {
      req.result = 'errored';
      req.error = error instanceof Error ? error.message : String(error);
      console.error(`  ✗ ${entry.customId} — ${req.error}`);
    }
  }

  mergeBatch(freshBatch);
  await exportSavedHtml(savedResults);
}

async function collectOpenAI(batchState: BatchState): Promise<void> {
  const modelConfig = getModelConfig('openai');
  const client = getOpenAIClient();
  client.requireBatchAuth();

  const freshState = readState();
  const freshBatch = getBatchById(freshState, batchState.id);
  if (!freshBatch) return;
  const lanesPresent = Object.values(freshBatch.requests).some(r => r.type === 'lane');
  const savedResults: string[] = [];
  const expectedDate = dateFromIso(freshBatch.submitted_at);

  if (!lanesPresent) {
    const profile = savedEditorialProfile(freshBatch);
    for await (const entry of client.iterateBatchResults(batchState.id)) {
      const req = freshBatch.requests[entry.customId];
      if (!req || req.type !== 'explainer') continue;
      if (entry.type === 'errored') {
        req.result = 'errored';
        req.error = entry.error ?? 'Unknown error';
        console.error(`  ✗ ${entry.customId} — ${req.error}`);
        continue;
      }

      try {
        const model = freshBatch.synthesis_model ?? modelConfig.synthesisModel;
        const firstDraft = profile
          ? firstDraftResult('openai', batchState.id, entry.customId, model, freshBatch.synthesis_model, entry) : null;
        const saved = await saveThroughSeam(
          firstDraft?.receipt ?? buildResultReceipt('openai', 'batch-api', batchState.id, entry.customId, model,
            { text: entry.text ?? '', inputTokens: entry.inputTokens ?? null, outputTokens: entry.outputTokens ?? null }),
          req, expectedDate, modelConfig.repairModel,
          profile ? null : createRepairAdapter(client, 'api_key', modelConfig.repairModel, modelConfig.repairMaxTokens),
          profile, firstDraft?.modelCheck,
        );
        if (saved) savedResults.push(saved);
      } catch (error) {
        req.result = 'errored';
        req.error = error instanceof Error ? error.message : String(error);
        console.error(`  ✗ ${entry.customId} — ${req.error}`);
      }
    }
    freshBatch.status = 'ended';
    mergeBatch(freshBatch);
    await exportSavedHtml(savedResults);
    return;
  }

  const laneTextByPaper = new Map<string, Partial<Record<OpenAILane, string>>>();

  for await (const entry of client.iterateBatchResults(batchState.id)) {
    const req = freshBatch.requests[entry.customId];
    if (!req) continue;

    const laneModel = freshBatch.lane_model ?? freshBatch.model ?? modelConfig.laneModel;
    const returned = req.type === 'lane' ? returnedBatchResponse(entry) : null;
    if (returned) recordLaneCall(req, batchState.id, entry.customId, 'batch-api', laneModel, returned);

    if (entry.type === 'errored') {
      req.result = 'errored';
      req.error = entry.error ?? 'Unknown error';
      console.error(`  ✗ ${entry.customId} — ${req.error}`);
      continue;
    }

    req.result = 'succeeded';
    if (!returned) applyLaneUsage(req, laneModel, entry.inputTokens ?? 0, entry.outputTokens ?? 0, true);

    const parsed = parseLaneCustomId(entry.customId);
    if (parsed) {
      const current = laneTextByPaper.get(parsed.baseCustomId) ?? {};
      current[parsed.lane] = entry.text ?? '';
      laneTextByPaper.set(parsed.baseCustomId, current);
    }
  }

  const systemPrompt = buildSystemPrompt();
  const synthesisModel = freshBatch.synthesis_model ?? modelConfig.synthesisModel;
  const synthesisLines: string[] = [];

  for (const [customId, req] of Object.entries(freshBatch.requests)) {
    if (req.type !== 'explainer') continue;

    const laneMap = laneTextByPaper.get(customId);
    const missing = missingLanes(laneMap);
    if (missing.length > 0) {
      req.result = 'errored';
      req.error = `Lane(s) failed: ${missing.join(', ')}`;
      continue;
    }

    const laneBody = OPENAI_LANES
      .map(lane => `## ${lane}\n${laneMap![lane]}`)
      .join('\n\n');

    const userInstruction = buildUserInstruction(expectedDate, req.focusHint, req.imageOverride?.source_figure, req.detectedCitation !== undefined);

    synthesisLines.push(JSON.stringify({
      custom_id: customId,
      method: 'POST',
      url: '/v1/responses',
      body: {
        model: synthesisModel,
        max_output_tokens: modelConfig.synthesisMaxTokens,
        instructions: systemPrompt,
        input: [{
          role: 'user' as const,
          content: [{ type: 'input_text', text: `${userInstruction}\n\nUse these extracted lane notes as your factual substrate:\n\n${laneBody}` }],
        }],
        ...(structuredOutputEnabled()
          ? { text: { format: openAIJsonSchemaFormat(wireSchema('openai')) } }
          : {}),
      },
    }));
  }

  let synthBatchId = freshBatch.synthesis_batch_id;
  if (synthBatchId) {
    console.log(`  Resuming synthesis batch from state: ${synthBatchId}`);
  } else {
    if (synthesisLines.length === 0) {
      freshBatch.status = 'ended';
      mergeBatch(freshBatch);
      return;
    }
    const synthInputFileId = await client.uploadJsonl(synthesisLines.join('\n'));
    const synthBatch = await client.createBatch(synthInputFileId);
    synthBatchId = synthBatch.id;
    // Persist the id (and lane results) before polling: a crash mid-poll
    // must resume this batch, not resubmit and pay for it again.
    freshBatch.synthesis_batch_id = synthBatchId;
    mergeBatch(freshBatch);
    console.log(`  Submitted OpenAI synthesis batch: ${synthBatchId} (${synthesisLines.length} request(s), model: ${synthesisModel})`);
  }

  await pollUntilEnded('synthesis', POLL_SYNTH_INITIAL_WAIT_MS, () => client.retrieveBatch(synthBatchId));

  for await (const entry of client.iterateBatchResults(synthBatchId)) {
    const req = freshBatch.requests[entry.customId];
    if (!req || req.type !== 'explainer') continue;

    if (entry.type === 'errored') {
      req.result = 'errored';
      req.error = entry.error ?? 'Unknown synthesis error';
      console.error(`  ✗ ${entry.customId} — ${req.error}`);
      continue;
    }

    try {
      const saved = await saveThroughSeam(
        buildResultReceipt('openai', 'batch-api', synthBatchId, entry.customId, synthesisModel,
          { text: entry.text ?? '', inputTokens: entry.inputTokens ?? null, outputTokens: entry.outputTokens ?? null }),
        req, expectedDate, modelConfig.repairModel,
        createRepairAdapter(client, 'api_key', modelConfig.repairModel, modelConfig.repairMaxTokens),
      );
      if (saved) savedResults.push(saved);
    } catch (error) {
      req.result = 'errored';
      req.error = error instanceof Error ? error.message : String(error);
      console.error(`  ✗ ${entry.customId} — ${req.error}`);
    }
  }

  freshBatch.status = 'ended';
  mergeBatch(freshBatch);
  await exportSavedHtml(savedResults);
}

async function collectOpenAILocal(batchState: BatchState): Promise<void> {
  const modelConfig = getModelConfig('openai');
  const client = getOpenAIClient();
  const freshState = readState();
  const freshBatch = getBatchById(freshState, batchState.id);
  if (!freshBatch) return;
  freshBatch.status = 'ended';
  const lanesPresent = Object.values(freshBatch.requests).some(r => r.type === 'lane');
  const savedResults: string[] = [];

  const systemPrompt = buildSystemPrompt();
  const expectedDate = dateFromIso(freshBatch.submitted_at);
  for (const [customId, req] of Object.entries(freshBatch.requests)) {
    if (req.type !== 'explainer') continue;
    const item = requestToInputItem(customId, req);
    const userInstruction = buildUserInstruction(expectedDate, item.focusHint, item.imageOverride?.source_figure, item.detectedCitation !== undefined);

    try {
      let synthesis: ProviderMessageResponse;
      if (lanesPresent) {
        const laneMap: Partial<Record<OpenAILane, string>> = {};
        for (const lane of OPENAI_LANES) {
          const laneId = laneCustomId(customId, lane);
          const laneReq = freshBatch.requests[laneId];
          if (!laneReq) continue;

          try {
            const laneModel = freshBatch.lane_model ?? modelConfig.laneModel;
            // createMessage routes on the auth present now, not on the mode the batch was submitted under.
            const laneMode = client.authMode() === 'api_key' ? 'api_key' : 'codex_cli';
            const laneResp = await client.createMessage(
              laneModel,
              modelConfig.laneMaxTokens,
              laneInstruction(lane),
              [{
                role: 'user',
                content: buildOpenAIInput(item, null, userInstruction, lane),
              }],
              item.isUrl
            );

            laneReq.result = 'succeeded';
            laneReq.error = null;
            recordLaneCall(laneReq, batchState.id, laneId, laneMode, laneModel, laneResp);
            laneMap[lane] = laneResp.text;
          } catch (error) {
            laneReq.result = 'errored';
            laneReq.error = error instanceof Error ? error.message : String(error);
            console.error(`  ✗ ${laneId} — ${laneReq.error}`);
          }
        }

        const missing = missingLanes(laneMap);
        if (missing.length > 0) {
          req.result = 'errored';
          req.error = `Lane(s) failed: ${missing.join(', ')}`;
          console.error(`  ✗ ${customId} — ${req.error}`);
          continue;
        }

        const laneBody = OPENAI_LANES
          .map(lane => `## ${lane}\n${laneMap[lane]}`)
          .join('\n\n');

        synthesis = await client.createMessage(
          freshBatch.synthesis_model ?? modelConfig.synthesisModel,
          modelConfig.synthesisMaxTokens,
          systemPrompt,
          [{
            role: 'user',
            content: [{ type: 'input_text', text: `${userInstruction}\n\nUse these extracted lane notes as your factual substrate:\n\n${laneBody}` }],
          }],
          false,
          wireSchema('openai')
        );
      } else {
        synthesis = await client.createMessage(
          freshBatch.synthesis_model ?? modelConfig.synthesisModel,
          modelConfig.synthesisMaxTokens,
          systemPrompt,
          [{
            role: 'user',
            content: buildOpenAIInput(item, null, userInstruction),
          }],
          item.isUrl,
          wireSchema('openai')
        );
      }

      const saved = await saveThroughSeam(
        buildResultReceipt('openai', 'codex_cli', batchState.id, customId, freshBatch.synthesis_model ?? modelConfig.synthesisModel,
          synthesis),
        req, expectedDate, modelConfig.repairModel,
        createRepairAdapter(client, 'codex_cli', modelConfig.repairModel, modelConfig.repairMaxTokens),
      );
      if (saved) savedResults.push(saved);
    } catch (error) {
      req.result = 'errored';
      req.error = error instanceof Error ? error.message : String(error);
      console.error(`  ✗ ${customId} — ${req.error}`);
    }
  }

  mergeBatch(freshBatch);
  await exportSavedHtml(savedResults);
}


async function runClaudeSync(batchId: string, items: InputItem[]): Promise<void> {
  const modelConfig = getModelConfig('claude');
  const subscriptionOnly = activeSubscriptionPolicy() !== null;
  const authMode: ClaudeAuthMode = subscriptionOnly ? 'claude_cli' : detectClaudeAuthMode(true);
  if (authMode !== 'claude_cli') {
    throw new Error(
      'Sync mode runs only on the Claude max-plan OAuth route (CLAUDE_CODE_OAUTH_TOKEN). ' +
      'Use batch mode (drop --sync) for ANTHROPIC_API_KEY.'
    );
  }
  const client = subscriptionOnly ? new ClaudeProvider() : getClaudeClient();
  const freshState = readState();
  const freshBatch = getBatchById(freshState, batchId);
  if (!freshBatch) return;
  const savedResults: string[] = [];
  const expectedDate = dateFromIso(freshBatch.submitted_at);

  console.log(`  Using Claude max-plan route (CLAUDE_CODE_OAUTH_TOKEN) — no API credits consumed`);

  for (const item of items) {
    const req = freshBatch.requests[item.customId];
    if (!req) continue;
    const userInstruction = buildUserInstruction(expectedDate, item.focusHint, item.imageOverride?.source_figure, item.detectedCitation !== undefined);
    try {
      const response = await client.createMessageViaCli(
        modelConfig.synthesisModel,
        buildSystemPrompt(),
        buildClaudeRequestContent(item, userInstruction)
      );
      const saved = await saveThroughSeam(
        buildResultReceipt('claude', authMode, batchId, item.customId, modelConfig.synthesisModel,
          response),
        req, expectedDate, modelConfig.repairModel,
        createRepairAdapter(client, authMode, modelConfig.repairModel, modelConfig.repairMaxTokens),
      );
      if (saved) savedResults.push(saved);
    } catch (error) {
      req.result = 'errored';
      req.error = error instanceof Error ? error.message : String(error);
      console.error(`  ✗ ${item.customId} — ${req.error}`);
    } finally {
      // Checkpoint every finished paper before the next starts; the batch stays processing.
      mergeBatch(freshBatch);
    }
  }

  freshBatch.status = 'ended';
  mergeBatch(freshBatch);
  await exportSavedHtml(savedResults);
}

async function runOpenAISync(batchId: string, items: InputItem[]): Promise<void> {
  const modelConfig = getModelConfig('openai');
  const client = getOpenAIClient();
  const mode = client.authMode();
  if (activeSubscriptionPolicy() && mode !== 'codex_cli') {
    throw new Error('The Codex ChatGPT login is no longer valid; subscription sync stops rather than using an API key. Run `codex login` and retry.');
  }
  if (mode === 'none') {
    throw new Error('OpenAI auth not configured. Set OPENAI_API_KEY or log in with codex chatgpt auth.');
  }

  const lanesEnabled = useOpenAILanes();
  const uploadedFileIds: Map<string, string | null> = mode === 'api_key'
    ? await resolveOpenAIFileIds(client, items)
    : new Map(items.map(item => [item.customId, null]));

  const freshState = readState();
  const freshBatch = getBatchById(freshState, batchId);
  if (!freshBatch) return;
  const systemPrompt = buildSystemPrompt();
  const expectedDate = dateFromIso(freshBatch.submitted_at);
  const savedResults: string[] = [];

  for (const item of items) {
    const req = freshBatch.requests[item.customId];
    if (!req) continue;
    const userInstruction = buildUserInstruction(expectedDate, item.focusHint, item.imageOverride?.source_figure, item.detectedCitation !== undefined);

    try {
      let synthesis: ProviderMessageResponse;
      if (lanesEnabled) {
        const laneMap: Partial<Record<OpenAILane, string>> = {};
        for (const lane of OPENAI_LANES) {
          const laneId = laneCustomId(item.customId, lane);
          const laneReq = freshBatch.requests[laneId];
          if (!laneReq) continue;

          try {
            const laneResp = await client.createMessage(
              freshBatch.lane_model ?? modelConfig.laneModel,
              modelConfig.laneMaxTokens,
              laneInstruction(lane),
              [{
                role: 'user',
                content: buildOpenAIInput(item, uploadedFileIds.get(item.customId) ?? null, userInstruction, lane),
              }],
              mode === 'codex_cli' && item.isUrl
            );

            laneReq.result = 'succeeded';
            laneReq.error = null;
            recordLaneCall(laneReq, batchId, laneId, mode, freshBatch.lane_model ?? modelConfig.laneModel, laneResp);
            laneMap[lane] = laneResp.text;
          } catch (error) {
            laneReq.result = 'errored';
            laneReq.error = error instanceof Error ? error.message : String(error);
            console.error(`  ✗ ${laneId} — ${laneReq.error}`);
          }
        }

        const missing = missingLanes(laneMap);
        if (missing.length > 0) {
          req.result = 'errored';
          req.error = `Lane(s) failed: ${missing.join(', ')}`;
          console.error(`  ✗ ${item.customId} — ${req.error}`);
          continue;
        }

        const laneBody = OPENAI_LANES
          .map(lane => `## ${lane}\n${laneMap[lane]}`)
          .join('\n\n');

        synthesis = await client.createMessage(
          freshBatch.synthesis_model ?? modelConfig.synthesisModel,
          modelConfig.synthesisMaxTokens,
          systemPrompt,
          [{
            role: 'user',
            content: [{ type: 'input_text', text: `${userInstruction}\n\nUse these extracted lane notes as your factual substrate:\n\n${laneBody}` }],
          }],
          false,
          wireSchema('openai')
        );
      } else {
        synthesis = await client.createMessage(
          freshBatch.synthesis_model ?? modelConfig.synthesisModel,
          modelConfig.synthesisMaxTokens,
          systemPrompt,
          [{
            role: 'user',
            content: buildOpenAIInput(item, uploadedFileIds.get(item.customId) ?? null, userInstruction),
          }],
          mode === 'codex_cli' && item.isUrl,
          wireSchema('openai')
        );
      }

      const saved = await saveThroughSeam(
        buildResultReceipt('openai', mode, batchId, item.customId, freshBatch.synthesis_model ?? modelConfig.synthesisModel,
          synthesis),
        req, expectedDate, modelConfig.repairModel,
        createRepairAdapter(client, mode, modelConfig.repairModel, modelConfig.repairMaxTokens),
      );
      if (saved) savedResults.push(saved);
    } catch (error) {
      req.result = 'errored';
      req.error = error instanceof Error ? error.message : String(error);
      console.error(`  ✗ ${item.customId} — ${req.error}`);
    } finally {
      // Checkpoint every finished paper before the next starts; the batch stays processing.
      mergeBatch(freshBatch);
    }
  }

  freshBatch.status = 'ended';
  mergeBatch(freshBatch);
  await exportSavedHtml(savedResults);
}

export type SyncModels = Pick<BatchState, 'model' | 'lane_model' | 'synthesis_model'>;

/** The models a sync run started now would record, from the current configuration. */
export function plannedSyncModels(provider: ProviderName): SyncModels & { lanes: boolean } {
  const lanes = provider === 'openai' && useOpenAILanes();
  const models = getModelConfig(provider);
  return {
    model: lanes ? models.laneModel : models.synthesisModel,
    lane_model: lanes ? models.laneModel : undefined,
    synthesis_model: models.synthesisModel,
    lanes,
  };
}

function localPdfSha256(item: InputItem): string | undefined {
  if (item.source.kind !== 'local_pdf' || item.base64Data === undefined) return undefined;
  return crypto.createHash('sha256').update(Buffer.from(item.base64Data, 'base64')).digest('hex');
}

/** A retry child: recorded with retryOf, inserted only if `guard` passes under the state lock. */
export interface SyncRetry {
  parentId: string;
  guard: (state: State) => void;
}

export async function runSync(provider: ProviderName, items: InputItem[], retry?: SyncRetry): Promise<string> {
  const policy = activeSubscriptionPolicy();
  if (policy && policy.provider !== provider) {
    throw new Error(`Subscription sync was admitted for ${policy.provider}, not ${provider}.`);
  }
  const { lanes: lanesEnabled, ...models } = plannedSyncModels(provider);
  const id = `sync_${provider}_${Date.now()}`;
  const batchState: BatchState = {
    id,
    provider,
    ...models,
    submitted_at: new Date().toISOString(),
    status: 'processing',
    ...(policy ? { subscription_sync: true as const } : {}),
    ...(retry ? { retryOf: retry.parentId } : {}),
    requests: {},
  };

  for (const item of items) {
    const pdfSha256 = localPdfSha256(item);
    batchState.requests[item.customId] = {
      type: 'explainer',
      input: item.input,
      source: item.source,
      ...(pdfSha256 ? { pdfSha256 } : {}),
      output: null,
      result: 'pending',
      error: null,
      // Persisted like the batch path: figure extraction reads these back
      // from this request, so dropping them silently ignores .focus.md
      // figure pins and DOM figure candidates on sync runs.
      focusHint: item.focusHint,
      imageOverride: item.imageOverride,
      figureCandidates: item.figureCandidates,
      recreate: item.recreate,
      ...provenanceFields(item, dateFromIso(batchState.submitted_at)),
    };
    if (provider === 'openai' && lanesEnabled) {
      for (const lane of OPENAI_LANES) {
        batchState.requests[laneCustomId(item.customId, lane)] = {
          type: 'lane',
          lane,
          input: item.input,
          source: item.source,
          output: null,
          result: 'pending',
          error: null,
          focusHint: item.focusHint,
          imageOverride: item.imageOverride,
        };
      }
    }
  }

  if (retry) {
    insertBatchUnder(batchState, retry.guard);
  } else {
    mergeBatch(batchState);
  }

  if (provider === 'claude') {
    await runClaudeSync(id, items);
  } else {
    await runOpenAISync(id, items);
  }

  const refreshed = readState();
  const doneBatch = getBatchById(refreshed, id);
  if (doneBatch) printBatchCostSummary(doneBatch);
  return id;
}

interface ScopedCost {
  charge: number | null;
  equivalent: number | null;
  saving: number | null;
  known: number;
}

// A row that recorded usage or saved an article without a ledger predates
// receipts: its calls cost something unknown, so inclusive totals cannot be
// stated. Rows with neither (pending, or failed before any call returned) add nothing.
function predatesLedger(req: RequestState): boolean {
  return req.ledger === undefined && (req.usage !== undefined || req.result === 'succeeded');
}

function explainerCost(requests: readonly RequestState[]): ScopedCost {
  const explainers = requests.filter(req => req.type === 'explainer');
  const summary = summariseLedger(explainers.flatMap(req => req.ledger ?? []));
  const legacy = explainers.some(predatesLedger);
  return {
    charge: legacy ? null : summary.estimated_charge_usd,
    equivalent: legacy ? null : summary.api_equivalent_usd,
    saving: legacy ? null : summary.saving_usd,
    known: summary.known_charge_usd,
  };
}

function formatScopedCost(cost: ScopedCost): string {
  const usd = (amount: number | null) => amount === null ? 'unknown' : formatUsd(amount);
  return `Synthesis+repair charge=${usd(cost.charge)} equivalent=${usd(cost.equivalent)} `
    + `saving=${usd(cost.saving)} known=${formatUsd(cost.known)}`;
}

function printBatchCostSummary(batch: BatchState): void {
  console.log(`\n  Cost: ${formatScopedCost(explainerCost(Object.values(batch.requests)))}`);
}

export async function pollAndRetrieve(provider: ProviderName, batchId?: string): Promise<void> {
  const state = readState();
  const batchState = batchId
    ? getBatchById(state, batchId)
    : getLatestPendingBatchByProvider(state, provider);

  if (!batchState) {
    console.log('No pending batch found.');
    return;
  }

  const batchProvider = batchState.provider ?? 'claude';
  console.log(`  Polling batch ${batchState.id} (${batchProvider})…`);

  const isLocalOpenAIBatch = batchProvider === 'openai' && batchState.id.startsWith('codexbatch_');
  if (isLocalOpenAIBatch) {
    console.log('  Status: local_pending — processing: 1, succeeded: 0, errored: 0');
    console.log('  Executing local OpenAI/Codex lane extraction and synthesis…');
    await collectOpenAILocal(batchState);
    const refreshed = readState();
    const doneBatch = getBatchById(refreshed, batchState.id);
    if (doneBatch) printBatchCostSummary(doneBatch);
    removeJobFile(batchState.id);
    console.log('  Done.');
    return;
  }

  await pollUntilEnded('batch', POLL_INITIAL_WAIT_MS, () => pollBatchStatus(batchProvider, batchState.id));

  console.log('  Batch complete. Retrieving results…');

  if (batchProvider === 'claude') {
    await collectClaude(batchState);
  } else {
    await collectOpenAI(batchState);
  }

  const refreshed = readState();
  const doneBatch = getBatchById(refreshed, batchState.id);
  if (doneBatch) printBatchCostSummary(doneBatch);
  removeJobFile(batchState.id);
  console.log('  Done.');
}

/** Prints stored vision and lane receipt totals for the matching batches; never writes state. */
export function printAuxiliaryCosts(providerFilter?: ProviderName): void {
  for (const line of auxiliaryCostLines(readState().batches, providerFilter)) console.log(line);
}

export function printStatus(providerFilter?: ProviderName): void {
  const state = readState();
  if (state.batches.length === 0) {
    console.log('No batches recorded in state.json');
    return;
  }

  let grandIn = 0;
  let grandOut = 0;
  const shownExplainers: RequestState[] = [];
  let shown = 0;

  for (const batch of [...state.batches].reverse()) {
    const provider = batch.provider ?? 'claude';
    if (providerFilter && provider !== providerFilter) continue;
    shown += 1;

    const allReqs = Object.values(batch.requests);
    const explainers = allReqs.filter(r => r.type === 'explainer');
    const lanes = allReqs.filter(r => r.type === 'lane');
    const total = explainers.length;
    const done = explainers.filter(r => r.result === 'succeeded').length;
    const errored = explainers.filter(r => r.result === 'errored').length;
    const ready = explainers.filter(r => r.editorial === 'succeeded').length;
    const needsReview = explainers.filter(r => r.editorial === 'needs_review').length;
    const editorialUnknown = explainers.filter(r => r.result === 'succeeded' && r.editorial === undefined).length;
    const deliveryFailures = explainers.filter(r =>
      r.destinations && Object.values(r.destinations).includes('failed')).length;

    const batchIn = allReqs.reduce((s, r) => s + (r.usage?.input_tokens ?? 0), 0);
    const batchOut = allReqs.reduce((s, r) => s + (r.usage?.output_tokens ?? 0), 0);

    grandIn += batchIn;
    grandOut += batchOut;
    shownExplainers.push(...explainers);

    console.log(`\n${batch.id}  [${batch.status}]  provider: ${provider}  model: ${batch.model ?? '?'}  submitted: ${batch.submitted_at}`);
    const editorialSummary = `${ready} ready, ${needsReview} needs_review${editorialUnknown > 0 ? `, ${editorialUnknown} unknown` : ''}`;
    console.log(`  Explainers: ${total} total, ${done} succeeded, ${errored} errored  |  ${editorialSummary}  |  ${deliveryFailures} delivery failures${lanes.length > 0 ? `  |  lanes: ${lanes.length}` : ''}`);

    if (batchIn > 0) {
      console.log(`  Tokens:   ${batchIn.toLocaleString()} input + ${batchOut.toLocaleString()} output`);
    }
    console.log(`  Cost: ${formatScopedCost(explainerCost(explainers))}`);

    for (const req of explainers) {
      const tag = req.result === 'succeeded' ? '✓' : req.result === 'errored' ? '✗' : '…';
      const out = req.output ? ` → ${path.basename(req.output)}` : '';
      const tokens = req.usage
        ? `  [${req.usage.input_tokens.toLocaleString()}+${req.usage.output_tokens.toLocaleString()} tok]`
        : '';
      const outcomes = req.result === 'succeeded'
        ? `  editorial=${req.editorial ?? 'unknown'} staging=${req.destinations?.staging ?? 'unknown'} mirror=${req.destinations?.mirror ?? 'unknown'}`
        : '';
      console.log(`    ${tag} ${req.input}${out}${outcomes}${tokens} ${formatScopedCost(explainerCost([req]))}`);
    }
  }

  if (shown > 0) {
    console.log(`\n${'─'.repeat(70)}`);
    console.log(`All-time: ${grandIn.toLocaleString()} in + ${grandOut.toLocaleString()} out tokens`);
    console.log(`All-time cost: ${formatScopedCost(explainerCost(shownExplainers))}`);
  }

  if (shown === 0) {
    console.log(`No batches recorded for provider "${providerFilter}"`);
  }
}
