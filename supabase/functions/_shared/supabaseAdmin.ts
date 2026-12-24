import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.46.2';

/**
 * Server-only Supabase admin client.
 * SUPABASE_SERVICE_ROLE_KEY is injected by the Edge Function runtime and must
 * NEVER be exposed to browser code or committed to git.
 */
export function createAdminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Edge Function environment.');
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
