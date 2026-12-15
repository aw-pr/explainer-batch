import { createHash } from 'node:crypto';
import type { ExplainerV2 } from '../contract/explainer-v2';
import { finalizeResult, type FinalizeContext } from './finalize';
import { checkResult, type NormalizedResult, type ProviderId, type Route, type TokenUsage } from './llm-contract';
import type { persistArtefact } from './output';
import { buildSystemPrompt, type SystemPromptStyle } from './prompt';

export type TrialLabel = 'A' | 'B' | 'C' | 'D';
export type TrialPrompt = 'default' | 'relaxed';
export type TrialPolicy = 'strict' | 'advisory';

export interface TrialRequest {
  system: string;
  source: string;
  model: string;
  maxTokens: number;
}

export interface CompareOptions {
  source: string;
  model: string;
  maxTokens: number;
  date: string;
  generate: (request: TrialRequest) => Promise<NormalizedResult>;
  labels: readonly string[];
  expectedProvider?: 'claude' | 'openai';
}

export type ReaderArticle = Pick<ExplainerV2, 'hero' | 'top_block' | 'sections' | 'charts' | 'references' | 'end_takeaway'>;

export interface BlindRow {
  label: TrialLabel;
  article: ReaderArticle;
}

export interface TrialAudit {
  prompt: TrialPrompt;
  policy: TrialPolicy;
  status: 'succeeded' | 'needs_review';
  warnings: string[];
  issues: string[];
  sourceSha256: string;
  model: string;
  maxTokens: number;
  provider: ProviderId;
  route: Route;
  promptSha256: string;
  attemptId: string;
  usage: TokenUsage;
}

export class EditorialTrialError extends Error {
  constructor(readonly code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'EditorialTrialError';
  }
}

const LABELS: readonly TrialLabel[] = ['A', 'B', 'C', 'D'];
const PROMPTS: ReadonlyArray<{ prompt: TrialPrompt; style?: SystemPromptStyle }> = [
  { prompt: 'default' }, { prompt: 'relaxed', style: 'relaxed' },
];
const POLICIES: ReadonlyArray<{ policy: TrialPolicy; stylePolicy?: FinalizeContext['stylePolicy'] }> = [
  { policy: 'strict' }, { policy: 'advisory', stylePolicy: 'advisory' },
];

function checkedLabels(labels: readonly string[]): TrialLabel[] {
  const valid = Array.isArray(labels) && labels.length === LABELS.length
    && new Set(labels).size === LABELS.length && labels.every(label => LABELS.includes(label as TrialLabel));
  if (!valid) throw new EditorialTrialError('INVALID_LABELS', 'labels must be a permutation of A, B, C and D.');
  return [...labels] as TrialLabel[];
}

function memoryCheckpoints(): FinalizeContext['checkpoints'] {
  const values = new Map<string, unknown>();
  return { get: key => values.get(key), put: (key, value) => { values.set(key, value); } };
}

const discardPersist: typeof persistArtefact = async () => ({
  jsonPath: '',
  destinations: { output: 'written', staging: 'skipped', mirror: 'skipped' },
});

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function receiptMismatches(
  receipt: NormalizedResult, expected: { provider: ProviderId; model: string }, priorAttempts: ReadonlySet<string>,
): string[] {
  const found: Array<[string, unknown, unknown]> = [
    ['provider', receipt.provider, expected.provider],
    ['model', receipt.model, expected.model],
    ['route', receipt.route, 'subscription-cli'],
    ['stage', receipt.stage, 'synthesis'],
  ];
  return [
    ...found.filter(([, actual, wanted]) => actual !== wanted)
      .map(([field, actual, wanted]) => `${field} ${String(actual)} is not ${String(wanted)}`),
    ...(priorAttempts.has(receipt.attemptId) ? [`attemptId ${receipt.attemptId} was already used in this trial`] : []),
  ];
}

function readerArticle(article: ExplainerV2): ReaderArticle {
  const { hero, top_block, sections, charts, references, end_takeaway } = article;
  return { hero, top_block, sections, charts, references, ...(end_takeaway ? { end_takeaway } : {}) };
}

export async function comparePaper(options: CompareOptions): Promise<{ blind: BlindRow[]; key: Record<TrialLabel, TrialAudit> }> {
  const labels = checkedLabels(options.labels);
  const { source, model, maxTokens, date, generate, expectedProvider } = options;
  const sourceSha256 = sha256(source);
  const itemKey = `editorial-trial:${sourceSha256}`;
  const treatments: Array<{ article: ReaderArticle; audit: TrialAudit }> = [];
  const attempts = new Set<string>();

  for (const { prompt, style } of PROMPTS) {
    const system = buildSystemPrompt(style);
    const receipt = checkResult(await generate({ system, source, model, maxTokens }));
    if (expectedProvider && receipt.finishReason === 'stop') {
      const mismatches = receiptMismatches(receipt, { provider: expectedProvider, model }, attempts);
      if (mismatches.length) {
        throw new EditorialTrialError('TRIAL_RECEIPT_MISMATCH', `${prompt} generation receipt: ${mismatches.join('; ')}.`);
      }
    }
    attempts.add(receipt.attemptId);
    const promptSha256 = sha256(system);
    for (const { policy, stylePolicy } of POLICIES) {
      const outcome = await finalizeResult(itemKey, receipt, {
        stamp: { expectedDate: date }, checkpoints: memoryCheckpoints(), persist: discardPersist, stylePolicy,
      });
      if (outcome.status === 'errored') throw new EditorialTrialError(outcome.code, outcome.message);
      treatments.push({
        article: readerArticle(outcome.article),
        audit: {
          prompt, policy, status: outcome.status, warnings: outcome.warnings, issues: outcome.issues,
          sourceSha256, model, maxTokens, provider: receipt.provider, route: receipt.route, promptSha256,
          attemptId: receipt.attemptId, usage: receipt.usage,
        },
      });
    }
  }

  const blind = treatments.map(({ article }, i) => ({ label: labels[i], article }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const key = Object.fromEntries(treatments.map(({ audit }, i) => [labels[i], audit])) as Record<TrialLabel, TrialAudit>;
  return { blind, key };
}
