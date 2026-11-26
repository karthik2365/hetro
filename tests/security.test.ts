import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { isCollegeEmail, collegeId } from '../lib/domain';

const db = new PGlite();
const ids = {
  driver: '00000000-0000-0000-0000-000000000001',
  passenger: '00000000-0000-0000-0000-000000000002',
  other: '00000000-0000-0000-0000-000000000003',
  outsider: '00000000-0000-0000-0000-000000000004',
  spoof: '00000000-0000-0000-0000-000000000005',
  unverified: '00000000-0000-0000-0000-000000000006',
  secondDriver: '00000000-0000-0000-0000-000000000007',
};
async function asUser(id: string, provider='google') {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({sub:id, app_metadata:{provider}})]);
  await db.exec('set role authenticated');
}
async function scalar<T>(sql: string, args: unknown[]=[]): Promise<T> {
  const result=await db.query<Record<string,T>>(sql,args);
  return Object.values(result.rows[0])[0];
}
let ride: string, request: string, secondRequest: string;
before(async () => {
  // Minimal Supabase Auth contract for running the REAL migration in PostgreSQL.
  await db.exec(`
    create role anon; create role authenticated; create role supabase_auth_admin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create table auth.identities (user_id uuid, provider text, identity_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid(),auth.jwt() to authenticated;
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/001_campuspool.sql',import.meta.url),'utf8'));
  for (const [name,id] of Object.entries(ids)) {
    const email = name==='outsider' ? '24eg105p59@gmail.com' : `${name}@anurag.edu.in`;
    const provider=name==='spoof' ? 'email' : 'google';
    await db.query('insert into auth.users values ($1,$2,now())',[id,email]);
    await db.query('insert into auth.identities values ($1,$2,$3)',[id,provider,JSON.stringify({email,email_verified:name!=='unverified',full_name:name})]);
  }
});
after(async()=>{await db.close();});

test('exact college domain, no lookalikes, whitespace, suffixes, or personal Gmail',()=>{
  assert.equal(isCollegeEmail('24eg105p59@anurag.edu.in'),true);
  assert.equal(collegeId('24eg105p59@anurag.edu.in'),'24EG105P59');
  assert.equal(isCollegeEmail('24EG105P59@ANURAG.EDU.IN'),true);
  for (const email of ['student@gmail.com','student@anurag.edu.in.evil.com','student@evil-anurag.edu.in','student@students.anurag.edu.in','@anurag.edu.in',' student@anurag.edu.in','student@@anurag.edu.in','student@anurag.edu.in\n',null]) assert.equal(isCollegeEmail(email),false, String(email));
});
test('signup hook rejects wrong domains and non-Google signups',async()=>{
  await db.exec('reset role');
  for (const [email,provider] of [['student@gmail.com','google'],['student@anurag.edu.in','email'],['student@anurag.edu.in.evil.com','google']]) {
    const result=await scalar<{error?:unknown}>('select public.before_user_created($1)',[JSON.stringify({user:{email,app_metadata:{provider}}})]);
    assert.ok(result.error);
  }
  assert.deepEqual(await scalar('select public.before_user_created($1)',[JSON.stringify({user:{email:'student@anurag.edu.in',app_metadata:{provider:'google'}}})]),{});
});
test('database independently denies outsider, unverified Google, forged email signup and wrong session provider',async()=>{
  for(const key of ['outsider','spoof','unverified'] as const){
    await asUser(ids[key]);
    assert.equal(await scalar('select public.can_access_campus()'),false);
    await assert.rejects(db.query('select public.ensure_profile()'),/College Google account required/);
    assert.equal(await scalar('select count(*)::int from public.rides'),0);
  }
  await asUser(ids.driver,'email');
  assert.equal(await scalar('select public.can_access_campus()'),false);
  await asUser(ids.driver);
  assert.equal(await scalar('select public.can_access_campus()'),true);
});
test('verified Google user creates ride; direct writes, past departures and missing attestation fail',async()=>{
  await asUser(ids.driver);
  await db.query('select public.ensure_profile()');
  await assert.rejects(db.query("insert into public.rides(driver_id,pickup,destination,departure_at) values ($1,'Uppal Metro','Anurag University · Main gate',now())",[ids.driver]),/permission denied/);
  await assert.rejects(db.query("select public.offer_ride('Uppal Metro','Anurag University · Main gate',now()-interval '1 hour','',false,true)"),/next 30 days/);
  await assert.rejects(db.query("select public.offer_ride('Uppal Metro','Anurag University · Main gate',now()+interval '1 day','',false,false)"),/driver requirements/);
  ride=await scalar("select public.offer_ride('Uppal Metro','Anurag University · Main gate',now()+interval '1 day','Meet at exit',true,true)");
  assert.ok(ride);
  await assert.rejects(db.query('select public.request_ride($1)',[ride]),/own ride/);
  await assert.rejects(db.query("select public.offer_ride('Pocharam','Anurag University · Main gate',now()+interval '1 day','',false,true)"),/already have a ride/);
});
test('passenger requests; other passengers cannot read requests or accept them',async()=>{
  await asUser(ids.passenger); request=await scalar('select public.request_ride($1)',[ride]);
  await assert.rejects(db.query('select public.request_ride($1)',[ride]),/already requested/);
  await assert.rejects(db.query('select public.respond_to_request($1,true)',[request]),/Only the ride driver/);
  await asUser(ids.other);
  assert.equal(await scalar('select count(*)::int from public.ride_requests'),0);
  secondRequest=await scalar('select public.request_ride($1)',[ride]);
  await assert.rejects(db.query('select public.cancel_request($1)',[request]),/Only the passenger/);
  await assert.rejects(db.query("select public.manage_ride($1,'cancel')",[ride]),/Only the driver/);
});
test('driver acceptance reserves exactly one seat and rejects competing requests',async()=>{
  await asUser(ids.driver);
  assert.equal(await scalar('select count(*)::int from public.ride_requests'),2);
  await db.query('select public.respond_to_request($1,true)',[request]);
  assert.equal(await scalar('select status from public.rides where id=$1',[ride]),'full');
  assert.equal(await scalar('select status from public.ride_requests where id=$1',[secondRequest]),'rejected');
  await assert.rejects(db.query('select public.respond_to_request($1,true)',[secondRequest]),/no longer available/);
  await assert.rejects(db.query("select public.manage_ride($1,'complete')",[ride]),/not available yet/);
});
test('database unique index prevents a second accepted seat independently of RPC',async()=>{
  await db.exec('reset role');
  await assert.rejects(db.query("update public.ride_requests set status='accepted' where id=$1",[secondRequest]),/unique constraint/);
});
test('passenger cannot be confirmed on overlapping rides',async()=>{
  await asUser(ids.secondDriver);
  const overlapping=await scalar<string>("select public.offer_ride('Pocharam','Anurag University · Main gate',now()+interval '1 day','',false,true)");
  await asUser(ids.passenger);
  const otherRequest=await scalar<string>('select public.request_ride($1)',[overlapping]);
  await asUser(ids.secondDriver);
  await assert.rejects(db.query('select public.respond_to_request($1,true)',[otherRequest]),/already has a ride/);
});
test('passenger cancellation releases seat; another passenger can be accepted',async()=>{
  await asUser(ids.passenger);
  await db.query('select public.cancel_request($1)',[request]);
  assert.equal(await scalar('select status from public.rides where id=$1',[ride]),'open');
  await asUser(ids.other);
  await db.query('select public.request_ride($1)',[ride]);
  await asUser(ids.driver);
  await db.query('select public.respond_to_request($1,true)',[secondRequest]);
  await db.query("select public.manage_ride($1,'cancel')",[ride]);
  assert.equal(await scalar('select status from public.rides where id=$1',[ride]),'cancelled');
  assert.equal(await scalar('select status from public.ride_requests where id=$1',[secondRequest]),'cancelled');
});
test('expired full ride can be completed only by its driver',async()=>{
  await asUser(ids.driver);
  const id=await scalar<string>("select public.offer_ride('Ghatkesar','Anurag University · Main gate',now()+interval '2 days','',false,true)");
  await asUser(ids.other); const req=await scalar<string>('select public.request_ride($1)',[id]);
  await asUser(ids.driver); await db.query('select public.respond_to_request($1,true)',[req]);
  await db.exec('reset role'); await db.query("update public.rides set departure_at=now()-interval '2 hours' where id=$1",[id]);
  await asUser(ids.driver); await db.query("select public.manage_ride($1,'complete')",[id]);
  assert.equal(await scalar('select status from public.rides where id=$1',[id]),'completed');
  assert.equal(await scalar('select status from public.ride_requests where id=$1',[req]),'completed');
});
test('anonymous callers cannot read tables or execute booking functions',async()=>{
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from public.rides'),/permission denied/);
  await assert.rejects(db.query('select public.request_ride($1)',[ride]),/permission denied/);
});
