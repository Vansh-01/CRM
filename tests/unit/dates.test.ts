import { describe, expect, it } from 'vitest';
import { isValidBirthday, toIstDateKey } from '../../src/lib/dates';

describe('IST date boundaries', () => {
  it('rolls over at 18:30 UTC (00:00 IST next day)', () => {
    // 2026-12-21 18:29 UTC === 2026-12-21 23:59 IST
    expect(toIstDateKey('2026-12-21T18:29:00Z')).toBe('2026-12-21');
    // 2026-12-21 18:30 UTC === 2026-12-22 00:00 IST
    expect(toIstDateKey('2026-12-21T18:30:00Z')).toBe('2026-12-22');
  });

  it('keeps early-morning UTC timestamps on the same IST date', () => {
    // 2026-12-21 03:00 UTC === 2026-12-21 08:30 IST
    expect(toIstDateKey('2026-12-21T03:00:00Z')).toBe('2026-12-21');
  });
});

describe('Birthday day/month validation', () => {
  it('allows both blank or valid pairs including Feb 29', () => {
    expect(isValidBirthday(null, null)).toBe(true);
    expect(isValidBirthday(29, 2)).toBe(true);
    expect(isValidBirthday(31, 12)).toBe(true);
    expect(isValidBirthday(30, 4)).toBe(true);
  });

  it('rejects partial or impossible dates', () => {
    expect(isValidBirthday(15, null)).toBe(false);
    expect(isValidBirthday(null, 5)).toBe(false);
    expect(isValidBirthday(30, 2)).toBe(false);
    expect(isValidBirthday(31, 4)).toBe(false);
    expect(isValidBirthday(0, 1)).toBe(false);
    expect(isValidBirthday(10, 13)).toBe(false);
  });
});
