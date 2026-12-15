-- Obhoy v2 demo data. EVERYTHING HERE IS FICTIONAL: the hospitals, their
-- beds, doctors on duty, blood stock and prices, the ambulances and drivers,
-- and the 30 days of past emergencies. Every phone number is in the made-up
-- 0100 range, which no Bangladeshi operator uses.

insert into settings (key, value) values ('demo_mode', 'true'::jsonb)
on conflict (key) do update set value = excluded.value;

insert into districts (id, name_bn, name_en, lat, lng) values
  ('dhaka', 'ঢাকা', 'Dhaka', 23.7808, 90.4000),
  ('narayanganj', 'নারায়ণগঞ্জ', 'Narayanganj', 23.6238, 90.5000),
  ('gazipur', 'গাজীপুর', 'Gazipur', 24.0023, 90.4264),
  ('shariatpur', 'শরীয়তপুর', 'Shariatpur', 23.2423, 90.4348),
  ('chattogram', 'চট্টগ্রাম', 'Chattogram', 22.3569, 91.7832);

insert into areas (id, district_id, name_bn, name_en, lat, lng, sort) values
  ('aftabnagar', 'dhaka', 'আফতাবনগর', 'Aftabnagar', 23.7667, 90.4469, 1),
  ('badda', 'dhaka', 'বাড্ডা', 'Badda', 23.7806, 90.4250, 2),
  ('mirpur10', 'dhaka', 'মিরপুর ১০', 'Mirpur 10', 23.8069, 90.3687, 3),
  ('dhanmondi', 'dhaka', 'ধানমন্ডি', 'Dhanmondi', 23.7461, 90.3742, 4),
  ('uttara', 'dhaka', 'উত্তরা', 'Uttara', 23.8759, 90.3795, 5),
  ('jatrabari', 'dhaka', 'যাত্রাবাড়ী', 'Jatrabari', 23.7104, 90.4349, 6),
  ('narayanganj', 'narayanganj', 'নারায়ণগঞ্জ শহর', 'Narayanganj city', 23.6238, 90.5000, 7),
  ('gazipur', 'gazipur', 'গাজীপুর শহর', 'Gazipur city', 23.9999, 90.4203, 8),
  ('shariatpur', 'shariatpur', 'শরীয়তপুর সদর', 'Shariatpur Sadar', 23.2423, 90.4348, 9),
  ('agrabad', 'chattogram', 'আগ্রাবাদ, চট্টগ্রাম', 'Agrabad, Chattogram', 22.3260, 91.8120, 10);

insert into hospitals (id, name_bn, name_en, kind, district_id, address_bn, address_en, lat, lng, phone, er_load, prices_published) values
  ('rupshi', 'রূপসী ক্লিনিক', 'Rupshi Clinic', 'private', 'dhaka',
   'সি ব্লক, আফতাবনগর', 'Block C, Aftabnagar', 23.7740, 90.4500, '01000000101', 0.35, true),
  ('nilachal', 'নীলাচল জেনারেল হাসপাতাল', 'Nilachal General Hospital', 'private', 'dhaka',
   'রামপুরা, ডিআইটি রোডের পাশে', 'Rampura, by DIT Road', 23.7613, 90.4210, '01000000102', 0.55, true),
  ('mayerachol', 'মায়ের আঁচল মা ও শিশু হাসপাতাল', 'Mayer Achol Mother and Child Hospital', 'private', 'dhaka',
   'মধ্য বাড্ডা', 'Middle Badda', 23.7795, 90.4268, '01000000103', 0.45, true),
  ('kishalay', 'কিশলয় শিশু হাসপাতাল', 'Kishalay Children''s Hospital', 'government', 'dhaka',
   'মিরপুর ১০ গোলচত্বরের কাছে', 'Near Mirpur 10 roundabout', 23.8040, 90.3640, '01000000104', 0.85, true),
  ('hridoy', 'হৃদয় হার্ট সেন্টার', 'Hridoy Heart Centre', 'private', 'dhaka',
   'রোড ২৭, ধানমন্ডি', 'Road 27, Dhanmondi', 23.7425, 90.3790, '01000000105', 0.50, true),
  ('prantik', 'প্রান্তিক নিউরো হাসপাতাল', 'Prantik Neuro Hospital', 'private', 'dhaka',
   'তেজগাঁও', 'Tejgaon', 23.7700, 90.3950, '01000000106', 0.60, false),
  ('buriganga', 'বুড়িগঙ্গা সরকারি হাসপাতাল', 'Buriganga Government Hospital', 'government', 'dhaka',
   'যাত্রাবাড়ী', 'Jatrabari', 23.7150, 90.4310, '01000000107', 0.90, true),
  ('shitalakshya', 'শীতলক্ষ্যা সরকারি হাসপাতাল', 'Shitalakshya Government Hospital', 'government', 'narayanganj',
   'চাষাড়া, নারায়ণগঞ্জ', 'Chashara, Narayanganj', 23.6200, 90.5010, '01000000108', 0.80, true),
  ('bhawal', 'ভাওয়াল সরকারি হাসপাতাল', 'Bhawal Government Hospital', 'government', 'gazipur',
   'জয়দেবপুর, গাজীপুর', 'Joydebpur, Gazipur', 23.9980, 90.4180, '01000000109', 0.75, true),
  ('crescent', 'উত্তরা ক্রিসেন্ট হাসপাতাল', 'Uttara Crescent Hospital', 'private', 'dhaka',
   'সেক্টর ৭, উত্তরা', 'Sector 7, Uttara', 23.8730, 90.3980, '01000000110', 0.50, true);

insert into hospital_units (hospital_id, unit, total_beds, free_beds) values
  ('rupshi', 'emergency', 4, 2), ('rupshi', 'maternity', 6, 3),
  ('nilachal', 'emergency', 10, 4), ('nilachal', 'icu', 8, 2), ('nilachal', 'hdu', 6, 1),
  ('nilachal', 'maternity', 12, 3), ('nilachal', 'nicu', 6, 2), ('nilachal', 'dengue', 10, 3),
  ('mayerachol', 'maternity', 10, 4), ('mayerachol', 'nicu', 6, 2), ('mayerachol', 'emergency', 4, 1),
  ('kishalay', 'picu', 10, 3), ('kishalay', 'nicu', 12, 2), ('kishalay', 'emergency', 8, 3),
  ('hridoy', 'ccu', 12, 3), ('hridoy', 'icu', 8, 2), ('hridoy', 'emergency', 6, 2),
  ('prantik', 'icu', 6, 2), ('prantik', 'hdu', 8, 3), ('prantik', 'emergency', 4, 1),
  ('buriganga', 'emergency', 20, 6), ('buriganga', 'icu', 10, 1), ('buriganga', 'hdu', 8, 2),
  ('buriganga', 'maternity', 20, 5), ('buriganga', 'burn', 20, 4), ('buriganga', 'dengue', 30, 8),
  ('shitalakshya', 'emergency', 15, 5), ('shitalakshya', 'icu', 6, 1), ('shitalakshya', 'maternity', 15, 4),
  ('shitalakshya', 'dengue', 20, 6), ('shitalakshya', 'picu', 4, 1),
  ('bhawal', 'emergency', 12, 4), ('bhawal', 'icu', 6, 2), ('bhawal', 'hdu', 6, 2), ('bhawal', 'ccu', 4, 1),
  ('bhawal', 'maternity', 10, 3), ('bhawal', 'dengue', 12, 4),
  ('crescent', 'emergency', 8, 3), ('crescent', 'icu', 8, 2), ('crescent', 'hdu', 6, 2),
  ('crescent', 'dengue', 10, 4), ('crescent', 'maternity', 8, 2);

insert into hospital_staff (hospital_id, specialty, on_duty) values
  ('rupshi', 'obstetrician', true), ('rupshi', 'anaesthetist', false), ('rupshi', 'medicine', true),
  ('rupshi', 'emergency_physician', true),
  ('nilachal', 'obstetrician', true), ('nilachal', 'anaesthetist', true), ('nilachal', 'surgeon', true),
  ('nilachal', 'paediatrician', true), ('nilachal', 'medicine', true), ('nilachal', 'emergency_physician', true),
  ('nilachal', 'cardiologist', false), ('nilachal', 'neurologist', false),
  ('mayerachol', 'obstetrician', true), ('mayerachol', 'anaesthetist', true), ('mayerachol', 'paediatrician', true),
  ('kishalay', 'paediatrician', true), ('kishalay', 'anaesthetist', true), ('kishalay', 'surgeon', false),
  ('hridoy', 'cardiologist', true), ('hridoy', 'medicine', true), ('hridoy', 'emergency_physician', true),
  ('hridoy', 'anaesthetist', true),
  ('prantik', 'neurologist', true), ('prantik', 'medicine', true), ('prantik', 'emergency_physician', true),
  ('buriganga', 'burn_surgeon', true), ('buriganga', 'surgeon', true), ('buriganga', 'anaesthetist', true),
  ('buriganga', 'obstetrician', true), ('buriganga', 'medicine', true), ('buriganga', 'emergency_physician', true),
  ('buriganga', 'paediatrician', false), ('buriganga', 'cardiologist', false), ('buriganga', 'neurologist', false),
  ('shitalakshya', 'obstetrician', true), ('shitalakshya', 'anaesthetist', true), ('shitalakshya', 'surgeon', true),
  ('shitalakshya', 'medicine', true), ('shitalakshya', 'emergency_physician', true),
  ('shitalakshya', 'paediatrician', true), ('shitalakshya', 'cardiologist', false),
  ('bhawal', 'cardiologist', true), ('bhawal', 'medicine', true), ('bhawal', 'surgeon', true),
  ('bhawal', 'anaesthetist', true), ('bhawal', 'obstetrician', true), ('bhawal', 'emergency_physician', true),
  ('bhawal', 'neurologist', false),
  ('crescent', 'medicine', true), ('crescent', 'emergency_physician', true), ('crescent', 'obstetrician', true),
  ('crescent', 'anaesthetist', true), ('crescent', 'surgeon', true);

-- Mayer Achol has no blood bank at all (no row), on purpose.
insert into hospital_equipment (hospital_id, equipment, working) values
  ('rupshi', 'operating_theatre', true), ('rupshi', 'xray', true), ('rupshi', 'blood_bank', true),
  ('nilachal', 'operating_theatre', true), ('nilachal', 'xray', true), ('nilachal', 'ct_scan', false),
  ('nilachal', 'blood_bank', true),
  ('mayerachol', 'operating_theatre', true), ('mayerachol', 'xray', false),
  ('kishalay', 'operating_theatre', true), ('kishalay', 'xray', true), ('kishalay', 'blood_bank', true),
  ('hridoy', 'operating_theatre', true), ('hridoy', 'xray', true), ('hridoy', 'blood_bank', true),
  ('prantik', 'ct_scan', true), ('prantik', 'xray', true),
  ('buriganga', 'operating_theatre', true), ('buriganga', 'xray', true), ('buriganga', 'ct_scan', false),
  ('buriganga', 'blood_bank', true),
  ('shitalakshya', 'operating_theatre', true), ('shitalakshya', 'xray', true), ('shitalakshya', 'blood_bank', true),
  ('bhawal', 'operating_theatre', true), ('bhawal', 'xray', true), ('bhawal', 'ct_scan', true),
  ('bhawal', 'blood_bank', true),
  ('crescent', 'operating_theatre', true), ('crescent', 'xray', true), ('crescent', 'blood_bank', true);

insert into blood_stock (hospital_id, blood_group, bags) values
  ('rupshi', 'A+', 1), ('rupshi', 'B+', 2), ('rupshi', 'O+', 3), ('rupshi', 'O-', 0),
  ('nilachal', 'A+', 4), ('nilachal', 'A-', 1), ('nilachal', 'B+', 5), ('nilachal', 'B-', 1),
  ('nilachal', 'O+', 6), ('nilachal', 'O-', 2), ('nilachal', 'AB+', 2), ('nilachal', 'AB-', 0),
  ('kishalay', 'A+', 3), ('kishalay', 'B+', 4), ('kishalay', 'O+', 5), ('kishalay', 'O-', 2), ('kishalay', 'AB+', 1),
  ('hridoy', 'A+', 2), ('hridoy', 'B+', 3), ('hridoy', 'O+', 4), ('hridoy', 'O-', 1),
  ('buriganga', 'A+', 8), ('buriganga', 'A-', 2), ('buriganga', 'B+', 10), ('buriganga', 'B-', 2),
  ('buriganga', 'O+', 12), ('buriganga', 'O-', 3), ('buriganga', 'AB+', 4), ('buriganga', 'AB-', 1),
  ('shitalakshya', 'A+', 5), ('shitalakshya', 'B+', 6), ('shitalakshya', 'O+', 7), ('shitalakshya', 'O-', 2),
  ('shitalakshya', 'AB+', 2),
  ('bhawal', 'A+', 4), ('bhawal', 'B+', 5), ('bhawal', 'O+', 6), ('bhawal', 'O-', 1), ('bhawal', 'AB+', 1),
  ('crescent', 'A+', 3), ('crescent', 'A-', 1), ('crescent', 'B+', 4), ('crescent', 'O+', 5), ('crescent', 'O-', 1),
  ('crescent', 'AB+', 1);

insert into prices (hospital_id, emergency_type, deposit_bdt, min_bdt, max_bdt) values
  ('rupshi', 'maternal', 8000, 20000, 35000), ('rupshi', 'dengue', 3000, 8000, 20000), ('rupshi', 'other', 2000, 3000, 10000),
  ('nilachal', 'maternal', 10000, 25000, 45000), ('nilachal', 'injury', 15000, 30000, 80000),
  ('nilachal', 'child', 8000, 15000, 40000), ('nilachal', 'dengue', 5000, 12000, 30000),
  ('nilachal', 'other', 5000, 8000, 25000),
  ('mayerachol', 'maternal', 12000, 30000, 55000), ('mayerachol', 'child', 6000, 12000, 30000),
  ('kishalay', 'child', 500, 2000, 8000), ('kishalay', 'other', 300, 1000, 5000),
  ('hridoy', 'heart', 30000, 60000, 250000), ('hridoy', 'dengue', 8000, 15000, 40000), ('hridoy', 'other', 8000, 10000, 30000),
  ('prantik', 'stroke', 25000, 50000, 200000), ('prantik', 'dengue', 8000, 15000, 40000), ('prantik', 'other', 8000, 10000, 30000),
  ('buriganga', 'maternal', 500, 3000, 12000), ('buriganga', 'injury', 500, 3000, 15000),
  ('buriganga', 'burns', 500, 5000, 30000), ('buriganga', 'dengue', 200, 1500, 6000), ('buriganga', 'other', 200, 1000, 5000),
  ('shitalakshya', 'maternal', 500, 3000, 12000), ('shitalakshya', 'injury', 500, 3000, 15000),
  ('shitalakshya', 'child', 300, 2000, 8000), ('shitalakshya', 'dengue', 200, 1500, 6000),
  ('shitalakshya', 'other', 200, 1000, 5000),
  ('bhawal', 'maternal', 500, 3000, 12000), ('bhawal', 'injury', 500, 3000, 15000), ('bhawal', 'heart', 1000, 5000, 30000),
  ('bhawal', 'dengue', 200, 1500, 6000), ('bhawal', 'other', 200, 1000, 5000),
  ('crescent', 'maternal', 15000, 35000, 60000), ('crescent', 'injury', 15000, 30000, 90000),
  ('crescent', 'dengue', 6000, 12000, 35000), ('crescent', 'other', 6000, 8000, 25000);

-- Bed counts were last updated a few minutes to two hours ago, so the
-- "how fresh is this number" part of the bed forecast has something to do.
update hospital_units
  set updated_at = now() - make_interval(mins => 5 + (abs(hashtext(hospital_id || unit)) % 115));

insert into ambulances (id, code, kind, driver_name, phone, base_lat, base_lng, fare_bdt) values
  ('a01', 'AMB-01', 'ac_oxygen', 'Rafiq Uddin', '01000000201', 23.7600, 90.4510, 900),
  ('a02', 'AMB-02', 'ac_oxygen', 'Salam Mia', '01000000202', 23.7810, 90.4600, 900),
  ('a03', 'AMB-03', 'basic', 'Jahid Hasan', '01000000203', 23.7450, 90.4400, 700),
  ('a04', 'AMB-04', 'icu', 'Kamal Hossain', '01000000204', 23.8070, 90.3690, 3500),
  ('a05', 'AMB-05', 'ac_oxygen', 'Shahin Alam', '01000000205', 23.7465, 90.3745, 900),
  ('a06', 'AMB-06', 'basic', 'Nurul Islam', '01000000206', 23.8760, 90.3800, 700),
  ('a07', 'AMB-07', 'ac_oxygen', 'Babul Sheikh', '01000000207', 23.6240, 90.5000, 900),
  ('a08', 'AMB-08', 'basic', 'Mizanur Rahman', '01000000208', 23.9990, 90.4200, 700);

-- Sign-in accounts. Passwords are set in Supabase Auth (or printed by
-- offline mode); they are never stored in these tables.
insert into staff (email, role, hospital_id, display_name) values
  ('rupshi@obhoy.test', 'triage', 'rupshi', 'Rupshi Clinic desk'),
  ('nilachal@obhoy.test', 'triage', 'nilachal', 'Nilachal General desk'),
  ('mayerachol@obhoy.test', 'triage', 'mayerachol', 'Mayer Achol desk'),
  ('kishalay@obhoy.test', 'triage', 'kishalay', 'Kishalay Children''s desk'),
  ('hridoy@obhoy.test', 'triage', 'hridoy', 'Hridoy Heart Centre desk'),
  ('prantik@obhoy.test', 'triage', 'prantik', 'Prantik Neuro desk'),
  ('buriganga@obhoy.test', 'triage', 'buriganga', 'Buriganga Government desk'),
  ('shitalakshya@obhoy.test', 'triage', 'shitalakshya', 'Shitalakshya Government desk'),
  ('bhawal@obhoy.test', 'triage', 'bhawal', 'Bhawal Government desk'),
  ('crescent@obhoy.test', 'triage', 'crescent', 'Uttara Crescent desk'),
  ('radar@obhoy.test', 'radar', null, 'Health officials (demo)');

-- 30 days of made-up past emergencies for Radar. A fixed random seed keeps
-- the pattern the same on every machine. Dengue grows over the month.
do $$
declare
  v_day integer;
  v_n integer;
  v_i integer;
  v_seq integer := 0;
  v_r double precision;
  v_dengue double precision;
  v_area areas;
  v_type text;
  v_at timestamptz;
  v_red boolean;
  v_status text;
  v_match text;
  v_hid text;
  v_acc timestamptz;
  v_lat double precision;
  v_lng double precision;
  v_capable text[];
begin
  perform setseed(0.2026);
  for v_day in 1..30 loop
    v_n := 8 + floor(random() * 6)::integer + case when v_day <= 10 then 3 else 0 end;
    for v_i in 1..v_n loop
      v_seq := v_seq + 1;
      v_at := ((date_trunc('day', now() at time zone 'Asia/Dhaka') - make_interval(days => v_day))
               + make_interval(mins => floor(random() * 1440)::integer)) at time zone 'Asia/Dhaka';

      v_r := random();
      select * into v_area from areas where id = case
        when v_r < 0.14 then 'aftabnagar' when v_r < 0.28 then 'badda' when v_r < 0.42 then 'mirpur10'
        when v_r < 0.52 then 'dhanmondi' when v_r < 0.64 then 'uttara' when v_r < 0.76 then 'jatrabari'
        when v_r < 0.86 then 'narayanganj' when v_r < 0.94 then 'gazipur' when v_r < 0.97 then 'shariatpur'
        else 'agrabad' end;

      v_dengue := 0.12 + 0.18 * (30 - v_day) / 29.0;
      v_r := random();
      v_type := case
        when v_r < v_dengue then 'dengue' when v_r < v_dengue + 0.18 then 'injury'
        when v_r < v_dengue + 0.32 then 'maternal' when v_r < v_dengue + 0.46 then 'child'
        when v_r < v_dengue + 0.56 then 'heart' when v_r < v_dengue + 0.63 then 'stroke'
        when v_r < v_dengue + 0.68 then 'burns' else 'other' end;

      v_red := random() < 0.35;
      v_lat := v_area.lat + (random() - 0.5) * 0.02;
      v_lng := v_area.lng + (random() - 0.5) * 0.02;
      v_capable := case v_type
        when 'maternal' then array['nilachal', 'mayerachol', 'buriganga', 'shitalakshya', 'bhawal', 'crescent']
        when 'injury' then array['nilachal', 'buriganga', 'shitalakshya', 'bhawal', 'crescent']
        when 'child' then array['nilachal', 'mayerachol', 'kishalay', 'shitalakshya']
        when 'heart' then array['hridoy', 'bhawal']
        when 'stroke' then array['prantik']
        when 'burns' then array['buriganga']
        else array['rupshi', 'nilachal', 'hridoy', 'prantik', 'buriganga', 'shitalakshya', 'bhawal', 'crescent'] end;

      v_hid := null;
      v_acc := null;
      v_r := random();
      if v_area.id in ('shariatpur', 'agrabad') then
        v_status := 'no_hospital';
        v_match := 'none';
      elsif v_r < 0.06 then
        v_status := 'no_answer';
        v_match := 'full';
      else
        v_status := 'arrived';
        v_match := case when v_r < 0.11 then 'partial' else 'full' end;
        select h.id into v_hid from hospitals h
          where v_match = 'partial' or h.id = any (v_capable)
          order by obhoy_km(h.lat, h.lng, v_lat, v_lng) limit 1;
        v_acc := v_at + make_interval(secs => (40 + floor(random() * 300))::integer);
      end if;

      insert into emergencies (code, created_at, lang, type, type_source, urgency, danger, red, bleeding,
                               blood_group, area_id, district_id, lat, lng, phone, consent_at, demo_mode,
                               round_seconds, status, match, round, accepted_hospital_id, accepted_at,
                               hold_until, arrived_at, closed_at, closed_reason)
      values ('seed' || lpad(v_seq::text, 6, '0') || substr(md5(v_seq::text), 1, 6), v_at,
              case when random() < 0.8 then 'bn' else 'en' end, v_type, 'seed',
              case when v_red then 'emergency' else 'urgent' end, '{}'::jsonb, v_red,
              v_type in ('maternal', 'injury', 'dengue') and v_red, null, v_area.id, v_area.district_id,
              v_lat, v_lng, '0100900' || lpad(v_seq::text, 4, '0'), v_at, false, 180, v_status, v_match,
              case when v_status = 'no_hospital' then 0 when random() < 0.15 then 2 else 1 end,
              v_hid, v_acc, v_acc + interval '30 minutes',
              case when v_acc is not null then v_acc + make_interval(mins => (10 + floor(random() * 40))::integer) end,
              case when v_status = 'arrived' then v_acc + interval '40 minutes' else v_at + interval '9 minutes' end,
              case v_status when 'no_hospital' then 'no_hospital_40km' when 'no_answer' then 'no_answer' end);
    end loop;
  end loop;
end $$;
