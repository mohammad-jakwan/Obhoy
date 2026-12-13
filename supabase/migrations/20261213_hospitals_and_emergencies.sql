-- Obhoy: first database tables (written 13 Dec 2026).
-- Run this in the Supabase SQL editor.

create extension if not exists pgcrypto;

-- Emergency types a family can report.
create type emergency_kind as enum (
  'maternal', 'injury', 'child', 'heart', 'stroke', 'burns', 'dengue', 'other'
);

-- Where an emergency is in its life.
create type emergency_state as enum (
  'reported', 'offered', 'accepted', 'on_the_way', 'arrived', 'cancelled'
);

-- Hospitals that can receive patients.
create table hospitals (
  id            uuid primary key default gen_random_uuid(),
  name_en       text not null,
  name_bn       text not null,
  district      text not null,
  area          text,
  phone         text,
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  has_er        boolean not null default true,
  -- Which emergency kinds this hospital can treat.
  handles       emergency_kind[] not null default '{}',
  free_beds     integer not null default 0 check (free_beds >= 0),
  beds_updated_at timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create index hospitals_district_idx on hospitals (district);

-- One row per emergency a family reports.
create table emergencies (
  id            uuid primary key default gen_random_uuid(),
  kind          emergency_kind not null,
  state         emergency_state not null default 'reported',
  description   text,              -- what the family typed or said
  language      text check (language in ('bn', 'en', 'banglish')),
  lat           double precision check (lat between -90 and 90),
  lng           double precision check (lng between -180 and 180),
  area          text,              -- if they picked an area instead of sharing location
  contact_phone text,
  hospital_id   uuid references hospitals (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((lat is not null and lng is not null) or area is not null)
);

create index emergencies_state_idx on emergencies (state);
create index emergencies_hospital_idx on emergencies (hospital_id);

-- Keep updated_at fresh on every change.
create or replace function touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger emergencies_touch
  before update on emergencies
  for each row execute function touch_updated_at();

-- Lock both tables down; the app's server reaches them with the service key.
alter table hospitals   enable row level security;
alter table emergencies enable row level security;

-- Anyone may read the hospital list (names, places, free beds).
create policy "hospitals are public" on hospitals for select using (true);
