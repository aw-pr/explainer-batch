import Anthropic from '@anthropic-ai/sdk';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { structuredOutputEnabled } from './wire-schema';
import { anthropicUsage, responsesUsage, returnedModelId } from './batch-usage';
import type { TokenUsage } from './llm-contract';
import {
  activeSubscriptionPolicy, codexLoginState, isolatedCodexHome, subscriptionChildEnv, withoutPaidCredentials,
  type SubscriptionPolicy,
} from './sync-policy';

export const PROVIDER_NAMES = ['claude', 'openai'] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

export function isProviderName(value: string): value is ProviderName {
  return (PROVIDER_NAMES as readonly string[]).includes(value);
}

export function isFatalHttpError(error: unknown): boolean {
  const status = (error as { status?: unknown } | null | undefined)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429;
}
export type ClaudeAuthMode = 'api_key' | 'claude_cli';

function hasClaudeCliSession(): boolean {
  return Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN);
}

export function detectClaudeAuthMode(preferCli = false): ClaudeAuthMode {
  if (preferCli && hasClaudeCliSession()) {
    if (process.env.ANTHROPIC_API_KEY) {
      throw new Error('Claude sync mode received both CLAUDE_CODE_OAUTH_TOKEN and ANTHROPIC_API_KEY. Refusing to choose between OAuth and API-key billing.');
    }
    return 'claude_cli';
  }
  if (process.env.ANTHROPIC_API_KEY) return 'api_key';
  if (hasClaudeCliSession()) return 'claude_cli';
  throw new Error(
    'Claude auth not configured. Set ANTHROPIC_API_KEY in .env.local, ' +
    'or run `claude setup-token` and export CLAUDE_CODE_OAUTH_TOKEN for max-plan mode.'
  );
}

export interface ProviderBatchStatus {
  status: string;
  counts: {
    processing: number;
    succeeded: number;
    errored: number;
  };
}

/** A null count was not reported; zero means the provider reported zero. */
export interface ProviderMessageResponse {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface ClaudeBatchResultItem {
  customId: string;
  type: 'succeeded' | 'errored';
  text?: string;
  inputTokens?: number;
  outputTokens?: number;
  /** On a succeeded item: the nonblank model id the result reported, else null. */
  returnedModel?: string | null;
  /** On a succeeded item: disjoint reported usage, cache activity included. */
  usage?: TokenUsage;
  error?: string;
}

export interface OpenAIBatchResultItem {
  customId: string;
  type: 'succeeded' | 'errored';
  text?: string;
  /** Present on every returned body, including an errored incomplete one; absent when nothing returned. */
  inputTokens?: number | null;
  outputTokens?: number | null;
  /** On a succeeded item: the nonblank model id the body reported, else null. */
  returnedModel?: string | null;
  /** On a succeeded item: disjoint reported usage, cache activity included. */
  usage?: TokenUsage;
  error?: string;
}

function assertCompleteResponse(
  provider: ProviderName,
  response: { truncated: boolean; reason?: string | null },
): void {
  if (response.truncated) {
    throw new Error(`${provider} response incomplete: ${response.reason ?? 'unknown reason'}`);
  }
}

function assertClaudeResponseComplete(response: { stop_reason?: string | null }): void {
  const reason = response.stop_reason;
  assertCompleteResponse('claude', {
    truncated: reason === 'max_tokens' || reason === 'model_context_window_exceeded',
    reason,
  });
}

const CODEX_AUTH_FILE = path.join(os.homedir(), '.codex', 'auth.json');

function readCodexAuth(): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(CODEX_AUTH_FILE)) return null;
    return JSON.parse(fs.readFileSync(CODEX_AUTH_FILE, 'utf-8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseOpenAIApiKey(): string | null {
  if (process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim()) return process.env.OPENAI_API_KEY;
  const auth = readCodexAuth();
  const maybe = auth?.OPENAI_API_KEY;
  return typeof maybe === 'string' && maybe.trim() ? maybe : null;
}

function hasCodexChatGPTAuth(): boolean {
  const auth = readCodexAuth();
  if (!auth) return false;
  const mode = auth.auth_mode;
  const tokens = auth.tokens as { access_token?: unknown } | undefined;
  return mode === 'chatgpt' && typeof tokens?.access_token === 'string' && tokens.access_token.length > 0;
}

// ESM-only package in a CommonJS repo — opaque import keeps TS emitter from rewriting it
const agentSdkImport = new Function('m', 'return import(m)') as (m: string) => Promise<{ query: ClaudeAgentQuery }>;

/** Loader for the Agent SDK; replaceable so offline tests can observe the child options. */
export const claudeAgentSdk = { load: agentSdkImport };

type ClaudeSdkUserMessage = {
  type: 'user';
  message: { role: 'user'; content: Anthropic.MessageParam['content'] };
  parent_tool_use_id: null;
};
type ClaudeAgentQuery = (args: { prompt: string | AsyncIterable<ClaudeSdkUserMessage>; options?: Record<string, unknown> }) => AsyncIterable<ClaudeSdkMessage>;
type ClaudeSdkMessage =
  | { type: 'assistant'; message: { content: Array<{ type: string; text?: string }> } }
  | { type: 'result'; subtype: string; usage?: { input_tokens?: number; output_tokens?: number }; is_error?: boolean; message?: string }
  | { type: string };

const FORCED_TOOL_NAME = 'emit_explainer';

// An allowlist, not a denylist: Claude Opus 5.5, Sonnet 5.5 and Fable 5.1
// reject forced tool_choice (`any` / `tool`) with a 400, and newer models are
// expected to follow, so an unlisted id gets `auto` plus an instruction.
const FORCED_TOOL_CHOICE_MODELS = new Set([
  'claude-haiku-4-5',
  'claude-sonnet-4-5',
  'claude-sonnet-4-6',
  'claude-sonnet-5',
  'claude-opus-4-1',
  'claude-opus-4-5',
  'claude-opus-4-6',
  'claude-opus-4-7',
  'claude-opus-4-8',
  'claude-opus-5',
  'claude-fable-5',
]);

export function acceptsForcedToolChoice(model: string): boolean {
  return FORCED_TOOL_CHOICE_MODELS.has(model.trim().replace(/-\d{8}$/, ''));
}

const EMIT_INSTRUCTION = `\n\nReturn the explainer by calling the ${FORCED_TOOL_NAME} tool exactly once, with the full explainer as its input. Do not reply in plain text.`;

/**
 * Asks Claude to return the explainer as structured tool input rather than
 * free-form text, using the generated Claude dialect as `input_schema`.
 * Where the model cannot be forced, the system prompt
 * names the tool instead; a plain-text reply still parses via extractJson.
 */
function toolOutputParams(
  model: string,
  system: string,
  jsonSchema: Record<string, unknown> | undefined,
  thinking = false,
): { system: string; tools?: unknown[]; tool_choice?: unknown } {
  if (!jsonSchema || !structuredOutputEnabled()) return { system };
  const tools = [{ name: FORCED_TOOL_NAME, description: 'Emit the explainer as JSON.', input_schema: jsonSchema }];
  // Extended thinking accepts only `auto` or `none` tool choice.
  if (!thinking && acceptsForcedToolChoice(model)) {
    return { system, tools, tool_choice: { type: 'tool', name: FORCED_TOOL_NAME } };
  }
  return { system: system + EMIT_INSTRUCTION, tools, tool_choice: { type: 'auto' } };
}

/**
 * Reads a Claude response's content blocks into a single JSON-parseable
 * string. When a forced tool call was used (structured output), the
 * `tool_use` block's `input` is stringified so downstream `extractJson`
 * keeps working unchanged; otherwise plain `text` blocks are joined.
 */
function extractClaudeText(content: Array<{ type: string; text?: string; input?: unknown }>): string {
  const toolUseBlock = content.find(block => block.type === 'tool_use');
  if (toolUseBlock) return JSON.stringify(toolUseBlock.input);

  return content
    .filter(block => block.type === 'text')
    .map(block => block.text ?? '')
    .join('\n');
}

export class ClaudeProvider {
  readonly name: ProviderName = 'claude';
  private readonly client: Anthropic | null;

  constructor(apiKey?: string) {
    this.client = apiKey ? new Anthropic({
      apiKey,
      defaultHeaders: {
        'anthropic-beta': 'prompt-caching-2024-07-31',
      },
    }) : null;
  }

  private getClient(): Anthropic {
    if (!this.client) throw new Error('ANTHROPIC_API_KEY required for batch/API operations');
    return this.client;
  }

  /** `effort` turns on adaptive thinking at that output effort; omitted, the request carries neither control. */
  async createBatch(requests: Array<{ customId: string; model: string; maxTokens: number; system: string; content: Anthropic.MessageParam['content']; jsonSchema?: Record<string, unknown>; effort?: 'high' }>): Promise<{ id: string; status: string }> {
    const payload = requests.map(req => {
      const { system, ...toolParams } = toolOutputParams(req.model, req.system, req.jsonSchema, req.effort !== undefined);
      return {
        custom_id: req.customId,
        params: {
          model: req.model,
          max_tokens: req.maxTokens,
          system: [{ type: 'text' as const, text: system, cache_control: { type: 'ephemeral' } }] as never,
          messages: [{ role: 'user' as const, content: req.content }],
          ...toolParams,
          ...(req.effort !== undefined
            ? { thinking: { type: 'adaptive' as const }, output_config: { effort: req.effort } }
            : {}),
        },
      };
    });

    const batch = await this.getClient().messages.batches.create({ requests: payload } as never);
    return { id: batch.id, status: batch.processing_status };
  }

  async retrieveBatch(batchId: string): Promise<ProviderBatchStatus> {
    const batch = await this.getClient().messages.batches.retrieve(batchId);
    return {
      status: batch.processing_status,
      counts: {
        processing: batch.request_counts.processing,
        succeeded: batch.request_counts.succeeded,
        errored: batch.request_counts.errored,
      },
    };
  }

  async *iterateBatchResults(batchId: string): AsyncIterable<ClaudeBatchResultItem> {
    for await (const item of await this.getClient().messages.batches.results(batchId)) {
      if (item.result.type !== 'succeeded') {
        const errorText = item.result.type === 'errored' ? JSON.stringify(item.result.error) : item.result.type;
        yield { customId: item.custom_id, type: 'errored', error: errorText };
        continue;
      }

      const message = item.result.message;
      try {
        assertClaudeResponseComplete(message);
      } catch (error) {
        yield {
          customId: item.custom_id,
          type: 'errored',
          error: error instanceof Error ? error.message : String(error),
        };
        continue;
      }
      const text = extractClaudeText(message.content);
      yield {
        customId: item.custom_id,
        type: 'succeeded',
        text,
        inputTokens: message.usage?.input_tokens,
        outputTokens: message.usage?.output_tokens,
        returnedModel: returnedModelId(message.model),
        usage: anthropicUsage(message.usage),
      };
    }
  }

  async createMessage(
    model: string,
    maxTokens: number,
    system: string,
    content: string,
    _useSearch = false,
    jsonSchema?: Record<string, unknown>
  ): Promise<ProviderMessageResponse> {
    return this.createMessageWithContent(model, maxTokens, system, content, jsonSchema);
  }

  async createMessageWithContent(
    model: string,
    maxTokens: number,
    system: string,
    content: Anthropic.MessageParam['content'],
    jsonSchema?: Record<string, unknown>
  ): Promise<ProviderMessageResponse> {
    const { system: systemText, ...toolParams } = toolOutputParams(model, system, jsonSchema);
    // Use streaming to avoid the SDK's 10-minute timeout cap on long generations.
    const stream = this.getClient().messages.stream({
      model,
      max_tokens: maxTokens,
      system: [{ type: 'text' as const, text: systemText, cache_control: { type: 'ephemeral' } }] as never,
      messages: [{ role: 'user', content }],
      ...toolParams,
    } as never);
    const resp = await stream.finalMessage();

    assertClaudeResponseComplete(resp);
    const text = extractClaudeText(resp.content);

    return {
      text,
      inputTokens: resp.usage.input_tokens,
      outputTokens: resp.usage.output_tokens,
    };
  }

  async createMessageViaCli(
    model: string,
    system: string,
    content: Anthropic.MessageParam['content']
  ): Promise<ProviderMessageResponse> {
    // Single-shot: inline the source content and disable tools so the run is
    // one model turn — equivalent to a Messages API call, billed against the
    // Max plan. The agentic loop (tools + multiple turns) added no quality for
    // one-shot synthesis and could exhaust maxTurns on large PDFs, which
    // surfaced as `error_max_turns`. Inlining mirrors the proven API path
    // (buildClaudeRequestContent), so PDFs and URLs are handled identically.
    const policy = activeSubscriptionPolicy();
    const env = policy ? subscriptionChildEnv(policy, 'claude') : withoutPaidCredentials();
    const mod = await claudeAgentSdk.load('@anthropic-ai/claude-agent-sdk');
    async function* singleTurn(): AsyncIterable<ClaudeSdkUserMessage> {
      yield { type: 'user', message: { role: 'user', content }, parent_tool_use_id: null };
    }
    const iter = mod.query({
      prompt: singleTurn(),
      options: {
        model,
        systemPrompt: system,
        allowedTools: [],
        permissionMode: 'bypassPermissions',
        maxTurns: 1,
        settingSources: [],
        env,
      },
    });

    let rawText = '';
    let tokensIn = 0;
    let tokensOut = 0;

    for await (const msg of iter) {
      if (msg.type === 'assistant') {
        const content = (msg as { message?: { content?: Array<{ type: string; text?: string }> } }).message?.content ?? [];
        for (const block of content) {
          if (block.type === 'text' && typeof block.text === 'string') {
            rawText += (rawText ? '\n' : '') + block.text;
          }
        }
      } else if (msg.type === 'result') {
        const r = msg as { usage?: { input_tokens?: number; output_tokens?: number }; is_error?: boolean; subtype?: string; message?: string };
        tokensIn = r.usage?.input_tokens ?? tokensIn;
        tokensOut = r.usage?.output_tokens ?? tokensOut;
        if (r.is_error || (r.subtype && r.subtype !== 'success')) {
          throw new Error(`Agent SDK: ${r.subtype ?? 'error'}${r.message ? ': ' + r.message : ''}`);
        }
      }
    }

    return { text: rawText, inputTokens: tokensIn, outputTokens: tokensOut };
  }
}

export type OpenAIAuthMode = 'api_key' | 'codex_cli' | 'none';

interface ResponseUsage {
  input_tokens?: number;
  output_tokens?: number;
  input_tokens_details?: unknown;
}

interface ResponsesOutputItem {
  content?: Array<{ text?: string }>;
}

interface ResponsesBody {
  model?: unknown;
  status?: string;
  incomplete_details?: { reason?: string | null };
  output_text?: string;
  output?: ResponsesOutputItem[];
  usage?: ResponseUsage;
}

export function openAIJsonSchemaFormat(schema: Record<string, unknown>) {
  return { type: 'json_schema' as const, name: 'explainer' as const, strict: true as const, schema };
}

function reportedCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function assertOpenAIResponseComplete(body: ResponsesBody): void {
  assertCompleteResponse('openai', {
    truncated: body.status === 'incomplete',
    reason: body.incomplete_details?.reason ?? body.status,
  });
}

export class OpenAIProvider {
  readonly name: ProviderName = 'openai';
  private readonly baseUrl: string;
  private readonly apiKey: string | null;
  private readonly policyActive: boolean;
  private readonly subscription: SubscriptionPolicy | null;

  constructor(baseUrl = 'https://api.openai.com/v1') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    const policy = activeSubscriptionPolicy();
    this.policyActive = policy !== null;
    this.subscription = policy?.bindings.openai ? policy : null;
    this.apiKey = policy ? null : parseOpenAIApiKey();
  }

  authMode(): OpenAIAuthMode {
    if (this.subscription) {
      return codexLoginState(this.subscription.codexAuthFile!) === 'chatgpt' ? 'codex_cli' : 'none';
    }
    if (this.policyActive) return 'none';
    if (this.apiKey) return 'api_key';
    if (hasCodexChatGPTAuth()) return 'codex_cli';
    return 'none';
  }

  requireBatchAuth(): void {
    if (this.authMode() !== 'api_key') {
      throw new Error('OpenAI batch mode requires API-backed auth (OPENAI_API_KEY or ~/.codex/auth.json OPENAI_API_KEY). Codex chatgpt auth supports sync-only calls.');
    }
  }

  private authHeader(): Record<string, string> {
    if (!this.apiKey) throw new Error('OPENAI_API_KEY not available for API request');
    return { Authorization: `Bearer ${this.apiKey}` };
  }

  private async requestJson(method: string, endpoint: string, body?: unknown, isMultipart = false): Promise<unknown> {
    const headers: Record<string, string> = this.authHeader();
    if (!isMultipart) headers['Content-Type'] = 'application/json';

    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      method,
      headers,
      body: body === undefined ? undefined : (isMultipart ? body as FormData : JSON.stringify(body)),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw Object.assign(
        new Error(`OpenAI ${method} ${endpoint} failed: ${response.status} ${response.statusText}${text ? ` - ${text}` : ''}`),
        { status: response.status },
      );
    }

    return response.json();
  }

  private async requestText(method: string, endpoint: string): Promise<string> {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      method,
      headers: this.authHeader(),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw Object.assign(
        new Error(`OpenAI ${method} ${endpoint} failed: ${response.status} ${response.statusText}${text ? ` - ${text}` : ''}`),
        { status: response.status },
      );
    }

    return response.text();
  }

  async uploadFile(buffer: Buffer, filename: string, purpose: 'batch' | 'user_data'): Promise<string> {
    this.requireBatchAuth();
    const form = new FormData();
    form.append('purpose', purpose);
    form.append('file', new Blob([buffer], { type: 'application/pdf' }), filename);
    const file = await this.requestJson('POST', '/files', form, true) as { id: string };
    return file.id;
  }

  async fileExists(fileId: string): Promise<boolean> {
    this.requireBatchAuth();
    try {
      await this.requestJson('GET', `/files/${fileId}`);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('404')) return false;
      throw error;
    }
  }

  async uploadJsonl(lines: string): Promise<string> {
    this.requireBatchAuth();
    const form = new FormData();
    form.append('purpose', 'batch');
    form.append('file', new Blob([`${lines}\n`], { type: 'application/jsonl' }), 'batch-input.jsonl');
    const file = await this.requestJson('POST', '/files', form, true) as { id: string };
    return file.id;
  }

  async createBatch(inputFileId: string): Promise<{ id: string; status: string }> {
    this.requireBatchAuth();
    const batch = await this.requestJson('POST', '/batches', {
      input_file_id: inputFileId,
      endpoint: '/v1/responses',
      completion_window: '24h',
    }) as { id: string; status?: string };

    return { id: batch.id, status: batch.status ?? 'submitted' };
  }

  async retrieveBatch(batchId: string): Promise<ProviderBatchStatus & { outputFileId?: string; errorFileId?: string }> {
    this.requireBatchAuth();
    const batch = await this.requestJson('GET', `/batches/${batchId}`) as {
      status?: string;
      output_file_id?: string;
      error_file_id?: string;
      request_counts?: { total?: number; completed?: number; failed?: number };
    };

    const total = Number(batch.request_counts?.total ?? 0);
    const succeeded = Number(batch.request_counts?.completed ?? 0);
    const errored = Number(batch.request_counts?.failed ?? 0);

    const endedStates = new Set(['completed', 'failed', 'cancelled', 'expired']);
    return {
      status: endedStates.has(batch.status ?? '') ? 'ended' : (batch.status ?? 'processing'),
      counts: {
        processing: Math.max(total - succeeded - errored, 0),
        succeeded,
        errored,
      },
      outputFileId: batch.output_file_id,
      errorFileId: batch.error_file_id,
    };
  }

  async *iterateBatchResults(batchId: string): AsyncIterable<OpenAIBatchResultItem> {
    const batch = await this.retrieveBatch(batchId);

    if (batch.outputFileId) {
      const content = await this.requestText('GET', `/files/${batch.outputFileId}/content`);
      for (const line of content.split('\n').map(s => s.trim()).filter(Boolean)) {
        const row = JSON.parse(line) as {
          custom_id?: string;
          response?: { status_code?: number; body?: ResponsesBody & { error?: { message?: string } } };
          error?: { message?: string } | null;
        };
        if (!row.custom_id) continue;
        if (row.error) {
          yield { customId: row.custom_id, type: 'errored', error: row.error.message ?? 'Unknown OpenAI batch error' };
          continue;
        }

        const response = row.response;
        const body = response?.body;
        if (!body) {
          yield { customId: row.custom_id, type: 'errored', error: 'Missing response body' };
          continue;
        }

        if (typeof response.status_code === 'number' && (response.status_code < 200 || response.status_code >= 300)) {
          yield {
            customId: row.custom_id,
            type: 'errored',
            error: `HTTP ${response.status_code}: ${body.error?.message ?? 'Unknown OpenAI batch error'}`,
          };
          continue;
        }

        try {
          assertOpenAIResponseComplete(body);
        } catch (error) {
          // An incomplete body was still billed, so its reported counts travel with the failure.
          yield {
            customId: row.custom_id,
            type: 'errored',
            error: error instanceof Error ? error.message : String(error),
            inputTokens: reportedCount(body.usage?.input_tokens),
            outputTokens: reportedCount(body.usage?.output_tokens),
          };
          continue;
        }

        const text = extractOutputText(body);
        yield {
          customId: row.custom_id,
          type: 'succeeded',
          text,
          inputTokens: reportedCount(body.usage?.input_tokens),
          outputTokens: reportedCount(body.usage?.output_tokens),
          returnedModel: returnedModelId(body.model),
          usage: responsesUsage(body.usage),
        };
      }
    }

    if (batch.errorFileId) {
      const content = await this.requestText('GET', `/files/${batch.errorFileId}/content`);
      for (const line of content.split('\n').map(s => s.trim()).filter(Boolean)) {
        const row = JSON.parse(line) as { custom_id?: string; error?: { message?: string } };
        if (!row.custom_id) continue;
        yield { customId: row.custom_id, type: 'errored', error: row.error?.message ?? 'Request failed' };
      }
    }
  }

  async createMessage(
    model: string,
    maxOutputTokens: number,
    instructions: string,
    input: Array<{ role: 'user'; content: Array<Record<string, unknown>> }>,
    useSearch = false,
    jsonSchema?: Record<string, unknown>
  ): Promise<ProviderMessageResponse> {
    if (this.authMode() === 'api_key') {
      const body = await this.requestJson('POST', '/responses', {
        model,
        max_output_tokens: maxOutputTokens,
        instructions,
        input,
        ...(jsonSchema && structuredOutputEnabled()
          ? { text: { format: openAIJsonSchemaFormat(jsonSchema) } }
          : {}),
      }) as ResponsesBody;

      assertOpenAIResponseComplete(body);
      return {
        text: extractOutputText(body),
        inputTokens: reportedCount(body.usage?.input_tokens),
        outputTokens: reportedCount(body.usage?.output_tokens),
      };
    }

    if (this.authMode() !== 'codex_cli') {
      throw new Error(this.policyActive
        ? 'The Codex ChatGPT login is no longer valid; subscription sync stops rather than using an API key. Run `codex login` and retry.'
        : 'OpenAI auth not configured. Configure OPENAI_API_KEY or login with codex chatgpt auth.');
    }

    const prompt = `${instructions}\n\n${flattenInputForCodex(input)}`;
    const result = await runViaCodexCli(model, prompt, useSearch, [], CODEX_DEFAULT_TIMEOUT_MS, this.subscription);
    return result;
  }

  /**
   * Vision call over the ChatGPT/codex subscription route. Unlike `createMessage`,
   * this attaches real images via `codex exec -i <file>` rather than flattening
   * them to text, so the model actually sees the rendered pages. Billed against
   * the ChatGPT plan, not the API. Independent of `authMode()` — codex reads its
   * own auth file, and the child never inherits a parent API key.
   */
  async createVisionViaCodex(model: string, prompt: string, imagePaths: string[]): Promise<ProviderMessageResponse> {
    return runViaCodexCli(model, prompt, false, imagePaths, CODEX_VISION_TIMEOUT_MS, this.subscription);
  }
}

/** Vision calls are short; cap them so a wedged socket can't hang the run. */
const CODEX_VISION_TIMEOUT_MS = 180_000;
/** Synthesis can legitimately run longer, but still bounded. */
const CODEX_DEFAULT_TIMEOUT_MS = 600_000;

function extractOutputText(body: ResponsesBody): string {
  if (typeof body.output_text === 'string' && body.output_text.trim()) return body.output_text;
  const chunks: string[] = [];
  for (const out of body.output ?? []) {
    for (const c of out.content ?? []) {
      if (typeof c.text === 'string') chunks.push(c.text);
    }
  }
  return chunks.join('\n').trim();
}

function flattenInputForCodex(input: Array<{ role: 'user'; content: Array<Record<string, unknown>> }>): string {
  const parts: string[] = [];
  for (const msg of input) {
    for (const content of msg.content) {
      const text = content.text;
      if (typeof text === 'string') parts.push(text);
      const fileData = content.file_data;
      if (typeof fileData === 'string') parts.push(`Attached file (base64 PDF omitted in codex-cli mode): ${fileData.slice(0, 120)}...`);
      const fileId = content.file_id;
      if (typeof fileId === 'string') parts.push(`Attached file ID: ${fileId}`);
    }
  }
  return parts.join('\n\n');
}

/**
 * Under a subscription policy the child gets an allowlisted environment and a
 * private CODEX_HOME holding only the admitted ChatGPT login; outside one it
 * still never inherits a metered-API credential.
 */
async function runViaCodexCli(
  model: string, prompt: string, useSearch: boolean, imagePaths: string[] = [],
  timeoutMs: number = CODEX_DEFAULT_TIMEOUT_MS, policy: SubscriptionPolicy | null = null,
): Promise<ProviderMessageResponse> {
  if (!policy) return spawnCodex(model, prompt, useSearch, imagePaths, timeoutMs, withoutPaidCredentials());
  const home = isolatedCodexHome(policy);
  try {
    return await spawnCodex(model, prompt, useSearch, imagePaths, timeoutMs,
      { ...subscriptionChildEnv(policy, 'openai'), CODEX_HOME: home.dir });
  } finally {
    home.cleanup();
  }
}

async function spawnCodex(
  model: string, prompt: string, useSearch: boolean, imagePaths: string[], timeoutMs: number,
  env: Record<string, string>,
): Promise<ProviderMessageResponse> {
  const outputPath = path.join(os.tmpdir(), `explainer-codex-${Date.now()}.txt`);
  const imageArgs = imagePaths.flatMap(p => ['--image', p]);
  const args = [
    ...(useSearch ? ['--search'] : []),
    'exec',
    '--json',
    '--model',
    model,
    ...imageArgs,
    '--sandbox',
    'read-only',
    '--skip-git-repo-check',
    '--output-last-message',
    outputPath,
    prompt,
  ];

  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];

  await new Promise<void>((resolve, reject) => {
    const child = spawn('codex', args, { stdio: ['ignore', 'pipe', 'pipe'], env });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`codex exec timed out after ${Math.round(timeoutMs / 1000)}s (killed)`));
    }, timeoutMs);
    child.stdout.on('data', chunk => stdoutChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    child.stderr.on('data', chunk => stderrChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) {
        resolve();
        return;
      }
      const stderr = Buffer.concat(stderrChunks).toString('utf-8');
      reject(new Error(`codex exec failed (${code}): ${stderr || 'no stderr'}`));
    });
  });

  const text = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf-8') : '';
  if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);

  let inputTokens = 0;
  let outputTokens = 0;
  const stdout = Buffer.concat(stdoutChunks).toString('utf-8');
  for (const line of stdout.split('\n').map(s => s.trim()).filter(Boolean)) {
    try {
      const event = JSON.parse(line) as { type?: string; usage?: { input_tokens?: number; output_tokens?: number } };
      if (event.type === 'turn.completed') {
        inputTokens += Number(event.usage?.input_tokens ?? 0);
        outputTokens += Number(event.usage?.output_tokens ?? 0);
      }
    } catch {
      // ignore non-json lines
    }
  }

  return { text, inputTokens, outputTokens };
}

export function getProviderFromArgs(args: string[]): ProviderName {
  const idx = args.findIndex(arg => arg === '--provider');
  const fromArg = idx >= 0 ? args[idx + 1] : undefined;
  const fromEnv = process.env.PROVIDER;
  const raw = (fromArg ?? fromEnv ?? 'claude').toLowerCase();
  if (!isProviderName(raw)) {
    throw new Error(`Unknown provider "${raw}". Known providers: ${PROVIDER_NAMES.join(', ')}.`);
  }
  return raw;
}

export function parseOpenAIAuthMode(): OpenAIAuthMode {
  if (parseOpenAIApiKey()) return 'api_key';
  if (hasCodexChatGPTAuth()) return 'codex_cli';
  return 'none';
}
