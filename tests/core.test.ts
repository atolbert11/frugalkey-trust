import { describe, expect, it } from 'vitest';
import { detectProvider, maskKey } from '../src/core/detect';
import { actualCost, baselineCost, emptyLedger, record, saved } from '../src/core/savings';
import { shouldSplit, startFromBrief, trimForSend } from '../src/core/threads';
import { addSpend, checkCap, rollover } from '../src/core/spendcap';
import { systemPrompt } from '../src/core/rules';
import type { Price, Usage } from '../src/core/types';

describe('detectProvider', () => {
  const cases: [string, string, boolean][] = [
    ['sk-ant-api03-abc', 'anthropic', false],
    ['sk-or-v1-abc', 'openrouter', false],
    ['xai-abc', 'xai', false],
    ['AIzaSyAbc', 'google', false],
    ['AQ.Ab8RN6abc', 'google', false],
    ['sk-proj-abc', 'openai', false],
    ['sk-svcacct-abc', 'openai', false],
    ['sk-abc123', 'openai', true],
  ];
  it.each(cases)('%s -> %s (ambiguous %s)', (key, provider, ambiguous) => {
    expect(detectProvider(`  ${key}  `)).toEqual({ kind: 'match', provider, ambiguous });
  });
  it('most specific prefix wins: sk-ant- is never OpenAI', () => {
    expect(detectProvider('sk-ant-xyz')).toMatchObject({ provider: 'anthropic' });
  });
  it('refuses admin keys and non-API credentials', () => {
    expect(detectProvider('sk-ant-admin01-abc')).toEqual({ kind: 'refused', provider: 'anthropic', reason: 'admin' });
    expect(detectProvider('sk-admin-abc')).toEqual({ kind: 'refused', provider: 'openai', reason: 'admin' });
    expect(detectProvider('sk-ant-oat01-abc')).toEqual({ kind: 'refused', provider: 'anthropic', reason: 'not-api-key' });
  });
  it('unknown and empty', () => {
    expect(detectProvider('pk_live_123')).toEqual({ kind: 'unknown' });
    expect(detectProvider('   ')).toEqual({ kind: 'empty' });
  });
  it('masks keys', () => {
    expect(maskKey('sk-ant-api03-ABCDEFGHIJ1234')).toBe('sk-ant-…1234');
    expect(maskKey('short')).toBe('••••');
  });
});

// Fixture prices for the maths only. Real prices live in data/prices.json once verified.
const P: Price = { input: 4, cacheWrite: 5, cacheRead: 0.4, output: 20, verified: true };
const u = (x: Partial<Usage>): Usage => ({ uncachedInput: 0, cacheWrite: 0, cacheRead: 0, output: 0, ...x });

describe('savings', () => {
  it('prices each usage bucket', () => {
    expect(actualCost(u({ uncachedInput: 1e6, cacheRead: 1e6, cacheWrite: 1e6, output: 1e6 }), P)).toBeCloseTo(4 + 0.4 + 5 + 20);
  });
  it('baseline re-prices cached input as uncached, adds avoided tokens, keeps output equal', () => {
    expect(baselineCost(u({ cacheRead: 1e6, output: 1e6 }), P, 1e6)).toBeCloseTo(4 + 4 + 20);
  });
  it('never claims savings without a verified price', () => {
    const l = record(emptyLedger(), u({ uncachedInput: 100 }), null, 0);
    expect(l.unpriced).toBe(1);
    expect(saved(l).dollars).toBe(0);
  });
  it('ledger accumulates', () => {
    let l = emptyLedger();
    l = record(l, u({ cacheRead: 1e6, output: 1e5 }), P, 0);
    const s = saved(l);
    expect(s.dollars).toBeCloseTo(4 - 0.4);
    expect(s.percent).toBe(Math.round((3.6 / 6) * 100));
  });
});

describe('threads', () => {
  it('keeps attachments only on the latest user turn', () => {
    const { messages, avoided } = trimForSend([
      { role: 'user', text: 'a', attachment: 'x'.repeat(400) },
      { role: 'assistant', text: 'b' },
      { role: 'user', text: 'c', attachment: 'y'.repeat(40) },
    ]);
    expect(messages[0]!.attachment).toBeUndefined();
    expect(messages[2]!.attachment).toBeDefined();
    expect(avoided).toBe(100);
  });
  it('splits past the threshold and seeds the new thread with the brief', () => {
    const long = [{ role: 'user' as const, text: 'z'.repeat(400) }];
    expect(shouldSplit(long, { maxThreadTokens: 50 })).toBe(true);
    expect(shouldSplit(long, { maxThreadTokens: 500 })).toBe(false);
    const r = startFromBrief(long, 'goal: x');
    expect(r.messages).toHaveLength(1);
    expect(r.avoidedPerTurn).toBeGreaterThan(0);
  });
});

describe('spend cap', () => {
  const day1 = new Date(2026, 11, 11, 10), day2 = new Date(2026, 11, 12, 10), nextMonth = new Date(2027, 0, 2);
  it('blocks at the daily limit and resets the next day', () => {
    const s = addSpend(rollover(null, day1), 2, day1);
    expect(checkCap({ daily: 2, monthly: null }, s, day1)).toMatchObject({ ok: false, which: 'daily' });
    expect(checkCap({ daily: 2, monthly: null }, s, day2)).toEqual({ ok: true });
  });
  it('monthly limit rolls over with the month', () => {
    const s = addSpend(rollover(null, day1), 30, day1);
    expect(checkCap({ daily: null, monthly: 25 }, s, day2)).toMatchObject({ ok: false, which: 'monthly' });
    expect(checkCap({ daily: null, monthly: 25 }, s, nextMonth)).toEqual({ ok: true });
  });
});

describe('rules', () => {
  it('builds a stable prompt with the receipt rule', () => {
    expect(systemPrompt('coding')).toBe(systemPrompt('coding'));
    expect(systemPrompt('general')).toContain('receipt');
  });
});
