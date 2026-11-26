-- Run once in a NEW Supabase project's SQL editor. See SETUP.md.
begin;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Read identity data maintained by Supabase Auth, never user-editable metadata.
create function private.has_college_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join auth.identities i on i.user_id = u.id
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and lower(u.email) ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@anurag[.]edu[.]in$'
      and i.provider = 'google'
      and lower(i.identity_data->>'email') = lower(u.email)
      and i.identity_data->>'email_verified' = 'true'
      and (select auth.jwt()->'app_metadata'->>'provider') = 'google'
  );
$$;
revoke all on function private.has_college_access() from public, anon;
grant execute on function private.has_college_access() to authenticated;

create function public.can_access_campus() returns boolean
language sql stable security invoker set search_path = '' as $$
  select private.has_college_access();
$$;

-- Enable this in Authentication > Hooks > Before User Created.
create function public.before_user_created(event jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if coalesce(lower(event->'user'->>'email'), '') !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@anurag[.]edu[.]in$'
     or coalesce(event->'user'->'app_metadata'->>'provider', '') <> 'google' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Only @anurag.edu.in college Google accounts can join CampusPool.'));
  end if;
  return '{}'::jsonb;
end;
$$;
revoke all on function public.before_user_created(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.before_user_created(jsonb) to supabase_auth_admin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 80),
  created_at timestamptz not null default now()
);
create table public.rides (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  pickup text not null,
  destination text not null,
  departure_at timestamptz not null,
  notes text not null default '' check (length(notes) <= 280),
  helmet boolean not null default false,
  driver_attested_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'full', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  check (pickup <> destination),
  check ((pickup = 'Anurag University · Main gate') <> (destination = 'Anurag University · Main gate')),
  check (pickup in ('Uppal Metro','Ghatkesar','Pocharam','ECIL Cross Roads','Boduppal','Peerzadiguda','Narapally','Anurag University · Main gate')),
  check (destination in ('Uppal Metro','Ghatkesar','Pocharam','ECIL Cross Roads','Boduppal','Peerzadiguda','Narapally','Anurag University · Main gate'))
);
create table public.ride_requests (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  passenger_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled','completed')),
  created_at timestamptz not null default now(),
  unique(ride_id, passenger_id)
);
-- A second line of defense even if a future code change skips the locking rule.
create unique index one_passenger_per_ride on public.ride_requests(ride_id) where status in ('accepted','completed');
create index rides_search on public.rides(status, departure_at);
create index rides_driver on public.rides(driver_id);
create index requests_passenger on public.ride_requests(passenger_id);

alter table public.profiles enable row level security;
alter table public.rides enable row level security;
alter table public.ride_requests enable row level security;
revoke all on public.profiles, public.rides, public.ride_requests from anon, authenticated;
grant select on public.profiles, public.rides, public.ride_requests to authenticated;
-- Do not grant table writes: mutations must use the checked transactional RPCs.
create policy college_profiles on public.profiles for select to authenticated using ((select private.has_college_access()));
create policy college_rides on public.rides for select to authenticated using ((select private.has_college_access()));
create policy own_requests on public.ride_requests for select to authenticated using (
  (select private.has_college_access()) and (
    passenger_id = (select auth.uid()) or exists(select 1 from public.rides r where r.id = ride_id and r.driver_id = (select auth.uid()))
  )
);

create function public.ensure_profile() returns void
language plpgsql security definer set search_path = '' as $$
declare display text;
begin
  if not private.has_college_access() then raise exception 'College Google account required.' using errcode = '42501'; end if;
  select left(coalesce(nullif(i.identity_data->>'full_name',''), nullif(i.identity_data->>'name',''), split_part(u.email,'@',1)),80)
    into display from auth.users u join auth.identities i on i.user_id = u.id
    where u.id = auth.uid() and i.provider = 'google' limit 1;
  insert into public.profiles(id, display_name) values (auth.uid(), display)
    on conflict (id) do update set display_name = excluded.display_name;
end;
$$;

create function public.offer_ride(p_pickup text, p_destination text, p_departure timestamptz, p_notes text, p_helmet boolean, p_attested boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if not private.has_college_access() then raise exception 'College Google account required.' using errcode = '42501'; end if;
  if p_attested is distinct from true then raise exception 'Please confirm the driver requirements.'; end if;
  if p_departure is null or p_departure <= now() or p_departure > now() + interval '30 days' then raise exception 'Choose a departure within the next 30 days.'; end if;
  perform public.ensure_profile();
  -- Small campus pilot: serialize scheduling decisions, keeping correctness simple.
  perform pg_advisory_xact_lock(74105259);
  if (select count(*) from public.rides where driver_id = auth.uid() and status in ('open','full') and departure_at > now()) >= 10 then
    raise exception 'You can have up to 10 upcoming ride offers.';
  end if;
  if exists(select 1 from public.rides r where r.driver_id = auth.uid() and r.status in ('open','full') and abs(extract(epoch from r.departure_at - p_departure)) < 3600)
    or exists(select 1 from public.ride_requests q join public.rides r on r.id = q.ride_id where q.passenger_id = auth.uid() and q.status = 'accepted' and r.status = 'full' and abs(extract(epoch from r.departure_at - p_departure)) < 3600) then
    raise exception 'You already have a ride within one hour of this departure.';
  end if;
  insert into public.rides(driver_id,pickup,destination,departure_at,notes,helmet)
    values(auth.uid(),p_pickup,p_destination,p_departure,coalesce(p_notes,''),coalesce(p_helmet,false)) returning id into result;
  return result;
end;
$$;

create function public.request_ride(p_ride uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare ride public.rides; result uuid;
begin
  if not private.has_college_access() then raise exception 'College Google account required.' using errcode = '42501'; end if;
  perform public.ensure_profile();
  select * into ride from public.rides where id = p_ride for update;
  if not found or ride.status <> 'open' or ride.departure_at <= now() then raise exception 'This ride is no longer available.'; end if;
  if ride.driver_id = auth.uid() then raise exception 'You cannot request your own ride.'; end if;
  if (select count(*) from public.ride_requests q join public.rides r on r.id=q.ride_id where q.passenger_id=auth.uid() and q.status='pending' and r.departure_at > now()) >= 10 then raise exception 'You can have up to 10 pending ride requests.'; end if;
  insert into public.ride_requests(ride_id,passenger_id) values(p_ride,auth.uid())
    on conflict (ride_id,passenger_id) do update set status='pending', created_at=now()
    where ride_requests.status in ('cancelled','rejected') returning id into result;
  if result is null then raise exception 'You have already requested this ride.'; end if;
  return result;
end;
$$;

create function public.respond_to_request(p_request uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare ride public.rides; req public.ride_requests;
begin
  if not private.has_college_access() then raise exception 'College Google account required.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(74105259);
  select r.* into ride from public.rides r join public.ride_requests q on q.ride_id = r.id where q.id=p_request for update of r;
  if not found or ride.driver_id <> auth.uid() then raise exception 'Only the ride driver can respond.' using errcode='42501'; end if;
  select * into req from public.ride_requests where id=p_request for update;
  if req.status <> 'pending' or ride.status <> 'open' or ride.departure_at <= now() then raise exception 'This request is no longer available.'; end if;
  if p_accept is true then
    if exists(select 1 from public.rides r where r.driver_id=req.passenger_id and r.status in ('open','full') and abs(extract(epoch from r.departure_at - ride.departure_at)) < 3600)
      or exists(select 1 from public.ride_requests q join public.rides r on r.id=q.ride_id where q.passenger_id=req.passenger_id and q.status='accepted' and r.status='full' and abs(extract(epoch from r.departure_at - ride.departure_at)) < 3600) then
      raise exception 'This passenger already has a ride within one hour of departure.';
    end if;
    update public.ride_requests set status='accepted' where id=p_request;
    update public.ride_requests set status='rejected' where ride_id=ride.id and id<>p_request and status='pending';
    update public.rides set status='full' where id=ride.id;
  else
    update public.ride_requests set status='rejected' where id=p_request;
  end if;
end;
$$;

create function public.cancel_request(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare req public.ride_requests; ride public.rides;
begin
  if not private.has_college_access() then raise exception 'College Google account required.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(74105259);
  select r.* into ride from public.rides r join public.ride_requests q on q.ride_id=r.id where q.id=p_request for update of r;
  select * into req from public.ride_requests where id=p_request for update;
  if not found or req.passenger_id<>auth.uid() then raise exception 'Only the passenger can cancel this request.' using errcode='42501'; end if;
  if req.status not in ('pending','accepted') or ride.status not in ('open','full') then raise exception 'This request cannot be cancelled.'; end if;
  update public.ride_requests set status='cancelled' where id=p_request;
  if req.status='accepted' then update public.rides set status='open' where id=ride.id; end if;
end;
$$;

create function public.manage_ride(p_ride uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare ride public.rides;
begin
  if not private.has_college_access() then raise exception 'College Google account required.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(74105259);
  select * into ride from public.rides where id=p_ride for update;
  if not found or ride.driver_id<>auth.uid() then raise exception 'Only the driver can manage this ride.' using errcode='42501'; end if;
  if ride.status not in ('open','full') then raise exception 'This ride is already closed.'; end if;
  if p_action='cancel' then
    update public.rides set status='cancelled' where id=p_ride;
    update public.ride_requests set status='cancelled' where ride_id=p_ride and status in ('pending','accepted');
  elsif p_action='complete' and ride.status='full' and ride.departure_at <= now() then
    update public.rides set status='completed' where id=p_ride;
    update public.ride_requests set status='completed' where ride_id=p_ride and status='accepted';
  else raise exception 'This action is not available yet.';
  end if;
end;
$$;

revoke all on function public.can_access_campus(), public.ensure_profile(), public.offer_ride(text,text,timestamptz,text,boolean,boolean), public.request_ride(uuid), public.respond_to_request(uuid,boolean), public.cancel_request(uuid), public.manage_ride(uuid,text) from public, anon;
grant execute on function public.can_access_campus(), public.ensure_profile(), public.offer_ride(text,text,timestamptz,text,boolean,boolean), public.request_ride(uuid), public.respond_to_request(uuid,boolean), public.cancel_request(uuid), public.manage_ride(uuid,text) to authenticated;
commit;
