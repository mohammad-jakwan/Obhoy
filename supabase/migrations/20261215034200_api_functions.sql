-- Obhoy v2: the only way in. Every read and write the app makes is one of
-- these api_* functions. Each takes one jsonb argument and returns jsonb, so
-- the server calls them the same way on Supabase (PostgREST /rpc) and in
-- offline mode (PGlite). Only service_role may execute them.
--
-- Expected problems come back as {"ok": false, "error": "..."}; bad input
-- raises an exception and nothing is saved.

create or replace function api_areas(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return jsonb_build_object(
    'ok', true,
    'now', obhoy_now(),
    'demo_mode', coalesce((obhoy_setting('demo_mode'))::boolean, false),
    'districts', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name_bn', d.name_bn,
                    'name_en', d.name_en, 'lat', d.lat, 'lng', d.lng) order by d.id), '[]'::jsonb) from districts d),
    'areas', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'district_id', a.district_id,
                'name_bn', a.name_bn, 'name_en', a.name_en, 'lat', a.lat, 'lng', a.lng) order by a.sort, a.id), '[]'::jsonb)
              from areas a));
end $$;

-- Everything the matching code needs: every hospital with its beds, staff on
-- duty, equipment, blood and prices.
create or replace function api_snapshot(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return jsonb_build_object(
    'ok', true,
    'now', obhoy_now(),
    'demo_mode', coalesce((obhoy_setting('demo_mode'))::boolean, false),
    'hospitals', (select coalesce(jsonb_agg(obhoy_hospital_full(h) order by h.id), '[]'::jsonb) from hospitals h));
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

  insert into emergencies (code, created_at, lang, type, type_source, ai, urgency, danger, red, bleeding,
                           blood_group, area_id, district_id, lat, lng, phone, consent_at, demo_mode,
                           round_seconds, status, match, plan, skipped, nearest_er, t_max,
                           closed_reason, closed_at)
  values (v_code, v_now, p->>'lang', p->>'type', coalesce(nullif(p->>'type_source', ''), 'tile'), nullif(p->'ai', 'null'::jsonb),
          nullif(p->>'urgency', ''), coalesce(p->'danger', '{}'::jsonb), v_red,
          coalesce((p->>'bleeding')::boolean, false), nullif(p->>'blood_group', ''), v_area, v_district,
          v_lat, v_lng, p->>'phone', v_now, v_demo, case when v_demo then 20 else 180 end,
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

create or replace function api_family_view(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_e emergencies;
  v_tk jsonb;
  v_now timestamptz := obhoy_now();
begin
  select * into v_e from emergencies where code = p->>'code';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  v_tk := obhoy_tick(v_e.id);
  select * into v_e from emergencies where id = v_e.id;
  return jsonb_build_object(
    'ok', true,
    'now', v_now,
    'ticked', v_tk,
    'emergency', obhoy_emergency_public(v_e),
    'requests', (select coalesce(jsonb_agg(obhoy_request_public(r, v_e.type) order by r.round, r.rank), '[]'::jsonb)
                 from requests r where r.emergency_id = v_e.id),
    'ambulance', (select obhoy_ambulance_json(a, v_now) from ambulances a
                  where a.id = v_e.ambulance_id and a.emergency_id = v_e.id),
    'other_ambulances', (
      select coalesce(jsonb_agg(x.j order by x.km), '[]'::jsonb) from (
        select obhoy_ambulance_json(a, v_now) || jsonb_build_object(
                 'km', round(obhoy_km(a.base_lat, a.base_lng, v_e.lat, v_e.lng)::numeric, 2),
                 'eta_min', round(obhoy_travel_min(obhoy_km(a.base_lat, a.base_lng, v_e.lat, v_e.lng))::numeric, 1)) as j,
               obhoy_km(a.base_lat, a.base_lng, v_e.lat, v_e.lng) as km
        from ambulances a
        where (a.busy_until is null or a.busy_until <= v_now)
          and a.id is distinct from v_e.ambulance_id
          and obhoy_km(a.base_lat, a.base_lng, v_e.lat, v_e.lng) <= 40
        order by 2
        limit 3) x),
    'timeline', (select coalesce(jsonb_agg(jsonb_build_object('at', t.at, 'kind', t.kind, 'data', t.data)
                   order by t.at, t.id), '[]'::jsonb)
                 from timeline t where t.emergency_id = v_e.id));
end $$;

-- The family asks for an ambulance (a case that isn't red), or picks a
-- different free ambulance.
create or replace function api_request_ambulance(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_e emergencies;
begin
  select * into v_e from emergencies where code = p->>'code';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_e.status in ('arrived') then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  return obhoy_assign_ambulance(v_e.id, nullif(p->>'ambulance_code', ''), 'family');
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
    select distinct e.id from requests r join emergencies e on e.id = r.emergency_id
    where r.hospital_id = v_h.id
      and ((e.status = 'asking' and e.round_deadline <= v_now)
        or (e.status = 'accepted' and e.hold_until <= v_now and e.arrived_at is null))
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
  update hospital_units set free_beds = greatest(free_beds - 1, 0), updated_at = v_now
    where hospital_id = v_r.hospital_id and unit = v_unit;
  perform obhoy_event(v_e.id, 'accepted', jsonb_build_object('hospital_id', v_r.hospital_id,
    'doctor_name', v_doc, 'hold_until', v_hold, 'unit', v_unit));
  if array_length(v_others, 1) > 0 then
    perform obhoy_event(v_e.id, 'withdrawn', jsonb_build_object('hospitals', to_jsonb(v_others)));
  end if;
  perform obhoy_route_ambulance(v_e.id);
  return jsonb_build_object('ok', true, 'code', v_e.code, 'hold_until', v_hold,
    'hospitals', to_jsonb(v_others || v_r.hospital_id));
end $$;

create or replace function api_desk_redirect(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_r requests;
  v_e emergencies;
  v_now timestamptz := obhoy_now();
  v_reason text := btrim(coalesce(p->>'reason', ''));
  v_waiting integer;
  v_res jsonb;
  v_touched jsonb;
begin
  if length(v_reason) < 2 or length(v_reason) > 200 then
    return jsonb_build_object('ok', false, 'error', 'reason');
  end if;
  select * into v_r from requests where id = (p->>'request_id')::uuid and hospital_id = p->>'hospital_id';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  perform obhoy_tick(v_r.emergency_id);
  select * into v_e from emergencies where id = v_r.emergency_id for update;
  select * into v_r from requests where id = v_r.id;
  if v_r.status <> 'waiting' then
    return jsonb_build_object('ok', false, 'error', 'not_waiting');
  end if;

  update requests set status = 'redirected', answered_at = v_now, redirect_reason = v_reason where id = v_r.id;
  perform obhoy_event(v_e.id, 'redirected', jsonb_build_object('hospital_id', v_r.hospital_id, 'reason', v_reason));
  v_touched := jsonb_build_array(v_r.hospital_id);
  select count(*) into v_waiting from requests
    where emergency_id = v_e.id and round = v_e.round and status = 'waiting';
  if v_e.status = 'asking' and v_waiting = 0 then
    v_res := obhoy_ask_next_round(v_e.id);
    v_touched := v_touched || coalesce(v_res->'asked', '[]'::jsonb);
  end if;
  return jsonb_build_object('ok', true, 'code', v_e.code, 'hospitals', v_touched);
end $$;

create or replace function api_desk_arrived(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_r requests;
  v_e emergencies;
  v_now timestamptz := obhoy_now();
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
    update hospital_units set free_beds = greatest(free_beds - 1, 0), updated_at = v_now
      where hospital_id = v_e.accepted_hospital_id and unit = v_e.accepted_unit;
  end if;
  update emergencies set status = 'arrived', arrived_at = v_now, closed_at = v_now where id = v_e.id;
  perform obhoy_event(v_e.id, 'arrived', jsonb_build_object('hospital_id', v_r.hospital_id));
  return jsonb_build_object('ok', true, 'code', v_e.code, 'hospitals', jsonb_build_array(v_r.hospital_id));
end $$;

-- Triage's form: beds per unit, specialists on duty, working equipment,
-- blood stock, prices and ER load. Only the parts sent are changed.
create or replace function api_desk_update(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hid text := p->>'hospital_id';
  v_now timestamptz := obhoy_now();
  v_x jsonb;
begin
  if not exists (select 1 from hospitals where id = v_hid) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if p ? 'er_load' then
    update hospitals set er_load = (p->>'er_load')::real, updated_at = v_now where id = v_hid;
  end if;
  if p ? 'prices_published' then
    update hospitals set prices_published = (p->>'prices_published')::boolean, updated_at = v_now where id = v_hid;
  end if;

  for v_x in select value from jsonb_array_elements(coalesce(p->'units', '[]'::jsonb)) loop
    insert into hospital_units (hospital_id, unit, total_beds, free_beds, updated_at)
    values (v_hid, v_x->>'unit', (v_x->>'total_beds')::integer, (v_x->>'free_beds')::integer, v_now)
    on conflict (hospital_id, unit) do update
      set total_beds = excluded.total_beds, free_beds = excluded.free_beds, updated_at = v_now;
  end loop;

  for v_x in select value from jsonb_array_elements(coalesce(p->'staff', '[]'::jsonb)) loop
    insert into hospital_staff (hospital_id, specialty, on_duty, updated_at)
    values (v_hid, v_x->>'specialty', (v_x->>'on_duty')::boolean, v_now)
    on conflict (hospital_id, specialty) do update set on_duty = excluded.on_duty, updated_at = v_now;
  end loop;

  for v_x in select value from jsonb_array_elements(coalesce(p->'equipment', '[]'::jsonb)) loop
    insert into hospital_equipment (hospital_id, equipment, working, updated_at)
    values (v_hid, v_x->>'equipment', (v_x->>'working')::boolean, v_now)
    on conflict (hospital_id, equipment) do update set working = excluded.working, updated_at = v_now;
  end loop;

  for v_x in select value from jsonb_array_elements(coalesce(p->'blood', '[]'::jsonb)) loop
    insert into blood_stock (hospital_id, blood_group, bags, updated_at)
    values (v_hid, v_x->>'blood_group', (v_x->>'bags')::integer, v_now)
    on conflict (hospital_id, blood_group) do update set bags = excluded.bags, updated_at = v_now;
  end loop;

  for v_x in select value from jsonb_array_elements(coalesce(p->'prices', '[]'::jsonb)) loop
    insert into prices (hospital_id, emergency_type, deposit_bdt, min_bdt, max_bdt)
    values (v_hid, v_x->>'emergency_type', (v_x->>'deposit_bdt')::integer, (v_x->>'min_bdt')::integer,
            (v_x->>'max_bdt')::integer)
    on conflict (hospital_id, emergency_type) do update
      set deposit_bdt = excluded.deposit_bdt, min_bdt = excluded.min_bdt, max_bdt = excluded.max_bdt;
  end loop;

  update hospitals set updated_at = v_now where id = v_hid;
  return jsonb_build_object('ok', true, 'hospital', (select obhoy_hospital_full(h) from hospitals h where h.id = v_hid));
end $$;

-- Radar: districts, resources and the last N days of emergencies, with no
-- phone numbers anywhere.
create or replace function api_radar_view(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_now timestamptz := obhoy_now();
  v_days integer := least(greatest(coalesce((p->>'days')::integer, 30), 1), 90);
  v_ticked jsonb;
begin
  v_ticked := obhoy_tick_due();
  return jsonb_build_object(
    'ok', true,
    'now', v_now,
    'days', v_days,
    'demo_mode', coalesce((obhoy_setting('demo_mode'))::boolean, false),
    'ticked', v_ticked,
    'districts', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name_bn', d.name_bn,
                    'name_en', d.name_en, 'lat', d.lat, 'lng', d.lng) order by d.id), '[]'::jsonb) from districts d),
    'areas', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'district_id', a.district_id,
                'name_bn', a.name_bn, 'name_en', a.name_en, 'lat', a.lat, 'lng', a.lng) order by a.sort), '[]'::jsonb)
              from areas a),
    'hospitals', (select coalesce(jsonb_agg(obhoy_hospital_full(h) order by h.id), '[]'::jsonb) from hospitals h),
    'ambulances', (select coalesce(jsonb_agg(jsonb_build_object('code', a.code, 'kind', a.kind,
                     'lat', a.base_lat, 'lng', a.base_lng,
                     'free', a.busy_until is null or a.busy_until <= v_now) order by a.code), '[]'::jsonb)
                   from ambulances a),
    'emergencies', (select coalesce(jsonb_agg(jsonb_build_object(
                       'created_at', e.created_at, 'district_id', e.district_id, 'area_id', e.area_id,
                       'type', e.type, 'red', e.red, 'status', e.status, 'match', e.match,
                       'closed_reason', e.closed_reason, 'accepted_hospital_id', e.accepted_hospital_id,
                       'minutes_to_accept', round((extract(epoch from (e.accepted_at - e.created_at)) / 60.0)::numeric, 1))
                     order by e.created_at desc), '[]'::jsonb)
                    from emergencies e where e.created_at > v_now - make_interval(days => v_days)),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('district_id', x.district_id, 'day', x.day,
                'total', x.total, 'unplaced', x.unplaced) order by x.district_id, x.day), '[]'::jsonb)
              from (
                select d.id as district_id, g.day::date as day,
                  count(e.id) as total,
                  count(e.id) filter (where e.status in ('no_answer', 'no_hospital')) as unplaced
                from districts d
                cross join generate_series(((v_now at time zone 'Asia/Dhaka') - make_interval(days => v_days - 1))::date,
                                           (v_now at time zone 'Asia/Dhaka')::date, interval '1 day') as g (day)
                left join emergencies e on e.district_id = d.id
                  and (e.created_at at time zone 'Asia/Dhaka')::date = g.day::date
                group by d.id, g.day) x));
end $$;

create or replace function api_tick_all(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return jsonb_build_object('ok', true, 'ticked', obhoy_tick_due());
end $$;

create or replace function api_set_demo_mode(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into settings (key, value) values ('demo_mode', to_jsonb(coalesce((p->>'on')::boolean, false)))
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'demo_mode', coalesce((p->>'on')::boolean, false));
end $$;

create or replace function api_staff_lookup(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_s staff;
begin
  select * into v_s from staff where email = lower(btrim(p->>'email'));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_staff');
  end if;
  return jsonb_build_object('ok', true, 'staff', jsonb_build_object(
    'email', v_s.email, 'role', v_s.role, 'hospital_id', v_s.hospital_id, 'display_name', v_s.display_name));
end $$;

create or replace function api_staff_list(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return jsonb_build_object('ok', true, 'staff', (select coalesce(jsonb_agg(jsonb_build_object(
    'email', s.email, 'role', s.role, 'hospital_id', s.hospital_id, 'display_name', s.display_name)
    order by s.role desc, s.hospital_id), '[]'::jsonb) from staff s));
end $$;

-- Lock everything down: no one but service_role may run any function here.
revoke all on all functions in schema public from public;
do $$
declare
  v_fn record;
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all functions in schema public from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all functions in schema public from authenticated';
  end if;
  for v_fn in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'api\_%'
  loop
    execute format('grant execute on function %s to service_role', v_fn.sig);
  end loop;
end $$;
