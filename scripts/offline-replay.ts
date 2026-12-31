// Read-only rehearsal of stored v2 drafts against local PDFs:
// node -r ts-node/register scripts/offline-replay.ts --articles DIR --pdf-dir DIR
import { createHash } from 'node:crypto';
import { ExplainerV2 } from '../contract/explainer-v2';
import { parseSweepArgs, readArticles, resolveSourcePdf, sweepCharts, SweepInputError, SweepRow } from '../src/chart-gate';
import * as output from '../src/output';
import { lintStyle, StyleIssue } from '../src/style-lint';

type FigureEvidence =
  | { status: 'available'; label: string; page: number; sha256: string }
  | { status: 'unavailable' };

interface ReplayEntry {
  file: string;
  charts: SweepRow[];
  figure: FigureEvidence;
  blockers: StyleIssue[];
}

const USAGE = 'usage: offline-replay --articles DIR --pdf-dir DIR';

function figureEvidence(article: ExplainerV2, pdfDir: string): FigureEvidence {
  const pdfPath = resolveSourcePdf(article, pdfDir);
  if (pdfPath === null) return { status: 'unavailable' };
  const capture = output.captureLocalFigure(article, pdfPath);
  if (!('figure' in capture) || capture.figure.page === undefined) return { status: 'unavailable' };
  const { label, page, bytes } = capture.figure;
  return { status: 'available', label, page, sha256: createHash('sha256').update(bytes).digest('hex') };
}

function replayDrafts(articlesDir: string, pdfDir: string): ReplayEntry[] {
  const rows = sweepCharts({ articlesDir, pdfDir });
  return readArticles(articlesDir).map(({ file, article }) => ({
    file,
    charts: rows.filter(row => row.file === file),
    figure: figureEvidence(article, pdfDir),
    blockers: lintStyle(article).filter(issue => issue.check === 'number-not-in-body'),
  }));
}

function runReplay(argv: string[]): number {
  let dirs: { articlesDir: string; pdfDir: string };
  try {
    dirs = parseSweepArgs(argv);
  } catch {
    process.stderr.write(`offline-replay: ${USAGE}\n`);
    return 2;
  }
  let report: ReplayEntry[];
  try {
    report = replayDrafts(dirs.articlesDir, dirs.pdfDir);
  } catch (error) {
    const message = error instanceof SweepInputError ? error.message : `replay failed (${(error as Error)?.name ?? 'error'})`;
    process.stderr.write(`offline-replay: ${message}\n`);
    return 1;
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return 0;
}

process.exitCode = runReplay(process.argv.slice(2));
