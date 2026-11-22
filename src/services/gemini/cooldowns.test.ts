import { describe, it, expect, beforeEach } from 'vitest';
import {
  clearAllModelCooldowns,
  getModelCooldownInfo,
  hasDailyQuotaHitToday,
  hasQuotaHitToday,
  isModelInCooldown,
  recordModelCooldown,
} from './cooldowns';
import { COOLDOWN_DURATIONS_MS, TIMEOUT_COOLDOWN_MS } from './config';

describe('model cooldown escalation', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('escalates 65s -> 5m -> 20m across repeated rate limits', () => {
    const t0 = new Date('2026-06-15T18:00:00Z').getTime();

    const until1 = recordModelCooldown('gemini-2.5-flash', t0);
    expect(until1 - t0).toBe(COOLDOWN_DURATIONS_MS[0]); // 65s
    expect(isModelInCooldown('gemini-2.5-flash', t0 + 30_000)).toBe(true);
    expect(hasDailyQuotaHitToday('gemini-2.5-flash', t0 + 30_000)).toBe(false);
    expect(isModelInCooldown('gemini-2.5-flash', t0 + 70_000)).toBe(false);

    const t1 = t0 + 70_000;
    const until2 = recordModelCooldown('gemini-2.5-flash', t1);
    expect(until2 - t1).toBe(COOLDOWN_DURATIONS_MS[1]); // 5m

    const t2 = t1 + 310_000;
    const until3 = recordModelCooldown('gemini-2.5-flash', t2);
    expect(until3 - t2).toBe(COOLDOWN_DURATIONS_MS[2]); // 20m

    const t3 = t2 + 1_210_000;
    const until4 = recordModelCooldown('gemini-2.5-flash', t3);
    expect(until4 - t3).toBe(COOLDOWN_DURATIONS_MS[2]); // capped at 20m

    clearAllModelCooldowns();
    expect(isModelInCooldown('gemini-2.5-flash', t3 + 1_000)).toBe(false);
  });

  it('holds daily (RPD) exhaustion until the next Pacific Time day and tracks hasQuotaHitToday', () => {
    const t0 = new Date('2026-06-15T18:00:00Z').getTime(); // 11:00 PT June 15
    recordModelCooldown('gemini-4-carbon', t0, { isDaily: true });

    expect(hasQuotaHitToday('gemini-4-carbon', t0 + 1_000)).toBe(true);
    expect(hasDailyQuotaHitToday('gemini-4-carbon', t0 + 1_000)).toBe(true);
    expect(isModelInCooldown('gemini-4-carbon', t0 + 4 * 60 * 60_000)).toBe(true);

    // Next PT day (June 16 in America/Los_Angeles) resets automatically
    const nextPtDay = new Date('2026-06-16T10:00:00Z').getTime();
    expect(hasQuotaHitToday('gemini-4-carbon', nextPtDay)).toBe(false);
    expect(hasDailyQuotaHitToday('gemini-4-carbon', nextPtDay)).toBe(false);
    expect(isModelInCooldown('gemini-4-carbon', nextPtDay)).toBe(false);
  });

  it('keeps temporary timeout cooldowns short and non-escalating without marking daily exhaustion', () => {
    const t0 = new Date('2026-06-15T18:00:00Z').getTime();
    const until1 = recordModelCooldown('gemini-4-hydrogen', t0, {
      reason: 'timeout',
      detail: 'HTTP 504: Gateway timeout',
      httpStatus: 504,
    });
    expect(until1 - t0).toBe(TIMEOUT_COOLDOWN_MS);
    expect(hasDailyQuotaHitToday('gemini-4-hydrogen', t0 + 1_000)).toBe(false);

    const info = getModelCooldownInfo('gemini-4-hydrogen', t0 + 1_000);
    expect(info?.reason).toBe('timeout');
    expect(info?.httpStatus).toBe(504);

    // Repeating a temporary timeout never escalates into a long or daily cooldown
    const t1 = t0 + TIMEOUT_COOLDOWN_MS + 1_000;
    const until2 = recordModelCooldown('gemini-4-hydrogen', t1, {
      reason: 'timeout',
      detail: 'Temporary timeout',
    });
    expect(until2 - t1).toBe(TIMEOUT_COOLDOWN_MS);
    expect(isModelInCooldown('gemini-4-hydrogen', t1 + TIMEOUT_COOLDOWN_MS + 1_000)).toBe(false);
  });
});
