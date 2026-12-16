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

interface TableSegment {
  page: PageText;
  caption: number;
  region: Set<number>;
}

interface ScatterBlock {
  header: number;
  rows: ScatterRow[];
  // Reads the rows under a repeated header on a continuation page; undefined when the header is not the same layout.
  read: (page: PageText, header: number, lines: number[]) => ScatterRow[] | undefined;
  compatible: (rows: ScatterRow[]) => boolean;
  // Rows witness one point occurrence each; generic single-page tables keep their original reuse rule.
  distinct: boolean;
}

type ScatterReader = Omit<ScatterBlock, 'header' | 'rows'>;

function gapReader(chart: ChartInput, page: PageText, caption: number, header: number, xLabel: string, yLabel: string)
  : ScatterReader | undefined {
  const layout = headerLayout(page.lines[header], xLabel, yLabel);
  if (!layout) return undefined;
  const axisText = (l: HeaderLayout): string =>
    [l.columns[l.x].text, l.columns[l.y].text].map(text => text.replace(/\s+/g, ' ')).join('\n');
  const tableUnit = captionUnit(page.lines[caption]);
  const columnUnit = (cell: HeaderCell, tokens: NumberToken[]): string | undefined =>
    bracketedUnit(cell.text) ?? (tokens.every(token => token.percent) ? '%' : tableUnit);
  return {
    read: (next, line, lines) => {
      const repeated = headerLayout(next.lines[line], xLabel, yLabel);
      return repeated && axisText(repeated) === axisText(layout) ? scatterRows(next, lines, repeated) : undefined;
    },
    compatible: rows =>
      unitsCompatible(chart.x.unit ?? bracketedUnit(xLabel), columnUnit(layout.columns[layout.x], rows.map(row => row.x)))
      && unitsCompatible(chart.y?.unit ?? bracketedUnit(yLabel), columnUnit(layout.columns[layout.y], rows.map(row => row.y))),
    distinct: false,
  };
}

// One narrowly identified supplementary layout abbreviates its headline score as S and its coverage as Cov.
const ASSESSMENT_HEADER = ['Repository', 'Stars', 'S', 'Bounds', 'Cov.', 'Low', 'Commit'];
const DECIMAL = '\\d+(?:\\.\\d+)?';
const ASSESSMENT_CELL = {
  repository: /^[\p{L}\p{N}][\p{L}\p{N}._/-]*$/u,
  stars: /^(?:\d{1,3}(?:,\d{3})+|\d+)$/,
  score: new RegExp(`^${DECIMAL}$`),
  bounds: new RegExp(`^(?:\\[${DECIMAL},${DECIMAL}\\]|${DECIMAL}–${DECIMAL})$`),
  coverage: new RegExp(`^${DECIMAL}%?$`),
  low: new RegExp(`^(?:yes|no|${DECIMAL})$`, 'i'),
  commit: /^[0-9a-f]{4,40}$/i,
};
const SCORE_SCALE = 100;
const SCALE_BOUND = '(\\d+|one hundred|a hundred|hundred|ten)';
const SCALE_PHRASE = new RegExp(`\\b(?:0|zero)\\s*(?:to|–|-)\\s*${SCALE_BOUND}\\b|\\bout\\s+of\\s+${SCALE_BOUND}\\b`, 'gi');
const SCALE_WORDS: Record<string, number> = { ten: 10, hundred: 100, 'a hundred': 100, 'one hundred': 100 };

type AssessmentRole = 'score' | 'coverage';

function contentWords(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
}

// The table note can define coverage as a percentage of something an axis description names.
function definesCoverage(note: string, label: string): boolean {
  const definition = note.match(/\bcoverage\s+is\s+the\s+(?:percentage|share|proportion)\b([^.]*)/i)?.[1];
  if (definition === undefined) return false;
  const described = contentWords(label);
  return [...contentWords(definition)].some(word => described.has(word));
}

function assessmentRole(label: string, note: string): AssessmentRole | undefined {
  const score = /\bscores?\b/i.test(label);
  const coverage = /\bcoverage\b/i.test(label) || definesCoverage(note, label);
  return score === coverage ? undefined : score ? 'score' : 'coverage';
}

function scaleBounds(text: string): number[] {
  return [...text.matchAll(SCALE_PHRASE)].map(match => {
    const bound = (match[1] ?? match[2]).toLowerCase();
    return SCALE_WORDS[bound] ?? Number(bound);
  });
}

// A score axis states its 0 to 100 scale; any note on scores agrees, and only "points" may remain as a unit.
function scoreUnitCompatible(unit: string | undefined, label: string, note: string): boolean {
  const stated = [...scaleBounds(unit ?? ''), ...scaleBounds(label)];
  const noted = note.split(/(?<=\.)\s+/).filter(sentence => /\bscores?\b/i.test(sentence)).flatMap(scaleBounds);
  const residue = (unit ?? bracketedUnit(label) ?? '').replace(SCALE_PHRASE, ' ').replace(/[()[\]]/g, ' ')
    .replace(/\b(?:points?|pts)\b/gi, ' ').trim();
  return stated.length > 0 && [...stated, ...noted].every(bound => bound === SCORE_SCALE) && residue === '';
}

function coverageUnitCompatible(unit: string | undefined, label: string, note: string, tokens: NumberToken[]): boolean {
  const percent = tokens.every(token => token.percent) || /\bcoverage\b[^.]*\bpercent(?:age)?\b/i.test(note);
  return normaliseUnit(unit ?? bracketedUnit(label)) === '%' && percent;
}

function wordCells(line: string): HeaderCell[] {
  return [...line.matchAll(/\S+/g)].map(match => ({
    text: match[0],
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
}

function assessmentHeader(line: string): { trailing: boolean } | undefined {
  const words = line.trim().split(/\s+/);
  return ASSESSMENT_HEADER.every((word, index) => words[index] === word)
    ? { trailing: words.length > ASSESSMENT_HEADER.length } : undefined;
}

// Rows split on any spacing; Low is optional, and columns after Commit must hold something when the header has them.
function assessmentCells(line: string, trailing: boolean): Record<AssessmentRole, HeaderCell> | undefined {
  const cells = wordCells(line);
  const [repository, stars, score, bounds, coverage] = cells;
  if (cells.length < 6 || !ASSESSMENT_CELL.repository.test(repository.text) || !ASSESSMENT_CELL.stars.test(stars.text)
    || !ASSESSMENT_CELL.score.test(score.text) || !ASSESSMENT_CELL.bounds.test(bounds.text)
    || !ASSESSMENT_CELL.coverage.test(coverage.text)) return undefined;
  const commit = [6, 5].find(index => (index === 5 || ASSESSMENT_CELL.low.test(cells[5].text))
    && ASSESSMENT_CELL.commit.test(cells[index]?.text ?? '')
    && (trailing ? cells.length > index + 1 : cells.length === index + 1));
  return commit === undefined ? undefined : { score, coverage };
}

function assessmentReader(chart: ChartInput, page: PageText, caption: number, header: number, xLabel: string, yLabel: string)
  : ScatterReader | undefined {
  const layout = assessmentHeader(page.lines[header]);
  if (!layout) return undefined;
  const note = page.lines.slice(caption, header).join(' ');
  const xRole = assessmentRole(xLabel, note);
  const yRole = assessmentRole(yLabel, note);
  if (!xRole || !yRole || xRole === yRole) return undefined;
  const compatible = (role: AssessmentRole, unit: string | undefined, label: string, tokens: NumberToken[]): boolean =>
    role === 'coverage' ? coverageUnitCompatible(unit, label, note, tokens)
      : scoreUnitCompatible(unit, label, note) && tokens.every(token => token.value >= 0 && token.value <= SCORE_SCALE);
  const read = (source: PageText, lines: number[]): ScatterRow[] => lines.flatMap(line => {
    const cells = assessmentCells(source.lines[line], layout.trailing);
    const x = cells && cellNumber(source, line, cells[xRole]);
    const y = cells && cellNumber(source, line, cells[yRole]);
    return x && y ? [{ x, y }] : [];
  });
  return {
    read: (next, line, lines) => assessmentHeader(next.lines[line])?.trailing === layout.trailing ? read(next, lines) : undefined,
    compatible: rows => compatible(xRole, chart.x.unit, xLabel, rows.map(row => row.x))
      && compatible(yRole, chart.y?.unit, yLabel, rows.map(row => row.y)),
    distinct: true,
  };
}

function scatterBlocks(chart: ChartInput, { page, caption, region }: TableSegment, xLabel: string, yLabel: string)
  : ScatterBlock[] {
  const lines = [...region].filter(line => line !== caption).sort((a, b) => a - b);
  const headers = lines.flatMap(line => {
    const reader = gapReader(chart, page, caption, line, xLabel, yLabel)
      ?? assessmentReader(chart, page, caption, line, xLabel, yLabel);
    return reader ? [{ line, reader }] : [];
  });
  return headers.flatMap(({ line, reader }, index) => {
    const next = headers[index + 1]?.line ?? Infinity;
    const rows = reader.read(page, line, lines.filter(row => row > line && row < next)) ?? [];
    return rows.length > 0 ? [{ header: line, rows, ...reader }] : [];
  });
}

function spacedWords(line: string): string {
  return line.trim().split(/\s+/).join(' ');
}

// A continuation opens with the cited table's header, repeated column for column, and extends its last block.
function joinContinuation(blocks: ScatterBlock[], start: TableSegment, next: TableSegment): ScatterBlock[] | undefined {
  const lines = [...next.region].filter(line => line > next.caption).sort((a, b) => a - b);
  const header = lines.find(line => next.page.lines[line].trim() !== '');
  const last = blocks.reduce<ScatterBlock | undefined>((found, block) => found && found.header > block.header ? found : block, undefined);
  if (header === undefined || !last || spacedWords(next.page.lines[header]) !== spacedWords(start.page.lines[last.header])) {
    return undefined;
  }
  const rows = last.read(next.page, header, lines.filter(line => line > header));
  return rows && blocks.map(block => block === last ? { ...block, rows: [...block.rows, ...rows] } : block);
}

// Each point needs a row of its own: one printed pair witnesses one occurrence.
function assignRows(points: { x: number; y: number }[], rows: ScatterRow[], pairs: (point: { x: number; y: number }, row: ScatterRow) => boolean)
  : Set<number> {
  const candidates = points.map(point => rows.flatMap((row, index) => pairs(point, row) ? [index] : []));
  const owner: (number | undefined)[] = rows.map(() => undefined);
  const claim = (point: number, seen: Set<number>): boolean => candidates[point].some(row => {
    if (seen.has(row)) return false;
    seen.add(row);
    const held = owner[row];
    if (held !== undefined && !claim(held, seen)) return false;
    owner[row] = point;
    return true;
  });
  return new Set(points.flatMap((_, index) => claim(index, new Set()) ? [index] : []));
}

// Each point must sit in its own data row of the cited table, x in the x-axis column and y in the y-axis column.
function scatterVerdict(
  chart: ChartInput,
  points: { x: number; y: number }[],
  start: TableSegment,
  continuation: TableSegment | undefined,
  matchY: (value: number, token: NumberToken) => boolean,
): SeriesMatch {
  const coordinates = points.flatMap(point => [point.x, point.y]);
  const fail = (reason: string, unmatched = coordinates): SeriesMatch => ({ pass: false, reason, unmatched });
  const xLabel = chart.x.label;
  const yLabel = chart.y?.label;
  if (!xLabel?.trim() || !yLabel?.trim()) return fail('Table scatter needs axis labels naming its table columns');

  let found = scatterBlocks(chart, start, xLabel, yLabel);
  if (found.length === 0) return fail('Table scatter axes do not name distinct columns in one table header');
  if (continuation) {
    const joined = joinContinuation(found, start, continuation);
    if (!joined) return fail('Continued table does not repeat the cited table header');
    found = joined;
  }

  const xPercent = [chart.x.unit, xLabel].some(text => text?.includes('%'));
  const matchX = (value: number, token: NumberToken): boolean =>
    valueMatchesToken(value, token, { percentAxis: xPercent });
  const blocks = found.filter(block => block.compatible(block.rows));
  if (blocks.length === 0) return fail('Table scatter units are incompatible with the cited table columns');

  const rows = blocks.flatMap(block => block.rows);
  const pairs = (point: { x: number; y: number }, row: ScatterRow): boolean => matchX(point.x, row.x) && matchY(point.y, row.y);
  const assigned = continuation || blocks.some(block => block.distinct) ? assignRows(points, rows, pairs)
    : new Set(points.flatMap((point, index) => rows.some(row => pairs(point, row)) ? [index] : []));
  const unmatched: number[] = [];
  for (const [index, point] of points.entries()) {
    if (assigned.has(index)) continue;
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      unmatched.push(point.x, point.y);
      continue;
    }
    const xFound = rows.some(row => matchX(point.x, row.x));
    const yFound = rows.some(row => matchY(point.y, row.y));
    if (!xFound) unmatched.push(point.x);
    if (!yFound) unmatched.push(point.y);
    if (xFound && yFound) unmatched.push(point.x, point.y);
  }
  return unmatched.length === 0 ? { pass: true, tier: 'A', unmatched: [] }
    : fail('Table scatter points do not pair x and y values in one row of the cited table', unmatched);
}

function continuedCaption(id: string): RegExp {
  return new RegExp(`^\\s*Table\\s+${escapeRegExp(id)}\\s*[:.]?\\s*\\(continued\\)`, 'i');
}

// A supplementary table runs onto the next page only under a "(continued)" caption with its full identifier.
function continuationSegment(
  chart: ChartInput,
  id: string,
  start: TableSegment,
  pageText: (page: number) => PageText | null,
): TableSegment | undefined {
  const boundary = /^\s*(?:Table|Figure|Fig\.)\s+\S+/i;
  if (!/^S\d+$/i.test(id) || Math.min(...start.region) !== start.caption
    || start.page.lines.some((line, index) => index > start.caption && boundary.test(line))) return undefined;
  const page = pageText(start.page.page + 1);
  if (!page || page.page !== start.page.page + 1) return undefined;
  const caption = page.lines.findIndex(line => boundary.test(line));
  if (caption < 0 || !continuedCaption(id).test(page.lines[caption])) return undefined;
  return { page, caption, region: new Set(scanRegion(page, caption, eligibleTokens(chart, page), 1).lines) };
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
        const start = { page, caption, region: scatterRegion(page, caption, tokens) };
        verdict = scatterVerdict(chart, scatter, start, undefined, matches);
        const continuation = !verdict.pass && page.page === cited && tableId !== undefined
          ? continuationSegment(chart, tableId, start, pageText) : undefined;
        if (continuation) verdict = scatterVerdict(chart, scatter, start, continuation, matches);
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
