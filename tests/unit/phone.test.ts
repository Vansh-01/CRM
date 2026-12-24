import { describe, expect, it } from 'vitest';
import { digitsOnly, formatIndianPhone, normalizeIndianPhone } from '../../src/lib/phone';

describe('Indian phone normalization', () => {
  it('normalizes 10-digit mobile numbers starting with 6-9', () => {
    expect(normalizeIndianPhone('9810012345')).toBe('+919810012345');
    expect(normalizeIndianPhone('6000000001')).toBe('+916000000001');
    expect(normalizeIndianPhone('7890123456')).toBe('+917890123456');
    expect(normalizeIndianPhone('8123456789')).toBe('+918123456789');
  });

  it('strips spaces, dashes, leading 0, or +91 country code', () => {
    expect(normalizeIndianPhone('98100 12345')).toBe('+919810012345');
    expect(normalizeIndianPhone('+91-98100-12345')).toBe('+919810012345');
    expect(normalizeIndianPhone('09810012345')).toBe('+919810012345');
    expect(normalizeIndianPhone('919810012345')).toBe('+919810012345');
  });

  it('rejects invalid Indian mobile numbers', () => {
    expect(normalizeIndianPhone('5810012345')).toBeNull(); // starts with 5
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('98100123456')).toBeNull();
    expect(normalizeIndianPhone('+14155551234')).toBeNull();
    expect(normalizeIndianPhone('not-a-number')).toBeNull();
  });

  it('formats normalized phones for counter readability', () => {
    expect(formatIndianPhone('+919810012345')).toBe('+91 98100 12345');
    expect(formatIndianPhone('9810012345')).toBe('+91 98100 12345');
  });

  it('extracts digits for partial phone search', () => {
    expect(digitsOnly('+91 98100-12345')).toBe('919810012345');
  });
});
