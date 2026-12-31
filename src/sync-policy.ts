import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { childEnvironment, parseRoutePreference, resolveCredentialBinding } from './routes';
import type { CredentialBinding, CredentialInventory } from './routes';
import { sanitisedChatGptLogin } from './providers/codex-subscription';
import type { ProviderName } from './providers';

/**
 * Production sync (`process --sync`) runs only on subscriptions: Claude OAuth
 * through the Agent SDK and the Codex ChatGPT login through the Codex CLI.
 * The CLI admits a frozen policy once, after dotenv loading and before any
 * work; every sync transport then consults it, so a credential that appears
 * or changes later can never move a call onto metered API billing.
 */

type Environment = Readonly<Record<string, string | undefined>>;

export interface SubscriptionPolicy {
  readonly provider: ProviderName;
  readonly visionProvider: ProviderName;
  readonly codexAuthFile: string | null;
  readonly bindings: Readonly<Partial<Record<ProviderName, CredentialBinding>>>;
}

export class SyncAdmissionError extends Error {}

const PAID_CREDENTIALS: Readonly<Record<ProviderName, readonly string[]>> = {
  claude: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'],
  openai: ['OPENAI_API_KEY', 'CODEX_API_KEY'],
};
const ALL_PAID_CREDENTIALS = [...PAID_CREDENTIALS.claude, ...PAID_CREDENTIALS.openai, 'GEMINI_API_KEY'];

function present(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

export function effectiveCodexAuthFile(env: Environment = process.env): string {
  const codexHome = present(env.CODEX_HOME)
    ? env.CODEX_HOME!.trim()
    : path.join(present(env.HOME) ? env.HOME!.trim() : os.homedir(), '.codex');
  return path.join(codexHome, 'auth.json');
}

export type CodexLoginState = 'chatgpt' | 'api-key' | 'missing' | 'malformed';

function readCodexAuth(file: string): { state: CodexLoginState; login: Record<string, unknown> | null } {
  let raw: string;
  try { raw = fs.readFileSync(file, 'utf8'); }
  catch { return { state: 'missing', login: null }; }
  let auth: unknown;
  try { auth = JSON.parse(raw); }
  catch { return { state: 'malformed', login: null }; }
  const login = sanitisedChatGptLogin(auth);
  if (login) return { state: 'chatgpt', login };
  const key = (auth as { OPENAI_API_KEY?: unknown } | null)?.OPENAI_API_KEY;
  return { state: typeof key === 'string' && key.trim() ? 'api-key' : 'malformed', login: null };
}

export function codexLoginState(file: string): CodexLoginState {
  return readCodexAuth(file).state;
}

function routePinProblem(env: Environment, name: string, allowed: readonly string[]): string | null {
  const value = env[name];
  if (value === undefined || value.trim() === '') return null;
  if (allowed.includes(value.trim().toLowerCase())) return null;
  return `${name}=${value.trim()} pins a metered route; sync accepts only ${allowed.filter(Boolean)[0]}. Unset it.`;
}

function preferenceProblem(env: Environment, name: string): string | null {
  const value = env[name];
  if (value === undefined) return null;
  try {
    if (parseRoutePreference(value).includes('subscription-cli')) return null;
  } catch {
    return `${name} is not a valid route preference; sync needs it to include "subscription".`;
  }
  return `${name} excludes "subscription", so sync has no route to use. Unset it or include "subscription".`;
}

function visionProviderChoice(env: Environment, provider: ProviderName): { provider?: ProviderName; problem?: string } {
  const explicit = ['VISION_PROVIDER', 'FIGURE_VLM_PROVIDER']
    .filter(name => present(env[name]))
    .map(name => ({ name, value: env[name]!.trim().toLowerCase() }));
  if (explicit.length === 2 && explicit[0].value !== explicit[1].value) {
    return { problem: 'VISION_PROVIDER and FIGURE_VLM_PROVIDER disagree. Set one subscription provider for figure vision.' };
  }
  const value = explicit[0]?.value ?? provider;
  if (value !== 'claude' && value !== 'openai') {
    return { problem: `${explicit[0]?.name} names an unknown provider. Use claude or openai.` };
  }
  return { provider: value };
}

function declaredPaid(provider: ProviderName, sources: readonly Environment[]): string[] {
  return PAID_CREDENTIALS[provider].filter(name => sources.some(source => present(source[name])));
}

function claudeProblems(env: Environment, sources: readonly Environment[], role: string): string[] {
  const problems: string[] = [];
  if (!present(env.CLAUDE_CODE_OAUTH_TOKEN)) {
    problems.push(`${role} needs Claude OAuth: export CLAUDE_CODE_OAUTH_TOKEN (from \`claude setup-token\`) or use process:claude:tmux.`);
  }
  const paid = declaredPaid('claude', sources);
  if (paid.length) {
    problems.push(`${role} refuses ${paid.join(' and ')}; remove ${paid.length > 1 ? 'them' : 'it'} from the shell, .env and .env.local, or use process:claude:tmux.`);
  }
  return problems;
}

function openaiProblems(sources: readonly Environment[], authFile: string, role: string): string[] {
  const problems: string[] = [];
  const paid = declaredPaid('openai', sources);
  if (paid.length) {
    problems.push(`${role} refuses ${paid.join(' and ')}; remove ${paid.length > 1 ? 'them' : 'it'} from the shell, .env and .env.local.`);
  }
  const state = codexLoginState(authFile);
  if (state === 'missing') {
    problems.push(`${role} needs a Codex ChatGPT login: run \`codex login\` (no Codex auth file at $CODEX_HOME or ~/.codex).`);
  } else if (state === 'api-key') {
    problems.push(`${role} refuses a Codex auth file that holds OPENAI_API_KEY; run \`codex logout\` then \`codex login\` with ChatGPT.`);
  } else if (state === 'malformed') {
    problems.push(`${role} needs a ChatGPT-mode Codex login with an access token; run \`codex login\` with ChatGPT.`);
  }
  return problems;
}

function bindingFor(provider: ProviderName, env: Environment, authFile: string): CredentialBinding {
  const oauth = env.CLAUDE_CODE_OAUTH_TOKEN;
  const inventory: CredentialInventory = {
    kinds: {
      ...(present(oauth) ? { 'claude-oauth-token': 'present' as const } : {}),
      ...(codexLoginState(authFile) === 'chatgpt' ? { 'codex-chatgpt-login': 'present' as const } : {}),
    },
    codexAuth: provider === 'openai' ? codexLoginState(authFile) : undefined,
    read(kind) {
      if (kind === 'claude-oauth-token' && present(oauth)) return oauth!;
      throw new SyncAdmissionError('Subscription sync reads no credential other than the Claude OAuth token.');
    },
  };
  return resolveCredentialBinding(provider, 'subscription-cli', inventory);
}

function syncGuidance(provider: ProviderName): string {
  const sync = provider === 'claude'
    ? 'PROVIDER=claude EXTRA_ARGS=--sync SESSION_NAME=explainer-claude-sync npm run process:secure:tmux'
    : 'npm run process -- --provider openai --sync';
  return `Sync mode bills subscriptions only (Claude OAuth or a Codex ChatGPT login) and never falls back to an API key.\n`
    + `  Sync:      ${sync}\n`
    + `  API batch: npm run process -- --provider ${provider}   (omit --sync; uses the API key)`;
}

/**
 * Admits a subscription-only sync run or throws a SyncAdmissionError whose
 * message names every problem and the fix, without echoing any credential.
 * `dotenvSources` are the raw dotenv files: a paid key declared there is
 * refused even when a shell value or a higher-priority file masks it.
 */
export function admitSubscriptionSync(
  provider: ProviderName,
  env: Environment = process.env,
  dotenvSources: readonly Environment[] = [],
): SubscriptionPolicy {
  const problems: string[] = [];
  const credentialSources = [env, ...dotenvSources];
  for (const pin of [
    routePinProblem(env, 'REPAIR_ROUTE', ['subscription-cli']),
    routePinProblem(env, 'VISION_ROUTE', ['subscription-cli']),
    routePinProblem(env, 'FIGURE_VLM_ROUTE', ['subscription', 'auto']),
    preferenceProblem(env, 'ROUTE_PREFERENCE'),
    preferenceProblem(env, 'VISION_ROUTE_PREFERENCE'),
  ]) {
    if (pin) problems.push(pin);
  }
  const vision = visionProviderChoice(env, provider);
  if (vision.problem) problems.push(vision.problem);

  const authFile = effectiveCodexAuthFile(env);
  const providers = [...new Set([provider, vision.provider ?? provider])];
  for (const used of providers) {
    const role = used === provider
      ? `${used === 'claude' ? 'Claude' : 'OpenAI'} sync`
      : `${used === 'claude' ? 'Claude' : 'OpenAI'} figure vision`;
    problems.push(...(used === 'claude' ? claudeProblems(env, credentialSources, role) : openaiProblems(credentialSources, authFile, role)));
  }
  if (problems.length) {
    throw new SyncAdmissionError(`Refusing ${provider} sync before any work:\n`
      + problems.map(problem => `  - ${problem}`).join('\n') + `\n${syncGuidance(provider)}`);
  }

  const bindings: Partial<Record<ProviderName, CredentialBinding>> = {};
  for (const used of providers) bindings[used] = bindingFor(used, env, authFile);
  return Object.freeze({
    provider,
    visionProvider: vision.provider ?? provider,
    codexAuthFile: bindings.openai ? authFile : null,
    bindings: Object.freeze(bindings),
  });
}

let activePolicy: SubscriptionPolicy | null = null;

export function installSubscriptionPolicy(policy: SubscriptionPolicy | null): void {
  activePolicy = policy;
}

export function activeSubscriptionPolicy(): SubscriptionPolicy | null {
  return activePolicy;
}

function admittedBinding(policy: SubscriptionPolicy, provider: ProviderName): CredentialBinding {
  const binding = policy.bindings[provider];
  if (!binding) {
    throw new SyncAdmissionError(`${provider} was not admitted for this subscription sync run; refusing rather than using an API key.`);
  }
  return binding;
}

export function assertSubscriptionProvider(policy: SubscriptionPolicy, provider: ProviderName): void {
  admittedBinding(policy, provider);
}

/** Allowlisted child environment for an admitted subscription transport. */
export function subscriptionChildEnv(
  policy: SubscriptionPolicy, provider: ProviderName, parentEnv: Environment = process.env,
): Record<string, string> {
  return childEnvironment(admittedBinding(policy, provider), parentEnv);
}

/** Parent environment minus every metered-API credential, for subscription children outside a policy. */
export function withoutPaidCredentials(env: Environment = process.env): Record<string, string> {
  const child: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && !ALL_PAID_CREDENTIALS.includes(key)) child[key] = value;
  }
  return child;
}

/**
 * Copies the admitted ChatGPT login, minus any API key, into a private
 * CODEX_HOME for one Codex child. Re-reads the auth file per call so a login
 * that has since gained an API key or lost its token fails closed.
 */
export function isolatedCodexHome(policy: SubscriptionPolicy): { dir: string; cleanup(): void } {
  admittedBinding(policy, 'openai');
  const { login } = readCodexAuth(policy.codexAuthFile!);
  if (!login) {
    throw new SyncAdmissionError('The Codex ChatGPT login changed since admission and is no longer a keyless ChatGPT login; stopping rather than switching to the API. Run `codex login` and retry.');
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-codex-home-'));
  fs.chmodSync(dir, 0o700);
  fs.writeFileSync(path.join(dir, 'auth.json'), JSON.stringify(login), { mode: 0o600 });
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
