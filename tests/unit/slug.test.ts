import { describe, expect, it } from 'vitest';
import { isValidHttpsUrl, isValidSlug, slugifyCafeName } from '../../src/lib/slug';

describe('Slug and URL helpers', () => {
  it('slugifies Delhi cafe names cleanly', () => {
    expect(slugifyCafeName('Hauz Khas Roast!')).toBe('hauz-khas-roast');
    expect(slugifyCafeName('  Blue Tokai — Khan Market  ')).toBe('blue-tokai-khan-market');
  });

  it('validates allowed slug formats', () => {
    expect(isValidSlug('hauz-khas-roast')).toBe(true);
    expect(isValidSlug('cafe-24')).toBe(true);
    expect(isValidSlug('UpperCase')).toBe(false);
    expect(isValidSlug('-bad-slug')).toBe(false);
    expect(isValidSlug('a')).toBe(false);
  });

  it('only allows https or empty logo URLs', () => {
    expect(isValidHttpsUrl('')).toBe(true);
    expect(isValidHttpsUrl('https://cdn.example.com/logo.png')).toBe(true);
    expect(isValidHttpsUrl('http://insecure.example.com/logo.png')).toBe(false);
    expect(isValidHttpsUrl('javascript:alert(1)')).toBe(false);
  });
});
