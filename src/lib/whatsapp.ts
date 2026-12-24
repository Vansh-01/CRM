export const DEFAULT_OPT_OUT_LINE = 'Reply STOP to opt out.';

/**
 * Guarantees every outgoing campaign message includes how to opt out.
 */
export function ensureOptOutText(message: string): string {
  const trimmed = message.trim();
  if (/(opt[\s-]?out|\bstop\b)/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}\n\n${DEFAULT_OPT_OUT_LINE}`;
}

/**
 * Replaces {customer_name} and {cafe_name} safely and enforces the opt-out suffix.
 */
export function renderMessageTemplate(
  body: string,
  customerName: string,
  cafeName: string
): string {
  const interpolated = body
    .replaceAll('{customer_name}', customerName)
    .replaceAll('{cafe_name}', cafeName);
  return ensureOptOutText(interpolated);
}

/**
 * Builds a pre-filled wa.me link for manual one-to-one sending.
 * Strips non-digits from phone (e.g. "+919810012345" -> "919810012345").
 */
export function buildWaMeUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(ensureOptOutText(message))}`;
}
