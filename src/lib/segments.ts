import type { CustomerSegment } from '../types/domain';

export interface SegmentMeta {
  id: CustomerSegment;
  label: string;
  description: string;
}

export const SEGMENT_OPTIONS: readonly SegmentMeta[] = [
  { id: 'all', label: 'All', description: 'Every customer at your cafe' },
  { id: 'new', label: 'New', description: 'Joined in the last 30 days' },
  { id: 'regular', label: 'Regular', description: '4 or more visits in the last 30 days' },
  { id: 'lapsed', label: 'Lapsed', description: 'No visit in the last 30 days' },
  { id: 'birthday', label: 'Birthday soon', description: 'Birthday in the next 7 days' },
] as const;

/**
 * Pure mirror of Postgres `is_birthday_in_next_days` for client checks & unit tests.
 * Handles Dec -> Jan wraparound and Feb 29 in non-leap years (mapped to Feb 28).
 */
export function isBirthdayInNextDays(
  birthDay: number | null,
  birthMonth: number | null,
  todayIstKey: string,
  days = 7
): boolean {
  if (birthDay === null || birthMonth === null) return false;
  const parts = todayIstKey.split('-').map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) return false;

  const todayUtcMs = Date.UTC(year, month - 1, day);
  const endUtcMs = todayUtcMs + days * 24 * 60 * 60 * 1000;

  for (const y of [year, year + 1]) {
    let d = birthDay;
    if (birthMonth === 2 && birthDay === 29) {
      const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
      if (!isLeap) d = 28;
    }
    const candidateMs = Date.UTC(y, birthMonth - 1, d);
    if (candidateMs >= todayUtcMs && candidateMs <= endUtcMs) {
      return true;
    }
  }
  return false;
}

/**
 * Parses a comma-separated tags input into a clean, deduplicated lowercase array.
 */
export function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const cleaned = part.trim().toLowerCase().slice(0, 32);
    if (cleaned) seen.add(cleaned);
  }
  return Array.from(seen).slice(0, 12);
}
