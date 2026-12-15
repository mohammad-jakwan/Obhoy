-- Obhoy v2: internal helpers for time, distance, rounds, bed holds and the
-- simulated ambulance. None of these can be called from outside: they are
-- revoked from everyone and used only inside the api_* functions.

-- The current time. Database checks move the clock with
-- set_config('obhoy.now', ..., true), which lasts until their rollback.
create or replace function obhoy_now() returns timestamptz
language sql stable as $$
  select coalesce(nullif(current_setting('obhoy.now', true), '')::timestamptz, now())
$$;

-- Straight-line (great-circle) distance in km.
create or replace function obhoy_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision
language sql immutable as $$
  select 2 * 6371.0 * asin(least(1.0, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

-- Travel time in minutes: straight-line km x 1.35 for the road detour, at 15 km/h.
create or replace function obhoy_travel_min(km double precision) returns double precision
language sql immutable as $$
  select km * 1.35 / 15.0 * 60.0
$$;

create or replace function obhoy_setting(k text) returns jsonb
language sql stable as $$
  select value from settings where key = k
$$;

-- Blood groups a patient can receive red cells from. Unknown is treated as O-.
create or replace function obhoy_donors(bg text) returns text[]
language sql immutable as $$
  select case coalesce(bg, 'unknown')
    when 'O-' then array['O-']
    when 'O+' then array['O+', 'O-']
    when 'A-' then array['A-', 'O-']
    when 'A+' then array['A+', 'A-', 'O+', 'O-']
    when 'B-' then array['B-', 'O-']
    when 'B+' then array['B+', 'B-', 'O+', 'O-']
    when 'AB-' then array['AB-', 'A-', 'B-', 'O-']
    when 'AB+' then array['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
    else array['O-']
  end
$$;

create or replace function obhoy_event(e_id uuid, k text, d jsonb default '{}'::jsonb) returns void
language sql as $$
  insert into timeline (emergency_id, at, kind, data) values (e_id, obhoy_now(), k, coalesce(d, '{}'::jsonb))
$$;

-- Ask the next 3 hospitals in the stored plan. With no one left to ask (or
-- after 3 rounds) the case closes as "no answer" and is logged for Radar.
create or replace function obhoy_ask_next_round(e_id uuid) returns jsonb
language plpgsql as $$
declare
  v_e emergencies;
  v_next integer;
  v_slice jsonb;
  v_item jsonb;
  v_asked text[] := '{}';
  v_now timestamptz := obhoy_now();
  v_deadline timestamptz;
  v_i integer := 0;
begin
  select * into v_e from emergencies where id = e_id for update;
  v_next := v_e.round + 1;
  if v_next > 3 then
    v_slice := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(x.value order by x.ord), '[]'::jsonb) into v_slice
    from jsonb_array_elements(v_e.plan) with ordinality as x (value, ord)
    where x.ord > (v_next - 1) * 3 and x.ord <= v_next * 3;
  end if;

  if jsonb_array_length(v_slice) = 0 then
    update emergencies
      set status = 'no_answer', closed_reason = 'no_answer', closed_at = v_now, round_deadline = null
      where id = e_id;
    perform obhoy_event(e_id, 'no_answer', jsonb_build_object('rounds', v_e.round));
    return jsonb_build_object('round', v_e.round, 'asked', '[]'::jsonb, 'status', 'no_answer');
  end if;

  v_deadline := v_now + make_interval(secs => v_e.round_seconds);
  for v_item in select value from jsonb_array_elements(v_slice) loop
    v_i := v_i + 1;
    insert into requests (emergency_id, hospital_id, round, rank, sent_at, deadline, status,
                          unit, missing, score, t_min, km, p_free, p_source)
    values (e_id, v_item->>'hospital_id', v_next, (v_next - 1) * 3 + v_i, v_now, v_deadline, 'waiting',
            nullif(v_item->>'unit', ''), coalesce(v_item->'missing', '[]'::jsonb),
            (v_item->>'score')::real, (v_item->>'t_min')::real, (v_item->>'km')::real,
            (v_item->>'p_free')::real, nullif(v_item->>'p_source', ''))
    on conflict (emergency_id, hospital_id) do nothing;
    v_asked := v_asked || (v_item->>'hospital_id');
  end loop;

  update emergencies set round = v_next, round_deadline = v_deadline, status = 'asking' where id = e_id;
  perform obhoy_event(e_id, 'round_sent', jsonb_build_object('round', v_next, 'hospitals', to_jsonb(v_asked), 'deadline', v_deadline));
  return jsonb_build_object('round', v_next, 'asked', to_jsonb(v_asked), 'status', 'asking');
end $$;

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
    update emergencies set status = 'hold_expired', closed_at = v_now where id = e_id;
    update hospital_units set free_beds = least(free_beds + 1, total_beds), updated_at = v_now
      where hospital_id = v_e.accepted_hospital_id and unit = v_e.accepted_unit;
    perform obhoy_event(e_id, 'hold_expired', jsonb_build_object('hospital_id', v_e.accepted_hospital_id));
    return jsonb_build_object('changed', true, 'code', v_e.code, 'hospitals', jsonb_build_array(v_e.accepted_hospital_id));
  end if;

  return jsonb_build_object('changed', false);
end $$;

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
    order by created_at
  loop
    v_tk := obhoy_tick(v_id);
    if (v_tk->>'changed')::boolean then
      v_changed := v_changed || jsonb_build_array(v_tk);
    end if;
  end loop;
  update emergencies set phone = null
    where phone is not null and created_at < v_now - interval '30 days';
  return v_changed;
end $$;

-- JSON shapes shared by the views -------------------------------------------

create or replace function obhoy_hospital_brief(h hospitals) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', h.id, 'name_bn', h.name_bn, 'name_en', h.name_en, 'kind', h.kind,
    'district_id', h.district_id, 'address_bn', h.address_bn, 'address_en', h.address_en,
    'lat', h.lat, 'lng', h.lng, 'phone', h.phone)
$$;

create or replace function obhoy_hospital_full(h hospitals) returns jsonb
language sql stable as $$
  select obhoy_hospital_brief(h) || jsonb_build_object(
    'er_load', h.er_load,
    'prices_published', h.prices_published,
    'updated_at', h.updated_at,
    'units', (select coalesce(jsonb_agg(jsonb_build_object('unit', u.unit, 'total_beds', u.total_beds,
                'free_beds', u.free_beds, 'updated_at', u.updated_at) order by u.unit), '[]'::jsonb)
              from hospital_units u where u.hospital_id = h.id),
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('specialty', s.specialty, 'on_duty', s.on_duty)
                order by s.specialty), '[]'::jsonb)
              from hospital_staff s where s.hospital_id = h.id),
    'equipment', (select coalesce(jsonb_agg(jsonb_build_object('equipment', q.equipment, 'working', q.working)
                order by q.equipment), '[]'::jsonb)
              from hospital_equipment q where q.hospital_id = h.id),
    'blood', (select coalesce(jsonb_agg(jsonb_build_object('blood_group', b.blood_group, 'bags', b.bags)
                order by b.blood_group), '[]'::jsonb)
              from blood_stock b where b.hospital_id = h.id),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('emergency_type', pr.emergency_type,
                'deposit_bdt', pr.deposit_bdt, 'min_bdt', pr.min_bdt, 'max_bdt', pr.max_bdt)
                order by pr.emergency_type), '[]'::jsonb)
              from prices pr where pr.hospital_id = h.id))
$$;

create or replace function obhoy_ambulance_json(a ambulances, at_time timestamptz) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'code', a.code, 'kind', a.kind, 'driver_name', a.driver_name, 'phone', a.phone,
    'fare_bdt', a.fare_bdt, 'base', jsonb_build_object('lat', a.base_lat, 'lng', a.base_lng),
    'busy', a.busy_until is not null and a.busy_until > at_time,
    'busy_until', a.busy_until, 'trip', a.trip)
$$;

create or replace function obhoy_area_json(area_id text) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', a.id, 'district_id', a.district_id, 'name_bn', a.name_bn, 'name_en', a.name_en)
  from areas a where a.id = area_id
$$;

-- The public view of one emergency, for the family's own status screen.
-- The call-back number is never included, only its last 3 digits.
create or replace function obhoy_emergency_public(e emergencies) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'code', e.code, 'created_at', e.created_at, 'lang', e.lang, 'type', e.type,
    'type_source', e.type_source, 'ai', e.ai, 'urgency', e.urgency, 'danger', e.danger,
    'red', e.red, 'bleeding', e.bleeding, 'blood_group', e.blood_group,
    'area', obhoy_area_json(e.area_id), 'district_id', e.district_id, 'lat', e.lat, 'lng', e.lng,
    'phone_tail', right(e.phone, 3),
    'status', e.status, 'match', e.match, 'round', e.round, 'max_rounds', 3,
    'round_deadline', e.round_deadline, 'round_seconds', e.round_seconds, 'demo_mode', e.demo_mode,
    'accepted', case when e.accepted_hospital_id is null then null else jsonb_build_object(
        'hospital_id', e.accepted_hospital_id, 'doctor_name', e.doctor_name, 'unit', e.accepted_unit,
        'accepted_at', e.accepted_at, 'hold_until', e.hold_until) end,
    'arrived_at', e.arrived_at, 'closed_at', e.closed_at, 'closed_reason', e.closed_reason,
    'skipped', (select coalesce(jsonb_agg(s.value || jsonb_build_object('hospital', obhoy_hospital_brief(h))
                  order by s.ord), '[]'::jsonb)
                from jsonb_array_elements(e.skipped) with ordinality as s (value, ord)
                join hospitals h on h.id = s.value->>'hospital_id'),
    'nearest_er', (select e.nearest_er || jsonb_build_object('hospital', obhoy_hospital_brief(h))
                   from hospitals h where h.id = e.nearest_er->>'hospital_id'))
$$;

create or replace function obhoy_request_public(r requests, e_type text) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', r.id, 'round', r.round, 'rank', r.rank, 'status', r.status, 'sent_at', r.sent_at,
    'deadline', r.deadline, 'answered_at', r.answered_at, 'doctor_name', r.doctor_name,
    'redirect_reason', r.redirect_reason, 'unit', r.unit, 'missing', r.missing, 'score', r.score,
    't_min', r.t_min, 'km', r.km, 'p_free', r.p_free, 'p_source', r.p_source,
    'hospital', obhoy_hospital_brief(h),
    'prices_published', h.prices_published,
    'price', (select jsonb_build_object('deposit_bdt', pr.deposit_bdt, 'min_bdt', pr.min_bdt, 'max_bdt', pr.max_bdt)
              from prices pr where pr.hospital_id = h.id and pr.emergency_type = e_type and h.prices_published))
  from hospitals h where h.id = r.hospital_id
$$;

-- One request as a hospital desk sees it. The family's number is shown only
-- to a hospital that was asked, while the request is open or accepted.
create or replace function obhoy_desk_item(r requests) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'request_id', r.id, 'round', r.round, 'rank', r.rank, 'status', r.status, 'sent_at', r.sent_at,
    'deadline', r.deadline, 'answered_at', r.answered_at, 'doctor_name', r.doctor_name,
    'redirect_reason', r.redirect_reason, 'unit', r.unit, 'missing', r.missing, 'score', r.score,
    't_min', r.t_min, 'km', r.km, 'p_free', r.p_free, 'p_source', r.p_source,
    'emergency', jsonb_build_object(
      'created_at', e.created_at, 'type', e.type, 'red', e.red, 'danger', e.danger,
      'bleeding', e.bleeding, 'blood_group', e.blood_group, 'urgency', e.urgency,
      'ai', case when e.ai is null or jsonb_typeof(e.ai) <> 'object' then null else jsonb_build_object(
              'suggested_type', e.ai->'suggested_type', 'urgency', e.ai->'urgency',
              'confidence', e.ai->'confidence', 'source', e.ai->'source') end,
      'status', e.status, 'match', e.match, 'area', obhoy_area_json(e.area_id),
      'lat', e.lat, 'lng', e.lng, 'hold_until', e.hold_until, 'arrived_at', e.arrived_at,
      'accepted_here', e.accepted_hospital_id = r.hospital_id,
      'phone', case when r.status in ('waiting', 'accepted') and e.status in ('asking', 'accepted', 'hold_expired')
                    then e.phone end,
      'compatible_bags', case when e.bleeding then (
          select coalesce(sum(b.bags), 0) from blood_stock b
          where b.hospital_id = r.hospital_id and b.blood_group = any (obhoy_donors(e.blood_group))) end,
      'ambulance', (select jsonb_build_object('code', am.code, 'kind', am.kind, 'driver_name', am.driver_name,
                      'phone', am.phone, 'trip', am.trip)
                    from ambulances am where am.id = e.ambulance_id and am.emergency_id = e.id)))
  from emergencies e where e.id = r.emergency_id
$$;
