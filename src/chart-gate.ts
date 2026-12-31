import fs from 'fs';
import path from 'path';
import { ChartInput, matchSeries, pageTextFromLines, PageText, SeriesInput, SeriesMatch } from '../contract/chart-gate/match';
import { rejectRules, RuleId } from '../contract/chart-gate/reject';
import { Chart, ExplainerV2 } from '../contract/explainer-v2';
import * as pageTextModule from './page-text';

// Report-only chart evidence sweep: reads stored v2 articles and their local PDFs, never writes.

export type Verdict = 'matched' | 'mismatch' | 'unavailable' | 'rejected';

export interface SweepRow {
  file: string;
  index: number;
  verdict: Verdict;
  hits: RuleId[];
  series: SeriesMatch[];
}

export type PageLoader = (pdfPath: string, page: number) => pageTextModule.PageLines | null;

export interface SweepOptions {
  articlesDir: string;
  pdfDir: string;
  loadPage?: PageLoader;
}

export class SweepInputError extends Error {}

const ARTICLE_FILE = /_explainer\.json$/;

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function readArticles(articlesDir: string): { file: string; article: ExplainerV2 }[] {
  let names: string[];
  try {
    names = fs.readdirSync(articlesDir);
  } catch {
    throw new SweepInputError('--articles is not a readable directory');
  }
  return names.filter(name => ARTICLE_FILE.test(name)).sort(byCodeUnit).flatMap(file => {
    const stat = fs.lstatSync(path.join(articlesDir, file));
    if (stat.isSymbolicLink()) throw new SweepInputError(`${file}: refusing a symlinked article`);
    if (!stat.isFile()) return [];
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(path.join(articlesDir, file), 'utf8'));
    } catch {
      throw new SweepInputError(`${file}: not valid JSON`);
    }
    const parsed = ExplainerV2.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new SweepInputError(`${file}: not a stored v2 article (${issue.path.join('.')}: ${issue.message})`);
    }
    return [{ file, article: parsed.data }];
  });
}

function isWithin(dir: string, target: string): boolean {
  const relative = path.relative(dir, target);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

// Only a bare PDF basename that resolves to a regular file inside the PDF directory is usable.
export function resolveSourcePdf(article: ExplainerV2, pdfDir: string): string | null {
  const source = article.metadata.source;
  if (!source || source.kind !== 'pdf') return null;
  const ref = source.ref;
  if (ref !== path.basename(ref) || /[/\\]/.test(ref) || ref === '.' || ref === '..' || !/\.pdf$/i.test(ref)) return null;
  const lexical = path.join(path.resolve(pdfDir), ref);
  try {
    const realDir = fs.realpathSync(pdfDir);
    const realFile = fs.realpathSync(lexical);
    if (!isWithin(realDir, realFile) || !fs.statSync(realFile).isFile()) return null;
  } catch {
    return null;
  }
  return lexical;
}

// The matcher reads an absent field as undefined; a stored null must not select a different path.
function chartInput(chart: Chart): ChartInput {
  return {
    x: { values: chart.x.values, label: chart.x.label, unit: chart.x.unit ?? undefined, type: chart.x.type },
    y: { label: chart.y.label, unit: chart.y.unit ?? undefined, scale: chart.y.scale },
    caption: chart.caption,
  };
}

function seriesInput(series: Chart['series'][number]): SeriesInput {
  return {
    name: series.name,
    values: series.values ?? undefined,
    points: series.points ?? undefined,
    source: { kind: series.source.kind, ref: series.source.ref, page: series.source.page ?? undefined },
  };
}

function unavailableSeries(chart: Chart, reason: string): SeriesMatch[] {
  return chart.series.map(() => ({ pass: false, reason, unmatched: [] }));
}

// A failure with usable page evidence is a mismatch; any series without usable evidence leaves the chart unavailable.
export function chartVerdict(results: { match: SeriesMatch; usable: boolean }[]): Verdict {
  if (results.length === 0) return 'unavailable';
  if (results.some(r => !r.match.pass && r.usable)) return 'mismatch';
  return results.some(r => !r.usable) ? 'unavailable' : 'matched';
}

export function auditChart(
  file: string,
  index: number,
  chart: Chart,
  pdfPath: string | null,
  loadPage: PageLoader,
): SweepRow {
  const hits = rejectRules(chart).hits;
  if (hits.length > 0) return { file, index, verdict: 'rejected', hits, series: [] };
  if (pdfPath === null) {
    return { file, index, verdict: 'unavailable', hits, series: unavailableSeries(chart, 'Source PDF unavailable') };
  }

  const input = chartInput(chart);
  const results = chart.series.map(series => {
    const usablePages = new Set<number>();
    const lookup = (page: number): PageText | null => {
      if (!Number.isInteger(page) || page < 1) return null;
      const lines = loadPage(pdfPath, page);
      if (!lines) return null;
      if (lines.usable) usablePages.add(lines.page);
      return pageTextFromLines(lines.page, lines.lines, lines.usable);
    };
    const match = matchSeries(input, seriesInput(series), lookup);
    // A pass counts only on the page that supplied it; a failure counts against any usable page searched.
    const usable = match.pass ? match.page !== undefined && usablePages.has(match.page) : usablePages.size > 0;
    return { match, usable };
  });
  return { file, index, verdict: chartVerdict(results), hits, series: results.map(r => r.match) };
}

export function sweepCharts(options: SweepOptions): SweepRow[] {
  const loadPage = options.loadPage ?? ((pdf: string, page: number) => pageTextModule.pageText(pdf, page));
  try {
    if (!fs.statSync(options.pdfDir).isDirectory()) throw new Error();
  } catch {
    throw new SweepInputError('--pdf-dir is not a directory');
  }
  return readArticles(options.articlesDir).flatMap(({ file, article }) => {
    if (article.charts.length === 0) return [];
    const pdfPath = resolveSourcePdf(article, options.pdfDir);
    return article.charts.map((chart, index) => auditChart(file, index, chart, pdfPath, loadPage));
  });
}

const USAGE = 'usage: chart-gate-sweep --articles DIR --pdf-dir DIR';

export function parseSweepArgs(argv: string[]): { articlesDir: string; pdfDir: string } {
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if ((flag !== '--articles' && flag !== '--pdf-dir') || flag in values || value === undefined || value.startsWith('--')) {
      throw new SweepInputError(USAGE);
    }
    values[flag] = value;
  }
  if (!values['--articles'] || !values['--pdf-dir']) throw new SweepInputError(USAGE);
  return { articlesDir: path.resolve(values['--articles']), pdfDir: path.resolve(values['--pdf-dir']) };
}

export function runSweep(argv: string[]): number {
  let rows: SweepRow[];
  try {
    rows = sweepCharts(parseSweepArgs(argv));
  } catch (error) {
    const message = error instanceof SweepInputError ? error.message : `chart sweep failed (${(error as Error)?.name ?? 'error'})`;
    process.stderr.write(`chart-gate-sweep: ${message}\n`);
    return error instanceof SweepInputError && error.message === USAGE ? 2 : 1;
  }
  process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
  return 0;
}
