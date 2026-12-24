import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * Browser-side Supabase client initialized with the PUBLIC anon key only.
 * Never place SUPABASE_SERVICE_ROLE_KEY in frontend code.
 */
export const supabase: SupabaseClient = createClient(
  supabaseUrl || 'http://127.0.0.1:54321',
  supabaseAnonKey || 'missing-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export function getEdgeFunctionUrl(functionName: string): string {
  const base = (supabaseUrl || 'http://127.0.0.1:54321').replace(/\/$/, '');
  return `${base}/functions/v1/${functionName}`;
}
