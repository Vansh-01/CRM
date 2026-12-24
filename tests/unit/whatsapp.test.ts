import { describe, expect, it } from 'vitest';
import {
  buildWaMeUrl,
  DEFAULT_OPT_OUT_LINE,
  ensureOptOutText,
  renderMessageTemplate,
} from '../../src/lib/whatsapp';

describe('WhatsApp template rendering & opt-out enforcement', () => {
  it('interpolates {customer_name} and {cafe_name} and appends opt-out line', () => {
    const out = renderMessageTemplate(
      'Hi {customer_name}, see you at {cafe_name}!',
      'Ananya',
      'Hauz Khas Roast'
    );
    expect(out).toBe(`Hi Ananya, see you at Hauz Khas Roast!\n\n${DEFAULT_OPT_OUT_LINE}`);
  });

  it('does not duplicate opt-out instructions when already present', () => {
    const withStop = 'Hey Ananya! Free cookie today. Reply STOP to stop messages.';
    expect(ensureOptOutText(withStop)).toBe(withStop);

    const withOptOut = 'Hey Ananya! Text us to opt out anytime.';
    expect(ensureOptOutText(withOptOut)).toBe(withOptOut);
  });

  it('builds a properly encoded wa.me URL with digits-only phone', () => {
    const url = buildWaMeUrl('+91 98100-00101', 'Hi Ananya!');
    expect(url.startsWith('https://wa.me/919810000101?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1] ?? '')).toContain(DEFAULT_OPT_OUT_LINE);
  });
});
