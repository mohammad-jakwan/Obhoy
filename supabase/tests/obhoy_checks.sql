-- Obhoy v2 database checks. Run after the migrations and the seed.
-- Everything happens inside one transaction that is rolled back at the end,
-- so the checks leave no trace. Each "-- check:" block raises
-- "CHECK FAILED: ..." when something is wrong.
--
-- Offline mode runs these on every start. Against Supabase:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/obhoy_checks.sql

begin;

create or replace function pg_temp.check(v_name text, v_ok boolean, v_detail text default '') returns void
language plpgsql as $$
begin
  if v_ok is not true then
    raise exception 'CHECK FAILED: % %', v_name, coalesce(v_detail, '');
  end if;
end $$;

create or replace function pg_temp.at(v_seconds double precision) returns void
language sql as $$
  select set_config('obhoy.now', (now() + make_interval(secs => v_seconds))::text, true)
$$;

-- Start each check from a quiet system: clock at now, every ambulance free,
-- earlier test cases closed, demo mode on.
create or replace function pg_temp.reset() returns void
language plpgsql as $$
begin
  perform set_config('obhoy.now', '', true);
  update ambulances set busy_until = null, emergency_id = null, trip = null;
  update requests set status = 'timed_out' where status = 'waiting';
  update emergencies set status = 'no_answer', closed_reason = 'no_answer', round_deadline = null
    where status = 'asking';
  update emergencies set status = 'arrived', arrived_at = now() where status in ('accepted', 'hold_expired');
  perform api_set_demo_mode('{"on": true}'::jsonb);
end $$;

-- A test case at an area, asking the given hospitals in order.
create or replace function pg_temp.new_case(v_area text, v_ids text[], v_red boolean,
                                            v_match text default 'full', v_unit text default 'emergency')
returns text language plpgsql as $$
declare
  v_plan jsonb := '[]'::jsonb;
  v_id text;
  v_res jsonb;
begin
  foreach v_id in array v_ids loop
    v_plan := v_plan || jsonb_build_array(jsonb_build_object(
      'hospital_id', v_id, 'unit', v_unit, 'score', 0.5, 't_min', 10, 'km', 2, 'p_free', 0.8,
      'p_source', 'estimate',
      'missing', case when v_match = 'partial' then '[{"kind":"specialist","item":"anaesthetist"}]'::jsonb else '[]'::jsonb end));
  end loop;
  v_res := api_create_emergency(jsonb_build_object(
    'lang', 'en', 'type', 'maternal', 'danger', '{}'::jsonb, 'red', v_red, 'bleeding', false,
    'area_id', v_area, 'phone', '01009000001', 'consent', true, 'match', v_match, 'plan', v_plan));
  if (v_res->>'ok')::boolean is not true then
    raise exception 'new_case failed: %', v_res;
  end if;
  return v_res->>'code';
end $$;

create or replace function pg_temp.req(v_code text, v_hospital text) returns uuid
language sql as $$
  select r.id from requests r join emergencies e on e.id = r.emergency_id
  where e.code = v_code and r.hospital_id = v_hospital
$$;

create or replace function pg_temp.em(v_code text) returns emergencies
language sql as $$ select * from emergencies where code = v_code $$;

-- check: rls_on_every_table
do $$
declare v_missing text;
begin
  select string_agg(c.relname, ', ') into v_missing
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  perform pg_temp.check('rls_on_every_table', v_missing is null, v_missing);
end $$;

-- check: no_direct_table_access
do $$
declare v_open text;
begin
  select string_agg(c.relname, ', ') into v_open
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
      or has_table_privilege('authenticated', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'update'));
  perform pg_temp.check('no_direct_table_access', v_open is null, v_open);
end $$;

-- check: api_functions_service_role_only
do $$
declare v_bad text; v_api integer;
begin
  select string_agg(p.proname, ', '), count(*) filter (where p.proname like 'api\_%')
    into v_bad, v_api
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and (has_function_privilege('anon', p.oid, 'execute')
      or has_function_privilege('authenticated', p.oid, 'execute')
      or (p.proname like 'api\_%' and not has_function_privilege('service_role', p.oid, 'execute')));
  perform pg_temp.check('api_functions_service_role_only', v_bad is null, v_bad);
  select count(*) into v_api from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'api\_%';
  perform pg_temp.check('api_function_count', v_api >= 15, v_api::text);
end $$;

-- check: seed_counts
do $$
begin
  perform pg_temp.check('ten_hospitals', (select count(*) from hospitals) = 10);
  perform pg_temp.check('eight_ambulances', (select count(*) from ambulances) = 8);
  perform pg_temp.check('ten_areas', (select count(*) from areas) = 10);
  perform pg_temp.check('one_login_per_hospital',
    (select count(distinct hospital_id) from staff where role = 'triage') = 10
    and (select count(*) from staff where role = 'triage') = 10);
  perform pg_temp.check('one_radar_login', (select count(*) from staff where role = 'radar') = 1);
  perform pg_temp.check('both_kinds_of_hospital',
    (select count(distinct kind) from hospitals) = 2);
  perform pg_temp.check('three_hospital_districts',
    (select count(distinct district_id) from hospitals) = 3);
end $$;

-- check: seed_phones_are_made_up
do $$
begin
  perform pg_temp.check('hospital_phones_0100', not exists (select 1 from hospitals where phone not like '0100%'));
  perform pg_temp.check('ambulance_phones_0100', not exists (select 1 from ambulances where phone not like '0100%'));
  perform pg_temp.check('history_phones_0100',
    not exists (select 1 from emergencies where type_source = 'seed' and phone is not null and phone not like '0100%'));
end $$;

-- check: seed_history_covers_30_days
do $$
declare v_n integer; v_days integer;
begin
  select count(*), count(distinct (created_at at time zone 'Asia/Dhaka')::date) into v_n, v_days
  from emergencies where type_source = 'seed';
  perform pg_temp.check('history_size', v_n >= 250, v_n::text);
  perform pg_temp.check('history_days', v_days >= 28, v_days::text);
  perform pg_temp.check('history_within_31_days',
    (select min(created_at) from emergencies where type_source = 'seed') > now() - interval '31 days');
  perform pg_temp.check('history_has_unplaced',
    exists (select 1 from emergencies where type_source = 'seed' and status = 'no_hospital' and area_id = 'shariatpur')
    and exists (select 1 from emergencies where type_source = 'seed' and status = 'no_answer'));
end $$;

-- check: seed_story_hospitals
do $$
declare v_aftab areas;
begin
  select * into v_aftab from areas where id = 'aftabnagar';
  perform pg_temp.check('clinic_next_to_aftabnagar_no_anaesthetist',
    exists (select 1 from hospitals h join hospital_staff s on s.hospital_id = h.id
            where obhoy_km(h.lat, h.lng, v_aftab.lat, v_aftab.lng) < 1.5
              and s.specialty = 'anaesthetist' and not s.on_duty));
  perform pg_temp.check('mother_care_hospital_without_blood_bank',
    not exists (select 1 from hospital_equipment where hospital_id = 'mayerachol' and equipment = 'blood_bank' and working)
    and exists (select 1 from hospital_units where hospital_id = 'mayerachol' and unit = 'maternity'));
  perform pg_temp.check('only_one_burn_unit',
    (select count(distinct hospital_id) from hospital_units where unit = 'burn' and total_beds > 0) = 1);
  perform pg_temp.check('one_neuro_hospital_with_ct',
    (select count(*) from hospitals h
     where exists (select 1 from hospital_staff s where s.hospital_id = h.id and s.specialty = 'neurologist' and s.on_duty)
       and exists (select 1 from hospital_equipment q where q.hospital_id = h.id and q.equipment = 'ct_scan' and q.working)) = 1);
  perform pg_temp.check('a_childrens_hospital',
    exists (select 1 from hospital_units where hospital_id = 'kishalay' and unit = 'picu'));
  perform pg_temp.check('a_heart_centre',
    exists (select 1 from hospital_units where hospital_id = 'hridoy' and unit = 'ccu'));
end $$;

-- check: far_areas_have_no_hospital_within_40km
do $$
declare v_a areas; v_min double precision;
begin
  for v_a in select * from areas loop
    select min(obhoy_km(h.lat, h.lng, v_a.lat, v_a.lng)) into v_min from hospitals h;
    if v_a.id in ('shariatpur', 'agrabad') then
      perform pg_temp.check('no_hospital_near_' || v_a.id, v_min > 40, v_min::text);
    else
      perform pg_temp.check('hospital_near_' || v_a.id, v_min < 40, v_min::text);
    end if;
  end loop;
end $$;

-- check: travel_time_formula
do $$
begin
  perform pg_temp.check('travel_min_10km', abs(obhoy_travel_min(10) - 54) < 0.001);
  perform pg_temp.check('km_dhaka_to_narayanganj',
    abs(obhoy_km(23.7808, 90.4000, 23.6238, 90.5000) - 20.2) < 1.0);
end $$;

-- check: create_asks_top_three
do $$
declare v_code text; v_e emergencies; v_n integer;
begin
  perform pg_temp.reset();
  perform api_set_demo_mode('{"on": false}'::jsonb);
  v_code := pg_temp.new_case('aftabnagar', array['nilachal', 'buriganga', 'crescent', 'shitalakshya', 'bhawal'], false);
  v_e := pg_temp.em(v_code);
  select count(*) into v_n from requests where emergency_id = v_e.id and status = 'waiting' and round = 1;
  perform pg_temp.check('three_waiting', v_n = 3, v_n::text);
  perform pg_temp.check('top_three_in_order',
    (select array_agg(hospital_id order by rank) from requests where emergency_id = v_e.id)
      = array['nilachal', 'buriganga', 'crescent']);
  perform pg_temp.check('round_one', v_e.round = 1 and v_e.status = 'asking');
  perform pg_temp.check('180_seconds', v_e.round_seconds = 180
    and v_e.round_deadline = now() + interval '180 seconds');
  perform pg_temp.check('timeline_started',
    (select array_agg(kind order by id) from timeline where emergency_id = v_e.id) = array['reported', 'round_sent']);
end $$;

-- check: demo_mode_uses_20_second_rounds
do $$
declare v_code text;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('badda', array['nilachal'], false);
  perform pg_temp.check('20_seconds', (pg_temp.em(v_code)).round_seconds = 20);
end $$;

-- check: red_sends_nearest_free_ambulance
do $$
declare v_c1 text; v_c2 text; v_c3 text; v_a ambulances;
begin
  perform pg_temp.reset();
  v_c1 := pg_temp.new_case('aftabnagar', array['nilachal'], true);
  select * into v_a from ambulances where id = (pg_temp.em(v_c1)).ambulance_id;
  perform pg_temp.check('nearest_is_amb01', v_a.code = 'AMB-01', v_a.code);
  perform pg_temp.check('busy_trip_plus_45',
    v_a.busy_until = (v_a.trip->>'pickup_at')::timestamptz + interval '45 minutes');
  perform pg_temp.check('eta_about_5_min', (v_a.trip->>'eta_min')::numeric between 4 and 6, v_a.trip->>'eta_min');
  v_c2 := pg_temp.new_case('aftabnagar', array['nilachal'], true);
  v_c3 := pg_temp.new_case('aftabnagar', array['nilachal'], true);
  perform pg_temp.check('next_nearest_amb02',
    (select code from ambulances where id = (pg_temp.em(v_c2)).ambulance_id) = 'AMB-02');
  perform pg_temp.check('then_amb03',
    (select code from ambulances where id = (pg_temp.em(v_c3)).ambulance_id) = 'AMB-03');
  perform pg_temp.check('ambulance_event',
    exists (select 1 from timeline where emergency_id = (pg_temp.em(v_c1)).id and kind = 'ambulance_sent'));
end $$;

-- check: no_ambulance_far_away
do $$
declare v_code text;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('shariatpur', array[]::text[], true, 'none');
  perform pg_temp.check('no_ambulance_sent', (pg_temp.em(v_code)).ambulance_id is null);
  perform pg_temp.check('no_ambulance_logged',
    exists (select 1 from timeline where emergency_id = (pg_temp.em(v_code)).id and kind = 'no_ambulance'));
end $$;

-- check: family_can_ask_for_or_choose_an_ambulance
do $$
declare v_code text; v_res jsonb;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('aftabnagar', array['nilachal'], false);
  perform pg_temp.check('none_for_non_red', (pg_temp.em(v_code)).ambulance_id is null);
  v_res := api_request_ambulance(jsonb_build_object('code', v_code));
  perform pg_temp.check('asked_gets_nearest', v_res->>'code' = 'AMB-01', v_res::text);
  v_res := api_request_ambulance(jsonb_build_object('code', v_code, 'ambulance_code', 'AMB-03'));
  perform pg_temp.check('chosen_one', v_res->>'code' = 'AMB-03', v_res::text);
  perform pg_temp.check('old_one_released',
    (select busy_until <= now() and emergency_id is null from ambulances where code = 'AMB-01'));
end $$;

-- check: accept_holds_bed_and_withdraws_others
do $$
declare v_code text; v_e emergencies; v_free_before integer; v_res jsonb;
begin
  perform pg_temp.reset();
  select free_beds into v_free_before from hospital_units where hospital_id = 'nilachal' and unit = 'emergency';
  v_code := pg_temp.new_case('aftabnagar', array['nilachal', 'buriganga', 'crescent'], true);
  v_res := api_desk_accept(jsonb_build_object('hospital_id', 'nilachal',
             'request_id', pg_temp.req(v_code, 'nilachal'), 'doctor_name', 'Dr Farhana Islam'));
  perform pg_temp.check('accept_ok', (v_res->>'ok')::boolean, v_res::text);
  v_e := pg_temp.em(v_code);
  perform pg_temp.check('accepted', v_e.status = 'accepted' and v_e.accepted_hospital_id = 'nilachal'
    and v_e.doctor_name = 'Dr Farhana Islam');
  -- At least 30 minutes, and never shorter than the ambulance's trip plus 15 minutes (review fix 2).
  perform pg_temp.check('hold_30_min_or_trip', v_e.hold_until = greatest(now() + interval '30 minutes',
    (select (trip->>'arrive_at')::timestamptz + interval '15 minutes' from ambulances where id = v_e.ambulance_id)));
  perform pg_temp.check('others_withdrawn',
    (select count(*) from requests where emergency_id = v_e.id and status = 'withdrawn') = 2);
  perform pg_temp.check('bed_taken',
    (select free_beds from hospital_units where hospital_id = 'nilachal' and unit = 'emergency') = v_free_before - 1);
  perform pg_temp.check('ambulance_routed',
    (select trip ? 'to' and busy_until = (trip->>'arrive_at')::timestamptz + interval '45 minutes'
     from ambulances where id = v_e.ambulance_id));
  v_res := api_desk_accept(jsonb_build_object('hospital_id', 'buriganga',
             'request_id', pg_temp.req(v_code, 'buriganga'), 'doctor_name', 'Dr Someone'));
  perform pg_temp.check('first_accept_wins', v_res->>'error' = 'already_taken', v_res::text);
end $$;

-- check: accept_needs_a_doctor_and_an_invitation
do $$
declare v_code text; v_res jsonb;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('aftabnagar', array['nilachal', 'buriganga'], false);
  v_res := api_desk_accept(jsonb_build_object('hospital_id', 'nilachal',
             'request_id', pg_temp.req(v_code, 'nilachal'), 'doctor_name', ' '));
  perform pg_temp.check('doctor_name_needed', v_res->>'error' = 'doctor_name', v_res::text);
  v_res := api_desk_accept(jsonb_build_object('hospital_id', 'hridoy',
             'request_id', pg_temp.req(v_code, 'nilachal'), 'doctor_name', 'Dr X'));
  perform pg_temp.check('other_hospital_cannot_answer', v_res->>'error' = 'not_found', v_res::text);
end $$;

-- check: redirects_ask_the_next_round_at_once
do $$
declare v_code text; v_h text; v_res jsonb; v_e emergencies;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('badda', array['nilachal', 'buriganga', 'crescent', 'shitalakshya', 'bhawal', 'hridoy'], false);
  foreach v_h in array array['nilachal', 'buriganga'] loop
    v_res := api_desk_redirect(jsonb_build_object('hospital_id', v_h, 'request_id', pg_temp.req(v_code, v_h), 'reason', 'No bed'));
    perform pg_temp.check('redirect_ok', (v_res->>'ok')::boolean, v_res::text);
  end loop;
  perform pg_temp.check('still_round_1', (pg_temp.em(v_code)).round = 1);
  v_res := api_desk_redirect(jsonb_build_object('hospital_id', 'crescent', 'request_id', pg_temp.req(v_code, 'crescent'), 'reason', 'No bed'));
  v_e := pg_temp.em(v_code);
  perform pg_temp.check('round_2_now', v_e.round = 2 and v_e.status = 'asking');
  perform pg_temp.check('round_2_hospitals',
    (select array_agg(hospital_id order by rank) from requests where emergency_id = v_e.id and round = 2)
      = array['shitalakshya', 'bhawal', 'hridoy']);
  perform pg_temp.check('reason_kept',
    (select redirect_reason from requests where id = pg_temp.req(v_code, 'nilachal')) = 'No bed');
end $$;

-- check: time_out_asks_the_next_round
do $$
declare v_code text; v_view jsonb; v_e emergencies;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('badda', array['nilachal', 'buriganga', 'crescent', 'shitalakshya'], false);
  perform pg_temp.at(10);
  v_view := api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('not_yet', (pg_temp.em(v_code)).round = 1);
  perform pg_temp.at(21);
  v_view := api_family_view(jsonb_build_object('code', v_code));
  v_e := pg_temp.em(v_code);
  perform pg_temp.check('round_2', v_e.round = 2, v_e.round::text);
  perform pg_temp.check('round_1_timed_out',
    (select count(*) from requests where emergency_id = v_e.id and round = 1 and status = 'timed_out') = 3);
  perform pg_temp.check('round_2_waiting',
    (select hospital_id from requests where emergency_id = v_e.id and round = 2 and status = 'waiting') = 'shitalakshya');
  perform pg_temp.check('view_reports_change', (v_view->'ticked'->>'changed')::boolean);
  perform pg_temp.check('timeline_timeout',
    exists (select 1 from timeline where emergency_id = v_e.id and kind = 'round_timed_out'));
  perform set_config('obhoy.now', '', true);
end $$;

-- check: three_rounds_then_no_answer
do $$
declare v_code text; v_e emergencies;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('badda', array['nilachal', 'buriganga', 'crescent', 'shitalakshya', 'bhawal',
                                            'hridoy', 'rupshi', 'prantik', 'kishalay'], false);
  perform pg_temp.at(21);
  perform api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.at(42);
  perform api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('round_3', (pg_temp.em(v_code)).round = 3);
  perform pg_temp.at(63);
  perform api_family_view(jsonb_build_object('code', v_code));
  v_e := pg_temp.em(v_code);
  perform pg_temp.check('no_answer', v_e.status = 'no_answer' and v_e.closed_reason = 'no_answer', v_e.status);
  perform pg_temp.check('nine_asked', (select count(*) from requests where emergency_id = v_e.id) = 9);
  perform set_config('obhoy.now', '', true);
end $$;

-- check: partial_match_asks_the_closest_once
do $$
declare v_code text; v_e emergencies;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('aftabnagar', array['rupshi', 'nilachal', 'mayerachol'], false, 'partial');
  v_e := pg_temp.em(v_code);
  perform pg_temp.check('partial', v_e.match = 'partial' and v_e.status = 'asking');
  perform pg_temp.check('missing_kept',
    (select missing->0->>'item' from requests where id = pg_temp.req(v_code, 'rupshi')) = 'anaesthetist');
  perform pg_temp.at(21);
  perform api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('then_no_answer', (pg_temp.em(v_code)).status = 'no_answer');
  perform set_config('obhoy.now', '', true);
end $$;

-- check: no_hospital_within_40km
do $$
declare v_code text; v_e emergencies;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('shariatpur', array[]::text[], false, 'none');
  v_e := pg_temp.em(v_code);
  perform pg_temp.check('status', v_e.status = 'no_hospital' and v_e.closed_reason = 'no_hospital_40km');
  perform pg_temp.check('nobody_asked', not exists (select 1 from requests where emergency_id = v_e.id));
  perform pg_temp.check('logged', exists (select 1 from timeline where emergency_id = v_e.id and kind = 'no_hospital'));
  perform pg_temp.check('district_kept', v_e.district_id = 'shariatpur');
end $$;

-- check: hold_expiry_releases_the_bed
do $$
declare v_code text; v_free integer;
begin
  perform pg_temp.reset();
  select free_beds into v_free from hospital_units where hospital_id = 'crescent' and unit = 'emergency';
  v_code := pg_temp.new_case('uttara', array['crescent'], false);
  perform api_desk_accept(jsonb_build_object('hospital_id', 'crescent',
    'request_id', pg_temp.req(v_code, 'crescent'), 'doctor_name', 'Dr Y'));
  perform pg_temp.check('taken',
    (select free_beds from hospital_units where hospital_id = 'crescent' and unit = 'emergency') = v_free - 1);
  perform pg_temp.at(29 * 60);
  perform api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('still_held', (pg_temp.em(v_code)).status = 'accepted');
  perform pg_temp.at(31 * 60);
  perform api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('expired', (pg_temp.em(v_code)).status = 'hold_expired');
  perform pg_temp.check('released',
    (select free_beds from hospital_units where hospital_id = 'crescent' and unit = 'emergency') = v_free);
  perform set_config('obhoy.now', '', true);
end $$;

-- check: patient_arrived
do $$
declare v_code text; v_free integer; v_res jsonb;
begin
  perform pg_temp.reset();
  select free_beds into v_free from hospital_units where hospital_id = 'hridoy' and unit = 'emergency';
  v_code := pg_temp.new_case('dhanmondi', array['hridoy'], false);
  perform api_desk_accept(jsonb_build_object('hospital_id', 'hridoy',
    'request_id', pg_temp.req(v_code, 'hridoy'), 'doctor_name', 'Dr Z'));
  v_res := api_desk_arrived(jsonb_build_object('hospital_id', 'hridoy', 'request_id', pg_temp.req(v_code, 'hridoy')));
  perform pg_temp.check('arrived_ok', (v_res->>'ok')::boolean, v_res::text);
  perform pg_temp.check('arrived', (pg_temp.em(v_code)).status = 'arrived');
  perform pg_temp.at(40 * 60);
  perform api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('bed_stays_taken',
    (select free_beds from hospital_units where hospital_id = 'hridoy' and unit = 'emergency') = v_free - 1);
  perform set_config('obhoy.now', '', true);
end $$;

-- check: phone_reaches_only_asked_hospitals
do $$
declare v_code text; v_desk jsonb;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('aftabnagar', array['nilachal', 'buriganga'], false);
  v_desk := api_desk_view('{"hospital_id": "nilachal"}'::jsonb);
  perform pg_temp.check('asked_sees_phone',
    v_desk->'incoming'->0->'emergency'->>'phone' = '01009000001', (v_desk->'incoming')::text);
  v_desk := api_desk_view('{"hospital_id": "hridoy"}'::jsonb);
  perform pg_temp.check('not_asked_sees_nothing', position('01009000001' in v_desk::text) = 0);
  perform api_desk_accept(jsonb_build_object('hospital_id', 'nilachal',
    'request_id', pg_temp.req(v_code, 'nilachal'), 'doctor_name', 'Dr A'));
  v_desk := api_desk_view('{"hospital_id": "buriganga"}'::jsonb);
  perform pg_temp.check('withdrawn_loses_phone', position('01009000001' in v_desk::text) = 0, v_desk::text);
  v_desk := api_desk_view('{"hospital_id": "nilachal"}'::jsonb);
  perform pg_temp.check('accepting_keeps_phone', position('01009000001' in v_desk::text) > 0);
  perform api_desk_arrived(jsonb_build_object('hospital_id', 'nilachal', 'request_id', pg_temp.req(v_code, 'nilachal')));
  v_desk := api_desk_view('{"hospital_id": "nilachal"}'::jsonb);
  perform pg_temp.check('arrived_hides_phone', position('01009000001' in v_desk::text) = 0);
end $$;

-- check: family_and_radar_views_have_no_phone
do $$
declare v_code text; v_view jsonb;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('aftabnagar', array['nilachal'], false);
  v_view := api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('family_no_phone', position('01009000001' in v_view::text) = 0);
  perform pg_temp.check('family_phone_tail', v_view->'emergency'->>'phone_tail' = '001');
  v_view := api_radar_view('{"days": 30}'::jsonb);
  perform pg_temp.check('radar_no_family_phone', position('0100900' in v_view::text) = 0);
  perform pg_temp.check('radar_has_daily', jsonb_array_length(v_view->'daily') = 5 * 30,
    jsonb_array_length(v_view->'daily')::text);
end $$;

-- check: form_updates_and_rules
do $$
declare v_res jsonb; v_failed boolean;
begin
  v_res := api_desk_update('{"hospital_id": "rupshi", "staff": [{"specialty": "anaesthetist", "on_duty": true}],
    "units": [{"unit": "maternity", "total_beds": 6, "free_beds": 1}], "er_load": 0.7,
    "blood": [{"blood_group": "O-", "bags": 2}],
    "prices": [{"emergency_type": "maternal", "deposit_bdt": 9000, "min_bdt": 21000, "max_bdt": 36000}]}'::jsonb);
  perform pg_temp.check('update_ok', (v_res->>'ok')::boolean, v_res::text);
  perform pg_temp.check('anaesthetist_now_on', (select on_duty from hospital_staff where hospital_id = 'rupshi' and specialty = 'anaesthetist'));
  perform pg_temp.check('beds_saved', (select free_beds from hospital_units where hospital_id = 'rupshi' and unit = 'maternity') = 1);
  perform pg_temp.check('load_saved', (select abs(er_load - 0.7) < 0.001 from hospitals where id = 'rupshi'));
  v_failed := false;
  begin
    perform api_desk_update('{"hospital_id": "rupshi", "units": [{"unit": "maternity", "total_beds": 2, "free_beds": 5}]}'::jsonb);
  exception when check_violation then v_failed := true;
  end;
  perform pg_temp.check('more_free_than_total_refused', v_failed);
  v_failed := false;
  begin
    perform api_desk_update('{"hospital_id": "rupshi", "units": [{"unit": "spa", "total_beds": 2, "free_beds": 1}]}'::jsonb);
  exception when check_violation then v_failed := true;
  end;
  perform pg_temp.check('unknown_unit_refused', v_failed);
end $$;

-- check: phone_and_consent_rules
do $$
declare v_failed boolean;
begin
  v_failed := false;
  begin
    perform api_create_emergency('{"lang": "en", "type": "other", "red": false, "area_id": "badda",
      "phone": "01234567890", "consent": true, "match": "none"}'::jsonb);
  exception when check_violation then v_failed := true;
  end;
  perform pg_temp.check('012_refused', v_failed);
  perform pg_temp.check('017_allowed', (api_create_emergency('{"lang": "en", "type": "other", "red": false,
    "area_id": "badda", "phone": "01712345678", "consent": true, "match": "none"}'::jsonb)->>'ok')::boolean);
  v_failed := false;
  begin
    perform api_create_emergency('{"lang": "en", "type": "other", "red": false, "area_id": "badda",
      "phone": "01009000001", "match": "none"}'::jsonb);
  exception when raise_exception then v_failed := true;
  end;
  perform pg_temp.check('consent_required', v_failed);
end $$;

-- check: busy_ambulance_is_free_after_its_trip
do $$
declare v_c1 text; v_c2 text; v_until timestamptz;
begin
  perform pg_temp.reset();
  update ambulances set busy_until = now() + interval '1 day' where code <> 'AMB-01';
  v_c1 := pg_temp.new_case('aftabnagar', array['nilachal'], true);
  select busy_until into v_until from ambulances where code = 'AMB-01';
  perform set_config('obhoy.now', (v_until - interval '1 minute')::text, true);
  v_c2 := pg_temp.new_case('aftabnagar', array['nilachal'], true);
  perform pg_temp.check('still_busy', (pg_temp.em(v_c2)).ambulance_id is null);
  perform set_config('obhoy.now', (v_until + interval '1 minute')::text, true);
  v_c2 := pg_temp.new_case('aftabnagar', array['nilachal'], true);
  perform pg_temp.check('free_again', (select code from ambulances where id = (pg_temp.em(v_c2)).ambulance_id) = 'AMB-01');
  perform set_config('obhoy.now', '', true);
end $$;

-- check: phones_wiped_after_30_days
do $$
declare v_code text;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('badda', array['nilachal'], false);
  update emergencies set created_at = now() - interval '31 days' where code = v_code;
  perform api_tick_all('{}'::jsonb);
  perform pg_temp.check('wiped', (pg_temp.em(v_code)).phone is null);
end $$;

-- check: staff_lookup
do $$
begin
  perform pg_temp.check('triage_login',
    api_staff_lookup('{"email": "Nilachal@Obhoy.test"}'::jsonb)->'staff'->>'hospital_id' = 'nilachal');
  perform pg_temp.check('radar_login',
    api_staff_lookup('{"email": "radar@obhoy.test"}'::jsonb)->'staff'->>'role' = 'radar');
  perform pg_temp.check('stranger', api_staff_lookup('{"email": "x@y.z"}'::jsonb)->>'error' = 'not_staff');
end $$;

-- check: staff_email_can_move
do $$
begin
  perform pg_temp.check('bad_email',
    api_staff_set_email('{"from": "rupshi@obhoy.test", "to": "not an email"}'::jsonb)->>'error' = 'bad_email');
  perform pg_temp.check('unknown_login',
    api_staff_set_email('{"from": "nobody@obhoy.test", "to": "demo+nobody@example.org"}'::jsonb)->>'error' = 'not_staff');
  perform pg_temp.check('moved',
    (api_staff_set_email('{"from": "rupshi@obhoy.test", "to": "Demo+Rupshi@Example.org"}'::jsonb)->>'changed')::boolean);
  perform pg_temp.check('new_email_signs_in',
    api_staff_lookup('{"email": "demo+rupshi@example.org"}'::jsonb)->'staff'->>'hospital_id' = 'rupshi');
  perform pg_temp.check('old_email_gone', api_staff_lookup('{"email": "rupshi@obhoy.test"}'::jsonb)->>'error' = 'not_staff');
  perform pg_temp.check('second_run_is_harmless',
    (api_staff_set_email('{"from": "rupshi@obhoy.test", "to": "demo+rupshi@example.org"}'::jsonb)->>'ok')::boolean);
end $$;

-- check: late_accept_after_the_deadline
do $$
declare v_code text; v_res jsonb;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('badda', array['nilachal', 'buriganga', 'crescent', 'bhawal'], false);
  perform pg_temp.at(25);
  v_res := api_desk_accept(jsonb_build_object('hospital_id', 'nilachal',
             'request_id', pg_temp.req(v_code, 'nilachal'), 'doctor_name', 'Dr Late'));
  perform pg_temp.check('too_late', v_res->>'error' = 'not_waiting', v_res::text);
  perform pg_temp.check('moved_on', (pg_temp.em(v_code)).round = 2);
  perform set_config('obhoy.now', '', true);
end $$;

-- check: family_view_shapes
do $$
declare v_code text; v_view jsonb;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('aftabnagar', array['nilachal', 'buriganga'], true);
  v_view := api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('ok', (v_view->>'ok')::boolean);
  perform pg_temp.check('requests', jsonb_array_length(v_view->'requests') = 2);
  perform pg_temp.check('hospital_names', v_view->'requests'->0->'hospital'->>'name_en' = 'Nilachal General Hospital');
  perform pg_temp.check('price_shown', (v_view->'requests'->0->'price'->>'deposit_bdt')::integer = 10000);
  perform pg_temp.check('ambulance', v_view->'ambulance'->>'driver_name' = 'Rafiq Uddin');
  perform pg_temp.check('other_ambulances', jsonb_array_length(v_view->'other_ambulances') between 1 and 3);
  perform pg_temp.check('unknown_code', api_family_view('{"code": "nosuchcode1"}'::jsonb)->>'error' = 'not_found');
end $$;

-- check: review_1_no_phantom_bed_after_hold
-- A hospital that accepts with no free bed in that unit must not gain a bed when the hold runs out.
do $$
declare v_code text; v_free int;
begin
  perform pg_temp.reset();
  update hospital_units set free_beds = 0 where hospital_id = 'nilachal' and unit = 'emergency';
  v_code := pg_temp.new_case('badda', array['nilachal'], false, 'partial', 'emergency');
  perform api_desk_accept(jsonb_build_object('hospital_id', 'nilachal',
            'request_id', pg_temp.req(v_code, 'nilachal'), 'doctor_name', 'Dr Rahman'));
  perform pg_temp.at(60 * 60 * 3);
  perform api_family_view(jsonb_build_object('code', v_code));
  perform pg_temp.check('status_hold_expired', (pg_temp.em(v_code)).status = 'hold_expired', (pg_temp.em(v_code)).status);
  select free_beds into v_free from hospital_units where hospital_id = 'nilachal' and unit = 'emergency';
  perform pg_temp.check('still_zero_free_beds', v_free = 0, v_free::text);
end $$;

-- check: review_2_hold_lasts_until_the_ambulance_arrives
-- A red case far from the accepting hospital: the bed hold must not run out while the ambulance is still driving there.
do $$
declare v_code text; v_e emergencies; v_arrive timestamptz;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('aftabnagar', array['bhawal'], true);
  perform api_desk_accept(jsonb_build_object('hospital_id', 'bhawal',
            'request_id', pg_temp.req(v_code, 'bhawal'), 'doctor_name', 'Dr Karim'));
  v_e := pg_temp.em(v_code);
  select (trip->>'arrive_at')::timestamptz into v_arrive from ambulances where id = v_e.ambulance_id;
  perform pg_temp.check('trip_has_arrival', v_arrive is not null);
  perform pg_temp.check('hold_covers_trip', v_e.hold_until >= v_arrive,
    format('hold %s, ambulance arrives %s', v_e.hold_until, v_arrive));
end $$;

-- check: review_3_second_ambulance_request_keeps_the_first
-- Asking again (no ambulance chosen) must not swap away the ambulance already coming.
do $$
declare v_code text; v_first text; v_res jsonb; v_now_amb text;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('aftabnagar', array['nilachal'], true);
  select a.code into v_first from ambulances a join emergencies e on e.ambulance_id = a.id where e.code = v_code;
  v_res := api_request_ambulance(jsonb_build_object('code', v_code));
  select a.code into v_now_amb from ambulances a join emergencies e on e.ambulance_id = a.id where e.code = v_code;
  perform pg_temp.check('same_ambulance', v_now_amb = v_first, format('%s -> %s (%s)', v_first, v_now_amb, v_res));
  perform pg_temp.check('first_still_busy',
    (select busy_until > obhoy_now() and emergency_id is not null from ambulances where code = v_first));
end $$;

-- check: review_4_old_numbers_wiped_without_radar
-- The privacy page promises numbers go after 30 days; that must not depend on someone opening Radar.
do $$
declare v_code text;
begin
  perform pg_temp.reset();
  v_code := pg_temp.new_case('badda', array['nilachal'], false);
  update emergencies set created_at = now() - interval '31 days', phone = '01712345678' where code = v_code;
  perform pg_temp.new_case('badda', array['nilachal'], false);
  perform pg_temp.check('old_number_gone', (pg_temp.em(v_code)).phone is null, (pg_temp.em(v_code)).phone);
end $$;

-- check: review_5_report_flood_is_limited
-- One sender (same phone) cannot open case after case; real numbers only, the made-up 0100 demo range is exempt.
do $$
declare v_res jsonb; v_i int; v_refused int := 0;
begin
  perform pg_temp.reset();
  for v_i in 1..6 loop
    v_res := api_create_emergency(jsonb_build_object(
      'lang', 'en', 'type', 'maternal', 'danger', '{}'::jsonb, 'red', true, 'bleeding', false,
      'area_id', 'badda', 'phone', '01712345678', 'consent', true, 'match', 'full',
      'plan', '[{"hospital_id":"nilachal","unit":"maternity"}]'::jsonb));
    if (v_res->>'ok')::boolean is not true then v_refused := v_refused + 1; end if;
  end loop;
  perform pg_temp.check('some_refused', v_refused > 0, v_refused::text);
  perform pg_temp.check('ambulances_left', exists (select 1 from ambulances where busy_until is null));
end $$;


-- check: review_5b_sender_limit_off_in_demo_mode
-- Real use: one sender can't make more than 30 reports in 10 minutes. Demo mode (everyone on the venue Wi-Fi) has no sender limit.
do $$
declare v_res jsonb; v_i int; v_refused int;
begin
  perform pg_temp.reset();
  foreach v_res in array array['{"on": false}', '{"on": true}']::jsonb[] loop
    perform api_set_demo_mode(v_res);
    v_refused := 0;
    for v_i in 1..32 loop
      if (api_create_emergency(jsonb_build_object('lang', 'en', 'type', 'maternal', 'red', false, 'area_id', 'badda',
            'phone', '01009' || lpad(v_i::text, 6, '0'), 'consent', true, 'match', 'none',
            'client', repeat(case when (v_res->>'on')::boolean then 'b' else 'a' end, 64)))->>'ok')::boolean is not true then
        v_refused := v_refused + 1;
      end if;
    end loop;
    perform pg_temp.check('refused_when_demo_' || (v_res->>'on'), v_refused = case when (v_res->>'on')::boolean then 0 else 2 end, v_refused::text);
  end loop;
end $$;

rollback;
