import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';
import { isValidBirthdayPair, normalizeIndianPhone } from '../_shared/validation.ts';

// Identical response body returned whether the phone number already existed or is brand new.
const UNIFORM_SUCCESS_RESPONSE = {
  ok: true,
  message: "Thanks! You're registered. Show your phone number at the counter on your next visit.",
};

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip') ?? 'unknown';
}

interface SignupPayload {
  slug?: unknown;
  name?: unknown;
  phone?: unknown;
  birth_day?: unknown;
  birth_month?: unknown;
  marketing_opt_in?: unknown;
  website?: unknown; // honeypot
}

/**
 * Public QR signup Edge Function.
 * Security guarantees:
 * - Rate limited by hashed IP (12 req / 10 min) and hashed cafe+phone (3 req / hour).
 * - Never overwrites an existing customer or consent record.
 * - Always returns the exact same HTTP 200 payload whether or not the phone exists.
 * - Rejects suspended cafes.
 */
Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, cors);
  }

  let payload: SignupPayload;
  try {
    payload = (await req.json()) as SignupPayload;
  } catch {
    return jsonResponse({ error: 'Invalid request body' }, 400, cors);
  }

  // Silent honeypot trip: bots filling hidden "website" field get uniform OK without DB write
  if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
    return jsonResponse(UNIFORM_SUCCESS_RESPONSE, 200, cors);
  }

  const slug = typeof payload.slug === 'string' ? payload.slug.trim().toLowerCase() : '';
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const rawPhone = typeof payload.phone === 'string' ? payload.phone : '';
  const normalizedPhone = normalizeIndianPhone(rawPhone);
  const birthday = isValidBirthdayPair(payload.birth_day, payload.birth_month);
  const marketingOptIn = payload.marketing_opt_in === true;

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return jsonResponse({ error: 'Invalid cafe link.' }, 400, cors);
  }
  if (name.length < 1 || name.length > 120) {
    return jsonResponse({ error: 'Please enter your name (up to 120 characters).' }, 400, cors);
  }
  if (!normalizedPhone) {
    return jsonResponse({ error: 'Please enter a valid 10-digit Indian mobile number.' }, 400, cors);
  }
  if (!birthday.valid) {
    return jsonResponse({ error: 'Please enter a valid birthday day and month, or leave both blank.' }, 400, cors);
  }

  try {
    const admin = createAdminClient();
    const ipHash = await sha256Hex(`ip:${getClientIp(req)}`);

    const { data: ipAllowed, error: ipLimitErr } = await admin.rpc('check_signup_rate_limit', {
      p_bucket_key: `ip:${ipHash}`,
      p_max_requests: 12,
      p_window_seconds: 600,
    });

    if (ipLimitErr) {
      return jsonResponse({ error: 'Unable to process signup right now.' }, 500, cors);
    }
    if (!ipAllowed) {
      return jsonResponse({ error: 'Too many signup attempts. Please try again in a few minutes.' }, 429, cors);
    }

    const { data: cafe, error: cafeErr } = await admin
      .from('cafes')
      .select('id, status')
      .eq('slug', slug)
      .maybeSingle();

    if (cafeErr) {
      return jsonResponse({ error: 'Unable to process signup right now.' }, 500, cors);
    }
    if (!cafe || (cafe.status !== 'trial' && cafe.status !== 'active')) {
      return jsonResponse({ error: 'This cafe is not accepting signups right now.' }, 404, cors);
    }

    const phoneHash = await sha256Hex(`phone:${cafe.id}:${normalizedPhone}`);
    const { data: phoneAllowed, error: phoneLimitErr } = await admin.rpc('check_signup_rate_limit', {
      p_bucket_key: `phone:${phoneHash}`,
      p_max_requests: 3,
      p_window_seconds: 3600,
    });

    if (phoneLimitErr) {
      return jsonResponse({ error: 'Unable to process signup right now.' }, 500, cors);
    }
    if (!phoneAllowed) {
      // Return uniform response even if per-phone bucket trips? Better to return 429 generically.
      return jsonResponse({ error: 'Too many attempts for this request. Please check with the counter.' }, 429, cors);
    }

    // Check existence first — NEVER overwrite an existing customer or consent history
    const { data: existing, error: existingErr } = await admin
      .from('customers')
      .select('id')
      .eq('cafe_id', cafe.id)
      .eq('phone', normalizedPhone)
      .maybeSingle();

    if (existingErr) {
      return jsonResponse({ error: 'Unable to process signup right now.' }, 500, cors);
    }

    if (!existing) {
      const { data: created, error: insertErr } = await admin
        .from('customers')
        .insert({
          cafe_id: cafe.id,
          name,
          phone: normalizedPhone,
          birth_day: birthday.day,
          birth_month: birthday.month,
        })
        .select('id')
        .single();

      if (insertErr) {
        // Unique conflict race (someone submitted same phone simultaneously): swallow & return uniform OK
        if (insertErr.code !== '23505') {
          return jsonResponse({ error: 'Unable to save signup right now.' }, 500, cors);
        }
      } else if (created) {
        await admin.from('consents').insert({
          cafe_id: cafe.id,
          customer_id: created.id,
          marketing_opt_in: marketingOptIn,
          source: 'public_qr',
          recorded_by: null,
        });
      }
    }

    return jsonResponse(UNIFORM_SUCCESS_RESPONSE, 200, cors);
  } catch {
    return jsonResponse({ error: 'Server error' }, 500, cors);
  }
});
