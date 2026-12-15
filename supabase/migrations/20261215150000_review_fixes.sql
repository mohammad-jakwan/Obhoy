-- Obhoy v2: fixes from the code review of 15 Dec 2026. Each one has a check
-- in supabase/tests/obhoy_checks.sql (look for "review:").
--
-- 1. A bed hold only gives a bed back if accepting actually took one
--    (a hospital can accept with no free bed in that unit).
-- 2. The bed hold lasts at least until the ambulance reaches the hospital,
--    plus 15 minutes, so it can't run out while the patient is on the way.
-- 3. Asking for an ambulance again keeps the one already coming.
-- 4. Call-back numbers older than 30 days are wiped on every new report too,
--    not only when someone opens Radar.
-- 5. Reports are limited: at most 3 an hour from one phone number, and at
--    most 30 in 10 minutes from one sender (the server passes a one-way hash
--    of the sender's address, kept for a day). The sender limit is off in
--    demo mode, where every demo phone shares the venue's Wi-Fi, and the
--    made-up 0100 demo range is never limited.
-- 6. Timers are moved forward in the same order everywhere (oldest case
--    first), so two screens ticking at once can't deadlock each other.
--
-- On a Supabase project that was set up before this file existed, paste just
-- this file into the SQL Editor once.

alter table emergencies add column bed_taken boolean not null default false;

create table report_log (
  client text not null check (client ~ '^[0-9a-f]{64}$'),
  at timestamptz not null
);
create index report_log_client_idx on report_log (client, at);
alter table report_log enable row level security;
revoke all on report_log from anon, authenticated;

-- Give the ambulance its destination once a hospital accepts. It stays busy
-- for the whole trip plus 45 minutes.
create or replace function obhoy_route_ambulance(e_id uuid) returns void
language plpgsql as $$
declare
  v_e emergencies;
  v_a ambulances;
  v_h hospitals;
  v_now timestamptz := obhoy_now();
  v_leave timestamptz;
  v_km double precision;
  v_min double precision;
  v_arrive timestamptz;
begin
  select * into v_e from emergencies where id = e_id;
  if v_e.ambulance_id is null or v_e.accepted_hospital_id is null then
    return;
  end if;
  select * into v_a from ambulances where id = v_e.ambulance_id for update;
  if v_a.emergency_id is distinct from e_id or v_a.trip is null then
    return;
  end if;
  select * into v_h from hospitals where id = v_e.accepted_hospital_id;
  v_leave := greatest((v_a.trip->>'pickup_at')::timestamptz, v_now);
  v_km := obhoy_km(v_e.lat, v_e.lng, v_h.lat, v_h.lng);
  v_min := obhoy_travel_min(v_km);
  v_arrive := v_leave + make_interval(secs => v_min * 60);
  update ambulances
    set trip = v_a.trip || jsonb_build_object(
          'to', jsonb_build_object('lat', v_h.lat, 'lng', v_h.lng, 'hospital_id', v_h.id),
          'leave_at', v_leave, 'arrive_at', v_arrive, 'to_km', round(v_km::numeric, 2)),
        busy_until = v_arrive + interval '45 minutes'
    where id = v_a.id;
  -- Keep the bed until the patient can be there.
  update emergencies set hold_until = greatest(hold_until, v_arrive + interval '15 minutes')
    where id = e_id and status = 'accepted' and hold_until is not null;
  perform obhoy_event(e_id, 'ambulance_destination',
    jsonb_build_object('code', v_a.code, 'hospital_id', v_h.id, 'arrive_at', v_arrive));
end $$;

-- Send an ambulance: the nearest free one within 40 km, or the one the family
-- chose. A previously assigned ambulance is released.
create or replace function obhoy_assign_ambulance(e_id uuid, want_code text, chosen_by text) returns jsonb
language plpgsql as $$
declare
  v_e emergencies;
  v_a ambulances;
  v_now timestamptz := obhoy_now();
  v_km double precision;
  v_eta double precision;
  v_pickup timestamptz;
  v_trip jsonb;
begin
  select * into v_e from emergencies where id = e_id for update;
  if want_code is null and v_e.ambulance_id is not null then
    select * into v_a from ambulances
      where id = v_e.ambulance_id and emergency_id = e_id and busy_until > v_now;
    if found then
      return jsonb_build_object('ok', true, 'code', v_a.code, 'eta_min', v_a.trip->'eta_min', 'unchanged', true);
    end if;
  end if;
  if want_code is not null then
    select * into v_a from ambulances
      where code = want_code and (busy_until is null or busy_until <= v_now)
      for update;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'not_free');
    end if;
  else
    select am.* into v_a from ambulances am
      where (am.busy_until is null or am.busy_until <= v_now)
      order by obhoy_km(am.base_lat, am.base_lng, v_e.lat, v_e.lng), am.code
      limit 1
      for update skip locked;
    if not found then
      perform obhoy_event(e_id, 'no_ambulance', '{}'::jsonb);
      return jsonb_build_object('ok', false, 'error', 'no_free_ambulance');
    end if;
  end if;

  v_km := obhoy_km(v_a.base_lat, v_a.base_lng, v_e.lat, v_e.lng);
  if v_km > 40 then
    perform obhoy_event(e_id, 'no_ambulance', jsonb_build_object('nearest_km', round(v_km::numeric, 1)));
    return jsonb_build_object('ok', false, 'error', 'too_far', 'km', round(v_km::numeric, 1));
  end if;

  if v_e.ambulance_id is not null and v_e.ambulance_id <> v_a.id then
    update ambulances set busy_until = v_now, emergency_id = null, trip = null
      where id = v_e.ambulance_id and emergency_id = e_id;
  end if;

  v_eta := obhoy_travel_min(v_km);
  v_pickup := v_now + make_interval(secs => v_eta * 60);
  v_trip := jsonb_build_object(
    'from', jsonb_build_object('lat', v_a.base_lat, 'lng', v_a.base_lng),
    'patient', jsonb_build_object('lat', v_e.lat, 'lng', v_e.lng),
    'depart_at', v_now, 'pickup_at', v_pickup,
    'km', round(v_km::numeric, 2), 'eta_min', round(v_eta::numeric, 1));
  update ambulances
    set emergency_id = e_id, trip = v_trip, busy_until = v_pickup + interval '45 minutes'
    where id = v_a.id;
  update emergencies set ambulance_id = v_a.id where id = e_id;
  perform obhoy_event(e_id, 'ambulance_sent',
    jsonb_build_object('code', v_a.code, 'eta_min', round(v_eta::numeric, 1), 'chosen_by', chosen_by));
  if v_e.accepted_hospital_id is not null then
    perform obhoy_route_ambulance(e_id);
  end if;
  return jsonb_build_object('ok', true, 'code', v_a.code, 'eta_min', round(v_eta::numeric, 1));
end $$;

-- Move one emergency forward in time: a round that ran out of time asks the
-- next round; a bed hold that ran out releases the bed. Timers advance when
-- anyone looks (family, Triage, Radar), so no background worker is needed.
create or replace function obhoy_tick(e_id uuid) returns jsonb
language plpgsql as $$
declare
  v_e emergencies;
  v_now timestamptz := obhoy_now();
  v_touched text[] := '{}';
  v_res jsonb;
begin
  select * into v_e from emergencies where id = e_id for update;
  if not found then
    return jsonb_build_object('changed', false);
  end if;

  if v_e.status = 'asking' and v_e.round_deadline is not null and v_now >= v_e.round_deadline then
    select coalesce(array_agg(hospital_id), '{}') into v_touched
      from requests where emergency_id = e_id and round = v_e.round and status = 'waiting';
    update requests set status = 'timed_out', answered_at = v_now
      where emergency_id = e_id and round = v_e.round and status = 'waiting';
    perform obhoy_event(e_id, 'round_timed_out', jsonb_build_object('round', v_e.round, 'hospitals', to_jsonb(v_touched)));
    v_res := obhoy_ask_next_round(e_id);
    v_touched := v_touched || array(select jsonb_array_elements_text(v_res->'asked'));
    return jsonb_build_object('changed', true, 'code', v_e.code, 'hospitals', to_jsonb(v_touched));
  end if;

  if v_e.status = 'accepted' and v_e.hold_until is not null and v_now >= v_e.hold_until and v_e.arrived_at is null then
    update emergencies set status = 'hold_expired', closed_at = v_now, bed_taken = false where id = e_id;
    if v_e.bed_taken then
      update hospital_units set free_beds = least(free_beds + 1, total_beds), updated_at = v_now
        where hospital_id = v_e.accepted_hospital_id and unit = v_e.accepted_unit;
    end if;
    perform obhoy_event(e_id, 'hold_expired', jsonb_build_object('hospital_id', v_e.accepted_hospital_id));
    return jsonb_build_object('changed', true, 'code', v_e.code, 'hospitals', jsonb_build_array(v_e.accepted_hospital_id));
  end if;

  return jsonb_build_object('changed', false);
end $$;

create or replace function obhoy_wipe_old_phones() returns void
language sql as $$
  update emergencies set phone = null
    where phone is not null and created_at < obhoy_now() - interval '30 days'
$$;


-- Tick every emergency whose timer has run out, and wipe call-back numbers
-- older than 30 days. Returns what changed, so the server can broadcast it.
create or replace function obhoy_tick_due() returns jsonb
language plpgsql as $$
declare
  v_now timestamptz := obhoy_now();
  v_id uuid;
  v_tk jsonb;
  v_changed jsonb := '[]'::jsonb;
begin
  for v_id in
    select id from emergencies
    where (status = 'asking' and round_deadline <= v_now)
       or (status = 'accepted' and hold_until <= v_now and arrived_at is null)
    order by created_at, id
  loop
    v_tk := obhoy_tick(v_id);
    if (v_tk->>'changed')::boolean then
      v_changed := v_changed || jsonb_build_array(v_tk);
    end if;
  end loop;
  perform obhoy_wipe_old_phones();
  return v_changed;
end $$;

create or replace function api_create_emergency(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_now timestamptz := obhoy_now();
  v_demo boolean := coalesce((obhoy_setting('demo_mode'))::boolean, false);
  v_id uuid;
  v_code text := coalesce(nullif(p->>'code', ''), substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  v_match text := coalesce(p->>'match', 'none');
  v_red boolean := coalesce((p->>'red')::boolean, false);
  v_area text := nullif(p->>'area_id', '');
  v_district text;
  v_lat double precision;
  v_lng double precision;
  v_amb jsonb;
  v_round jsonb;
  v_phone text := p->>'phone';
  v_client text := nullif(p->>'client', '');
begin
  if coalesce((p->>'consent')::boolean, false) is not true then
    raise exception 'bad_input: consent is required';
  end if;
  if v_match not in ('full', 'partial', 'none') then
    raise exception 'bad_input: match';
  end if;
  if v_match <> 'none' and jsonb_array_length(coalesce(p->'plan', '[]'::jsonb)) = 0 then
    raise exception 'bad_input: a plan is needed unless match is none';
  end if;
  if jsonb_array_length(coalesce(p->'plan', '[]'::jsonb)) > 9 then
    raise exception 'bad_input: at most 9 hospitals (3 rounds of 3)';
  end if;

  if v_area is not null then
    select a.district_id, a.lat, a.lng into v_district, v_lat, v_lng from areas a where a.id = v_area;
    if not found then
      raise exception 'bad_input: unknown area';
    end if;
  end if;
  v_lat := coalesce((p->>'lat')::double precision, v_lat);
  v_lng := coalesce((p->>'lng')::double precision, v_lng);
  v_district := coalesce(nullif(p->>'district_id', ''), v_district);
  if v_lat is null or v_lng is null or v_lat not between 20 and 27 or v_lng not between 87 and 93 then
    raise exception 'bad_input: location must be in Bangladesh';
  end if;

  perform obhoy_wipe_old_phones();
  if v_client is not null and not v_demo then
    delete from report_log where at < v_now - interval '1 day';
    if (select count(*) from report_log where client = v_client and at > v_now - interval '10 minutes') >= 30 then
      return jsonb_build_object('ok', false, 'error', 'too_many');
    end if;
    insert into report_log (client, at) values (v_client, v_now);
  end if;
  if v_phone is not null and v_phone !~ '^0100' and (select count(*) from emergencies
       where phone = v_phone and created_at > v_now - interval '1 hour') >= 3 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  insert into emergencies (code, created_at, lang, type, type_source, ai, urgency, danger, red, bleeding,
                           blood_group, area_id, district_id, lat, lng, phone, consent_at, demo_mode,
                           round_seconds, status, match, plan, skipped, nearest_er, t_max,
                           closed_reason, closed_at)
  values (v_code, v_now, p->>'lang', p->>'type', coalesce(nullif(p->>'type_source', ''), 'tile'), nullif(p->'ai', 'null'::jsonb),
          nullif(p->>'urgency', ''), coalesce(p->'danger', '{}'::jsonb), v_red,
          coalesce((p->>'bleeding')::boolean, false), nullif(p->>'blood_group', ''), v_area, v_district,
          v_lat, v_lng, v_phone, v_now, v_demo, case when v_demo then 20 else 180 end,
          case when v_match = 'none' then 'no_hospital' else 'asking' end, v_match,
          coalesce(p->'plan', '[]'::jsonb), coalesce(p->'skipped', '[]'::jsonb), nullif(p->'nearest_er', 'null'::jsonb),
          (p->>'t_max')::real,
          case when v_match = 'none' then 'no_hospital_40km' end,
          case when v_match = 'none' then v_now end)
  returning id into v_id;

  perform obhoy_event(v_id, 'reported', jsonb_build_object('type', p->>'type', 'red', v_red, 'match', v_match));
  if v_red then
    v_amb := obhoy_assign_ambulance(v_id, null, 'auto');
  end if;
  if v_match = 'none' then
    perform obhoy_event(v_id, 'no_hospital', '{}'::jsonb);
  else
    v_round := obhoy_ask_next_round(v_id);
  end if;

  return jsonb_build_object(
    'ok', true, 'code', v_code,
    'status', (select status from emergencies where id = v_id),
    'asked', coalesce(v_round->'asked', '[]'::jsonb),
    'ambulance', v_amb);
end $$;

create or replace function api_desk_view(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_h hospitals;
  v_now timestamptz := obhoy_now();
  v_id uuid;
  v_tk jsonb;
  v_ticked jsonb := '[]'::jsonb;
begin
  select * into v_h from hospitals where id = p->>'hospital_id';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  for v_id in
    select e.id from emergencies e
    where exists (select 1 from requests r where r.emergency_id = e.id and r.hospital_id = v_h.id)
      and ((e.status = 'asking' and e.round_deadline <= v_now)
        or (e.status = 'accepted' and e.hold_until <= v_now and e.arrived_at is null))
    order by e.created_at, e.id
  loop
    v_tk := obhoy_tick(v_id);
    if (v_tk->>'changed')::boolean then
      v_ticked := v_ticked || jsonb_build_array(v_tk);
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'now', v_now,
    'demo_mode', coalesce((obhoy_setting('demo_mode'))::boolean, false),
    'ticked', v_ticked,
    'hospital', obhoy_hospital_full(v_h),
    'incoming', (select coalesce(jsonb_agg(obhoy_desk_item(r) order by r.sent_at), '[]'::jsonb)
                 from requests r where r.hospital_id = v_h.id and r.status = 'waiting'),
    'accepted', (select coalesce(jsonb_agg(obhoy_desk_item(r) order by r.answered_at), '[]'::jsonb)
                 from requests r join emergencies e on e.id = r.emergency_id
                 where r.hospital_id = v_h.id and r.status = 'accepted' and e.status in ('accepted', 'hold_expired')),
    'recent', (select coalesce(jsonb_agg(obhoy_desk_item(x) order by coalesce(x.answered_at, x.sent_at) desc), '[]'::jsonb)
               from (select r.* from requests r join emergencies e on e.id = r.emergency_id
                     where r.hospital_id = v_h.id
                       and r.sent_at > v_now - interval '24 hours'
                       and r.status <> 'waiting'
                       and not (r.status = 'accepted' and e.status in ('accepted', 'hold_expired'))
                     order by coalesce(r.answered_at, r.sent_at) desc
                     limit 20) x));
end $$;

create or replace function api_desk_accept(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_r requests;
  v_e emergencies;
  v_now timestamptz := obhoy_now();
  v_doc text := btrim(coalesce(p->>'doctor_name', ''));
  v_others text[];
  v_hold timestamptz;
  v_unit text;
  v_took integer;
begin
  if length(v_doc) < 2 or length(v_doc) > 80 then
    return jsonb_build_object('ok', false, 'error', 'doctor_name');
  end if;
  select * into v_r from requests where id = (p->>'request_id')::uuid and hospital_id = p->>'hospital_id';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  perform obhoy_tick(v_r.emergency_id);
  select * into v_e from emergencies where id = v_r.emergency_id for update;
  select * into v_r from requests where id = v_r.id;
  if v_e.status <> 'asking' then
    return jsonb_build_object('ok', false,
      'error', case when v_e.accepted_hospital_id is not null and v_e.accepted_hospital_id <> v_r.hospital_id
                    then 'already_taken' else 'closed' end);
  end if;
  if v_r.status <> 'waiting' then
    return jsonb_build_object('ok', false, 'error', 'not_waiting');
  end if;

  v_hold := v_now + interval '30 minutes';
  update requests set status = 'accepted', answered_at = v_now, doctor_name = v_doc where id = v_r.id;
  select coalesce(array_agg(hospital_id), '{}') into v_others
    from requests where emergency_id = v_e.id and status = 'waiting';
  update requests set status = 'withdrawn', answered_at = v_now
    where emergency_id = v_e.id and status = 'waiting';
  v_unit := coalesce(v_r.unit,
    (select u.unit from hospital_units u where u.hospital_id = v_r.hospital_id
     order by (u.unit = 'emergency') desc, u.free_beds desc limit 1));
  update emergencies
    set status = 'accepted', accepted_hospital_id = v_r.hospital_id, accepted_unit = v_unit,
        accepted_at = v_now, doctor_name = v_doc, hold_until = v_hold, round_deadline = null
    where id = v_e.id;
  update hospital_units set free_beds = free_beds - 1, updated_at = v_now
    where hospital_id = v_r.hospital_id and unit = v_unit and free_beds > 0;
  get diagnostics v_took = row_count;
  update emergencies set bed_taken = v_took > 0 where id = v_e.id;
  perform obhoy_event(v_e.id, 'accepted', jsonb_build_object('hospital_id', v_r.hospital_id,
    'doctor_name', v_doc, 'hold_until', v_hold, 'unit', v_unit));
  if array_length(v_others, 1) > 0 then
    perform obhoy_event(v_e.id, 'withdrawn', jsonb_build_object('hospitals', to_jsonb(v_others)));
  end if;
  perform obhoy_route_ambulance(v_e.id);
  select hold_until into v_hold from emergencies where id = v_e.id;
  return jsonb_build_object('ok', true, 'code', v_e.code, 'hold_until', v_hold,
    'hospitals', to_jsonb(v_others || v_r.hospital_id));
end $$;

create or replace function api_desk_arrived(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_r requests;
  v_e emergencies;
  v_now timestamptz := obhoy_now();
  v_took integer := 0;
begin
  select * into v_r from requests
    where id = (p->>'request_id')::uuid and hospital_id = p->>'hospital_id' and status = 'accepted';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  select * into v_e from emergencies where id = v_r.emergency_id for update;
  if v_e.status not in ('accepted', 'hold_expired') or v_e.accepted_hospital_id <> v_r.hospital_id then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  if v_e.status = 'hold_expired' then
    -- The hold had already released the bed; the patient takes one again.
    update hospital_units set free_beds = free_beds - 1, updated_at = v_now
      where hospital_id = v_e.accepted_hospital_id and unit = v_e.accepted_unit and free_beds > 0;
    get diagnostics v_took = row_count;
  end if;
  update emergencies set status = 'arrived', arrived_at = v_now, closed_at = v_now,
      bed_taken = case when v_e.status = 'hold_expired' then v_took > 0 else bed_taken end
    where id = v_e.id;
  perform obhoy_event(v_e.id, 'arrived', jsonb_build_object('hospital_id', v_r.hospital_id));
  return jsonb_build_object('ok', true, 'code', v_e.code, 'hospitals', jsonb_build_array(v_r.hospital_id));
end $$;

-- Lock the new and changed functions down like the rest.
revoke all on function obhoy_wipe_old_phones() from public;
do $$
declare
  v_fn record;
begin
  for v_fn in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'api\_%' or p.proname like 'obhoy\_%')
  loop
    execute format('revoke all on function %s from public', v_fn.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', v_fn.sig);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on function %s from authenticated', v_fn.sig);
    end if;
    if v_fn.proname like 'api\_%' and exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', v_fn.sig);
    end if;
  end loop;
end $$;
