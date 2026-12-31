import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { LlmContractError } from './llm-contract';
import type { ProviderId, Route, Stage } from './llm-contract';

export interface ModelRow {
  id: string;
  provider: ProviderId;
  aliases?: string[];
  routes?: Route[];
  images?: boolean;
  pdf?: boolean;
}

/** USD per million tokens. A batch rate absent for a cache category leaves that category unpriced on batch-api. */
export interface PriceRow {
  inPer1M: number;
  outPer1M: number;
  cachedInPer1M?: number;
  cacheWrite5mPer1M?: number;
  cacheWrite1hPer1M?: number;
  cacheWrite30mPer1M?: number;
  cacheWrite12hPer1M?: number;
  batchInPer1M?: number;
  batchOutPer1M?: number;
  batchCachedInPer1M?: number;
  batchCacheWrite5mPer1M?: number;
  batchCacheWrite1hPer1M?: number;
  batchCacheWrite30mPer1M?: number;
  batchCacheWrite12hPer1M?: number;
  /** Rates hold through this many raw input tokens inclusive; above it the call is unpriced. */
  maxInputTokens?: number;
  /** Where and when the rates were read, for audit. */
  source?: string;
  pricedOn?: string;
  introInPer1M?: number;
  introOutPer1M?: number;
  introUntil?: string;
  verified?: boolean;
}

export interface ModelRegistry {
  digest: string;
  tiers: Record<string, Record<string, string>>;
  localStages: Record<string, Record<string, string>>;
  models: Record<string, ModelRow>;
  pricing: Record<string, PriceRow>;
}

export interface PriceStatus {
  status: 'priced' | 'unpriced' | 'review_due';
  code?: 'PRICE_REVIEW_DUE';
  inputPer1M?: number;
  outputPer1M?: number;
  cachedInputPer1M?: number;
}

const PROVIDERS: readonly ProviderId[] = ['claude', 'openai', 'gemini'];

/**
 * Offline rows read from the providers' pricing pages. They supersede the
 * generated snapshot and MCP_MODEL_REGISTRY rows for the same id; config/models.json and
 * EXPLAINER_MODEL_REGISTRY rows still replace them whole.
 */
export const DEFAULT_PRICE_ROWS: Readonly<Record<string, Readonly<PriceRow>>> = Object.freeze({
  'gpt-6.3-astra': Object.freeze({
    inPer1M: 8, outPer1M: 40, cachedInPer1M: 0.4, cacheWrite30mPer1M: 10, cacheWrite12hPer1M: 20,
    batchInPer1M: 4, batchOutPer1M: 20, batchCachedInPer1M: 0.2, batchCacheWrite30mPer1M: 5, batchCacheWrite12hPer1M: 10,
    maxInputTokens: 272000,
    source: 'https://developers.openai.com/api/docs/pricing/', pricedOn: '2026-12-16', verified: true,
  }),
  'claude-opus-5-5': Object.freeze({
    inPer1M: 4, outPer1M: 20, cachedInPer1M: 0.2, cacheWrite5mPer1M: 5, cacheWrite1hPer1M: 8,
    batchInPer1M: 2, batchOutPer1M: 10, batchCachedInPer1M: 0.1, batchCacheWrite5mPer1M: 2.5, batchCacheWrite1hPer1M: 4,
    source: 'https://platform.claude.com/docs/en/about-claude/pricing', pricedOn: '2026-12-16', verified: true,
  }),
});

const DEFAULT_PRICE_OWNERS: Readonly<Record<string, ProviderId>> = Object.freeze({
  'gpt-6.3-astra': 'openai',
  'claude-opus-5-5': 'claude',
});

/** The provider that owns a model, for pricing checks; null when neither the registry nor the offline rows say. */
export function pricedModelOwner(reg: ModelRegistry, id: string): ProviderId | null {
  if (Object.hasOwn(reg.models, id)) return reg.models[id].provider;
  return Object.hasOwn(DEFAULT_PRICE_OWNERS, id) ? DEFAULT_PRICE_OWNERS[id] : null;
}

const DEFAULT_ROOT = path.join(__dirname, '..');

type StageProfile = { alias: string } | { id: string } | null;

const COMPATIBILITY_PROFILE: Record<ProviderId, Record<Stage, StageProfile>> = {
  claude: {
    synthesis: { id: 'claude-opus-4-8' },
    repair: { alias: 'sonnet' },
    vision: { alias: 'sonnet' },
  },
  openai: {
    synthesis: { id: 'gpt-5.6-terra' },
    repair: { alias: 'mini' },
    vision: { alias: 'batch' },
  },
  gemini: {
    synthesis: null,
    repair: { alias: 'flash' },
    vision: { alias: 'flash' },
  },
};

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isProvider(value: unknown): value is ProviderId {
  return typeof value === 'string' && (PROVIDERS as readonly string[]).includes(value);
}

function readLayer(file: string, label: string, missingCode: 'REGISTRY_NOT_FOUND' | null): Json | null {
  if (!fs.existsSync(file)) {
    if (missingCode) throw new LlmContractError(missingCode, `${label} not found: ${file}`);
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (!isRecord(parsed)) throw new Error('top level is not an object');
    return parsed;
  } catch (error) {
    throw new LlmContractError('REGISTRY_INVALID', `${label} is not valid registry JSON: ${(error as Error).message}`);
  }
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function mergeLayer(reg: Omit<ModelRegistry, 'digest'>, layer: Json, label: string, isLocal: boolean): void {
  for (const provider of PROVIDERS) {
    const tierObject = layer[provider];
    if (!isRecord(tierObject)) continue;
    for (const [alias, value] of Object.entries(tierObject)) {
      if (typeof value !== 'string') continue;
      (reg.tiers[provider] ??= {})[alias] = value;
      if (!isLocal) reg.models[value] ??= { id: value, provider };
    }
  }

  if (isRecord(layer.models)) {
    for (const [id, row] of Object.entries(layer.models)) {
      if (!isRecord(row) || !isProvider(row.provider)) {
        throw new LlmContractError('REGISTRY_INVALID', `${label}: model "${id}" names an unknown provider.`);
      }
      reg.models[id] = { ...reg.models[id], ...(row as Omit<ModelRow, 'id'>), id };
    }
  }

  if (isRecord(layer.pricing)) {
    for (const [id, row] of Object.entries(layer.pricing)) {
      if (id.startsWith('_') || !isRecord(row)) continue;
      for (const field of ['inPer1M', 'outPer1M'] as const) {
        const rate = row[field];
        if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0) {
          throw new LlmContractError('REGISTRY_INVALID', `${label}: price row "${id}" needs a non-negative ${field}.`);
        }
      }
      reg.pricing[id] = row as unknown as PriceRow;
    }
  }

  if (isLocal && isRecord(layer.tiers)) {
    for (const [provider, stages] of Object.entries(layer.tiers)) {
      if (!isProvider(provider) || !isRecord(stages)) {
        throw new LlmContractError('REGISTRY_INVALID', `${label}: tiers.${provider} is not a provider stage map.`);
      }
      for (const [stage, id] of Object.entries(stages)) {
        if (typeof id !== 'string') {
          throw new LlmContractError('REGISTRY_INVALID', `${label}: tiers.${provider}.${stage} must be a model id.`);
        }
        (reg.localStages[provider] ??= {})[stage] = id;
      }
    }
  }
}

function assertAliasesUnique(models: Record<string, ModelRow>): void {
  const owners = new Map<string, string>();
  for (const row of Object.values(models)) owners.set(row.id, row.id);
  for (const row of Object.values(models)) {
    for (const alias of row.aliases ?? []) {
      const owner = owners.get(alias);
      if (owner !== undefined && owner !== row.id) {
        throw new LlmContractError('REGISTRY_INVALID', `Alias "${alias}" of "${row.id}" collides with "${owner}".`);
      }
      owners.set(alias, row.id);
    }
  }
}

export function loadModelRegistry(opts: { env?: Record<string, string | undefined>; repoRoot?: string } = {}): ModelRegistry {
  const env = opts.env ?? process.env;
  const root = opts.repoRoot ?? DEFAULT_ROOT;
  const resolveFile = (value: string) => path.resolve(root, value);
  const fleetPath = env.MCP_MODEL_REGISTRY ? resolveFile(env.MCP_MODEL_REGISTRY) : null;
  const explicitPath = env.EXPLAINER_MODEL_REGISTRY ? resolveFile(env.EXPLAINER_MODEL_REGISTRY) : null;

  const snapshot = readLayer(path.join(root, 'config', 'models.snapshot.json'), 'Model snapshot', null);
  if (!snapshot && !fleetPath && !explicitPath) {
    throw new LlmContractError(
      'REGISTRY_UNAVAILABLE',
      'No config/models.snapshot.json and no MCP_MODEL_REGISTRY or EXPLAINER_MODEL_REGISTRY file.',
    );
  }

  const reg: Omit<ModelRegistry, 'digest'> = { tiers: {}, localStages: {}, models: {}, pricing: {} };
  if (snapshot) mergeLayer(reg, snapshot, 'Model snapshot', false);
  if (fleetPath) mergeLayer(reg, readLayer(fleetPath, 'MCP_MODEL_REGISTRY file', 'REGISTRY_NOT_FOUND')!, 'MCP_MODEL_REGISTRY file', false);
  for (const [id, row] of Object.entries(DEFAULT_PRICE_ROWS)) reg.pricing[id] = { ...row };
  const local = readLayer(path.join(root, 'config', 'models.json'), 'Local config/models.json', null);
  if (local) mergeLayer(reg, local, 'Local config/models.json', true);
  if (explicitPath) {
    mergeLayer(reg, readLayer(explicitPath, 'EXPLAINER_MODEL_REGISTRY file', 'REGISTRY_NOT_FOUND')!, 'EXPLAINER_MODEL_REGISTRY file', false);
  }

  assertAliasesUnique(reg.models);
  const digest = crypto.createHash('sha256').update(canonical(reg)).digest('hex');
  return { ...reg, digest };
}

export function lookupModel(reg: ModelRegistry, idOrAlias: string): ModelRow {
  const exact = Object.hasOwn(reg.models, idOrAlias) ? reg.models[idOrAlias] : undefined;
  if (exact) return exact;
  const aliased = Object.values(reg.models).find(row => row.aliases?.includes(idOrAlias));
  if (aliased) return aliased;
  throw new LlmContractError('UNKNOWN_MODEL', `Model "${idOrAlias}" is not in the model registry.`);
}

export function modelProvider(reg: ModelRegistry, id: string): ProviderId {
  return lookupModel(reg, id).provider;
}

export function resolveStageModel(
  reg: ModelRegistry,
  provider: ProviderId,
  stage: Stage,
  opts: { env?: Record<string, string | undefined> } = {},
): { model: string; source: 'env' | 'local' | 'profile' } {
  const env = opts.env ?? process.env;
  const envKey = `MODEL_${provider.toUpperCase()}_${stage.toUpperCase()}`;
  let requested: string | undefined;
  let source: 'env' | 'local' | 'profile';

  if (env[envKey]) {
    requested = env[envKey];
    source = 'env';
  } else if (reg.localStages[provider]?.[stage]) {
    requested = reg.localStages[provider][stage];
    source = 'local';
  } else {
    source = 'profile';
    const entry = COMPATIBILITY_PROFILE[provider][stage];
    if (!entry) {
      throw new LlmContractError(
        'UNKNOWN_MODEL',
        `${provider} has no default ${stage} model; set ${envKey}.`,
      );
    }
    requested = 'id' in entry ? entry.id : reg.tiers[provider]?.[entry.alias];
    if (!requested) {
      throw new LlmContractError('UNKNOWN_MODEL', `Tier alias ${provider}.${(entry as { alias: string }).alias} is not in the model registry.`);
    }
  }

  const row = lookupModel(reg, requested!);
  if (row.provider !== provider) {
    throw new LlmContractError(
      'MODEL_PROVIDER_MISMATCH',
      `Model "${row.id}" belongs to ${row.provider}, not ${provider}, for stage ${stage}.`,
    );
  }
  return { model: row.id, source };
}

export function priceFor(reg: ModelRegistry, id: string, now: Date): PriceStatus {
  const row = Object.hasOwn(reg.pricing, id) ? reg.pricing[id] : undefined;
  if (!row) return { status: 'unpriced' };
  const promotionEnded = row.introUntil !== undefined && new Date(row.introUntil).getTime() < now.getTime();
  const reviewDue = row.verified === false || promotionEnded;
  return {
    status: reviewDue ? 'review_due' : 'priced',
    ...(reviewDue ? { code: 'PRICE_REVIEW_DUE' as const } : {}),
    inputPer1M: row.inPer1M,
    outputPer1M: row.outPer1M,
    ...(row.cachedInPer1M !== undefined ? { cachedInputPer1M: row.cachedInPer1M } : {}),
  };
}
