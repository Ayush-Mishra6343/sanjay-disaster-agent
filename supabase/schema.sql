-- SANJAY — Supabase PostgreSQL Schema (RLS Enforced)
-- Separates Clinical Plane (ER/Responder) from Restricted ID Vault (Police/ID Liaison)

create extension if not exists "pgcrypto";

create type triage_level as enum ('RED', 'AMBER', 'GREEN', 'BLACK');
create type provenance_source as enum ('AI_VISION', 'VOICE_RESPONDER', 'MEDIC_CONFIRMED', 'QR_VERIFIED');
create type case_status as enum (
  'CAPTURED',
  'HOSPITAL_QUERYING',
  'HOSPITAL_DECLINED',
  'ALERT_SENT',
  'ACCEPTED',
  'DETERIORATION_UPDATE',
  'RE_ACKNOWLEDGED',
  'ARRIVED_QR_VERIFIED'
);
create type gps_source as enum ('AUTO_GPS', 'MANUAL_PIN', 'VOICE_LANDMARK', 'DEMO_LOCATION');

-- 1. Participating hospitals
create table if not exists hospitals (
  id text primary key,
  name text not null,
  short_name text not null,
  lat double precision not null,
  lng double precision not null,
  trauma_beds_available int not null default 0,
  icu_full boolean not null default false,
  status text not null default 'AVAILABLE'
    check (status in ('AVAILABLE', 'PENDING', 'DECLINED', 'ACCEPTED', 'REROUTED')),
  decline_reason text,
  eta_minutes int,
  traffic_status text not null default 'CLEAR'
    check (traffic_status in ('CLEAR', 'MODERATE', 'HEAVY', 'BLOCKED')),
  traffic_delay_min int not null default 0,
  corridor_name text,
  updated_at timestamptz not null default now()
);

-- 2. Clinical Plane: Cases
create table if not exists rescue_cases (
  id uuid primary key default gen_random_uuid(),
  tag_id text unique not null,
  triage triage_level, -- nullable by EMS safety rule (no silent pre-assignment)
  status case_status not null default 'CAPTURED',
  alert_version int not null default 1,
  requires_fresh_ack boolean not null default false,
  assigned_hospital_id text references hospitals(id),
  recommended_hospital_id text references hospitals(id),
  lat double precision,
  lng double precision,
  gps_accuracy_m double precision,
  gps_source gps_source,
  landmark text,
  consciousness text default 'Unknown',
  person_profile jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  arrived_at timestamptz,
  arrived_hospital text,
  arrived_confirmed_by text
);

-- 3. Clinical Plane: Observations (wounds, bleeding, LOC, vomiting)
create table if not exists clinical_observations (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references rescue_cases(id) on delete cascade,
  body_zone text not null,
  label text not null,
  severity_flag text not null check (severity_flag in ('RED_FLAG', 'CAUTION', 'INFO')),
  notes text,
  source provenance_source not null,
  verified boolean not null default false,
  verified_by text,
  alert_version int not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists idx_clinical_obs_case on clinical_observations(case_id);

-- 4. Restricted ID Vault (strictly separated; NEVER exposed to anon role)
create table if not exists id_traits (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references rescue_cases(id) on delete cascade,
  category text not null check (category in ('appearance', 'tattoo', 'scar', 'birthmark', 'watch', 'jewelry', 'clothing')),
  body_zone text not null,
  description text not null,
  color text,
  condition_note text,
  restricted_crop_url text,
  source provenance_source not null,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_id_traits_case on id_traits(case_id);

-- 5. Append-only audit log for every Restricted ID Vault access
create table if not exists id_access_audit (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references rescue_cases(id) on delete cascade,
  actor_role text not null,
  actor_name text not null,
  reason text not null,
  accessed_at timestamptz not null default now()
);
create index if not exists idx_id_audit_case on id_access_audit(case_id);

-- 6. Agent Decision & Evidence Trace (WireVoice pattern)
create table if not exists agent_traces (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references rescue_cases(id) on delete cascade,
  step_type text not null,
  summary text not null,
  evidence_ref text not null,
  reasoning text,
  requires_approval boolean not null default false,
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_agent_traces_case on agent_traces(case_id);

-- Auto-update updated_at trigger
create or replace function touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_hospitals_updated before update on hospitals
  for each row execute function touch_updated_at();
create trigger trg_cases_updated before update on rescue_cases
  for each row execute function touch_updated_at();

-- Enable Row-Level Security on ALL tables
alter table hospitals enable row level security;
alter table rescue_cases enable row level security;
alter table clinical_observations enable row level security;
alter table id_traits enable row level security;
alter table id_access_audit enable row level security;
alter table agent_traces enable row level security;

-- Authenticated operational roles (claims set via auth.jwt() -> app_metadata -> role)
create policy "auth_read_hospitals" on hospitals for select to authenticated using (true);
create policy "auth_update_hospitals" on hospitals for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('er_staff', 'command_admin'));

create policy "auth_rw_cases" on rescue_cases for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('responder', 'er_staff', 'command_admin'))
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') in ('responder', 'er_staff', 'command_admin'));

create policy "auth_rw_obs" on clinical_observations for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('responder', 'er_staff', 'command_admin'))
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') in ('responder', 'er_staff', 'command_admin'));

create policy "auth_read_traces" on agent_traces for select to authenticated using (true);
create policy "auth_insert_traces" on agent_traces for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') in ('responder', 'er_staff', 'command_admin'));

-- Restricted ID Vault: ONLY police_liaison / er_id_liaison / command_admin
create policy "vault_select_restricted" on id_traits for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('police_liaison', 'er_id_liaison', 'command_admin'));
create policy "vault_insert_responder" on id_traits for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') in ('responder', 'police_liaison', 'command_admin'));

-- Append-only audit log: NO UPDATE or DELETE policies for any role
create policy "audit_insert_only" on id_access_audit for insert to authenticated
  with check (true);
create policy "audit_read_admin" on id_access_audit for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('police_liaison', 'command_admin'));

-- Explicitly revoke anon access to restricted vault & audit log
revoke all on id_traits from anon;
revoke all on id_access_audit from anon;

-- 7. Family Reunification Inquiries (public intake, liaison verification)
create table if not exists family_inquiries (
  id text primary key,
  reporter_name text not null,
  contact text not null,
  query text not null,
  language text not null default 'hi-IN',
  matched_tag_id text,
  status text not null default 'OPEN'
    check (status in ('OPEN', 'VERIFIED_BY_LIAISON')),
  created_at timestamptz not null default now()
);
alter table family_inquiries enable row level security;
create policy "anon_insert_family_inquiry" on family_inquiries for insert to anon, authenticated with check (true);
create policy "liaison_read_family_inquiry" on family_inquiries for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('police_liaison', 'er_id_liaison', 'command_admin'));

-- Seed real Kanpur hospitals (bed/ICU counts are simulated demo data)
insert into hospitals (id, name, short_name, lat, lng, trauma_beds_available, icu_full, status, eta_minutes, traffic_status, traffic_delay_min, corridor_name) values
  ('hosp-metro', 'Madhuraj Multi Speciality Hospital', 'Madhuraj', 26.4796, 80.3175, 0, true, 'AVAILABLE', 4, 'MODERATE', 3, 'NH34 · Moti Jheel'),
  ('hosp-city', 'LLR Hospital (Hallett Trauma)', 'LLR Hospital', 26.4792, 80.3117, 2, false, 'AVAILABLE', 6, 'CLEAR', 0, 'Narendra Mohan Flyover'),
  ('hosp-apex', 'Regency Hospital (Sarvodaya Nagar)', 'Regency Hosp', 26.4794, 80.3016, 4, false, 'AVAILABLE', 11, 'CLEAR', 0, 'NH34 · Sarvodaya Nagar'),
  ('hosp-mariampur', 'Mariampur Hospital', 'Mariampur', 26.4650, 80.3059, 3, false, 'AVAILABLE', 9, 'CLEAR', 0, 'Govind Nagar Rd'),
  ('hosp-fortune', 'Fortune Hospital', 'Fortune', 26.4879, 80.2893, 5, false, 'AVAILABLE', 14, 'CLEAR', 0, 'NH34 · Kalyanpur Rd')
on conflict (id) do nothing;

-- Seed initial demo cases across Kanpur (honest demo coordinates, load-balanced across hospitals)
insert into rescue_cases (tag_id, triage, status, alert_version, requires_fresh_ack, assigned_hospital_id, recommended_hospital_id, lat, lng, gps_accuracy_m, gps_source, landmark, consciousness) values
  ('SJ-042', null, 'CAPTURED', 1, false, null, 'hosp-city', 26.4758, 80.3168, 0, 'DEMO_LOCATION', 'Moti Jheel Rd, Swaroop Nagar, Kanpur (Demo)', 'Brief LOC'),
  ('SJ-019', 'AMBER', 'ACCEPTED', 1, false, 'hosp-apex', 'hosp-apex', 26.4829, 80.3001, 0, 'DEMO_LOCATION', 'Rawatpur Crossing, GT Rd, Kanpur (Demo)', 'Alert'),
  ('SJ-043', 'GREEN', 'ALERT_SENT', 1, false, 'hosp-mariampur', 'hosp-mariampur', 26.4665, 80.3115, 0, 'DEMO_LOCATION', 'Mariampur Rd, Govind Nagar, Kanpur (Demo)', 'Alert')
on conflict (tag_id) do nothing;

alter publication supabase_realtime add table rescue_cases;
alter publication supabase_realtime add table clinical_observations;
alter publication supabase_realtime add table hospitals;
alter publication supabase_realtime add table agent_traces;
