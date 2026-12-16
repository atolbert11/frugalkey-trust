import { describe, expect, it } from 'vitest';
import { cacheDiscount, reviewDue, reviewLink } from '../src/core/reviews';
import type { Usage, Price } from '../src/core/types';

const p: Price = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, verified: true };
const u: Usage = { cacheRead: 10000, cacheWrite: 2000, uncachedInput: 6000, output: 100 };
const start = 1000, eligible = start + 72 * 3600_000;
const milestone = { cacheNet: 0.01, offered: false };

describe('Optional store invitation', () => {
  it('selects a fixed destination by installation ID', () => {
    expect(reviewLink('liedjfldgldecblejjbeidieolfljkhb')).toBe('https://chromewebstore.google.com/detail/liedjfldgldecblejjbeidieolfljkhb/reviews');
    expect(reviewLink('blhlipekfddbigjlijkdbmdejgcaennk')).toBe('https://microsoftedge.microsoft.com/addons/detail/blhlipekfddbigjlijkdbmdejgcaennk');
    expect(reviewLink('extension@frugalkey.com')).toBe('https://addons.mozilla.org/firefox/addon/frugalkey/reviews/');
    expect(reviewLink('local-unpacked')).toBeNull();
    expect(reviewLink('constructor')).toBeNull();
  });
  it('subtracts extra write charges and keeps negative balances', () => {
    expect(cacheDiscount(u, p)).toBeCloseTo(.036);
    expect(cacheDiscount({ ...u, cacheRead: 0 }, p)).toBeCloseTo(-.002);
  });
  it('excludes unknown, incomplete and unverified rates', () => {
    for (const price of [null, { ...p, cacheRead: null }, { ...p, cacheWrite: null }, { ...p, verified: false }])
      expect(cacheDiscount(u, price)).toBe(0);
  });
  it('requires both a cent of observed savings and three full days', () => {
    expect(reviewDue(milestone, start, eligible - 1)).toBe(false);
    expect(reviewDue(milestone, null, eligible)).toBe(false);
    expect(reviewDue({ ...milestone, cacheNet: 0.0099 }, start, eligible)).toBe(false);
    expect(reviewDue(milestone, start, eligible)).toBe(true);
  });
  it('never repeats an offered prompt', () => {
    expect(reviewDue({ ...milestone, offered: true }, start, eligible)).toBe(false);
  });
});
