export const IST_TIMEZONE = 'Asia/Kolkata';

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const istReadableDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const istTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/**
 * Returns the YYYY-MM-DD calendar date in Asia/Kolkata (IST) for any timestamp.
 * Matches Postgres `(ts AT TIME ZONE 'Asia/Kolkata')::date`.
 */
export function toIstDateKey(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return istDateFormatter.format(date);
}

export function todayIstDateKey(now: Date = new Date()): string {
  return toIstDateKey(now);
}

export function formatIstDate(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return istReadableDateFormatter.format(date);
}

export function formatIstTime(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return istTimeFormatter.format(date);
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
] as const;

export function isValidBirthday(day: number | null, month: number | null): boolean {
  if (day === null && month === null) return true;
  if (day === null || month === null) return false;
  if (!Number.isInteger(day) || !Number.isInteger(month)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  const maxDay = month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day <= maxDay;
}

export function isTrialExpired(trialEndsAt: string | null, status: string): boolean {
  if (status !== 'trial' || !trialEndsAt) return false;
  return new Date(trialEndsAt).getTime() < Date.now();
}
