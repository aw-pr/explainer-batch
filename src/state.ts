import fs from 'fs';
import path from 'path';
import type { LedgerEntry } from './cost-ledger';
import type { EditorialProfileName } from './editorial-profile';
import { LlmContractError } from './llm-contract';
import type { ProviderName } from './providers';
import { withStateLock } from './state-v2';

// Overridable so parallel runs can each use an isolated state file (avoids the
// read-modify-write race on a single shared state.json). Defaults to the repo root.
const STATE_FILE = process.env.EXPLAINER_STATE_FILE
  ? path.resolve(process.env.EXPLAINER_STATE_FILE)
  : path.join(__dirname, '..', 'state.json');

// Defined here (its persistence home) rather than in preprocess.ts, to avoid a
// state → preprocess → output → state import cycle; preprocess.ts and
// figure-vlm.ts both import it from here.
export interface FigureCandidate {
  /** Resolved absolute URL (new URL(src, pageUrl)). */
  imgSrc: string;
  /** <figcaption> text, kept separate from the asset. */
  figcaption?: string;
  /** <img alt>. */
  alt?: string;
  /** Parsed "Figure N" label from the figcaption. */
  sourceFigure?: string;
  /** formatLabel string (`Figure 5`, `Table 1`, `Figure 2b`) from the caption text, `--figure-label`, aria-label, LaTeXML id or data-label. */
  label?: string;
  /** Every asset URL, resolved, entity-decoded and unwrapped from `/_next/image`, in source order. */
  sources?: string[];
}

/**
 * Per-paper figure-recreation directive from the focus sidecar. Defined here
 * (its persistence home) for the same cycle-avoidance reason as
 * FigureCandidate: preprocess.ts writes it, output.ts reads it at collect time.
 */
export interface RecreateDirective {
  /** False only when the sidecar explicitly says `recreate: no` (overrides FIGURE_RECREATE=1). */
  enabled: boolean;
  /** Pinned figure to recreate, normalised like image:, e.g. "Figure 3". */
  target?: string;
  /** Free-text axis guidance passed verbatim to the extraction prompt. */
  xHint?: string;
  yHint?: string;
  /** User-supplied data sidecar (CSV or JSON filename relative to the input dir). */
  dataFile?: string;
}

/**
 * Token sums count only reported tokens. Explainer rows that carry a ledger
 * omit the money fields; rows written before the ledger, and lane rows, keep them.
 * Lane money is reported from the lane row's ledger, not from these fields.
 */
export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  standard_cost_usd?: number | null;
  batch_cost_usd?: number | null;
  saving_usd?: number | null;
}

export interface DetectedCitation {
  authors: Array<{ family: string; given?: string }>;
  year?: number;
  title: string;
  venue?: string;
  url: string;
}

export interface RequestState {
  type: 'explainer' | 'lane';
  lane?: string;
  input: string; // PDF filename (relative to input/) or URL
  source?: {
    kind: 'url' | 'local_pdf';
    url?: string;
    filename?: string;
    filePath?: string;
    cachedPdfPath?: string;
  };
  /** Lowercase SHA-256 of the local PDF bytes read when a sync run started; absent on URLs and older rows. */
  pdfSha256?: string;
  output: string | null;
  result: 'pending' | 'succeeded' | 'errored';
  error: string | null;
  usage?: TokenUsage;
  /**
   * One priced entry per returned call: synthesis and repair on an explainer row,
   * the extraction call on a lane row. Absent on rows saved before it was recorded.
   */
  ledger?: LedgerEntry[];
  /** One priced entry per returned lead-figure vision call, whether or not a figure survived. */
  vision_ledger?: LedgerEntry[];
  focusHint?: string;
  imageOverride?: {
    source_figure?: string;
    caption?: string;
    alt_text?: string;
    pageHint?: number;
  };
  figureCandidates?: FigureCandidate[];
  recreate?: RecreateDirective;
  /** Submit date (YYYY-MM-DD) the quality date check compares against. */
  expectedDate?: string;
  detectedCitation?: DetectedCitation;
  publishedOn?: string;
  /** Editorial decision for a saved article; absent on rows saved before it was recorded. */
  editorial?: 'succeeded' | 'needs_review';
  /** Per-destination delivery of a saved article; absent on rows saved before it was recorded. */
  destinations?: DeliveryOutcomes;
}

export type DeliveryStatus = 'written' | 'skipped' | 'failed';

export interface DeliveryOutcomes {
  output: 'written';
  staging: DeliveryStatus;
  mirror: DeliveryStatus;
}

export interface BatchState {
  id: string;
  provider?: ProviderName;
  model: string;
  lane_model?: string;
  synthesis_model?: string;
  /** Second-stage OpenAI batch id, persisted at creation so a crash during
   *  the synthesis poll can resume instead of resubmitting (and repaying). */
  synthesis_batch_id?: string;
  submitted_at: string;
  status: 'processing' | 'ended';
  /** True when the run started under an admitted subscription sync policy; absent on older and API runs. */
  subscription_sync?: true;
  /** Id of the run whose failed local PDFs this run retries. */
  retryOf?: string;
  /** First-draft preset chosen at submission; collection reads only this. Absent means legacy defaults. */
  editorialProfile?: EditorialProfileName;
  requests: Record<string, RequestState>;
}

export interface State {
  batches: BatchState[];
  openai_file_cache?: Record<string, {
    file_id: string;
    sha256: string;
    size_bytes: number;
    updated_at: string;
  }>;
}

function empty(): State {
  return { batches: [], openai_file_cache: {} };
}

export function readState(): State {
  if (!fs.existsSync(STATE_FILE)) return empty();
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (error) {
    // Never silently discard a state file that fails to parse: it holds batch
    // ids and Files API ids that cannot be recovered any other way.
    const backupFile = `${STATE_FILE}.corrupt-${Date.now()}`;
    fs.copyFileSync(STATE_FILE, backupFile);
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `\n  ✗ state: FAILED to parse ${path.basename(STATE_FILE)}: ${message}\n` +
      `  ✗ state: corrupt file preserved at ${backupFile}\n` +
      `  ✗ state: continuing with EMPTY state; restore the backup to recover batch ids\n`
    );
    return empty();
  }
  // A migrated file must never read as v1: the next write would replace it.
  if (typeof parsed === 'object' && parsed !== null && 'version' in parsed) {
    throw new LlmContractError('STATE_VERSION_UNSUPPORTED',
      `${STATE_FILE} carries state version ${JSON.stringify((parsed as { version: unknown }).version)}; `
      + 'this runtime reads only the unversioned v1 state and will not overwrite it.');
  }
  return parsed as State;
}

export function writeState(state: State): void {
  // Write-then-rename so a crash mid-write can never leave a truncated
  // state.json (the rename is atomic on the same filesystem).
  const tmpFile = `${STATE_FILE}.tmp-${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

// Applies `mutate` to a fresh read and writes it back, all under the shared
// state lock, so concurrent runs cannot interleave a read with a replacement.
// Synchronous: never await model or network work inside it.
function transactLegacyState(mutate: (state: State) => void): void {
  withStateLock(STATE_FILE, () => {
    const state = readState();
    mutate(state);
    writeState(state);
  });
}

// Collectors hold a batch in memory across long awaits (repairs, synthesis).
// Writing back their whole stale State snapshot would clobber anything other
// runs persisted meanwhile, so merge just this batch into a fresh read.
export function mergeBatch(batch: BatchState): void {
  transactLegacyState(state => {
    const index = state.batches.findIndex(b => b.id === batch.id);
    if (index >= 0) {
      state.batches[index] = batch;
    } else {
      state.batches.push(batch);
    }
  });
}

/**
 * Adds a new batch only if `guard`, run against a fresh read under the same
 * lock, does not throw; a throwing guard leaves the state file untouched.
 */
export function insertBatchUnder(batch: BatchState, guard: (state: State) => void): void {
  transactLegacyState(state => {
    guard(state);
    if (state.batches.some(b => b.id === batch.id)) {
      throw new Error(`Batch ${batch.id} already exists in state; refusing to replace it.`);
    }
    state.batches.push(batch);
  });
}

// Same stale-snapshot concern as mergeBatch: file uploads happen between the
// cache read and the write, so merge keys into a fresh read (ours win).
export function mergeOpenAIFileCache(cache: NonNullable<State['openai_file_cache']>): void {
  transactLegacyState(state => {
    state.openai_file_cache = { ...(state.openai_file_cache ?? {}), ...cache };
  });
}

export function getLatestPendingBatchByProvider(state: State, provider: ProviderName): BatchState | undefined {
  return [...state.batches]
    .reverse()
    .find(b => b.status === 'processing' && !b.id.startsWith('sync_') && (b.provider ?? 'claude') === provider);
}

export function getBatchById(state: State, id: string): BatchState | undefined {
  return state.batches.find(b => b.id === id);
}
