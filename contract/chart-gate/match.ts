import { NumberToken, tokenisePage, valueMatchesToken } from './numbers';

export interface PageText {
  page: number;
  lines: string[];
  tokens: NumberToken[];
  usable: boolean;
}

export interface ChartInput {
  x: { values: (string | number)[]; label?: string; unit?: string; type?: string };
  y?: { label?: string; unit?: string; scale?: string };
  caption?: string;
}

export interface SeriesInput {
  name: string;
  values?: (number | null)[];
  points?: { x: number; y: number }[];
  source: { kind: string; ref: string; page?: number };
}

export interface SeriesMatch {
  pass: boolean;
  tier?: 'A' | 'B';
  page?: number;
  reason?: string;
  unmatched: number[];
}

export function pageTextFromLines(page: number, lines: string[], usable: boolean): PageText {
  return { page, lines, tokens: tokenisePage(lines), usable };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function labelMatches(line: string, label: string | number | undefined): boolean {
  if (label === undefined) return false;
  const name = String(label).trim();
  if (!name) return false;
  const words = name.match(/[\p{L}]{4,}/gu) ?? [];
  const alternatives = words.length > 0 ? words : [name];
  return alternatives.some(word => new RegExp(
    `(?<![\\p{L}\\p{N}_])${escapeRegExp(word).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}_])`,
    'iu',
  ).test(line));
}

function isYear(value: string | number): boolean {
  return /^(19|20)\d{2}$/.test(String(value));
}

function eligibleTokens(chart: ChartInput, page: PageText): NumberToken[] {
  const years = chart.x.values.length > 0 && chart.x.values.every(isYear);
  return page.tokens.filter(token => {
    if (token.decimals === 0 && Number.isInteger(token.value)) {
      if (page.lines[token.line]?.trim() === token.text && /^[+−–-]?[\d,]+$/.test(token.text)) return false;
      if (!years && token.value >= 1900 && token.value <= 2099) return false;
    }
    return true;
  });
}

function captionId(ref: string, kind: 'table' | 'figure'): string | undefined {
  const pattern = kind === 'table' ? /\bTable\s+([A-Za-z]*\d+[A-Za-z]*)\b/i
    : /\b(?:Figure|Fig\.)\s+([A-Za-z]*\d+[A-Za-z]*)\b/i;
  return ref.match(pattern)?.[1];
}

function captionPattern(kind: 'table' | 'figure', id: string): RegExp {
  const prefix = kind === 'table' ? 'Table' : '(?:Figure|Fig\\.)';
  return new RegExp(`^\\s*${prefix}\\s+${escapeRegExp(id)}\\b`, 'i');
}

function tableRegion(page: PageText, caption: number, tokens: NumberToken[]): Set<number> {
  const boundary = /^\s*(?:Table|Figure|Fig\.)\s+\S+/i;
  const numericLines = new Set(tokens.map(token => token.line));
  const scan = (direction: number): { lines: number[]; numeric: boolean } => {
    const lines = [caption];
    let numeric = false;
    let blanks = 0;
    for (let i = caption + direction; i >= 0 && i < page.lines.length; i += direction) {
      if (boundary.test(page.lines[i])) break;
      blanks = page.lines[i].trim() === '' ? blanks + 1 : 0;
      if (numeric && blanks === 2) break;
      lines.push(i);
      if (numericLines.has(i)) numeric = true;
    }
    return { lines, numeric };
  };
  const down = scan(1);
  return new Set(down.numeric ? down.lines : scan(-1).lines);
}

// Two values exchanged between rows that their distinct x labels each identify must not reach tier B.
function exchangedRows(
  entries: { value: number; index: number }[],
  labels: (string | number)[],
  page: PageText,
  unit: NumberToken[],
  matches: (value: number, token: NumberToken) => boolean,
): number[] {
  const unitLines = [...new Set(unit.map(token => token.line))];
  const rows = entries.map(({ index }) => new Set(unitLines.filter(line => labelMatches(page.lines[line], labels[index]))));
  const onRows = (value: number, lines: Set<number>): boolean =>
    unit.some(token => lines.has(token.line) && matches(value, token));
  for (const [i, a] of entries.entries()) {
    for (const [j, b] of entries.entries()) {
      if (j <= i || String(labels[a.index]).trim() === String(labels[b.index]).trim()) continue;
      const own = rows[i];
      const other = rows[j];
      if (own.size === 0 || other.size === 0 || [...own].some(line => other.has(line))) continue;
      if (!onRows(a.value, own) && onRows(a.value, other) && !onRows(b.value, other) && onRows(b.value, own)) {
        return [a.value, b.value];
      }
    }
  }
  return [];
}

interface HeaderCell {
  text: string;
  start: number;
  end: number;
}

const UNIT_ALIASES: Record<string, string> = {
  '$': 'usd', 'us$': 'usd', usd: 'usd', dollar: 'usd', dollars: 'usd',
  '€': 'eur', eur: 'eur', euro: 'eur', euros: 'eur',
  '£': 'gbp', gbp: 'gbp',
  '%': '%', percent: '%', 'per cent': '%', pct: '%',
};

function headerCells(line: string): HeaderCell[] {
  return [...line.matchAll(/\S+(?:[ ]\S+)*/g)].map(match => ({
    text: match[0],
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
}

function bracketedUnit(text: string | undefined): string | undefined {
  return text?.match(/[([]\s*([^)\]]+?)\s*[)\]]/)?.[1];
}

function normaliseUnit(unit: string | undefined): string | undefined {
  const text = unit?.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text) return undefined;
  return UNIT_ALIASES[text] ?? text;
}

// Units must agree when stated; a unit on only one side cannot be confirmed and so is incompatible.
function unitsCompatible(axis: string | undefined, column: string | undefined): boolean {
  return normaliseUnit(axis) === normaliseUnit(column);
}

function nearestCell(token: NumberToken, cells: HeaderCell[]): HeaderCell | undefined {
  const end = token.column + token.text.length;
  const centre = (token.column + end) / 2;
  // Larger overlap wins; without overlap the smaller gap wins; ties go to the nearer centre.
  const distance = (cell: HeaderCell): [number, number] => [
    Math.max(token.column, cell.start) - Math.min(end, cell.end),
    Math.abs(centre - (cell.start + cell.end) / 2),
  ];
  let best: HeaderCell | undefined;
  let bestScore: [number, number] | undefined;
  for (const cell of cells) {
    const score = distance(cell);
    if (!bestScore || score[0] < bestScore[0] || (score[0] === bestScore[0] && score[1] < bestScore[1])) {
      best = cell;
      bestScore = score;
    }
  }
  return best;
}

// Each point must sit in one data row of the cited table, x in the x-axis column and y in the y-axis column.
function scatterVerdict(
  chart: ChartInput,
  points: { x: number; y: number }[],
  page: PageText,
  caption: number,
  region: Set<number>,
  matchY: (value: number, token: NumberToken) => boolean,
): SeriesMatch {
  const coordinates = points.flatMap(point => [point.x, point.y]);
  const fail = (reason: string, unmatched = coordinates): SeriesMatch => ({ pass: false, reason, unmatched });
  const xLabel = chart.x.label;
  const yLabel = chart.y?.label;
  if (!xLabel?.trim() || !yLabel?.trim()) return fail('Table scatter needs axis labels naming its table columns');

  const lines = [...region].filter(line => line !== caption).sort((a, b) => a - b);
  const headers = lines.flatMap(line => {
    const cells = headerCells(page.lines[line]);
    const xCells = cells.filter(cell => labelMatches(cell.text, xLabel));
    const yCells = cells.filter(cell => labelMatches(cell.text, yLabel));
    return xCells.length === 1 && yCells.length === 1 && xCells[0] !== yCells[0]
      ? [{ line, cells, xCell: xCells[0], yCell: yCells[0] }] : [];
  });
  if (headers.length === 0) return fail('Table scatter axes do not name distinct columns in one table header');

  const xPercent = [chart.x.unit, xLabel].some(text => text?.includes('%'));
  const matchX = (value: number, token: NumberToken): boolean =>
    valueMatchesToken(value, token, { percentAxis: xPercent });
  const blocks = headers.map((header, index) => {
    const next = headers[index + 1]?.line ?? Infinity;
    const rows = lines.filter(line => line > header.line && line < next);
    const assigned = page.tokens.filter(token => rows.includes(token.line))
      .map(token => ({ token, cell: nearestCell(token, header.cells) }));
    const xTokens = assigned.filter(item => item.cell === header.xCell).map(item => item.token);
    const yTokens = assigned.filter(item => item.cell === header.yCell).map(item => item.token);
    const columnUnit = (cell: HeaderCell, tokens: NumberToken[]): string | undefined =>
      bracketedUnit(cell.text) ?? (tokens.length > 0 && tokens.every(token => token.percent) ? '%' : undefined);
    const compatible = unitsCompatible(chart.x.unit ?? bracketedUnit(xLabel), columnUnit(header.xCell, xTokens))
      && unitsCompatible(chart.y?.unit ?? bracketedUnit(yLabel), columnUnit(header.yCell, yTokens));
    return { compatible, xTokens, yTokens };
  }).filter(block => block.compatible);
  if (blocks.length === 0) return fail('Table scatter units are incompatible with the cited table columns');

  const unmatched: number[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      unmatched.push(point.x, point.y);
      continue;
    }
    const xs = blocks.flatMap(block => block.xTokens.filter(token => matchX(point.x, token)));
    const ys = blocks.flatMap(block => block.yTokens.filter(token => matchY(point.y, token)));
    if (xs.some(x => ys.some(y => y.line === x.line))) continue;
    if (xs.length === 0) unmatched.push(point.x);
    if (ys.length === 0) unmatched.push(point.y);
    if (xs.length > 0 && ys.length > 0) unmatched.push(point.x, point.y);
  }
  return unmatched.length === 0 ? { pass: true, tier: 'A', unmatched: [] }
    : fail('Table scatter points do not pair x and y values in one row of the cited table', unmatched);
}

function normaliseText(text: string): string {
  return text.replace(/(\p{L})-[\t ]*\r?\n[\t ]*(?=\p{L})/gu, '$1').replace(/\s+/g, ' ').trim();
}

export function matchSeries(
  chart: ChartInput,
  series: SeriesInput,
  pageText: (page: number) => PageText | null,
): SeriesMatch {
  const entries = (series.values ?? series.points?.map(point => point.y) ?? [])
    .map((value, index) => ({ value, index }))
    .filter((entry): entry is { value: number; index: number } =>
      typeof entry.value === 'number' && Number.isFinite(entry.value));
  const values = entries.map(entry => entry.value);
  const fail = (reason: string, unmatched = values): SeriesMatch => ({ pass: false, reason, unmatched });
  const { kind, ref, page: cited } = series.source;
  if (!['table', 'text', 'value_labels'].includes(kind)) return fail(`Unsupported source kind: ${kind}`);
  if (values.length === 0) return fail('Series has no numeric values');
  if (cited === undefined) return fail(`${kind} source has no cited page`);

  const percentAxis = [chart.y?.unit, chart.y?.label, series.name].some(text => text?.includes('%'));
  const matches = (value: number, token: NumberToken): boolean => valueMatchesToken(value, token, { percentAxis });
  const absent = (tokens: NumberToken[]): number[] => values.filter(value => !tokens.some(token => matches(value, token)));
  const tableId = captionId(ref, 'table');
  const figureId = captionId(ref, 'figure');
  const scatter = kind === 'table' && series.values === undefined ? series.points : undefined;
  let firstFailure: SeriesMatch | undefined;
  let foundTable = false;

  for (const pageNumber of [cited, cited - 1, cited + 1]) {
    const page = pageText(pageNumber);
    if (!page) continue;
    const tokens = eligibleTokens(chart, page);
    let verdict: SeriesMatch;

    if (kind === 'table') {
      const caption = tableId === undefined ? -1 : page.lines.findIndex(line => captionPattern('table', tableId).test(line));
      if (caption < 0) {
        verdict = fail(`Table ${tableId ?? ref} not found`);
      } else if (scatter) {
        foundTable = true;
        verdict = scatterVerdict(chart, scatter, page, caption, tableRegion(page, caption, tokens), matches);
      } else {
        foundTable = true;
        const region = tableRegion(page, caption, tokens);
        const unit = tokens.filter(token => region.has(token.line));
        const unmatched = absent(unit);
        const row = [...region].some(line => labelMatches(page.lines[line], series.name)
          && values.every(value => unit.some(token => token.line === line && matches(value, token))));
        const columns = entries.map(({ value, index }) => unit.filter(token =>
          matches(value, token) && labelMatches(page.lines[token.line], chart.x.values[index])));
        // A shared band must admit one candidate for every value, including repeated values.
        const column = columns.every(candidates => candidates.length > 0)
          && columns.flat().some(start => columns.every(candidates => candidates.some(token =>
            token.column >= start.column && token.column <= start.column + 12)));
        if (row || column) verdict = { pass: true, tier: 'A', unmatched: [] };
        else {
          const exchanged = series.values ? exchangedRows(entries, chart.x.values, page, unit, matches) : [];
          if (exchanged.length > 0) verdict = fail('Values are exchanged between labelled table rows', exchanged);
          else if (values.length >= 3 && values.every(value => unit.some(token => token.sig >= 3 && matches(value, token)))) {
            verdict = { pass: true, tier: 'B', unmatched: [] };
          } else verdict = fail('Values do not satisfy table layout or tier B precision', unmatched);
        }
      }
    } else if (kind === 'text') {
      const fragment = normaliseText(ref);
      const raw = page.lines.join('\n');
      const text = normaliseText(raw);
      const fragmentTokens = tokenisePage([fragment]);
      if (fragment.length < 20 || fragment.length > 160 || (fragment.match(/\p{L}+/gu)?.length ?? 0) < 3) {
        verdict = fail('Text fragment needs 20 to 160 characters and at least three alphabetic words', absent(fragmentTokens));
      } else {
        const lineOffsets: number[] = [];
        let offset = 0;
        for (const line of page.lines) {
          lineOffsets.push(offset);
          offset += line.length + 1;
        }
        const positions = tokens.map(token => ({
          token,
          // The sentinel preserves collapsed whitespace immediately before a token.
          offset: normaliseText(raw.slice(0, lineOffsets[token.line] + token.column) + '#').length - 1,
        }));
        let best: number[] | undefined;
        for (let start = text.indexOf(fragment); start >= 0; start = text.indexOf(fragment, start + 1)) {
          const unit = positions.filter(item => item.offset >= start
            && item.offset + normaliseText(item.token.text).length <= start + fragment.length).map(item => item.token);
          const unmatched = absent(unit);
          if (best === undefined || unmatched.length < best.length) best = unmatched;
          if (unmatched.length === 0) break;
        }
        verdict = best?.length === 0 ? { pass: true, unmatched: [] }
          : fail(best === undefined ? 'Text fragment not found on page' : 'Values not found in text fragment', best ?? values);
      }
    } else {
      const caption = figureId !== undefined && page.lines.some(line => captionPattern('figure', figureId).test(line));
      if (!caption && !page.usable) verdict = fail('No figure caption or usable page text');
      else {
        const precise = tokens.filter(token => token.sig >= 3 || token.decimals >= 2);
        const placed = entries.every(({ value, index }) => precise.some(token => matches(value, token)
          && (values.length >= 3 || labelMatches(page.lines[token.line], series.name)
            || labelMatches(page.lines[token.line], chart.x.values[index]))));
        verdict = placed ? { pass: true, unmatched: [] }
          : fail('Value labels need printed precision and, for short series, labels on their lines', absent(tokens));
      }
    }
    verdict.page = page.page;
    if (verdict.pass) return verdict;
    firstFailure ??= verdict;
  }

  if (kind === 'table' && !foundTable) {
    return { ...fail(`Table ${tableId ?? ref} not found on page ${cited} (searched ${cited - 1} to ${cited + 1})`),
      ...(firstFailure ? { page: firstFailure.page } : {}) };
  }
  return firstFailure ?? fail(`No page text found on page ${cited} (searched ${cited - 1} to ${cited + 1})`);
}
