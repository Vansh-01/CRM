import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';

/**
 * Returns minimal public cafe details needed to render the QR signup page (/join/:slug).
 * Never exposes internal IDs, plan, billing dates, or any customer data.
 */
Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, cors);
  }

  const url = new URL(req.url);
  const slug = (url.searchParams.get('slug') ?? '').trim().toLowerCase();

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return jsonResponse({ error: 'Cafe not found' }, 404, cors);
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('cafes')
      .select('name, slug, logo_url, address, status')
      .eq('slug', slug)
      .maybeSingle();

    if (error) {
      return jsonResponse({ error: 'Unable to load cafe right now' }, 500, cors);
    }

    if (!data) {
      return jsonResponse({ error: 'Cafe not found' }, 404, cors);
    }

    return jsonResponse(
      {
        name: data.name,
        slug: data.slug,
        logo_url: data.logo_url,
        address: data.address,
        accepts_signups: data.status === 'trial' || data.status === 'active',
      },
      200,
      cors
    );
  } catch {
    return jsonResponse({ error: 'Server error' }, 500, cors);
  }
});
