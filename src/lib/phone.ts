/**
 * Normalizes an Indian mobile number to E.164 (+91XXXXXXXXXX).
 * Accepts formats like "98100 00101", "09810000101", "+91-98100-00101", "919810000101".
 * Returns null if invalid.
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

/**
 * Formats "+919810000101" as "+91 98100 00101" for fast counter scanning.
 */
export function formatIndianPhone(phone: string): string {
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) return phone;
  const local = normalized.slice(3);
  return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
}

/**
 * Strips non-digits for partial phone search matching (e.g. searching "00101" finds "+919810000101").
 */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}
