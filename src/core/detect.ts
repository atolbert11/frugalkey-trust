import providersData from '../../data/providers.json';
import type { Provider, ProviderId } from './types';

export const PROVIDERS = providersData.providers as Provider[];

export type Detection =
  | { kind: 'empty' }
  | { kind: 'match'; provider: ProviderId; ambiguous: false }
  /** Prefix shared by several services: check ONLY the named provider, then ask the user. */
  | { kind: 'match'; provider: ProviderId; ambiguous: true }
  /** An admin key, or a credential that is not an API key: never stored or sent anywhere. */
  | { kind: 'refused'; provider: ProviderId; reason: 'admin' | 'not-api-key' }
  | { kind: 'unknown' };

/**
 * Work out which provider a pasted key belongs to from its prefix alone.
 * Most specific prefixes win (sk-ant- and sk-or- before sk-), so a key is
 * never sent to a provider it does not belong to.
 */
export function detectProvider(raw: string, providers: Provider[] = PROVIDERS): Detection {
  const key = raw.trim();
  if (!key) return { kind: 'empty' };

  for (const p of providers)
    if ((p.adminPrefixes ?? []).some(a => key.startsWith(a))) return { kind: 'refused', provider: p.id, reason: 'admin' };

  const exact = providers
    .flatMap(p => p.prefixes.map(prefix => ({ p, prefix })))
    .sort((a, b) => b.prefix.length - a.prefix.length)
    .find(({ prefix }) => key.startsWith(prefix));
  if (exact) return { kind: 'match', provider: exact.p.id, ambiguous: false };

  // Same provider family but not an API key (for example a subscription sign-in token). Frugalkey only uses API keys.
  const family = providers.find(p => p.familyPrefix && key.startsWith(p.familyPrefix));
  if (family) return { kind: 'refused', provider: family.id, reason: 'not-api-key' };

  const loose = providers
    .flatMap(p => (p.ambiguousPrefixes ?? []).map(prefix => ({ p, prefix })))
    .sort((a, b) => b.prefix.length - a.prefix.length)
    .find(({ prefix }) => key.startsWith(prefix));
  if (loose) return { kind: 'match', provider: loose.p.id, ambiguous: true };

  return { kind: 'unknown' };
}

export function providerById(id: ProviderId, providers: Provider[] = PROVIDERS): Provider {
  const p = providers.find(x => x.id === id);
  if (!p) throw new Error(`Unknown provider: ${id}`);
  return p;
}

/** Last four characters only, for display. Never log or show a full key. */
export function maskKey(key: string): string {
  const k = key.trim();
  return k.length <= 12 ? '••••' : `${k.slice(0, 7)}…${k.slice(-4)}`;
}
