/**
 * Normalizes an Indian mobile number to E.164 (+91XXXXXXXXXX).
 * Returns null if the input is not a valid 10-digit Indian mobile number starting with 6-9.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  let local: string;

  if (digits.length === 10) {
    local = digits;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    local = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    local = digits.slice(2);
  } else {
    return null;
  }

  if (!/^[6-9]\d{9}$/.test(local)) {
    return null;
  }

  return `+91${local}`;
}

export function isValidBirthdayPair(day: unknown, month: unknown): {
  valid: boolean;
  day: number | null;
  month: number | null;
} {
  if (day === undefined || day === null || day === '') {
    if (month === undefined || month === null || month === '') {
      return { valid: true, day: null, month: null };
    }
    return { valid: false, day: null, month: null };
  }
  if (month === undefined || month === null || month === '') {
    return { valid: false, day: null, month: null };
  }

  const d = Number(day);
  const m = Number(month);
  if (!Number.isInteger(d) || !Number.isInteger(m) || m < 1 || m > 12 || d < 1) {
    return { valid: false, day: null, month: null };
  }

  const maxDay = m === 2 ? 29 : [4, 6, 9, 11].includes(m) ? 30 : 31;
  if (d > maxDay) {
    return { valid: false, day: null, month: null };
  }

  return { valid: true, day: d, month: m };
}
