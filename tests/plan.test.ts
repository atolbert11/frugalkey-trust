import { describe, expect, it } from 'vitest';
import { FREE_MONTHLY_SPEND, planFor, TRIAL_DAYS } from '../src/core/plan';

const DAY = 86_400_000;
const start = Date.UTC(2026, 11, 1);

describe('plan', () => {
  it('gives the full trial on day one', () => {
    const p = planFor({ paid: false, startedAt: start, monthSpent: 500, now: start + 1000 });
    expect(p).toMatchObject({ tier: 'trial', trialDaysLeft: TRIAL_DAYS, savingsOn: true });
  });
  it('counts down and ends after 14 days', () => {
    expect(planFor({ paid: false, startedAt: start, monthSpent: 0, now: start + 13.5 * DAY }).trialDaysLeft).toBe(1);
    expect(planFor({ paid: false, startedAt: start, monthSpent: 0, now: start + 14 * DAY }).tier).toBe('free');
  });
  it('keeps savings on for Free users under the monthly spend line', () => {
    const p = planFor({ paid: false, startedAt: start, monthSpent: FREE_MONTHLY_SPEND - 0.01, now: start + 20 * DAY });
    expect(p).toMatchObject({ tier: 'free', savingsOn: true });
  });
  it('pauses savings for Free users at the line', () => {
    expect(planFor({ paid: false, startedAt: start, monthSpent: FREE_MONTHLY_SPEND, now: start + 20 * DAY }).savingsOn).toBe(false);
  });
  it('never limits paid users', () => {
    expect(planFor({ paid: true, startedAt: start, monthSpent: 10_000, now: start + 400 * DAY })).toMatchObject({ tier: 'paid', savingsOn: true });
  });
  it('treats a clock set back before first run as day one, not a longer trial', () => {
    expect(planFor({ paid: false, startedAt: start, monthSpent: 0, now: start - 30 * DAY }).trialDaysLeft).toBe(TRIAL_DAYS);
  });
});
