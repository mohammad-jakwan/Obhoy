-- Obhoy v2: tables.
--
-- Every table has row-level security switched on and no policies, so the
-- anon and authenticated roles can neither read nor change anything directly.
-- All reads and writes go through the api_* functions (see the next
-- migrations), which only the server's service_role may call.

create table settings (
  key text primary key,
  value jsonb not null
);

create table districts (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  name_bn text not null,
  name_en text not null,
  lat double precision not null,
  lng double precision not null
);

create table areas (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  district_id text not null references districts (id),
  name_bn text not null,
  name_en text not null,
  lat double precision not null,
  lng double precision not null,
  sort integer not null default 0
);

create table hospitals (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  name_bn text not null,
  name_en text not null,
  kind text not null check (kind in ('government', 'private')),
  district_id text not null references districts (id),
  address_bn text not null,
  address_en text not null,
  lat double precision not null,
  lng double precision not null,
  phone text not null check (phone ~ '^01[0-9]{9}$'),
  er_load real not null default 0.5 check (er_load >= 0 and er_load <= 1),
  prices_published boolean not null default true,
  updated_at timestamptz not null default now()
);

create table hospital_units (
  hospital_id text not null references hospitals (id) on delete cascade,
  unit text not null check (unit in ('emergency', 'icu', 'hdu', 'ccu', 'picu', 'nicu', 'maternity', 'burn', 'dengue')),
  total_beds integer not null check (total_beds >= 0 and total_beds <= 2000),
  free_beds integer not null check (free_beds >= 0),
  updated_at timestamptz not null default now(),
  primary key (hospital_id, unit),
  check (free_beds <= total_beds)
);

create table hospital_staff (
  hospital_id text not null references hospitals (id) on delete cascade,
  specialty text not null check (specialty in ('obstetrician', 'anaesthetist', 'surgeon', 'paediatrician', 'cardiologist', 'neurologist', 'burn_surgeon', 'medicine', 'emergency_physician')),
  on_duty boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (hospital_id, specialty)
);

create table hospital_equipment (
  hospital_id text not null references hospitals (id) on delete cascade,
  equipment text not null check (equipment in ('operating_theatre', 'xray', 'ct_scan', 'blood_bank')),
  working boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (hospital_id, equipment)
);

create table blood_stock (
  hospital_id text not null references hospitals (id) on delete cascade,
  blood_group text not null check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  bags integer not null default 0 check (bags >= 0 and bags <= 10000),
  updated_at timestamptz not null default now(),
  primary key (hospital_id, blood_group)
);

-- Prices are shown to families and never used to rank hospitals.
create table prices (
  hospital_id text not null references hospitals (id) on delete cascade,
  emergency_type text not null check (emergency_type in ('maternal', 'injury', 'child', 'heart', 'stroke', 'burns', 'dengue', 'other')),
  deposit_bdt integer not null check (deposit_bdt >= 0),
  min_bdt integer not null check (min_bdt >= 0),
  max_bdt integer not null,
  primary key (hospital_id, emergency_type),
  check (max_bdt >= min_bdt)
);

-- An ambulance is free when busy_until is empty or in the past. Its movement
-- is simulated from the times stored in trip; there is no driver app yet.
create table ambulances (
  id text primary key,
  code text not null unique,
  kind text not null check (kind in ('basic', 'ac_oxygen', 'icu')),
  driver_name text not null,
  phone text not null check (phone ~ '^01[0-9]{9}$'),
  base_lat double precision not null,
  base_lng double precision not null,
  fare_bdt integer not null check (fare_bdt >= 0),
  busy_until timestamptz,
  emergency_id uuid,
  trip jsonb
);

-- No patient names are kept. The phone number is the family's call-back
-- number; it is wiped 30 days after the emergency.
create table emergencies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]{8,32}$'),
  created_at timestamptz not null default now(),
  lang text not null check (lang in ('bn', 'en')),
  type text not null check (type in ('maternal', 'injury', 'child', 'heart', 'stroke', 'burns', 'dengue', 'other')),
  type_source text not null check (type_source in ('tile', 'ai', 'seed')),
  ai jsonb,
  urgency text check (urgency in ('emergency', 'urgent', 'routine', 'general')),
  danger jsonb not null default '{}'::jsonb,
  red boolean not null,
  bleeding boolean not null default false,
  blood_group text check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown')),
  area_id text references areas (id),
  district_id text references districts (id),
  lat double precision not null,
  lng double precision not null,
  -- Real mobile numbers (01[3-9] + 8 digits), or the made-up 0100 range for demo data.
  phone text check (phone is null or phone ~ '^01[3-9][0-9]{8}$' or phone ~ '^0100[0-9]{7}$'),
  consent_at timestamptz not null,
  demo_mode boolean not null default false,
  round_seconds integer not null check (round_seconds between 5 and 600),
  status text not null check (status in ('asking', 'accepted', 'arrived', 'no_answer', 'no_hospital', 'hold_expired')),
  match text not null check (match in ('full', 'partial', 'none')),
  plan jsonb not null default '[]'::jsonb,
  skipped jsonb not null default '[]'::jsonb,
  nearest_er jsonb,
  t_max real,
  round integer not null default 0,
  round_deadline timestamptz,
  accepted_hospital_id text references hospitals (id),
  accepted_unit text,
  accepted_at timestamptz,
  doctor_name text,
  hold_until timestamptz,
  arrived_at timestamptz,
  closed_at timestamptz,
  closed_reason text check (closed_reason in ('no_hospital_40km', 'no_answer')),
  ambulance_id text references ambulances (id)
);

alter table ambulances
  add constraint ambulances_emergency_fk foreign key (emergency_id) references emergencies (id) on delete set null;

create table requests (
  id uuid primary key default gen_random_uuid(),
  emergency_id uuid not null references emergencies (id) on delete cascade,
  hospital_id text not null references hospitals (id),
  round integer not null check (round between 1 and 3),
  rank integer not null,
  sent_at timestamptz not null,
  deadline timestamptz not null,
  status text not null check (status in ('waiting', 'accepted', 'redirected', 'timed_out', 'withdrawn')),
  answered_at timestamptz,
  doctor_name text,
  redirect_reason text,
  unit text,
  missing jsonb not null default '[]'::jsonb,
  score real,
  t_min real,
  km real,
  p_free real,
  p_source text check (p_source in ('ai', 'estimate')),
  unique (emergency_id, hospital_id)
);

create table timeline (
  id bigserial primary key,
  emergency_id uuid not null references emergencies (id) on delete cascade,
  at timestamptz not null,
  kind text not null,
  data jsonb not null default '{}'::jsonb
);

-- Who may sign in to Obhoy Triage (one account per hospital) and Obhoy Radar.
-- Passwords live in Supabase Auth, never here.
create table staff (
  email text primary key check (email = lower(email)),
  role text not null check (role in ('triage', 'radar')),
  hospital_id text references hospitals (id),
  display_name text not null,
  check ((role = 'triage') = (hospital_id is not null))
);

create index emergencies_status_idx on emergencies (status);
create index emergencies_created_idx on emergencies (created_at);
create index requests_hospital_idx on requests (hospital_id, status);
create index requests_emergency_idx on requests (emergency_id);
create index timeline_emergency_idx on timeline (emergency_id, at);

alter table settings enable row level security;
alter table districts enable row level security;
alter table areas enable row level security;
alter table hospitals enable row level security;
alter table hospital_units enable row level security;
alter table hospital_staff enable row level security;
alter table hospital_equipment enable row level security;
alter table blood_stock enable row level security;
alter table prices enable row level security;
alter table ambulances enable row level security;
alter table emergencies enable row level security;
alter table requests enable row level security;
alter table timeline enable row level security;
alter table staff enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
