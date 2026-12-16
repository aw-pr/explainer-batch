import { summariseLedger, uniqueLedgerEntries, type LedgerEntry } from './cost-ledger';
import { formatUsd } from './pricing';
import type { ProviderName } from './providers';
import type { BatchState } from './state';

function scopeLine(scope: string, entries: readonly LedgerEntry[]): string | null {
  const unique = uniqueLedgerEntries(entries);
  if (unique.length === 0) return null;
  const summary = summariseLedger(unique);
  const knownIn = unique.reduce((sum, e) => sum + (e.usage.in ?? 0), 0);
  const knownOut = unique.reduce((sum, e) => sum + (e.usage.out ?? 0), 0);
  const usd = (amount: number | null) => amount === null ? 'unknown' : formatUsd(amount);
  return `${scope} calls=${unique.length} known_in=${knownIn} known_out=${knownOut} `
    + `charge=${usd(summary.estimated_charge_usd)} equivalent=${usd(summary.api_equivalent_usd)} `
    + `saving=${usd(summary.saving_usd)} known=${formatUsd(summary.known_charge_usd)}`;
}

/**
 * Stored lead-figure vision and extraction-lane receipts, summed across the
 * matching batches; one line per scope that holds any. Rows without these
 * receipts contribute nothing, and stored money is summed, never repriced.
 */
export function auxiliaryCostLines(batches: readonly BatchState[], providerFilter?: ProviderName): string[] {
  const vision: LedgerEntry[] = [];
  const lanes: LedgerEntry[] = [];
  for (const batch of batches) {
    if (providerFilter && (batch.provider ?? 'claude') !== providerFilter) continue;
    for (const req of Object.values(batch.requests)) {
      if (req.type === 'explainer') vision.push(...(req.vision_ledger ?? []));
      else if (req.type === 'lane') lanes.push(...(req.ledger ?? []));
    }
  }
  return [scopeLine('Vision', vision), scopeLine('Lanes', lanes)].filter((line): line is string => line !== null);
}
