import type { ModelStatus, TokenUsage } from './llm-contract';

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/** An absent key is a reported zero; a present key that is not a count is unknown. */
function countOrZero(record: Json, key: string): number | null {
  return record[key] === undefined ? 0 : count(record[key]);
}

export function unavailableUsage(): TokenUsage {
  return { in: null, out: null, cacheRead: null, cacheWrite5m: null, cacheWrite1h: null, source: 'unavailable' };
}

interface WriteSplit {
  total: number | null;
  shorter: number | null;
  longer: number | null;
  unallocated?: number;
}

/**
 * A zero total needs no split. A positive total is split only when both TTL
 * counts are reported and add up to it; otherwise it stays unallocated and
 * both TTLs are unknown.
 */
function splitWrites(totalValue: unknown, details: unknown, shorterKey: string, longerKey: string): WriteSplit {
  const breakdown = isRecord(details) ? details : null;
  const shorter = breakdown ? count(breakdown[shorterKey]) : null;
  const longer = breakdown ? count(breakdown[longerKey]) : null;
  const splitTotal = shorter !== null && longer !== null ? shorter + longer : null;
  const total = totalValue === undefined ? breakdown ? splitTotal : 0 : count(totalValue);
  if (total === null) return { total: null, shorter: null, longer: null };
  if (total === 0) return { total: 0, shorter: 0, longer: 0 };
  if (splitTotal === total) return { total, shorter, longer };
  return { total, shorter: null, longer: null, unallocated: total };
}

function withSource(usage: Omit<TokenUsage, 'source'>): TokenUsage {
  const counts = Object.values(usage) as Array<number | null>;
  const known = counts.filter(value => value !== null).length;
  const complete = known === counts.length && usage.cacheWriteUnallocated === undefined;
  return { ...usage, source: complete ? 'reported' : known > 0 ? 'partial' : 'unavailable' };
}

/**
 * Responses usage reports input inclusive of cache reads and writes; plain
 * input is what remains after subtracting each once.
 */
export function responsesUsage(raw: unknown): TokenUsage {
  if (!isRecord(raw)) return unavailableUsage();
  const details = isRecord(raw.input_tokens_details) ? raw.input_tokens_details : {};
  const input = count(raw.input_tokens);
  const cacheRead = countOrZero(details, 'cached_tokens');
  const writes = splitWrites(details.cache_write_tokens, details.cache_write_tokens_details, 'ttl_30m_tokens', 'ttl_12h_tokens');
  const cached = cacheRead === null || writes.total === null ? null : cacheRead + writes.total;
  const plain = input === null || cached === null || cached > input ? null : input - cached;
  return withSource({
    in: plain, out: count(raw.output_tokens), cacheRead, cacheWrite5m: 0, cacheWrite1h: 0,
    cacheWrite30m: writes.shorter, cacheWrite12h: writes.longer,
    ...(writes.unallocated !== undefined ? { cacheWriteUnallocated: writes.unallocated } : {}),
  });
}

/** Anthropic usage reports plain input already excluding cache reads and writes. */
export function anthropicUsage(raw: unknown): TokenUsage {
  if (!isRecord(raw)) return unavailableUsage();
  const writes = splitWrites(raw.cache_creation_input_tokens, raw.cache_creation, 'ephemeral_5m_input_tokens', 'ephemeral_1h_input_tokens');
  return withSource({
    in: count(raw.input_tokens), out: count(raw.output_tokens), cacheRead: countOrZero(raw, 'cache_read_input_tokens'),
    cacheWrite5m: writes.shorter, cacheWrite1h: writes.longer,
    ...(writes.unallocated !== undefined ? { cacheWriteUnallocated: writes.unallocated } : {}),
  });
}

/** A nonblank returned model id, untouched; anything else is null. */
export function returnedModelId(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function compareReturnedModel(returned: string | null, selected: string | undefined): ModelStatus {
  if (returned === null || selected === undefined || selected.trim().length === 0) return 'unknown';
  return returned === selected ? 'matched' : 'mismatch';
}
