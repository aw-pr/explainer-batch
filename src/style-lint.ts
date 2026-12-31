export type StyleCheck = 'dash' | 'spelling' | 'banned-phrase' | 'number-not-in-body';

export interface StyleIssue {
  check: StyleCheck;
  path: string;
  message: string;
}

type Obj = Record<string, unknown>;

interface ProseField {
  path: string;
  text: string;
}

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function collectProseFields(j: Obj): ProseField[] {
  const fields: ProseField[] = [];
  const add = (path: string, value: unknown): void => {
    if (typeof value === 'string' && value) fields.push({ path, text: value });
  };
  const addAll = (path: string, values: unknown): void => {
    asArray(values).forEach((v, n) => add(`${path}[${n}]`, v));
  };

  const hero = isObj(j['hero']) ? j['hero'] : {};
  add('hero.title', hero['title']);
  add('hero.headline', hero['headline']);
  add('hero.subtitle', hero['subtitle']);

  const top = isObj(j['top_block']) ? j['top_block'] : {};
  asArray(top['pills']).forEach((pill, i) => {
    if (!isObj(pill)) return;
    add(`top_block.pills[${i}].lead`, pill['lead']);
    add(`top_block.pills[${i}].text`, pill['text']);
  });
  add('top_block.label', top['label']);
  add('top_block.body', top['body']);

  asArray(j['sections']).forEach((section, i) => {
    if (!isObj(section)) return;
    const at = `sections[${i}]`;
    add(`${at}.label`, section['label']);
    addAll(`${at}.paragraphs`, section['paragraphs']);
    if (isObj(section['list'])) {
      const list = section['list'];
      add(`${at}.list.intro`, list['intro']);
      asArray(list['items']).forEach((item, n) => {
        if (!isObj(item)) return;
        add(`${at}.list.items[${n}].label`, item['label']);
        add(`${at}.list.items[${n}].body`, item['body']);
      });
    }
    if (isObj(section['table'])) {
      add(`${at}.table.caption`, section['table']['caption']);
      addAll(`${at}.table.columns`, section['table']['columns']);
      asArray(section['table']['rows']).forEach((row, n) => addAll(`${at}.table.rows[${n}]`, row));
    }
  });

  const charts = asArray(j['charts']);
  if (charts.length > 0) {
    charts.forEach((chart, i) => {
      if (!isObj(chart)) return;
      add(`charts[${i}].title`, chart['title']);
      add(`charts[${i}].caption`, chart['caption']);
    });
  }

  const end = isObj(j['end_takeaway']) ? j['end_takeaway'] : {};
  add('end_takeaway.label', end['label']);
  add('end_takeaway.body', end['body']);

  return fields;
}

const stripTags = (s: string): string => s.replace(/<[^>]*>/g, ' ');

/** Text with tags, code, backticked spans and quoted spans blanked out, for word-level checks. */
function maskedWords(s: string): string {
  return stripTags(s.replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, ' '))
    .replace(/`[^`]*`/g, ' ')
    .replace(/"[^"]*"/g, ' ')
    .replace(/“[^”]*”/g, ' ');
}

function dashProblem(s: string): string | null {
  const text = stripTags(s);
  if (/—|―|&mdash;|&#8212;|&#x2014;/i.test(text)) return 'an em dash';
  if (/ -{1,2} /.test(text)) return 'a spaced hyphen';
  if (/(?<!\d)–|–(?!\d)/.test(text)) return 'an en dash outside a numeric range';
  return null;
}

const BRITISH_MAP: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^behavior(s|al|ally)?$/, (m) => `behaviour${m[1] ?? ''}`],
  [/^color(s|ed|ing|ful|less)?$/, (m) => `colour${m[1] ?? ''}`],
  [/^labor(s|ed|ing|er|ers)?$/, (m) => `labour${m[1] ?? ''}`],
  [/^favor(s|ed|ing|ite|ites|able|ably)?$/, (m) => `favour${m[1] ?? ''}`],
  [/^center(s)?$/, (m) => `centre${m[1] ?? ''}`],
  [/^centered$/, () => 'centred'],
  [/^centering$/, () => 'centring'],
  [/^modeling$/, () => 'modelling'],
  [/^modeled$/, () => 'modelled'],
  [/^labeled$/, () => 'labelled'],
  [/^labeling$/, () => 'labelling'],
  [/^defense(s)?$/, (m) => `defence${m[1] ?? ''}`],
  [/^catalog(s)?$/, (m) => `catalogue${m[1] ?? ''}`],
  [/^fulfill(s|ment)?$/, (m) => `fulfil${m[1] ?? ''}`],
  [/^(analy|paraly|cataly)z(e|es|ed|er|ers|ing)$/, (m) => `${m[1]}s${m[2]}`],
];

const IZE_EXCLUDED = /(?:size|sized|sizes|sizing)$|^seiz|^(?:prize|maize|baize)/;
const IZE_PATTERN = /^([a-z]{2,})iz(e|ed|es|ing|ation|ations)$/;

function britishFor(word: string): string | null {
  for (const [pattern, fix] of BRITISH_MAP) {
    const m = word.match(pattern);
    if (m) return fix(m);
  }
  if (IZE_EXCLUDED.test(word)) return null;
  const m = word.match(IZE_PATTERN);
  return m ? `${m[1]}is${m[2]}` : null;
}

function spellingProblems(s: string): string[] {
  const found: string[] = [];
  for (const m of maskedWords(s).matchAll(/(?<![A-Za-z])[a-z]+(?![A-Za-z])/g)) {
    const fix = britishFor(m[0]);
    if (fix) found.push(`${m[0]} (use ${fix})`);
  }
  return found;
}

const BANNED: RegExp[] = [
  /\bleverag(?:e|es|ed|ing)\b/gi,
  /\bseamless(?:ly)?\b/gi,
  /\bpain points?\b/gi,
  /\bsynerg(?:y|ies)\b/gi,
  /\bcircle back\b/gi,
  /\bdelv(?:e|es|ed|ing)\b/gi,
  /\bit(?:'|’)s worth noting\b/gi,
  /\bin conclusion\b/gi,
  /\bin summary\b/gi,
  /\bfascinating\b/gi,
  /\bcertainly\b/gi,
  /\bunlock(?:s|ed|ing)?\b/gi,
  /\bgame[- ]changers?\b/gi,
  /\bcutting-edge\b/gi,
  /\bnavigate the complexities\b/gi,
  /\btestament to\b/gi,
  /\btapestry\b/gi,
  /\bnot even close\b/gi,
  /\brobust(?:ly)?\b(?!\s+to\b)/gi,
];

const BANDWIDTH_AFTER_TECHNICAL = /(?:memory|hbm\d*|dram|network|bus|interconnect|link|pcie(?:[\s-]*\d+(?:\.\d+)?)?|nvlink|i\/o)[\s-]*$/i;
const BANDWIDTH_BEFORE_RATE = /^\s*(?:\(?[\d.,]+\s*)?[kmgtp]i?b\/s/i;

function bannedPhrases(s: string): string[] {
  const text = maskedWords(s);
  const found: string[] = [];
  for (const pattern of BANNED) {
    for (const m of text.matchAll(pattern)) found.push(m[0].toLowerCase());
  }
  for (const m of text.matchAll(/\bbandwidth\b/gi)) {
    const before = text.slice(0, m.index);
    const after = text.slice((m.index ?? 0) + m[0].length);
    if (BANDWIDTH_AFTER_TECHNICAL.test(before) || BANDWIDTH_BEFORE_RATE.test(after)) continue;
    found.push('bandwidth');
  }
  return [...new Set(found)];
}

interface Quantity {
  written: string;
  value: string;
  sign: '+' | '-' | null;
  unit: string;
  comparator: string | null;
  /** The quantity after "vs" when the comparator is itself a quantity. */
  comparedTo: ComparedQuantity | null;
  /** The count noun directly after a bare number, as in "7 companies". */
  countNoun: string | null;
  /** Evidence read from an English number word, which supports only an unsigned digit claim with the same count noun. */
  fromWord: boolean;
  /** An unsigned percentage written as "N% more", which can support the same explicitly positive percentage. */
  statedMore: boolean;
}

type ComparedQuantity = Pick<Quantity, 'value' | 'sign' | 'unit'>;

const UNIT_SPELLINGS: Record<string, string[]> = {
  '%': ['%', 'percent', 'per cent', 'pct'],
  pp: ['pp', 'percentage points', 'percentage point', 'pts'],
  x: ['x', '×', 'times', 'fold'],
  ns: ['ns', 'nanoseconds', 'nanosecond'],
  'µs': ['µs', 'μs', 'us', 'microseconds', 'microsecond'],
  ms: ['ms', 'msec', 'milliseconds', 'millisecond'],
  s: ['s', 'sec', 'secs', 'seconds', 'second'],
  min: ['min', 'mins', 'minutes', 'minute'],
  h: ['h', 'hr', 'hrs', 'hours', 'hour'],
  day: ['days', 'day'],
  week: ['weeks', 'week'],
  month: ['months', 'month'],
  year: ['years', 'year'],
  k: ['k', 'thousand'],
  m: ['m', 'mn', 'million'],
  b: ['b', 'bn', 'billion'],
  t: ['t', 'tn', 'trillion'],
  ...Object.fromEntries(['k', 'm', 'g', 't', 'p'].flatMap((p) => [
    [`${p}b`, [`${p}b`, `${p}ib`]],
    [`${p}b/s`, [`${p}b/s`, `${p}ib/s`, `${p}bps`]],
    [`${p}flops`, [`${p}flops`]],
  ])),
  flops: ['flops'],
  hz: ['hz'],
  khz: ['khz'],
  mhz: ['mhz'],
  ghz: ['ghz'],
  w: ['w', 'watts'],
  kw: ['kw'],
  mw: ['mw'],
  kwh: ['kwh'],
};

const UNIT_OF = new Map(Object.entries(UNIT_SPELLINGS).flatMap(([unit, spellings]) => spellings.map((s) => [s, unit])));
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const UNIT_PATTERN = [...UNIT_OF.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
const QUANTITY = new RegExp(
  `(?:(?<![\\p{L}\\p{N}_.,)])([+\\-\\u2212]))?([$£€])?(\\d+(?:,\\d{3})*(?:\\.\\d+)?)`
  + `(?:(?:\\s+|-)?(${UNIT_PATTERN})(?![\\p{L}\\p{N}]))?`,
  'giu',
);
const COMPARATOR = /\s+vs\.?\s+([\p{L}\p{N}][\p{L}\p{N}_-]*(?:\.[\p{L}\p{N}]+)*)/uy;
const VS_BETWEEN = /\s+vs\.?\s+/uy;
const COUNT_NOUN_AFTER = /\s+(companies|firms|teams)(?![\p{L}\p{N}_])/iuy;
const PAIR_NUMBER = '(?:(?<![\\p{L}\\p{N}_.,)$£€])[+\\-\\u2212]|(?<![\\p{L}\\p{N}_.,)$£€+\\-\\u2212\\u2013]))\\d+(?:\\.\\d+)?';
const PERCENT_RANGE = new RegExp(`(${PAIR_NUMBER})–[+\\-\\u2212]?\\d+(?:\\.\\d+)?%(?![\\p{L}\\p{N}_])`, 'gu');
const PERCENT_VS_PAIR = new RegExp(
  `(${PAIR_NUMBER})(%?)(\\s+vs\\.?\\s+)([+\\-\\u2212]?\\d+(?:\\.\\d+)?)(%?)(?![\\p{L}\\p{N}_%]|[.,]\\d)`,
  'gu',
);
const CLAUSE_END_AFTER = /^\s*(?:$|[)\]}”’»]+(?=\s|$)|[)\]}”’»]*[.,;:!?][)\]}"'”’»]*(?=\s|$))/u;
const MORE_AFTER = /\s+more(?![\p{L}\p{N}_])/iuy;
const NOT_POSITIVE_BEFORE = /(?:(?<![\p{L}\p{N}_])not\s+|[-\u2212\u2013]\s*)$/iu;
const FORTUNE_100_NAME_BEFORE = /(?<![\p{L}\p{N}_])Fortune\s+$/u;
const WORD_CHAR = /[\p{L}\p{N}_]/u;

/**
 * Start offsets of bare numbers that share the literal % of an adjacent pair: the lower endpoint of "A–B%", and the
 * bare side of "A vs B%" or "A% vs B" (the latter only when B ends the string or clause, closing brackets, quotes and
 * blanked tags or entities included; a bare straight quote is left alone because it can mark feet or inches).
 */
function sharedPercentStarts(text: string): Set<number> {
  const starts = new Set<number>();
  for (const m of text.matchAll(PERCENT_RANGE)) starts.add(m.index ?? 0);
  for (const m of text.matchAll(PERCENT_VS_PAIR)) {
    const [, , leftPercent, , right, rightPercent] = m;
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (!leftPercent && rightPercent) starts.add(start);
    else if (leftPercent && !rightPercent && CLAUSE_END_AFTER.test(text.slice(end))) starts.add(end - right.length);
  }
  return starts;
}

function quantitiesIn(s: string): Quantity[] {
  const text = stripTags(s).replace(/&#?\w+;/g, ' ');
  const sharedPercent = sharedPercentStarts(text);
  const matches = [...text.matchAll(QUANTITY)].filter((m) => {
    const start = m.index ?? 0;
    return !(m[0] === '100' && FORTUNE_100_NAME_BEFORE.test(text.slice(0, start)) && !WORD_CHAR.test(text.charAt(start + m[0].length)));
  });
  const quantities = matches.map((m): Quantity => {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const suffix = m[4] ? UNIT_OF.get(m[4].toLowerCase()) ?? m[4].toLowerCase() : '';
    const sign = m[1] === '+' ? '+' : m[1] ? '-' : null;
    const unit = !m[2] && !suffix && sharedPercent.has(start) ? '%' : `${m[2] ?? ''}${suffix}`;
    COMPARATOR.lastIndex = end;
    const comparator = COMPARATOR.exec(text);
    COUNT_NOUN_AFTER.lastIndex = end;
    const countNoun = unit === '' ? COUNT_NOUN_AFTER.exec(text)?.[1].toLowerCase() ?? null : null;
    MORE_AFTER.lastIndex = end;
    return {
      written: comparator ? `${m[0]}${comparator[0].replace(/\s+/g, ' ')}` : m[0],
      value: m[3].replace(/,/g, ''),
      sign,
      unit,
      comparator: comparator ? comparator[1].toLowerCase() : null,
      comparedTo: null,
      countNoun,
      fromWord: false,
      statedMore: sign === null && unit === '%' && MORE_AFTER.test(text) && !NOT_POSITIVE_BEFORE.test(text.slice(0, start)),
    };
  });
  matches.forEach((m, i) => {
    const next = matches[i + 1];
    if (!next) return;
    VS_BETWEEN.lastIndex = (m.index ?? 0) + m[0].length;
    const between = VS_BETWEEN.exec(text);
    if (!between || VS_BETWEEN.lastIndex !== next.index) return;
    if (/[\p{L}\p{N}_-]/u.test(text.charAt((next.index ?? 0) + next[0].length))) return;
    const { value, sign, unit } = quantities[i + 1];
    quantities[i].comparedTo = { value, sign, unit };
    quantities[i].written = `${m[0]}${between[0].replace(/\s+/g, ' ')}${next[0]}`;
  });
  return quantities;
}

const WRITTEN_COUNT = /(?<![\p{L}\p{N}_.,+\-\u2212\u2013])(two|three|four|five|six|seven|eight|nine)\s+(companies|firms|teams)(?![\p{L}\p{N}_])/giu;
const WRITTEN_COUNT_VALUE: Record<string, string> = {
  two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
};
const NUMBER_WORDS = 'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen'
  + '|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion';
const NOT_STANDALONE_COUNT_BEFORE = new RegExp(
  `(?:[+\\-\\u2212]\\s*|(?<![\\p{L}\\p{N}_])(?:${NUMBER_WORDS}|point|minus|negative|plus|positive|(?:hundred|thousand|million|billion|trillion)\\s+and)\\s+)$`,
  'iu',
);

const SIGN_ENTITY = /^&(?:minus|plus|#8722|#x2212|#43|#x2b|#45|#x2d);$/i;

/** Standalone unsigned "two" to "nine" directly followed by a count noun, read as a digit count tied to that noun. */
function writtenCountsIn(s: string): Quantity[] {
  const text = stripTags(s).replace(/&#?\w+;/g, (entity) => (SIGN_ENTITY.test(entity) ? '-' : ' '));
  const counts: Quantity[] = [];
  for (const m of text.matchAll(WRITTEN_COUNT)) {
    if (NOT_STANDALONE_COUNT_BEFORE.test(text.slice(0, m.index))) continue;
    counts.push({
      written: m[0],
      value: WRITTEN_COUNT_VALUE[m[1].toLowerCase()],
      sign: null,
      unit: '',
      comparator: null,
      comparedTo: null,
      countNoun: m[2].toLowerCase(),
      fromWord: true,
      statedMore: false,
    });
  }
  return counts;
}

/**
 * A claim is supported by an occurrence with the same value and unit, and the same sign and comparator when the
 * claim states them. An unsigned "N% more" occurrence also supports "+N%".
 */
const sameEndpoint = (evidence: ComparedQuantity, claim: ComparedQuantity): boolean => evidence.value === claim.value
  && evidence.unit === claim.unit
  && (claim.sign === null || evidence.sign === claim.sign);

const isPercentageComparison = (claim: Quantity): boolean => claim.comparedTo !== null
  && (claim.unit === '%' || claim.comparedTo.unit === '%');

const supports = (evidence: Quantity, claim: Quantity): boolean => evidence.value === claim.value
  && evidence.unit === claim.unit
  && (claim.sign === null || evidence.sign === claim.sign || (claim.sign === '+' && evidence.statedMore))
  && (isPercentageComparison(claim)
    ? evidence.comparedTo !== null && sameEndpoint(evidence.comparedTo, claim.comparedTo!)
    : claim.comparator === null || evidence.comparator === claim.comparator)
  && (!evidence.fromWord || (claim.sign === null && claim.countNoun === evidence.countNoun));

function bodyQuantities(j: Obj): Quantity[] {
  const quantities: Quantity[] = [];
  const take = (value: unknown): void => {
    if (typeof value === 'string') quantities.push(...quantitiesIn(value), ...writtenCountsIn(value));
  };
  asArray(j['sections']).forEach((section) => {
    if (!isObj(section)) return;
    take(section['label']);
    asArray(section['paragraphs']).forEach(take);
    if (isObj(section['list'])) {
      take(section['list']['intro']);
      asArray(section['list']['items']).forEach((item) => {
        if (!isObj(item)) return;
        take(item['label']);
        take(item['body']);
      });
    }
    if (isObj(section['table'])) {
      const table = section['table'];
      take(table['caption']);
      asArray(table['columns']).forEach(take);
      asArray(table['rows']).forEach((row) => asArray(row).forEach(take));
    }
  });
  return quantities;
}

function numberIssues(j: Obj): StyleIssue[] {
  const claims: Array<[string, unknown]> = [];
  const hero = isObj(j['hero']) ? j['hero'] : {};
  claims.push(['hero.headline', hero['headline']]);
  const top = isObj(j['top_block']) ? j['top_block'] : {};
  asArray(top['pills']).forEach((pill, i) => {
    if (!isObj(pill)) return;
    claims.push([`top_block.pills[${i}].lead`, pill['lead']]);
    claims.push([`top_block.pills[${i}].text`, pill['text']]);
  });

  const body = bodyQuantities(j);
  const issues: StyleIssue[] = [];
  for (const [path, value] of claims) {
    if (typeof value !== 'string') continue;
    const unsupported = quantitiesIn(value).filter((claim) => !body.some((evidence) => supports(evidence, claim)));
    if (unsupported.length === 0) continue;
    const written = [...new Set(unsupported.map((q) => q.written))];
    issues.push({
      check: 'number-not-in-body',
      path,
      message: `Unsupported quantity: ${written.join('; ')}. No section text or table states it with the same sign, unit and comparator. `
        + 'Remove the unsupported claim from this field, or reword the field without that quantity. '
        + 'Keep the body unchanged, and do not put a different figure from the body in its place.',
    });
  }
  return issues;
}

export function lintStyle(json: unknown): StyleIssue[] {
  if (!isObj(json)) return [];
  const issues: StyleIssue[] = [];

  for (const { path, text } of collectProseFields(json)) {
    const dash = dashProblem(text);
    if (dash) {
      issues.push({
        check: 'dash',
        path,
        message: `Contains ${dash}. Use a comma, parentheses or a rewrite instead.`,
      });
    }
    const spelling = spellingProblems(text);
    if (spelling.length > 0) {
      issues.push({
        check: 'spelling',
        path,
        message: `American spelling: ${spelling.join(', ')}. Use British English.`,
      });
    }

    const banned = bannedPhrases(text);
    if (banned.length > 0) {
      issues.push({
        check: 'banned-phrase',
        path,
        message: `Banned wording: ${banned.join(', ')}. Rewrite in plain words.`,
      });
    }
  }

  issues.push(...numberIssues(json));
  return issues;
}
