// Read-only comparison sheet for one stored v2 draft against its local PDF:
// node -r ts-node/register scripts/visual-review.ts --article DRAFT.json --pdf SOURCE.pdf > /tmp/visual-review.html
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExplainerV2 } from '../contract/explainer-v2';
import { buildCaptionIndex, type CaptionEntry } from '../src/figure-locator/captions';
import { renderPdfPage } from '../src/figure-locator/geometry';
import { labelsEqual, parseLabel } from '../src/figure-locator/label';

const USAGE = 'usage: visual-review --article DRAFT.json --pdf SOURCE.pdf';
const PREVIEW_WIDTH_PX = 900;

interface ReviewArgs { article: string; pdf: string }

interface PagePreview { entry: CaptionEntry; png: string; requested: boolean }

class UsageError extends Error {}

function parseArgs(argv: string[]): ReviewArgs {
  const values: Partial<Record<'article' | 'pdf', string>> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i], value = argv[i + 1];
    if ((flag !== '--article' && flag !== '--pdf') || !value || value.startsWith('--')) throw new UsageError();
    const key = flag === '--article' ? 'article' : 'pdf';
    if (values[key] !== undefined) throw new UsageError();
    values[key] = value;
  }
  if (!values.article || !values.pdf) throw new UsageError();
  return { article: values.article, pdf: values.pdf };
}

const HTML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch => HTML_ENTITIES[ch]);
}

function readDraft(file: string): ExplainerV2 {
  return ExplainerV2.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
}

function renderPreviews(pdf: string, draft: ExplainerV2): PagePreview[] {
  const figures = buildCaptionIndex(pdf).filter(entry => entry.key.noun === 'Figure');
  const wanted = draft.figure_request ? parseLabel(draft.figure_request.label) : null;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-review-'));
  try {
    const pages = new Map<number, string>();
    return figures.map(entry => {
      let png = pages.get(entry.page);
      if (png === undefined) {
        const file = renderPdfPage(pdf, entry.page, PREVIEW_WIDTH_PX, scratch);
        if (!file) throw new Error(`page ${entry.page} did not render`);
        png = fs.readFileSync(file, 'base64');
        fs.unlinkSync(file);
        pages.set(entry.page, png);
      }
      return { entry, png, requested: wanted !== null && labelsEqual(entry.key, wanted) };
    });
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function requestSummary(draft: ExplainerV2): string {
  const request = draft.figure_request;
  if (!request) return '<p><strong>Requested figure:</strong> none</p>';
  return `<p><strong>Requested figure:</strong> ${escapeHtml(request.label)}</p>\n` +
    `<p><strong>Why:</strong> ${escapeHtml(request.why)}</p>`;
}

function chartSummary(draft: ExplainerV2): string {
  const heading = `<p><strong>Generated charts:</strong> ${draft.charts.length}</p>`;
  if (draft.charts.length === 0) return heading;
  const items = draft.charts.map(chart => `<li>${escapeHtml(chart.title)} (${escapeHtml(chart.kind)} chart)</li>`);
  return `${heading}\n<ul>\n${items.join('\n')}\n</ul>`;
}

function optionList(previews: PagePreview[]): string {
  const options = previews.map(({ entry }) => `<li>Keep ${escapeHtml(entry.label)} (page ${entry.page})</li>`);
  options.push('<li>Keep none: lead with the generated charts or text alone</li>');
  return `<ul>\n${options.join('\n')}\n</ul>`;
}

function previewFigure({ entry, png, requested }: PagePreview): string {
  const tag = requested ? ' <strong>(requested by the draft)</strong>' : '';
  return `<figure>
<figcaption><p><strong>${escapeHtml(entry.label)}</strong>, Page ${entry.page}${tag}</p>
<p>${escapeHtml(entry.text)}</p></figcaption>
<img src="data:image/png;base64,${png}" width="${PREVIEW_WIDTH_PX}" alt="Full page ${entry.page} of the source PDF">
</figure>`;
}

function buildSheet(draft: ExplainerV2, previews: PagePreview[]): string {
  const figures = previews.length > 0
    ? previews.map(previewFigure).join('\n')
    : '<p>No Figure captions were found in the supplied PDF.</p>';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visual review: ${escapeHtml(draft.hero.title)}</title>
<style>
body { font-family: system-ui, sans-serif; max-width: 960px; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
figure { margin: 2rem 0; padding: 1rem; border: 1px solid #ccc; }
img { display: block; max-width: 100%; height: auto; border: 1px solid #ddd; }
.advice { background: #f5f5f5; padding: 0.5rem 1rem; }
</style>
</head>
<body>
<h1>${escapeHtml(draft.hero.headline)}</h1>
<section>
<h2>Draft request</h2>
${requestSummary(draft)}
</section>
<section>
<h2>Competing visuals</h2>
${chartSummary(draft)}
</section>
<section class="advice">
<h2>Decide</h2>
<p>Advisory only. Nothing here is saved or selected. Compare each full source page below with the
draft's request and its generated charts, then record your choice by hand:</p>
${optionList(previews)}
<p>Prefer none when a page would distract from an existing chart or when an alternate page shows the finding more clearly than the request.</p>
</section>
<section>
<h2>Source pages</h2>
${figures}
</section>
</body>
</html>
`;
}

function runReview(argv: string[]): number {
  let args: ReviewArgs;
  try {
    args = parseArgs(argv);
  } catch {
    process.stderr.write(`visual-review: ${USAGE}\n`);
    return 2;
  }
  let sheet: string;
  try {
    const draft = readDraft(args.article);
    sheet = buildSheet(draft, renderPreviews(args.pdf, draft));
  } catch (error) {
    process.stderr.write(`visual-review: review failed (${(error as Error)?.name ?? 'error'})\n`);
    return 1;
  }
  process.stdout.write(sheet);
  return 0;
}

process.exitCode = runReview(process.argv.slice(2));
