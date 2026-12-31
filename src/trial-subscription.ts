import { createHash, randomUUID } from 'node:crypto';
import { EditorialTrialError } from './editorial-trial';
import type { TrialRequest } from './editorial-trial';
import { loadedDotEnvSources } from './env';
import { LlmContractError, checkResult } from './llm-contract';
import type { LlmProvider, NormalizedResult, PreparedItem, RunPlan, SchemaRef } from './llm-contract';
import { buildUserInstruction } from './prompt';
import { createClaudeSubscriptionProvider } from './providers/claude-subscription';
import { createCodexSubscriptionProvider } from './providers/codex-subscription';
import { admitSubscriptionSync } from './sync-policy';
import { wireSchema } from './wire-schema';

export type TrialProvider = 'claude' | 'openai';
export type TrialGenerator = (request: TrialRequest) => Promise<NormalizedResult>;

const SYNTHESIS_TIMEOUT_MS = 600_000;

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function nonblank(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function trialPlan(provider: TrialProvider, model: string, maxTokens: number, schema: SchemaRef): RunPlan {
  const tier = { provider, route: 'subscription-cli' as const, model, maxOutputTokens: maxTokens };
  return {
    version: 1, provider, route: 'subscription-cli', strategy: 'single-pass',
    tiers: { synthesis: tier, repair: { ...tier }, vision: null },
    schema, registryDigest: 'editorial-trial', policyDigest: 'editorial-trial',
    maxRepairAttempts: 0, concurrency: 1,
    callTimeoutMs: { synthesis: SYNTHESIS_TIMEOUT_MS, repair: SYNTHESIS_TIMEOUT_MS, vision: SYNTHESIS_TIMEOUT_MS },
    activeWallClockLimitMs: SYNTHESIS_TIMEOUT_MS,
  };
}

function checkRequest(request: TrialRequest, model: string): void {
  if (request?.model !== model) {
    throw new EditorialTrialError('TRIAL_MODEL_CHANGED', `the generator was admitted for ${model}; refusing a request for ${String(request?.model)}.`);
  }
  if (!nonblank(request.system)) throw new EditorialTrialError('INVALID_TRIAL_REQUEST', 'a trial request needs a system prompt.');
  if (!nonblank(request.source)) throw new EditorialTrialError('INVALID_TRIAL_REQUEST', 'a trial request needs source text.');
  if (!Number.isSafeInteger(request.maxTokens) || request.maxTokens <= 0) {
    throw new EditorialTrialError('INVALID_TRIAL_REQUEST', 'a trial request needs a positive whole-number output budget.');
  }
}

/**
 * Admits one subscription for a matched editorial trial and returns a
 * generator that sends each request once, text only, on that subscription.
 * Call after loading dotenv. Admission refuses a missing login, any paid key
 * (including one masked in dotenv) and a metered route pin; nothing is sent
 * at admission and the policy is never installed process-wide. The output
 * budget reaches each adapter as an advisory limit, not a hard cap.
 */
export async function createTrialGenerator(provider: TrialProvider, model: string): Promise<TrialGenerator> {
  if (provider !== 'claude' && provider !== 'openai') {
    throw new EditorialTrialError('INVALID_TRIAL_PROVIDER', 'a subscription trial needs an explicit provider: claude or openai.');
  }
  if (!nonblank(model)) throw new EditorialTrialError('INVALID_TRIAL_MODEL', 'a subscription trial needs a synthesis model.');

  const env = { ...process.env };
  const policy = admitSubscriptionSync(provider, env, loadedDotEnvSources());
  const binding = policy.bindings[provider]!;
  const authFile = policy.codexAuthFile;
  const schema = wireSchema(provider);
  const schemaRef: SchemaRef = { id: 'explainer-model-output', version: 2, digest: `sha256:${sha256(JSON.stringify(schema))}` };
  const instruction = buildUserInstruction('');

  const adapterFor = (system: string): LlmProvider => {
    const common = { binding, schemaFor: () => schema, systemPrompt: () => system, sourceRoot: process.cwd(), parentEnv: env };
    return provider === 'claude'
      ? createClaudeSubscriptionProvider(common)
      : createCodexSubscriptionProvider({ ...common, authFile: authFile! });
  };

  return async (request: TrialRequest): Promise<NormalizedResult> => {
    checkRequest(request, model);
    const adapter = adapterFor(request.system);
    const sourceDigest = sha256(request.source);
    const item: PreparedItem = {
      itemId: `editorial-trial:${sourceDigest}`,
      customId: `editorial-trial-${randomUUID()}`,
      attemptId: randomUUID(),
      instruction,
      source: { digest: sourceDigest, text: request.source, images: [] },
      schema: schemaRef,
    };
    const built = await adapter.buildRequest('synthesis', item, trialPlan(provider, model, request.maxTokens, schemaRef));
    if (built.provider !== provider || built.route !== 'subscription-cli' || built.model !== model) {
      throw new LlmContractError('ROUTE_UNSUPPORTED', 'The subscription adapter built a request off the admitted provider, route or model.');
    }
    const controller = new AbortController();
    const deadline = new Date(Date.now() + SYNTHESIS_TIMEOUT_MS).toISOString();
    return checkResult(await adapter.complete({ ...built, route: built.route }, { signal: controller.signal, deadline }));
  };
}
