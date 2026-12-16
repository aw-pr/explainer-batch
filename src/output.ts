import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ExplainerV2, type Chart, type ModelOutputV2 } from '../contract/explainer-v2';
import type { FigureAsset } from './finalize';
import { extractFigureViaVlm } from './figure-vlm';
import { locateEmbeddedFigure } from './figure-locator/pdf-embedded';
import { locateVectorFigure } from './figure-locator';
import { buildFigureRequest } from './figure-locator/request';
import { formatLabel } from './figure-locator/label';
import type { ImageOverride } from './preprocess';
import { readState, type FigureCandidate, type RequestState } from './state';
import { loadDotEnv } from './env';

// Fill-only .env load must run before the path consts below read process.env.
// These are evaluated at import time, and every entry point (index.ts and the
// standalone scripts) imports this module — so loading here guarantees
// .env.local values (WEBSITE_REPO, EXPLAINER_*_DIR) are present regardless of
// import order. Without this, a .env.local-only WEBSITE_REPO is read too late
// and silently disables website staging + HTML sidecar export.
loadDotEnv();

const ROOT_DIR = path.join(__dirname, '..');

/**
 * Where source PDFs / urls.txt / focus sidecars are read from. Defaults to
 * `<repo>/input`; override with EXPLAINER_INPUT_DIR (e.g. an Obsidian/Dropbox
 * folder) to keep inputs and outputs together outside the repo.
 */
export const INPUT_DIR = process.env.EXPLAINER_INPUT_DIR
  ? path.resolve(process.env.EXPLAINER_INPUT_DIR)
  : path.join(ROOT_DIR, 'input');

/**
 * Where generated explainers are written. Defaults to `<repo>/output`;
 * override with EXPLAINER_OUTPUT_DIR for any other environment.
 */
export const OUTPUT_DIR = process.env.EXPLAINER_OUTPUT_DIR
  ? path.resolve(process.env.EXPLAINER_OUTPUT_DIR)
  : path.join(ROOT_DIR, 'output');

/**
 * Optional integration with the consuming website repo. Only active when
 * WEBSITE_REPO points at a checkout of that repo; otherwise null and all
 * staging / website-HTML steps are skipped. The core pipeline never requires it.
 */
export const WEBSITE_REPO_ROOT: string | null = process.env.WEBSITE_REPO
  ? path.resolve(process.env.WEBSITE_REPO)
  : null;
export const WEBSITE_STAGING_DIR: string | null = WEBSITE_REPO_ROOT
  ? path.join(WEBSITE_REPO_ROOT, 'explainers-new')
  : null;

/**
 * Always-on mirror for generated explainers into a local knowledge base (an
 * Obsidian vault by default). Independent of OUTPUT_DIR and the optional
 * WEBSITE_REPO staging copy, so a saved explainer lands in every configured
 * destination at once. Defaults to `~/obsidian/explainers`; override the
 * location with EXPLAINER_OBSIDIAN_DIR, or set it to an empty string to turn
 * the mirror off.
 */
export const OBSIDIAN_MIRROR_DIR: string | null = (() => {
  const raw = process.env.EXPLAINER_OBSIDIAN_DIR;
  if (raw === '') return null;
  if (raw) return path.resolve(raw);
  return path.join(os.homedir(), 'obsidian', 'explainers');
})();

/**
 * Extracts a JSON object from raw model output.
 * Handles:
 *   1. Clean JSON object starting with `{`             — ideal
 *   2. ```json\n{...}\n```                             — strip fences
 *   3. Preamble text before the first `{`             — slice from first `{`
 */
export function extractJson(raw: string): unknown {
  // Strip code fences if present
  const fenceMatch = raw.match(/```(?:json)?\s*(\{[\s\S]*\})\s*```/i);
  if (fenceMatch) {
    return JSON.parse(fenceMatch[1]);
  }

  // Find the first `{` and last `}` — handles preamble text
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    return JSON.parse(raw.slice(start, end + 1));
  }

  // Last resort — attempt to parse the whole string
  return JSON.parse(raw.trim());
}

/**
 * Reverses preprocess.ts's customId derivation to find the source PDF.
 * Uses the newest recorded cache path for URL-sourced explainers.
 * Returns null when no matching PDF exists
 * (e.g. the input file was removed after the batch was submitted).
 */
export function resolveSourcePdf(customId: string): string | null {
  if (customId.startsWith('explainer-url-')) {
    const state = readState();
    for (let i = state.batches.length - 1; i >= 0; i--) {
      const cachedPath = state.batches[i].requests[customId]?.source?.cachedPdfPath;
      if (cachedPath !== undefined) return fs.existsSync(cachedPath) ? cachedPath : null;
    }
    return null;
  }
  const target = customId.replace(/^explainer-/, '');
  if (!fs.existsSync(INPUT_DIR)) return null;

  const candidates = fs.readdirSync(INPUT_DIR).filter(f => f.toLowerCase().endsWith('.pdf'));
  for (const filename of candidates) {
    const stem = filename.replace(/\.pdf$/i, '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64 - 'explainer-'.length);
    if (stem === target) return path.join(INPUT_DIR, filename);
  }
  return null;
}

/** The originating request's source, figure pin and page snapshot. */
export interface FigureSourceRequest {
  source: NonNullable<RequestState['source']>;
  imageOverride?: ImageOverride;
  figureCandidates?: FigureCandidate[];
  /** Try only the single embedded image; a miss drops the figure with no region crop or vision call. */
  embeddedOnly?: boolean;
}

function originatingPdf(source: FigureSourceRequest['source']): string | null {
  const pdfPath = source.kind === 'url' ? source.cachedPdfPath : source.filePath;
  return pdfPath && fs.existsSync(pdfPath) ? pdfPath : null;
}

export type LocalCapture = { figure: FigureAsset } | { miss: string };

/**
 * Deterministic capture from an explicit local PDF: a single embedded image
 * first, then the measured vector region of a uniquely captioned whole figure.
 * A parseable pin wins over the article's figure request; the region step never
 * renders the model's figure in place of an unparseable pin. The page override
 * is only a hint, so the located page is kept. Caption and alt text each fall
 * back to the fresh caption independently. A miss names why and tries no other
 * route. With `embeddedOnly` the vector region step is skipped as well.
 */
export function captureLocalFigure(
  output: unknown, pdfPath: string | null, override?: ImageOverride, embeddedOnly = false,
): LocalCapture {
  const request = buildFigureRequest({ output, override, source: { ...(pdfPath && { pdfPath }) } });
  const unparsedPin = Boolean(override?.source_figure?.trim()) && !request.pinned;
  const located = locateEmbeddedFigure(request) ?? (unparsedPin
    ? { ok: false as const, reason: `"${override!.source_figure}" is not a figure label` }
    : embeddedOnly
      ? { ok: false as const, reason: 'embedded-only capture' }
      : locateVectorFigure(request));
  if (located.ok === false) {
    return { miss: embeddedOnly
      ? `no single embedded image (${located.reason})`
      : `no single embedded image or bounded local figure (${located.reason})` };
  }
  return { figure: {
    label: formatLabel(located.label),
    caption: override?.caption ?? located.captionText!,
    alt_text: override?.alt_text ?? located.captionText!,
    bytes: located.bytes, page: located.page, provenance: located.provenance,
  } };
}

/**
 * The operator's image pin wins over the model's figure request. Every input
 * comes from the originating request, never from other batches sharing the
 * ID. Return bytes to the seam so extraction never changes the stored article.
 */
export async function locateLeadFigure(
  wire: ModelOutputV2, customId: string, request: FigureSourceRequest,
): Promise<FigureAsset | null> {
  if (!wire.figure_request) return null;
  const override = request.imageOverride;
  const pdfPath = originatingPdf(request.source);
  const url = !pdfPath && request.source.kind === 'url' ? request.source.url ?? null : null;
  if (!pdfPath && !url) return null;
  if (request.embeddedOnly && !pdfPath) return null;
  const snapshotCandidates = url ? request.figureCandidates : undefined;
  const local = captureLocalFigure(wire, pdfPath, override, request.embeddedOnly);
  if ('figure' in local) {
    console.log(`  ✓ ${customId}: figure via ${local.figure.provenance} (p.${local.figure.page})`);
    return local.figure;
  }
  if (request.embeddedOnly) return null;
  const result = await extractFigureViaVlm({
    pdfPath, url, snapshotCandidates,
    override: { ...override, source_figure: override?.source_figure ?? wire.figure_request.label },
    context: {
      headline: wire.hero.headline, subtitle: wire.hero.subtitle,
      sectionLabels: wire.sections.map(section => section.label),
      chartTitles: wire.charts.map(chart => chart.title),
    },
  });
  if (!result) return null;
  const data = /^data:image\/[^;,]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(result.src);
  if (!data) throw new Error('unrecognised image bytes');
  console.log(`  ✓ ${customId}: figure via ${result.provider}/${result.route}${result.page ? ` (p.${result.page})` : ''}`);
  return {
    label: override?.source_figure ?? result.source_figure,
    caption: override?.caption ?? result.caption,
    alt_text: override?.alt_text ?? result.alt_text,
    bytes: Buffer.from(data[1], 'base64'), page: result.page, provenance: 'vlm-crop',
  };
}

// A chart whose richest data series has fewer than this many points carries
// almost no information (a 2-point line, a 3-bar comparison) and reads better as
// pills/table/prose. We drop them in post so a thin chart never ships even when
// the model ignores the same rule in skill.md. Override with MIN_CHART_POINTS.
const MIN_CHART_POINTS = (() => {
  const n = Number(process.env.MIN_CHART_POINTS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 6;
})();

export { MIN_CHART_POINTS };

export function dropThinCharts(charts: Chart[]): { kept: Chart[]; dropped: string[] } {
  const dropped: string[] = [];
  const kept = charts.filter((chart, index) => {
    const series = Array.isArray(chart?.series) ? chart.series : [];
    const len = Math.max(0, ...series.map(series => {
      const values = chart?.kind === 'scatter' ? series?.points : series?.values;
      return Array.isArray(values) ? values.length : 0;
    }));
    if (len < MIN_CHART_POINTS) {
      dropped.push(`charts[${index}]: "${chart?.title ?? '(untitled)'}" dropped, fewer than ${MIN_CHART_POINTS} points`);
      return false;
    }
    return true;
  });
  return { kept, dropped };
}

async function readOccupant(file: string): Promise<Buffer | null> {
  try {
    return await fs.promises.readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function sameSource(stored: ExplainerV2['metadata']['source'], incoming: ExplainerV2['metadata']['source']): boolean {
  return !!stored && !!incoming && stored.kind === incoming.kind && stored.ref === incoming.ref;
}

/**
 * Refuses a save that would replace another article's JSON or figure at one
 * destination. Existing JSON may be replaced only by an exact replay or by a
 * refresh from the same stored source; an existing figure only by identical
 * bytes or when that authorised JSON already references it.
 */
async function assertSaveOwnership(destination: string, article: ExplainerV2, figureBytes?: Buffer): Promise<void> {
  const { slug } = article.metadata;
  const refuse = (reason: string): never => {
    throw new Error(`Output collision for ${slug} in ${destination}: ${reason}`);
  };
  let storedJson: Buffer | null;
  try {
    storedJson = await readOccupant(path.join(destination, `${slug}.json`));
  } catch (error) {
    return refuse(`existing JSON is unreadable (${(error as NodeJS.ErrnoException).code ?? 'error'})`);
  }
  let authorised: ExplainerV2 | null = null;
  if (storedJson) {
    let raw: unknown;
    try {
      raw = JSON.parse(storedJson.toString('utf8'));
    } catch {
      return refuse('existing JSON is malformed');
    }
    const parsed = ExplainerV2.safeParse(raw);
    if (!parsed.success) return refuse('existing JSON is not a stored v2 article');
    if (parsed.data.metadata.slug !== slug) return refuse(`existing JSON records slug ${parsed.data.metadata.slug}`);
    const replay = isDeepStrictEqual(raw, JSON.parse(JSON.stringify(article)));
    if (!replay && !sameSource(parsed.data.metadata.source, article.metadata.source)) {
      return refuse('existing JSON belongs to a different or unidentified source');
    }
    authorised = parsed.data;
  }
  if (!article.lead_figure) return;
  if (!figureBytes) throw new Error('Lead figure bytes are required to persist its sidecar');
  const { asset } = article.lead_figure;
  let storedFigure: Buffer | null;
  try {
    storedFigure = await readOccupant(path.join(destination, asset));
  } catch (error) {
    return refuse(`existing figure ${asset} is unreadable (${(error as NodeJS.ErrnoException).code ?? 'error'})`);
  }
  if (!storedFigure || storedFigure.equals(figureBytes)) return;
  if (authorised?.lead_figure?.asset !== asset) return refuse(`existing figure ${asset} is not referenced by this article's JSON`);
}

async function replaceFile(file: string, data: string | Buffer): Promise<void> {
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  try {
    await fs.promises.writeFile(temporary, data, { flag: 'wx' });
    await fs.promises.rename(temporary, file);
  } finally {
    await fs.promises.rm(temporary, { force: true });
  }
}

async function writeSidecar(destination: string, article: ExplainerV2, figureBytes?: Buffer): Promise<void> {
  if (!article.lead_figure) return;
  if (!figureBytes) throw new Error('Lead figure bytes are required to persist its sidecar');
  const file = path.join(destination, article.lead_figure.asset);
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await replaceFile(file, figureBytes);
}

/**
 * Writes the article and its lead sidecar into one directory only, after the
 * ownership guard, through temporary files renamed into place: sidecar first,
 * then `<slug>.json`.
 */
export async function persistInDirectory(
  directory: string, article: ExplainerV2, figureBytes?: Buffer,
): Promise<string> {
  const jsonPath = path.join(directory, `${article.metadata.slug}.json`);
  await assertSaveOwnership(directory, article, figureBytes);
  await fs.promises.mkdir(directory, { recursive: true });
  await writeSidecar(directory, article, figureBytes);
  await replaceFile(jsonPath, JSON.stringify(article, null, 2));
  return jsonPath;
}

export async function persistArtefact(
  article: ExplainerV2,
  { itemKey, kind, figureBytes }: { itemKey: string; kind: 'success' | 'review'; figureBytes?: Buffer },
): Promise<{
  jsonPath: string;
  destinations: {
    output: 'written';
    staging: 'written' | 'skipped' | 'failed';
    mirror: 'written' | 'skipped' | 'failed';
  };
}> {
  const directory = kind === 'review' ? path.join(OUTPUT_DIR, 'review') : OUTPUT_DIR;
  const filename = `${article.metadata.slug}.json`;
  const jsonPath = await persistInDirectory(directory, article, figureBytes);

  const copy = async (destination: string | null): Promise<'written' | 'skipped' | 'failed'> => {
    if (kind === 'review' || !destination) return 'skipped';
    try {
      await assertSaveOwnership(destination, article, figureBytes);
      await fs.promises.mkdir(destination, { recursive: true });
      await writeSidecar(destination, article, figureBytes);
      await fs.promises.copyFile(jsonPath, path.join(destination, filename));
      return 'written';
    } catch {
      return 'failed';
    }
  };
  const staging = await copy(WEBSITE_STAGING_DIR);
  const mirror = await copy(OBSIDIAN_MIRROR_DIR);
  return { jsonPath, destinations: { output: 'written', staging, mirror } };
}

export function saveRawOutput(customId: string, text: string): string {
  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const slug = customId.replace(/^explainer-(?:url-)?/, '').slice(0, 50);
  const errFile = path.join(OUTPUT_DIR, `${new Date().toISOString().slice(0, 10)}_${slug}_error.txt`);
  fs.writeFileSync(errFile, text, 'utf8');
  return path.basename(errFile);
}
