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

function scanRegion(
  page: PageText,
  caption: number,
  tokens: NumberToken[],
  direction: 1 | -1,
): { lines: number[]; numeric: boolean } {
  const boundary = /^\s*(?:Table|Figure|Fig\.)\s+\S+/i;
  const numericLines = new Set(tokens.map(token => token.line));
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
}

function tableRegion(page: PageText, caption: number, tokens: NumberToken[]): Set<number> {
  const down = scanRegion(page, caption, tokens, 1);
  return new Set(down.numeric ? down.lines : scanRegion(page, caption, tokens, -1).lines);
}

// Numbers continuing a caption must not hide the table above it, but a table body below keeps the scan below.
function scatterRegion(page: PageText, caption: number, tokens: NumberToken[]): Set<number> {
  const down = scanRegion(page, caption, tokens, 1);
  const tabular = down.lines.some(line => {
    const cells = line === caption ? [] : gapCells(page.lines[line]);
    return cells.length > 1 && cells.some(cell => cellNumber(page, line, cell) !== undefined);
  });
  return new Set(tabular ? down.lines : scanRegion(page, caption, tokens, -1).lines);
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

interface HeaderLayout {
  columns: HeaderCell[];
  x: number;
  y: number;
}

interface ScatterRow {
  x: NumberToken;
  y: NumberToken;
}

const UNIT_ALIASES: Record<string, string> = {
  '$': 'usd', 'us$': 'usd', usd: 'usd', dollar: 'usd', dollars: 'usd',
  '€': 'eur', eur: 'eur', euro: 'eur', euros: 'eur',
  '£': 'gbp', gbp: 'gbp',
  '%': '%', percent: '%', 'per cent': '%', pct: '%',
};
const KNOWN_UNITS = new Set(Object.values(UNIT_ALIASES));

// Cells separated by two or more spaces; single spaces stay inside a cell.
function gapCells(line: string): HeaderCell[] {
  return [...line.matchAll(/\S+(?:[ ]\S+)*/g)].map(match => ({
    text: match[0],
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
}

function bracketDepth(text: string): number {
  return (text.match(/[([]/g)?.length ?? 0) - (text.match(/[)\]]/g)?.length ?? 0);
}

// Single-space separated header words, each bracketed unit kept on the word it qualifies.
function headerWords(line: string): HeaderCell[] {
  const words: HeaderCell[] = [];
  for (const match of line.matchAll(/\S+/g)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const previous = words[words.length - 1];
    const qualifies = previous !== undefined && line.slice(previous.end, start) === ' '
      && (bracketDepth(previous.text) > 0 || /^[([]/.test(match[0]));
    if (qualifies) words[words.length - 1] = { text: line.slice(previous.start, end), start: previous.start, end };
    else words.push({ text: match[0], start, end });
  }
  return words;
}

function bracketedUnit(text: string | undefined): string | undefined {
  return text?.match(/[([]\s*([^)\]]+?)\s*[)\]]/)?.[1];
}

function normaliseUnit(unit: string | undefined): string | undefined {
  const text = unit?.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text) return undefined;
  return UNIT_ALIASES[text] ?? text;
}

// A caption that states exactly one recognised unit in brackets sets it for columns that state none.
function captionUnit(caption: string): string | undefined {
  const units = new Set([...caption.matchAll(/[([]\s*([^)\]]+?)\s*[)\]]/g)]
    .map(match => normaliseUnit(match[1]))
    .filter((unit): unit is string => unit !== undefined && KNOWN_UNITS.has(unit)));
  return units.size === 1 ? [...units][0] : undefined;
}

// Units must agree when stated; a unit on only one side cannot be confirmed and so is incompatible.
function unitsCompatible(axis: string | undefined, column: string | undefined): boolean {
  return normaliseUnit(axis) === normaliseUnit(column);
}

function initials(label: string): string | undefined {
  const words = label.match(/\p{L}+/gu) ?? [];
  return words.length >= 2 ? words.map(word => word[0]).join('').toUpperCase() : undefined;
}

function headerLetters(text: string): string {
  return text.replace(/[([][^)\]]*[)\]]/g, '').replace(/[^\p{L}]/gu, '');
}

// A header names an axis by a word of its label or, printed in capitals, by the label's initials.
function namesAxis(text: string, label: string): boolean {
  const abbreviation = initials(label);
  return labelMatches(text, label) || (abbreviation !== undefined && headerLetters(text) === abbreviation);
}

function axisColumns(columns: HeaderCell[], xLabel: string, yLabel: string): { x: number; y: number } | undefined {
  const named = (label: string): number[] =>
    columns.flatMap((column, index) => namesAxis(column.text, label) ? [index] : []);
  const xs = named(xLabel);
  const ys = named(yLabel);
  return xs.length === 1 && ys.length === 1 && xs[0] !== ys[0] ? { x: xs[0], y: ys[0] } : undefined;
}

// Word runs that name an axis: one word, or single-spaced capitals spelling the label's initials.
function axisSpans(words: HeaderCell[], label: string): [number, number][] {
  const abbreviation = initials(label);
  const spans: [number, number][] = [];
  for (let start = 0; start < words.length; start++) {
    if (namesAxis(words[start].text, label)) spans.push([start, start]);
    if (abbreviation === undefined || !/\p{L}/u.test(words[start].text)) continue;
    let letters = headerLetters(words[start].text);
    for (let end = start + 1; end < words.length && abbreviation.startsWith(letters)
      && letters.length < abbreviation.length; end++) {
      if (words[end].start - words[end - 1].end !== 1 || !/\p{L}/u.test(words[end].text)) break;
      letters += headerLetters(words[end].text);
      if (letters === abbreviation) spans.push([start, end]);
    }
  }
  return spans;
}

// Columns in logical order: gap-separated cells, or for a fused header its words with each axis run kept whole.
function headerLayout(line: string, xLabel: string, yLabel: string): HeaderLayout | undefined {
  const cells = gapCells(line);
  const gap = axisColumns(cells, xLabel, yLabel);
  if (gap) return { columns: cells, ...gap };

  const words = headerWords(line);
  const xs = axisSpans(words, xLabel);
  const ys = axisSpans(words, yLabel);
  if (xs.length !== 1 || ys.length !== 1) return undefined;
  const [[xStart, xEnd]] = xs;
  const [[yStart, yEnd]] = ys;
  if (xStart <= yEnd && yStart <= xEnd) return undefined;
  const columns: HeaderCell[] = [];
  let x = -1;
  let y = -1;
  for (let i = 0; i < words.length; i++) {
    const last = i === xStart ? xEnd : i === yStart ? yEnd : i;
    if (i === xStart) x = columns.length;
    if (i === yStart) y = columns.length;
    columns.push({ text: line.slice(words[i].start, words[last].end), start: words[i].start, end: words[last].end });
    i = last;
  }
  return { columns, x, y };
}

function cellNumber(page: PageText, line: number, cell: HeaderCell): NumberToken | undefined {
  return page.tokens.find(token => token.line === line && token.column === cell.start && token.text === cell.text);
}

// A row counts only when its cells match the header one for one and both axis cells hold a single number.
function scatterRows(page: PageText, rows: number[], layout: HeaderLayout): ScatterRow[] {
  return rows.flatMap(line => {
    const cells = gapCells(page.lines[line]);
    if (cells.length !== layout.columns.length) return [];
    const x = cellNumber(page, line, cells[layout.x]);
    const y = cellNumber(page, line, cells[layout.y]);
    return x && y ? [{ x, y }] : [];
  });
}

function scatterBlocks(
  page: PageText,
  caption: number,
  region: Set<number>,
  xLabel: string,
  yLabel: string,
): { layout: HeaderLayout; rows: ScatterRow[] }[] {
  const lines = [...region].filter(line => line !== caption).sort((a, b) => a - b);
  const headers = lines.flatMap(line => {
    const layout = headerLayout(page.lines[line], xLabel, yLabel);
    return layout ? [{ line, layout }] : [];
  });
  return headers.map((header, index) => {
    const next = headers[index + 1]?.line ?? Infinity;
    const rows = lines.filter(line => line > header.line && line < next);
    return { layout: header.layout, rows: scatterRows(page, rows, header.layout) };
  }).filter(block => block.rows.length > 0);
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

  const found = scatterBlocks(page, caption, region, xLabel, yLabel);
  if (found.length === 0) return fail('Table scatter axes do not name distinct columns in one table header');

  const xPercent = [chart.x.unit, xLabel].some(text => text?.includes('%'));
  const matchX = (value: number, token: NumberToken): boolean =>
    valueMatchesToken(value, token, { percentAxis: xPercent });
  const tableUnit = captionUnit(page.lines[caption]);
  const columnUnit = (cell: HeaderCell, tokens: NumberToken[]): string | undefined =>
    bracketedUnit(cell.text) ?? (tokens.every(token => token.percent) ? '%' : tableUnit);
  const blocks = found.filter(({ layout, rows }) =>
    unitsCompatible(chart.x.unit ?? bracketedUnit(xLabel), columnUnit(layout.columns[layout.x], rows.map(row => row.x)))
    && unitsCompatible(chart.y?.unit ?? bracketedUnit(yLabel), columnUnit(layout.columns[layout.y], rows.map(row => row.y))));
  if (blocks.length === 0) return fail('Table scatter units are incompatible with the cited table columns');

  const rows = blocks.flatMap(block => block.rows);
  const unmatched: number[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      unmatched.push(point.x, point.y);
      continue;
    }
    if (rows.some(row => matchX(point.x, row.x) && matchY(point.y, row.y))) continue;
    const xFound = rows.some(row => matchX(point.x, row.x));
    const yFound = rows.some(row => matchY(point.y, row.y));
    if (!xFound) unmatched.push(point.x);
    if (!yFound) unmatched.push(point.y);
    if (xFound && yFound) unmatched.push(point.x, point.y);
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
        verdict = scatterVerdict(chart, scatter, page, caption, scatterRegion(page, caption, tokens), matches);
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
