import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;
export const isConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
export function getSupabase(): SupabaseClient | null {
  if (!isConfigured || typeof window === 'undefined') return null;
  client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: {
      flowType: 'pkce', persistSession: true, autoRefreshToken: true,
      detectSessionInUrl: false,
      // Keep OAuth's verifier through the redirect, but do not remember login
      // across browser sessions. No service-role key is used by this app.
      storage: window.sessionStorage,
    },
  });
  return client;
}
export async function signInWithCollegeGoogle() {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Google sign-in is not connected yet. The site owner needs to complete setup before you can sign in.');
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/auth/callback/`,
      scopes: 'openid email profile',
      queryParams: { hd: 'anurag.edu.in', prompt: 'select_account' },
    },
  });
  if (error) throw error;
}
