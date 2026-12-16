import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { AsyncLocalStorage } from 'async_hooks';
import type Anthropic from '@anthropic-ai/sdk';
import {
  ClaudeProvider,
  OpenAIProvider,
  parseOpenAIAuthMode,
  type ProviderMessageResponse,
  type ProviderName,
} from './providers';
import { activeSubscriptionPolicy, assertSubscriptionProvider } from './sync-policy';

/**
 * Provider-agnostic single-shot vision call used by figure selection.
 *
 * Routing policy (the whole point of this module): subscription credits are
 * cheaper for the user, so `auto` prefers the subscription route (Claude OAuth
 * via the Agent SDK; OpenAI via the codex CLI) and only falls back to the
 * metered API when no subscription session is present. The route can be pinned
 * with FIGURE_VLM_ROUTE for testing or when the user explicitly wants the API.
 * An admitted subscription sync policy overrides all of this: vision then runs
 * only on the admitted provider's subscription transport, with no API fallback.
 */
export type VisionRoute = 'auto' | 'subscription' | 'api';

export interface VisionResult extends ProviderMessageResponse {
  /** Which billing route actually serviced the call. */
  route: 'subscription' | 'api';
  provider: ProviderName;
}

/** One vision call that returned, as seen before any caller parses its text. */
export interface ReturnedVisionCall {
  provider: ProviderName;
  route: VisionResult['route'];
  model: string;
  response: ProviderMessageResponse;
}

const visionObserver = new AsyncLocalStorage<(call: ReturnedVisionCall) => void>();

/**
 * Runs `work` with `observer` told about every vision call that returns inside
 * it, including calls whose text the caller later rejects. Calls that throw
 * before returning are not reported.
 */
export function observeVisionCalls<T>(observer: (call: ReturnedVisionCall) => void, work: () => Promise<T>): Promise<T> {
  return visionObserver.run(observer, work);
}

function returned(model: string, result: VisionResult): VisionResult {
  visionObserver.getStore()?.({
    provider: result.provider, route: result.route, model,
    response: { text: result.text, inputTokens: result.inputTokens, outputTokens: result.outputTokens },
  });
  return result;
}

function mediaTypeFor(imagePath: string): 'image/png' | 'image/jpeg' {
  return /\.jpe?g$/i.test(imagePath) ? 'image/jpeg' : 'image/png';
}

/**
 * Hard cap on the long edge of any image sent to a vision model. Claude
 * Opus-tier silently downscales anything above ~2576px on its long edge, so a
 * 2560x15000 full-page screenshot reaches the model at ~330px wide and every
 * bounding box it returns is garbage. Capping here means the model always sees
 * the same geometry we measured.
 */
const VISION_MAX_LONG_EDGE = 2500;

/** Reads pixel dimensions via sips. Returns null off-macOS or on failure. */
export function imageSizePx(imagePath: string): { w: number; h: number } | null {
  const res = spawnSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', imagePath], { encoding: 'utf8' });
  if (res.error || res.status !== 0) return null;
  const w = Number(res.stdout.match(/pixelWidth:\s*(\d+)/)?.[1]);
  const h = Number(res.stdout.match(/pixelHeight:\s*(\d+)/)?.[1]);
  return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? { w, h } : null;
}

/**
 * Writes a copy of `srcPath` downscaled so its long edge is <= `maxPx`.
 * Returns the written path, or null when the image is already small enough or
 * sips is unavailable (Linux); callers keep the original in both cases.
 */
export function downscaleLongEdge(srcPath: string, maxPx: number, destPath: string): string | null {
  const size = imageSizePx(srcPath);
  if (size && Math.max(size.w, size.h) <= maxPx) return null;
  const res = spawnSync('sips', ['-Z', String(maxPx), '--out', destPath, srcPath], { encoding: 'utf8' });
  if (res.error || res.status !== 0 || !fs.existsSync(destPath)) {
    if (size) {
      console.warn(`  ⚠ vision: cannot downscale ${size.w}x${size.h} image (sips unavailable?); sending as-is.`);
    }
    return null;
  }
  return destPath;
}

function hasClaudeOAuth(): boolean {
  return Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN);
}

function hasAnthropicApiKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

function resolveRoute(): VisionRoute {
  const raw = (process.env.FIGURE_VLM_ROUTE ?? 'auto').toLowerCase();
  if (raw === 'subscription' || raw === 'api') return raw;
  return 'auto';
}

/** Decide subscription vs api for Claude, honouring the explicit pin. */
function claudeRoute(route: VisionRoute): 'subscription' | 'api' {
  if (route === 'subscription') return 'subscription';
  if (route === 'api') return 'api';
  // auto: prefer OAuth subscription unless only an API key is configured.
  if (hasClaudeOAuth()) return 'subscription';
  if (hasAnthropicApiKey()) return 'api';
  throw new Error(
    'Claude vision auth not configured. Export CLAUDE_CODE_OAUTH_TOKEN for the ' +
    'subscription route, or set ANTHROPIC_API_KEY for the API route.',
  );
}

function openaiRoute(route: VisionRoute): 'subscription' | 'api' {
  const mode = parseOpenAIAuthMode();
  if (route === 'subscription') {
    if (mode !== 'codex_cli') {
      throw new Error('FIGURE_VLM_ROUTE=subscription requires codex ChatGPT auth (~/.codex/auth.json).');
    }
    return 'subscription';
  }
  if (route === 'api') {
    if (mode !== 'api_key') {
      throw new Error('FIGURE_VLM_ROUTE=api requires OPENAI_API_KEY (env or ~/.codex/auth.json).');
    }
    return 'api';
  }
  // auto: prefer codex subscription, fall back to API key.
  if (mode === 'codex_cli') return 'subscription';
  if (mode === 'api_key') return 'api';
  throw new Error('OpenAI vision auth not configured. Log in with codex ChatGPT auth or set OPENAI_API_KEY.');
}

interface LabelledImage {
  path: string;
  label?: string;
}

function buildClaudeContent(prompt: string, images: LabelledImage[]): Anthropic.MessageParam['content'] {
  const blocks: Anthropic.ContentBlockParam[] = [{ type: 'text', text: prompt }];
  for (const img of images) {
    if (img.label) blocks.push({ type: 'text', text: img.label });
    blocks.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: mediaTypeFor(img.path),
        data: fs.readFileSync(img.path).toString('base64'),
      },
    });
  }
  return blocks;
}

function buildOpenAIInput(prompt: string, images: LabelledImage[]): Array<{ role: 'user'; content: Array<Record<string, unknown>> }> {
  const content: Array<Record<string, unknown>> = [{ type: 'input_text', text: prompt }];
  for (const img of images) {
    if (img.label) content.push({ type: 'input_text', text: img.label });
    const dataUrl = `data:${mediaTypeFor(img.path)};base64,${fs.readFileSync(img.path).toString('base64')}`;
    content.push({ type: 'input_image', image_url: dataUrl });
  }
  return [{ role: 'user', content }];
}

/**
 * The codex CLI attaches images as bare files with no way to interleave text,
 * so labels are appended to the prompt as an ordered manifest instead.
 */
function labelManifest(images: LabelledImage[]): string {
  if (!images.some(img => img.label)) return '';
  const lines = images.map((img, i) => `${i + 1}. ${img.label ?? '(unlabelled image)'}`);
  return `\n\nAttached images, in order:\n${lines.join('\n')}`;
}

export interface VisionCallOptions {
  provider: ProviderName;
  model: string;
  maxTokens: number;
  system: string;
  prompt: string;
  imagePaths: string[];
  /**
   * Optional per-image labels aligned with imagePaths (e.g. "Page 3",
   * "Candidate 2"), placed immediately before each image so the model's
   * returned indices are unambiguous.
   */
  labels?: string[];
}

/**
 * Runs a single-shot vision completion and returns the raw model text plus the
 * route used. Caller parses the JSON. Throws on auth/transport failure so the
 * figure step can fall back to dropping the image block.
 */
export async function runVision(opts: VisionCallOptions): Promise<VisionResult> {
  const present: LabelledImage[] = opts.imagePaths
    .map((p, i) => ({ path: p, label: opts.labels?.[i] }))
    .filter(img => fs.existsSync(img.path));
  if (present.length === 0) throw new Error('runVision: no readable image paths');
  const route = resolveRoute();

  const capDir = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-vision-cap-'));
  try {
    const capped: LabelledImage[] = present.map((img, i) => ({
      label: img.label,
      path: downscaleLongEdge(img.path, VISION_MAX_LONG_EDGE, path.join(capDir, `cap-${i}${path.extname(img.path) || '.png'}`)) ?? img.path,
    }));

    const policy = activeSubscriptionPolicy();
    if (policy) assertSubscriptionProvider(policy, opts.provider);

    if (opts.provider === 'claude') {
      const decided = policy ? 'subscription' : claudeRoute(route);
      const content = buildClaudeContent(opts.prompt, capped);
      if (decided === 'subscription') {
        const provider = new ClaudeProvider();
        const res = await provider.createMessageViaCli(opts.model, opts.system, content);
        return returned(opts.model, { ...res, route: 'subscription', provider: 'claude' });
      }
      const provider = new ClaudeProvider(process.env.ANTHROPIC_API_KEY);
      const res = await provider.createMessageWithContent(opts.model, opts.maxTokens, opts.system, content);
      return returned(opts.model, { ...res, route: 'api', provider: 'claude' });
    }

    const decided = policy ? 'subscription' : openaiRoute(route);
    const provider = new OpenAIProvider();
    if (decided === 'subscription') {
      const flat = `${opts.system}\n\n${opts.prompt}${labelManifest(capped)}`;
      const res = await provider.createVisionViaCodex(opts.model, flat, capped.map(img => img.path));
      return returned(opts.model, { ...res, route: 'subscription', provider: 'openai' });
    }
    const input = buildOpenAIInput(opts.prompt, capped);
    const res = await provider.createMessage(opts.model, opts.maxTokens, opts.system, input);
    return returned(opts.model, { ...res, route: 'api', provider: 'openai' });
  } finally {
    cleanupTmp(capDir);
  }
}

/** Resolves which provider services figure vision, independent of the synthesis run. */
export function resolveVisionProvider(): ProviderName {
  const policy = activeSubscriptionPolicy();
  if (policy) return policy.visionProvider;
  const raw = (process.env.FIGURE_VLM_PROVIDER ?? '').toLowerCase();
  if (raw === 'openai') return 'openai';
  if (raw === 'claude') return 'claude';
  // No explicit pin: prefer whichever subscription session is present, Claude first.
  if (hasClaudeOAuth()) return 'claude';
  if (parseOpenAIAuthMode() === 'codex_cli') return 'openai';
  if (hasAnthropicApiKey()) return 'claude';
  if (parseOpenAIAuthMode() === 'api_key') return 'openai';
  return 'claude';
}

/** True when at least one vision route is configured — lets callers skip silently otherwise. */
export function visionAuthAvailable(): boolean {
  if (activeSubscriptionPolicy()) return true;
  return hasClaudeOAuth() || hasAnthropicApiKey() || parseOpenAIAuthMode() !== 'none';
}

export function cleanupTmp(dir: string): void {
  try {
    for (const f of fs.readdirSync(dir)) {
      try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ }
    }
    fs.rmdirSync(dir);
  } catch { /* ignore */ }
}
