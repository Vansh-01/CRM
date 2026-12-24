import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const env: Record<string, string | undefined> =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

export const SUPABASE_URL = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY ?? '';
export const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY ?? '';

export const hasIntegrationEnv = Boolean(
  SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY
);

export const DEMO_IDS = {
  cafeA: '11111111-1111-4111-8111-111111111101',
  cafeB: '22222222-2222-4222-8222-222222222202',
  custA1: 'c1111111-1111-4111-8111-111111111101',
  custB1: 'c2222222-2222-4222-8222-222222222201',
} as const;

export function createAnonClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createAdminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function signInAs(email: string, password = 'DemoPass123!'): Promise<SupabaseClient> {
  const client = createAnonClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(`Failed to sign in as ${email}: ${error.message}`);
  }
  return client;
}
