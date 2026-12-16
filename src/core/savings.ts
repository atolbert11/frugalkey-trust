import pricesData from '../../data/prices.json';
import type { Price, ProviderId, Usage } from './types';

const PRICES = pricesData.models as Record<string, Price>;
const PER = 1_000_000;

export function priceFor(provider: ProviderId, model: string, table: Record<string, Price> = PRICES): Price | null {
  return table[`${provider}:${model}`] ?? null;
}

export function totalTokens(u: Usage): number {
  return u.uncachedInput + u.cacheWrite + u.cacheRead + u.output;
}

/** What the call actually cost, from the provider's own usage numbers. Null when any needed price is missing. */
export function actualCost(u: Usage, p: Price | null): number | null {
  if (u.billed != null) return u.billed;
  if (!p || p.input == null || p.output == null) return null;
  const cw = u.cacheWrite ? p.cacheWrite ?? p.input : 0;
  const cr = u.cacheRead ? p.cacheRead : 0;
  if (u.cacheRead && cr == null) return null;
  return (u.uncachedInput * p.input + u.cacheWrite * cw + u.cacheRead * (cr ?? 0) + u.output * p.output) / PER;
}

/**
 * The conservative "without Frugalkey" estimate:
 * every input token (cached or not) re-priced at the uncached rate, plus the
 * tokens trimming and splitting kept out of the request. Output is priced the
 * same in both, so no output savings are ever claimed.
 */
export function baselineCost(u: Usage, p: Price | null, avoidedInputTokens: number): number | null {
  if (!p || p.input == null || p.output == null) return null;
  // Keep the actual provider charge as the base. Do not claim a free
  // credit, a route discount or a different billing tier as a cache saving.
  if (u.billed != null) {
    if (!u.billed) return 0;
    const read = u.cacheRead * (p.input - (p.cacheRead ?? p.input));
    const write = u.cacheWrite * ((p.cacheWrite ?? p.input) - p.input);
    return u.billed + (read - write + Math.max(0, avoidedInputTokens) * p.input) / PER;
  }
  const input = u.uncachedInput + u.cacheWrite + u.cacheRead + Math.max(0, avoidedInputTokens);
  return (input * p.input + u.output * p.output) / PER;
}

export interface Ledger {
  actual: number;
  baseline: number;
  tokens: number;
  unpriced: number;
}

export const emptyLedger = (): Ledger => ({ actual: 0, baseline: 0, tokens: 0, unpriced: 0 });

/** Add one call to a running total. Calls without a verified price are counted but never priced. */
export function record(l: Ledger, u: Usage, p: Price | null, avoided: number): Ledger {
  const a = actualCost(u, p);
  const b = baselineCost(u, p, avoided);
  const tokens = l.tokens + totalTokens(u);
  if (a == null || b == null) return { ...l, tokens, unpriced: l.unpriced + 1 };
  return { actual: l.actual + a, baseline: l.baseline + b, tokens, unpriced: l.unpriced };
}

export function saved(l: Ledger): { dollars: number; percent: number } {
  const dollars = Math.max(0, l.baseline - l.actual);
  return { dollars, percent: l.baseline > 0 ? Math.round((dollars / l.baseline) * 100) : 0 };
}
