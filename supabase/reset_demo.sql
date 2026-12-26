-- One-click reset for SANJAY central Kanpur demo data (Supabase SQL Editor)
-- Leaves schema & strict RLS policies intact.

truncate table id_access_audit, agent_traces, id_traits, clinical_observations, rescue_cases, family_inquiries cascade;

update hospitals set
  status = 'AVAILABLE',
  decline_reason = null,
  traffic_status = case id when 'hosp-metro' then 'MODERATE' else 'CLEAR' end,
  traffic_delay_min = case id when 'hosp-metro' then 3 else 0 end,
  trauma_beds_available = case id
    when 'hosp-metro' then 0
    when 'hosp-city' then 2
    when 'hosp-apex' then 4
    when 'hosp-mariampur' then 3
    when 'hosp-fortune' then 5
    else trauma_beds_available
  end,
  icu_full = (id = 'hosp-metro');

insert into rescue_cases (tag_id, triage, status, alert_version, requires_fresh_ack, assigned_hospital_id, recommended_hospital_id, lat, lng, gps_accuracy_m, gps_source, landmark, consciousness) values
  ('SJ-042', null, 'CAPTURED', 1, false, null, 'hosp-city', 26.4758, 80.3168, 6, 'AUTO_GPS', 'Moti Jheel Rd, Swaroop Nagar, Kanpur', 'Brief LOC'),
  ('SJ-019', 'AMBER', 'ACCEPTED', 1, false, 'hosp-apex', 'hosp-apex', 26.4829, 80.3001, 8, 'AUTO_GPS', 'Rawatpur Crossing, GT Rd, Kanpur', 'Alert'),
  ('SJ-043', 'GREEN', 'ALERT_SENT', 1, false, 'hosp-mariampur', 'hosp-mariampur', 26.4665, 80.3115, 10, 'AUTO_GPS', 'Mariampur Rd, Govind Nagar, Kanpur', 'Alert')
on conflict (tag_id) do nothing;
