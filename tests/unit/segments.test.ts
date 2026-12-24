import { describe, expect, it } from 'vitest';
import { isBirthdayInNextDays, parseTagsInput } from '../../src/lib/segments';

describe('Birthday in next 7 days', () => {
  it('matches birthdays today and up to 7 days ahead', () => {
    expect(isBirthdayInNextDays(21, 12, '2026-12-21', 7)).toBe(true);
    expect(isBirthdayInNextDays(28, 12, '2026-12-21', 7)).toBe(true);
    expect(isBirthdayInNextDays(29, 12, '2026-12-21', 7)).toBe(false);
    expect(isBirthdayInNextDays(20, 12, '2026-12-21', 7)).toBe(false);
  });

  it('handles Dec -> Jan year wraparound', () => {
    expect(isBirthdayInNextDays(2, 1, '2026-12-28', 7)).toBe(true);
    expect(isBirthdayInNextDays(4, 1, '2026-12-28', 7)).toBe(true);
    expect(isBirthdayInNextDays(5, 1, '2026-12-28', 7)).toBe(false);
  });

  it('handles Feb 29 birthdays in non-leap years as Feb 28', () => {
    expect(isBirthdayInNextDays(29, 2, '2026-02-25', 7)).toBe(true);
    expect(isBirthdayInNextDays(29, 2, '2026-03-01', 7)).toBe(false);
  });

  it('returns false when birthday is missing', () => {
    expect(isBirthdayInNextDays(null, null, '2026-12-21', 7)).toBe(false);
  });
});

describe('Tags parser', () => {
  it('trims, lowercases, deduplicates, and ignores empties', () => {
    expect(parseTagsInput(' Oat-Milk, morning , , oat-milk, VIP ')).toEqual([
      'oat-milk',
      'morning',
      'vip',
    ]);
  });
});
