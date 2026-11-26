'use client';
import { useEffect, useRef, useState } from 'react';
import { Bike, LoaderCircle, ShieldX } from 'lucide-react';
import { getSupabase } from '@/lib/supabase';
import { isCollegeEmail } from '@/lib/domain';

export default function Callback() {
  const started = useRef(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function finish() {
      const supabase = getSupabase();
      try {
        const params = new URLSearchParams(window.location.search);
        const hash = new URLSearchParams(window.location.hash.slice(1));
        if (params.has('error') || hash.has('error')) throw new Error('Sign-in was cancelled or your account is not eligible. Use your @anurag.edu.in Google account.');
        const code = params.get('code');
        if (!supabase) throw new Error('Google sign-in is not connected yet. The site owner needs to complete setup before you can sign in.');
        if (!code) throw new Error('This sign-in link is incomplete or has expired. Please start again.');
        const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        window.history.replaceState({}, '', '/auth/callback/');
        if (exchangeError) throw new Error('Your sign-in link expired. Please start again in this browser tab.');
        if (!isCollegeEmail(data.user?.email)) throw new Error('Only @anurag.edu.in college Google accounts can sign in. Personal Gmail accounts are not allowed.');
        // The database checks the trusted Google identity, not editable profile metadata.
        const { data: allowed, error: accessError } = await supabase.rpc('can_access_campus');
        if (accessError) throw new Error('We could not verify college access. Please try again or contact the site owner.');
        if (!allowed) throw new Error('Please use a verified @anurag.edu.in Google account.');
        const { error: profileError } = await supabase.rpc('ensure_profile');
        if (profileError) throw new Error('We could not finish setting up your profile. Please try again.');
        window.location.replace('/');
      } catch (e) {
        await supabase?.auth.signOut({ scope: 'local' });
        setError(e instanceof Error ? e.message : 'Sign-in failed. Please try again.');
      }
    }
    void finish();
  }, []);
  return <main className="callback-page"><a className="brand" href="/"><span className="brand-icon"><Bike /></span>campus<span>pool</span></a><div className="callback-card">
    {error ? <><ShieldX size={42} /><h1>Let’s check your account.</h1><p role="alert">{error}</p><a className="button primary" href="/">Back to sign in</a></> : <><LoaderCircle className="spin" size={36} /><h1>Checking your college account</h1><p>You’ll be ready to ride in a moment.</p></>}
  </div></main>;
}
