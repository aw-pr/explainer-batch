/**
 * Re-extract a figure from a PDF (or URL) and patch the image block on an
 * existing explainer JSON in place. Useful when you want to refresh the lead
 * figure without burning another synthesis batch.
 *
 * Figure selection is vision-driven (see src/figure-vlm.ts): the model looks at
 * the rendered document and picks the figure. Pass a figure label to pin a
 * specific one, or omit it to let the model choose. Routing/cost is controlled
 * by FIGURE_VLM_PROVIDER / FIGURE_VLM_ROUTE (subscription-first by default).
 *
 * A stored native v2 article (version 2) takes an offline path instead: it
 * needs its own `<slug>.json` and the explicit local PDF named by
 * metadata.source, captures the figure locally (a single embedded image, else
 * the bounded region of a uniquely captioned whole figure; no vision, state or
 * guessing), and rewrites just lead_figure and its sidecar beside the JSON.
 * The label argument pins over figure_request.label; --page is a hint.
 *
 * Usage:
 *   npm run reextract -- <json> <pdf-or-url> [figure-label] [--caption "..."] [--alt "..."] [--page N]
 *
 * Example:
 *   npm run reextract -- output/2026-05-21_liu_explainer.json input/2604.14228v1.pdf "Figure 3"
 */
import fs from 'fs';
import path from 'path';
import { ExplainerV2 } from '../contract/explainer-v2';
import { extractFigureViaVlm, contextFromExplainer } from '../src/figure-vlm';
import { loadDotEnv } from '../src/env';
import { stampLeadFigure } from '../src/finalize';
import { parseLabel } from '../src/figure-locator/label';
import { captureLocalFigure, persistInDirectory } from '../src/output';

loadDotEnv();

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  if (i === -1) return undefined;
  return process.argv[i + 1];
}

const positional = process.argv.slice(2).filter((a, i, all) => {
  if (a.startsWith('--')) return false;
  const prev = all[i - 1];
  if (prev && prev.startsWith('--')) return false;
  return true;
});
const [jsonPath, source, figureLabel] = positional;

if (!jsonPath || !source) {
  console.error('Usage: npm run reextract -- <json> <pdf-or-url> [figure-label] [--caption "..."] [--alt "..."] [--page N]');
  process.exit(1);
}

const captionOverride = arg('--caption');
const altOverride = arg('--alt');
const pageArg = arg('--page');
const pageHint = pageArg && Number.isInteger(Number(pageArg)) && Number(pageArg) > 0 ? Number(pageArg) : undefined;
const isUrl = /^https?:\/\//i.test(source);

function refuse(reason: string): never {
  throw new Error(`Refusing v2 refresh of ${jsonPath}: ${reason}`);
}

async function refreshNative(raw: unknown): Promise<void> {
  const parsed = ExplainerV2.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 3).map(i => `${i.path.join('.') || 'article'}: ${i.message}`);
    refuse(`not a valid stored v2 article (${issues.join('; ')})`);
  }
  const article = parsed.data;
  const { slug, source: stored, migrated_from } = article.metadata;
  if (migrated_from !== undefined) refuse('it was migrated from v1; only native v2 articles are refreshed');
  if (path.basename(jsonPath) !== `${slug}.json`) refuse(`the file must be named ${slug}.json`);
  if (isUrl) refuse('a native refresh reads an explicit local PDF, not a URL');
  if (stored?.kind !== 'pdf') refuse('the article was not written from a local PDF');
  if (path.basename(source) !== stored.ref) refuse(`${path.basename(source)} is not the article's source PDF ${stored.ref}`);
  if (!fs.statSync(source, { throwIfNoEntry: false })?.isFile()) refuse(`${source} does not exist`);
  if (figureLabel !== undefined && !parseLabel(figureLabel)) refuse(`"${figureLabel}" is not a figure label`);
  const target = figureLabel ?? article.figure_request?.label;
  if (target === undefined || !parseLabel(target)) refuse('no figure label given and the article has no usable figure_request');

  const capture = captureLocalFigure(article, source, {
    source_figure: figureLabel, caption: captionOverride, alt_text: altOverride, pageHint,
  });
  if ('miss' in capture) refuse(`${target} has ${capture.miss} in ${source}; no other route is tried`);
  const { figure } = capture;

  const updated = { ...(raw as ExplainerV2), lead_figure: stampLeadFigure(slug, figure) };
  const check = ExplainerV2.safeParse(updated);
  if (!check.success) refuse(`the refreshed article would be invalid (${check.error.issues[0]?.message})`);
  await persistInDirectory(path.dirname(jsonPath), updated, figure.bytes);
  console.log(`Refreshed ${jsonPath}: ${figure.label} p.${figure.page} -> ${updated.lead_figure.asset}`);
}

async function main(): Promise<void> {
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  if (data?.version === 2) return refreshNative(data);
  console.log(`Re-extracting ${figureLabel ? `"${figureLabel}"` : 'best figure'} from ${source}...`);

  const override = figureLabel || captionOverride || altOverride || pageHint
    ? { source_figure: figureLabel, caption: captionOverride, alt_text: altOverride, pageHint }
    : undefined;

  const result = await extractFigureViaVlm({
    pdfPath: isUrl ? null : source,
    url: isUrl ? source : null,
    override,
    context: contextFromExplainer(data),
  });

  if (!result) {
    console.error('Extraction returned null — no usable figure found (check auth: FIGURE_VLM_ROUTE / subscription session).');
    process.exit(1);
  }

  const existing = data.image ?? {};
  const pickedFigure = override?.source_figure ?? result.source_figure;
  // Stale caption/alt must not carry onto a different figure than they describe.
  const samePick = Boolean(existing.source_figure && pickedFigure && existing.source_figure === pickedFigure);
  data.image = {
    ...existing,
    source_figure: pickedFigure,
    caption: captionOverride ?? (samePick ? existing.caption : undefined) ?? result.caption ?? existing.caption,
    alt_text: altOverride ?? (samePick ? existing.alt_text : undefined) ?? result.alt_text ?? existing.alt_text,
    src: result.src,
  };

  fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2));
  console.log(`Patched ${jsonPath} via ${result.provider}/${result.route}${result.page ? ` p.${result.page}` : ''} (src ${result.src.length} chars)`);
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
