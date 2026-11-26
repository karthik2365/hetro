'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { Bike, ShieldCheck, MapPin, Search, Plus, X, Clock3, Leaf, Users, LockKeyhole, ChevronDown, LogOut, CalendarDays, LoaderCircle, Route, CheckCircle2, AlertCircle, RefreshCw, GraduationCap, Menu } from 'lucide-react';
import CampusArt from './campus-art';
import { CAMPUS, PICKUP_POINTS, collegeId, formatRideDate, formatRideTime, indiaDate, isCollegeEmail, type Ride, type RideRequest } from '@/lib/domain';
import { getSupabase, isConfigured, signInWithCollegeGoogle } from '@/lib/supabase';

function GoogleMark() { return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.97-3.38.97-2.6 0-4.8-1.76-5.59-4.13H3.07v2.59A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.07a10 10 0 0 0 0 9.02l3.34-2.59Z"/><path fill="#EA4335" d="M12 5.95c1.47 0 2.79.51 3.83 1.51l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.93 5.49l3.34 2.59A5.99 5.99 0 0 1 12 5.95Z"/></svg>; }

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = dialog.current; el?.showModal(); return () => el?.close(); }, []);
  return <dialog ref={dialog} className="modal" onCancel={onClose} onClick={e => { if (e.target === dialog.current) onClose(); }}><div className="modal-heading"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={22} /></button></div>{children}</dialog>;
}

export default function CampusPool() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(isConfigured);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [modal, setModal] = useState<'login' | 'offer' | 'privacy' | 'guidelines' | null>(null);
  const [view, setView] = useState<'find' | 'mine'>('find');
  const [direction, setDirection] = useState('to');
  const [pickup, setPickup] = useState('');
  const [date, setDate] = useState('');
  const [rides, setRides] = useState<Ride[]>([]);
  const [requests, setRequests] = useState<RideRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const rideSection = useRef<HTMLElement>(null);
  const searchSequence = useRef(0);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let mounted = true;
    async function verify() {
      try {
        const { data, error } = await supabase!.auth.getUser();
        if (error || !data.user) { if (mounted) setUser(null); return; }
        const { data: allowed, error: denied } = await supabase!.rpc('can_access_campus');
        if (!isCollegeEmail(data.user.email) || denied || !allowed) {
          await supabase!.auth.signOut({ scope: 'local' });
          if (mounted) { setUser(null); setAuthError('Please sign in with your verified @anurag.edu.in Google account.'); }
          return;
        }
        const { error: profileError } = await supabase!.rpc('ensure_profile');
        if (profileError) throw new Error('Your profile could not be loaded. Please sign in again.');
        if (mounted) setUser(data.user);
      } catch (e) { if (mounted) setAuthError(e instanceof Error ? e.message : 'Unable to verify your session.'); }
      finally { if (mounted) setChecking(false); }
    }
    void verify();
    const { data: listener } = supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') { setUser(null); setRides([]); setRequests([]); }
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  const loadRides = useCallback(async () => {
    const supabase = getSupabase();
    if (!user || !supabase) return;
    const sequence = ++searchSequence.current;
    setLoading(true); setError('');
    try {
      let query = supabase.from('rides').select('*, profiles!rides_driver_id_fkey(display_name)').order('departure_at');
      if (view === 'find') {
        query = query.in('status', ['open', 'full']).gte('departure_at', new Date().toISOString());
        query = direction === 'to' ? query.eq('destination', CAMPUS) : query.eq('pickup', CAMPUS);
        if (pickup) query = query.eq(direction === 'to' ? 'pickup' : 'destination', pickup);
        if (date) {
          query = query.gte('departure_at', `${date}T00:00:00+05:30`).lt('departure_at', new Date(new Date(`${date}T00:00:00+05:30`).getTime() + 86400000).toISOString());
        }
      } else query = query.eq('driver_id', user.id);
      const [rideResult, requestResult] = await Promise.all([
        query.limit(50),
        supabase.from('ride_requests').select('*, profiles!ride_requests_passenger_id_fkey(display_name), rides!ride_requests_ride_id_fkey(*, profiles!rides_driver_id_fkey(display_name))').order('created_at', { ascending: false }).limit(100),
      ]);
      if (rideResult.error) throw rideResult.error;
      if (requestResult.error) throw requestResult.error;
      if (sequence === searchSequence.current) { setRides((rideResult.data ?? []) as Ride[]); setRequests((requestResult.data ?? []) as RideRequest[]); }
    } catch { if (sequence === searchSequence.current) setError('We couldn’t load your rides. Check your connection and try again.'); }
    finally { if (sequence === searchSequence.current) setLoading(false); }
  }, [user, view, direction, pickup, date]);
  useEffect(() => { void loadRides(); }, [loadRides]);

  async function login() {
    if (!isConfigured) { setAuthError(''); setModal('login'); return; }
    setAuthBusy(true); setAuthError('');
    try { await signInWithCollegeGoogle(); }
    catch (e) { setAuthError(e instanceof Error ? e.message : 'Unable to start Google sign-in.'); setAuthBusy(false); }
  }
  async function logout() {
    setBusy('logout');
    const { error } = await getSupabase()!.auth.signOut({ scope: 'local' });
    setBusy('');
    if (error) { setError('Could not sign out. Please try again.'); return; }
    setUser(null); setView('find'); setNotice(''); setError(''); setModal(null);
  }
  function findRides() { setView('find'); setMobileMenu(false); rideSection.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function offerRide() { setModal(user ? 'offer' : 'login'); setMobileMenu(false); setAuthError(''); }
  async function mutate(fn: string, args: Record<string, unknown>, id: string, success: string) {
    setBusy(id); setError(''); setNotice('');
    try {
      const { error } = await getSupabase()!.rpc(fn, args);
      if (error) throw error;
      setNotice(success); await loadRides();
    } catch (e) { setError(e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Something went wrong. Please try again.'); }
    finally { setBusy(''); }
  }
  async function submitOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const location = String(form.get('location'));
    const toCampus = form.get('direction') === 'to';
    const departure = new Date(`${form.get('date')}T${form.get('time')}:00+05:30`);
    if (!Number.isFinite(departure.getTime()) || departure <= new Date()) { setError('Please choose a future departure time.'); return; }
    setBusy('offer'); setError('');
    try {
      const { error } = await getSupabase()!.rpc('offer_ride', {
        p_pickup: toCampus ? location : CAMPUS, p_destination: toCampus ? CAMPUS : location,
        p_departure: departure.toISOString(), p_notes: String(form.get('notes') ?? ''), p_helmet: form.get('helmet') === 'yes', p_attested: form.get('attested') === 'on',
      });
      if (error) throw error;
      setModal(null); setView('mine'); setNotice('Your ride is posted. You can manage requests in My rides.'); await loadRides();
      rideSection.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (e) { setError(e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Your ride could not be posted. Please try again.'); }
    finally { setBusy(''); }
  }

  const googleButton = (label = 'Continue with Google') => <button className="button google-button" onClick={login} disabled={checking || authBusy}>{authBusy ? <LoaderCircle size={20} className="spin" /> : <GoogleMark />}{checking ? 'Checking your session…' : authBusy ? 'Opening Google…' : label}</button>;
  const renderRide = (ride: Ride, request?: RideRequest) => {
    const own = ride.driver_id === user?.id;
    const mine = request ?? requests.find(r => r.ride_id === ride.id && r.passenger_id === user?.id);
    const incoming = requests.filter(r => r.ride_id === ride.id && (r.status === 'pending' || r.status === 'accepted'));
    const expired = new Date(ride.departure_at) < new Date();
    return <article className="ride-card" key={request?.id ?? ride.id}>
      <div className="ride-card-top"><span className="ride-time">{formatRideTime(ride.departure_at)}<small>{formatRideDate(ride.departure_at)} · IST</small></span><span className={`status status-${mine?.status ?? ride.status}`}>{mine?.status ?? (expired && ride.status === 'open' ? 'Departed' : ride.status === 'open' ? '1 seat available' : ride.status)}</span></div>
      <div className="ride-stops"><div><span className="stop-dot" />{ride.pickup}</div><div><MapPin size={16} />{ride.destination}</div></div>
      <div className="ride-person"><span className="avatar">{(ride.profiles?.display_name ?? 'S').slice(0, 1)}</span><div><strong>{own ? 'Your ride' : ride.profiles?.display_name ?? 'College member'}</strong><span><ShieldCheck size={13} /> College email verified</span></div><span className="free-tag">Free ride</span></div>
      <p className="ride-note">{ride.helmet ? 'Spare helmet available' : 'Bring your own helmet'}{ride.notes && ` · ${ride.notes}`}</p>
      {own ? <><div className="ride-actions">{['open', 'full'].includes(ride.status) && <button className="button small secondary" disabled={Boolean(busy)} onClick={() => { if (window.confirm('Cancel this ride? All requests will be cancelled.')) void mutate('manage_ride', { p_ride: ride.id, p_action: 'cancel' }, ride.id, 'Ride cancelled.'); }}>Cancel ride</button>}{ride.status === 'full' && expired && <button className="button small primary" disabled={Boolean(busy)} onClick={() => mutate('manage_ride', { p_ride: ride.id, p_action: 'complete' }, ride.id, 'Ride completed. Thanks for sharing the journey!')}>Complete ride</button>}</div>
        {incoming.map(r => <div className="incoming" key={r.id}><span><strong>{r.profiles?.display_name ?? 'College member'}</strong><small>{r.status === 'accepted' ? 'Seat confirmed' : 'Requested your seat'}</small></span>{r.status === 'pending' && ride.status === 'open' && !expired && <div><button aria-label={`Accept ${r.profiles?.display_name ?? 'request'}`} className="button small primary" disabled={Boolean(busy)} onClick={() => mutate('respond_to_request', { p_request: r.id, p_accept: true }, r.id, 'Passenger accepted. Your seat is now reserved.')}>Accept</button><button aria-label={`Decline ${r.profiles?.display_name ?? 'request'}`} className="icon-button" disabled={Boolean(busy)} onClick={() => mutate('respond_to_request', { p_request: r.id, p_accept: false }, r.id, 'Request declined.')}><X size={18} /></button></div>}</div>)}</>
        : mine && ['pending', 'accepted'].includes(mine.status) ? <button className="button secondary full" disabled={Boolean(busy)} onClick={() => { if (window.confirm('Cancel your ride request?')) void mutate('cancel_request', { p_request: mine.id }, mine.id, 'Your request was cancelled.'); }}>{mine.status === 'accepted' ? 'Cancel booking' : 'Cancel request'}</button>
          : ride.status === 'open' && !expired ? <button className="button primary full" disabled={Boolean(busy)} onClick={() => mutate('request_ride', { p_ride: ride.id }, ride.id, 'Request sent. Your seat is confirmed only after the driver accepts.')}><Plus size={16} />{busy === ride.id ? 'Sending…' : 'Request this ride'}</button> : null}
    </article>;
  };

  return <>
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-white focus:p-4 focus:text-green-950">Skip to main content</a>
    <div className="community-strip"><GraduationCap size={15} /><span>A little less traffic. A little more community.</span><span className="strip-campus">MADE FOR ANURAG</span></div>
    <header className="site-header"><div className="container header-inner"><a href="/" className="brand" aria-label="CampusPool home"><span className="brand-icon"><Bike size={25} /></span>campus<span>pool</span></a>
      <nav className={mobileMenu ? 'navigation expanded' : 'navigation'} aria-label="Main navigation"><button onClick={findRides}>Find a ride</button><button onClick={offerRide}>Offer a ride</button><a href="#how-it-works" onClick={() => setMobileMenu(false)}>How it works</a></nav>
      <div className="header-actions">{user ? <><span className="user-label">{collegeId(user.email ?? '')}</span><button className="icon-button" title="Sign out" aria-label="Sign out" disabled={busy === 'logout'} onClick={logout}><LogOut size={20} /></button></> : <button className="button header-signin" disabled={checking} onClick={() => { setAuthError(''); setModal('login'); }}>Sign in <LockKeyhole size={15} /></button>}<button className="icon-button mobile-menu" aria-label="Toggle navigation" aria-expanded={mobileMenu} onClick={() => setMobileMenu(!mobileMenu)}><Menu /></button></div>
    </div></header>
    <main id="main-content">
      <section className="container hero">
        <div className="hero-copy"><div className="eyebrow"><span className="tiny-campus"><GraduationCap size={14} /></span> THE ANURAG WAY TO GET THERE</div>
          <h1>Same campus.<br /><span>Better company.</span></h1>
          <p className="hero-description">Your everyday commute, with your people.<br className="desktop-break" /> Find a bike ride or share your spare seat with the Anurag community.</p>
          {user ? <div className="welcome-card"><span className="welcome-icon"><CheckCircle2 /></span><div><strong>You’re part of the pool.</strong><p>Find your next ride, or make room for someone.</p></div></div> : <div className="hero-login">{googleButton('Get started with Google')}<p><LockKeyhole size={13} /> Exclusively for <strong>@anurag.edu.in</strong></p>{authError && <div className="inline-alert" role="alert">{authError}</div>}</div>}
          <div className="hero-footnote"><span className="mini-avatars"><span>✳</span><span><Bike size={17} /></span><span><Leaf size={16} /></span></span><div><strong>One campus. More connections.</strong><span>Built around the routes you already take.</span></div></div>
        </div><CampusArt />
      </section>
      <div className="container benefit-bar"><span><ShieldCheck /> College accounts only</span><span><Users /> One bike. One extra seat.</span><span><Leaf /> Share the journey</span><span><MapPin /> Familiar pickup spots</span></div>
      <section className="rides-section" ref={rideSection} id="rides"><div className="container">
        <div className="section-heading"><div><span className="eyebrow">YOUR NEXT COMMUTE</span><h2>Going the same way?</h2><p>A shared route is a good place to start.</p></div>{user ? <div className="view-tabs"><button className={view === 'find' ? 'active' : ''} onClick={() => setView('find')}>Find a ride</button><button className={view === 'mine' ? 'active' : ''} onClick={() => setView('mine')}>My rides</button></div> : <button className="text-button" onClick={offerRide}><Plus size={18} /> Offer your spare seat</button>}</div>
        {view === 'find' && <form className="search-panel" onSubmit={e => { e.preventDefault(); if (!user) { setAuthError(''); setModal('login'); } else void loadRides(); }}><label><span><Route size={16} /> DIRECTION</span><div className="select-wrap"><select value={direction} onChange={e => setDirection(e.target.value)}><option value="to">To campus</option><option value="from">From campus</option></select><ChevronDown size={16} /></div></label><label><span><MapPin size={16} /> {direction === 'to' ? 'PICKUP POINT' : 'DROP-OFF POINT'}</span><div className="select-wrap"><select value={pickup} onChange={e => setPickup(e.target.value)}><option value="">Choose your area</option>{PICKUP_POINTS.filter(p => p !== CAMPUS).map(p => <option key={p}>{p}</option>)}</select><ChevronDown size={16} /></div></label><label><span><CalendarDays size={16} /> WHEN</span><input aria-label="Ride date" type="date" min={indiaDate()} value={date} onChange={e => setDate(e.target.value)} /></label><button className="button primary search-button" type="submit" disabled={loading}><Search size={19} />{loading ? 'Searching…' : 'Find a ride'}</button></form>}
        {notice && <div className="notice" role="status"><CheckCircle2 size={18} />{notice}<button className="icon-button" aria-label="Dismiss notification" onClick={() => setNotice('')}><X size={17} /></button></div>}{error && modal !== 'offer' && <div className="inline-alert" role="alert"><AlertCircle size={18} />{error}<button className="text-button" onClick={() => loadRides()}>Retry</button></div>}
        {!user ? <><div className="popular-label">POPULAR PICKUP AREAS <span>Find your familiar starting point</span></div><div className="popular-grid">{[{ name: 'Uppal Metro', tag: 'Metro to campus', className: 'metro' }, { name: 'Ghatkesar', tag: 'Closer to your classroom', className: 'town' }, { name: 'Pocharam', tag: 'Your neighbourhood connection', className: 'neighbourhood' }].map((area, i) => <button className="area-card" key={area.name} onClick={() => { setPickup(area.name); setAuthError(''); setModal('login'); }}><span className={`area-art ${area.className}`}><span className="area-road" /><span className="area-building building-one" /><span className="area-building building-two" /><span className="area-building building-three" /><MapPin size={28} /><span className="area-number">{i === 0 ? <Route size={18} /> : i === 1 ? <GraduationCap size={18} /> : <Leaf size={18} />}</span></span><span className="area-content"><strong>{area.name}</strong><span>{area.tag}</span></span><span className="area-plus"><Plus size={18} /></span></button>)}</div><p className="private-note"><LockKeyhole size={14} /> Sign in to see live rides. Student profiles and ride details stay within the college community.</p></>
          : <div className="live-results"><div className="results-heading"><span>{view === 'find' ? 'Available rides' : 'Rides you’re offering'}</span><button className="text-button" onClick={() => loadRides()} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''} />Refresh</button></div>{loading ? <div className="empty-state"><LoaderCircle className="spin" /><p>Finding your next connection…</p></div> : rides.length ? <div className="ride-grid">{rides.map(ride => renderRide(ride))}</div> : <div className="empty-state"><span className="empty-icon"><Bike size={32} /></span><h3>{view === 'find' ? 'Your next ride starts here.' : 'Got a spare seat?'}</h3><p>{view === 'find' ? 'No rides match this search yet. Try another area or date, or offer a ride.' : 'Post your commute and help someone get to campus.'}</p><button className="button secondary" onClick={offerRide}><Plus size={17} />Offer a ride</button></div>}{view === 'mine' && <><div className="results-heading"><span>Your requests & bookings</span></div>{requests.some(r => r.passenger_id === user.id) ? <div className="ride-grid">{requests.filter(r => r.passenger_id === user.id && r.rides).map(r => renderRide(r.rides!, r))}</div> : <div className="empty-state compact"><p>Your ride requests will appear here.</p><button className="text-button" onClick={() => setView('find')}>Find a ride</button></div>}</>}</div>}
      </div></section>
      <section className="container how-section" id="how-it-works"><div className="section-heading"><div><span className="eyebrow">LESS PLANNING. MORE POOLING.</span><h2>Your ride, in three simple steps.</h2></div><span className="how-note">A small change to your daily routine.</span></div><div className="steps-grid"><article><span className="step-icon"><GraduationCap size={26} /></span><h3>Come as a classmate.</h3><p>Sign in with your Anurag Google account. Your college email keeps the community connected.</p></article><article><span className="step-icon"><Route size={26} /></span><h3>Find your way together.</h3><p>Pick your route and time. Request a seat, or offer one on a journey you’re already making.</p></article><article><span className="step-icon"><Bike size={26} /></span><h3>Meet. Helmet on. Let’s go.</h3><p>Once the driver accepts, meet at your pickup point and share the ride to your destination.</p></article></div></section>
      <section className="container community-callout"><div className="callout-art"><Bike size={64} /><span>+1</span></div><div><span className="eyebrow">A SPARE SEAT CAN MAKE SOMEONE’S DAY</span><h2>Already heading to campus?</h2><p>Take a classmate along. Make the everyday a little better.</p></div><button className="button lime" onClick={offerRide}><Plus size={18} />Offer a ride</button></section>
      <section className="container faq-section"><div><span className="eyebrow">BEFORE YOU HOP ON</span><h2>A few things<br />worth knowing.</h2><p>Keep it simple. Keep it considerate.</p></div><div className="faq-list">{[
        ['Who can join CampusPool?', 'Anyone with a verified @anurag.edu.in Google account can sign in. Personal Gmail accounts and other college domains are not accepted. College email verification does not verify driving ability.'],
        ['How does my roll number work?', 'Your college ID is taken from the part before @ in your verified college email. For example, 24eg105p59@anurag.edu.in becomes 24EG105P59. You don’t need to enter a password or claim a roll number manually.'],
        ['Is my seat confirmed as soon as I request?', 'No. A request becomes a confirmed seat only when the driver accepts it. Check My rides for the current status. Each bike has room for one passenger.'],
        ['Do I need to pay for a ride?', 'This first version supports free rides. There is no payment collection or platform fee.'],
        ['What should I bring?', 'Bring a suitable helmet unless the driver explicitly offers a spare. Meet at the agreed public pickup point, check the person and bike, and cancel if you feel uncomfortable.'],
      ].map(([question, answer]) => <details key={question}><summary>{question}<Plus size={18} /></summary><p>{answer}</p></details>)}</div></section>
    </main>
    <footer className="site-footer"><div className="container footer-main"><a href="/" className="brand"><span className="brand-icon"><Bike size={23} /></span>campus<span>pool</span></a><p>Same destination. A better journey.</p><div><button onClick={() => setModal('guidelines')}>Community guidelines</button><button onClick={() => setModal('privacy')}>Privacy</button></div></div><div className="container footer-bottom"><span>An independent student project for the Anurag community.</span><span>Built for the everyday <Leaf size={13} /></span></div></footer>
    {modal === 'login' && <Modal title="Your campus. Your people." onClose={() => setModal(null)}><div className="login-modal-icon"><GraduationCap size={36} /></div><p className="modal-copy">Sign in with your college Google account to find a ride or share your spare seat.</p><div className="email-example"><ShieldCheck size={19} /><span>24eg105p59<strong>@anurag.edu.in</strong></span></div>{googleButton()}<p className="login-explainer">Only <strong>@anurag.edu.in</strong> accounts are allowed.<br />Personal Gmail accounts cannot sign in.</p>{authError && <div className="inline-alert" role="alert">{authError}</div>}{!isConfigured && <p className="setup-note"><Clock3 size={15} /> Google sign-in isn’t connected yet. The site owner must finish setup before you can sign in.</p>}<div className="modal-fineprint"><LockKeyhole size={14} /> Your Google password is never shared with CampusPool.</div></Modal>}
    {modal === 'offer' && user && <Modal title="Make room for a classmate." onClose={() => { if (!busy) { setModal(null); setError(''); } }}><p className="modal-copy">Post a journey you’re already making. One bike, one spare seat.</p><form onSubmit={submitOffer} className="offer-form"><label>Direction<select name="direction" defaultValue="to"><option value="to">To campus</option><option value="from">From campus</option></select></label><label>Other pickup / drop-off point<select name="location" required defaultValue=""><option disabled value="">Choose a meeting point</option>{PICKUP_POINTS.filter(p => p !== CAMPUS).map(p => <option key={p}>{p}</option>)}</select></label><div className="form-row"><label>Date<input name="date" type="date" required min={indiaDate()} defaultValue={indiaDate()} /></label><label>Departure time (IST)<input name="time" type="time" required /></label></div><label>Helmet arrangement<select name="helmet"><option value="no">Passenger brings their own</option><option value="yes">I can provide a spare helmet</option></select></label><label>Meeting details <span className="optional">optional</span><textarea name="notes" maxLength={280} rows={3} placeholder="For example: meet near the metro exit. Please be on time." /></label><label className="checkbox-label"><input type="checkbox" name="attested" required /><span>I have a valid driving licence, permission to use this roadworthy and insured bike, and will carry only one passenger with a helmet.</span></label><p className="form-hint">Free rides only. Don’t include a phone number or home address in public notes.</p>{error && <div className="inline-alert" role="alert">{error}</div>}<button className="button primary full" disabled={Boolean(busy)} type="submit">{busy === 'offer' ? 'Posting your ride…' : 'Post my ride'}</button></form></Modal>}
    {modal === 'privacy' && <Modal title="Your privacy matters." onClose={() => setModal(null)}><div className="prose"><p>Google shares your account identity, name, and email to let us check your college domain. We never receive your Google password or access your inbox.</p><p>Only eligible signed-in members can view live ride listings. Your full email and college ID are not shown on ride cards. Requests are visible only to their passenger and driver.</p><p>Ride details, requests, and your display name are stored with the app’s database provider. We do not collect continuous location or payment details.</p><p>This is an independent student project. Before a campus pilot, the operator must publish a support contact and retention/deletion policy. Do not upload identity documents or sensitive personal information here.</p></div></Modal>}
    {modal === 'guidelines' && <Modal title="A good ride starts with respect." onClose={() => setModal(null)}><div className="prose"><p><strong>Be who you say you are.</strong> Use your own college account. Email verification confirms the account domain, not someone’s driving skills.</p><p><strong>Make safety a habit.</strong> Wear helmets, meet at public places, carry one passenger, and use a licensed driver and suitable vehicle.</p><p><strong>Respect each other’s time.</strong> Request only rides you plan to take. Cancel promptly when plans change.</p><p><strong>Keep it considerate.</strong> No harassment, discrimination, spam, or sharing other people’s details.</p><p>CampusPool does not monitor rides or provide emergency response. In an emergency, contact local emergency services directly.</p></div></Modal>}
  </>;
}
