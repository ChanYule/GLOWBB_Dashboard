-- Aggregate diagnostics only. Run in the Supabase SQL editor for this project.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '90s';

SELECT now() AS measured_at, pg_database_size(current_database()) AS database_bytes;

SELECT n.nspname AS schema_name, c.relname AS table_name,
       pg_table_size(c.oid) AS data_bytes, pg_indexes_size(c.oid) AS index_bytes,
       pg_total_relation_size(c.oid) AS total_bytes, stats.n_live_tup AS estimated_live_rows,
       stats.n_dead_tup AS estimated_dead_rows, stats.last_analyze, stats.last_autoanalyze
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_stat_all_tables stats ON stats.relid = c.oid
WHERE c.relkind IN ('r','m') AND n.nspname NOT LIKE 'pg_toast%'
ORDER BY total_bytes DESC;

-- Exact counts and stored session coverage. The import count includes receipts.
SELECT 'glowbb' AS workspace,
 (SELECT count(*) FROM glowbb.attendance) AS attendance_rows,
 (SELECT count(*) FROM glowbb.sessions) AS sessions,
 (SELECT count(*) FROM glowbb.participants) AS participants,
 (SELECT count(*) FROM glowbb.member_registry) AS registry_rows,
 (SELECT count(*) FROM glowbb.imports) AS import_receipts,
 (SELECT count(*) FROM glowbb.attendance_backups) AS backups,
 (SELECT count(*) FROM glowbb.import_previews WHERE expires < extract(epoch FROM now())*1000) AS expired_previews,
 (SELECT min(s.date) FROM glowbb.attendance a JOIN glowbb.sessions s ON s.id=a.session_id) AS first_attendance,
 (SELECT max(s.date) FROM glowbb.attendance a JOIN glowbb.sessions s ON s.id=a.session_id) AS last_attendance
UNION ALL
SELECT 'centre_glow_bukit_batok' AS workspace,
 (SELECT count(*) FROM centre_glow_bukit_batok.attendance) AS attendance_rows,
 (SELECT count(*) FROM centre_glow_bukit_batok.sessions) AS sessions,
 (SELECT count(*) FROM centre_glow_bukit_batok.participants) AS participants,
 (SELECT count(*) FROM centre_glow_bukit_batok.member_registry) AS registry_rows,
 (SELECT count(*) FROM centre_glow_bukit_batok.imports) AS import_receipts,
 (SELECT count(*) FROM centre_glow_bukit_batok.attendance_backups) AS backups,
 (SELECT count(*) FROM centre_glow_bukit_batok.import_previews WHERE expires < extract(epoch FROM now())*1000) AS expired_previews,
 (SELECT min(s.date) FROM centre_glow_bukit_batok.attendance a JOIN centre_glow_bukit_batok.sessions s ON s.id=a.session_id) AS first_attendance,
 (SELECT max(s.date) FROM centre_glow_bukit_batok.attendance a JOIN centre_glow_bukit_batok.sessions s ON s.id=a.session_id) AS last_attendance
UNION ALL
SELECT 'centre_seen_bukit_batok' AS workspace,
 (SELECT count(*) FROM centre_seen_bukit_batok.attendance) AS attendance_rows,
 (SELECT count(*) FROM centre_seen_bukit_batok.sessions) AS sessions,
 (SELECT count(*) FROM centre_seen_bukit_batok.participants) AS participants,
 (SELECT count(*) FROM centre_seen_bukit_batok.member_registry) AS registry_rows,
 (SELECT count(*) FROM centre_seen_bukit_batok.imports) AS import_receipts,
 (SELECT count(*) FROM centre_seen_bukit_batok.attendance_backups) AS backups,
 (SELECT count(*) FROM centre_seen_bukit_batok.import_previews WHERE expires < extract(epoch FROM now())*1000) AS expired_previews,
 (SELECT min(s.date) FROM centre_seen_bukit_batok.attendance a JOIN centre_seen_bukit_batok.sessions s ON s.id=a.session_id) AS first_attendance,
 (SELECT max(s.date) FROM centre_seen_bukit_batok.attendance a JOIN centre_seen_bukit_batok.sessions s ON s.id=a.session_id) AS last_attendance
UNION ALL
SELECT 'centre_glow_nanyang' AS workspace,
 (SELECT count(*) FROM centre_glow_nanyang.attendance) AS attendance_rows,
 (SELECT count(*) FROM centre_glow_nanyang.sessions) AS sessions,
 (SELECT count(*) FROM centre_glow_nanyang.participants) AS participants,
 (SELECT count(*) FROM centre_glow_nanyang.member_registry) AS registry_rows,
 (SELECT count(*) FROM centre_glow_nanyang.imports) AS import_receipts,
 (SELECT count(*) FROM centre_glow_nanyang.attendance_backups) AS backups,
 (SELECT count(*) FROM centre_glow_nanyang.import_previews WHERE expires < extract(epoch FROM now())*1000) AS expired_previews,
 (SELECT min(s.date) FROM centre_glow_nanyang.attendance a JOIN centre_glow_nanyang.sessions s ON s.id=a.session_id) AS first_attendance,
 (SELECT max(s.date) FROM centre_glow_nanyang.attendance a JOIN centre_glow_nanyang.sessions s ON s.id=a.session_id) AS last_attendance
UNION ALL
SELECT 'centre_seen_nanyang' AS workspace,
 (SELECT count(*) FROM centre_seen_nanyang.attendance) AS attendance_rows,
 (SELECT count(*) FROM centre_seen_nanyang.sessions) AS sessions,
 (SELECT count(*) FROM centre_seen_nanyang.participants) AS participants,
 (SELECT count(*) FROM centre_seen_nanyang.member_registry) AS registry_rows,
 (SELECT count(*) FROM centre_seen_nanyang.imports) AS import_receipts,
 (SELECT count(*) FROM centre_seen_nanyang.attendance_backups) AS backups,
 (SELECT count(*) FROM centre_seen_nanyang.import_previews WHERE expires < extract(epoch FROM now())*1000) AS expired_previews,
 (SELECT min(s.date) FROM centre_seen_nanyang.attendance a JOIN centre_seen_nanyang.sessions s ON s.id=a.session_id) AS first_attendance,
 (SELECT max(s.date) FROM centre_seen_nanyang.attendance a JOIN centre_seen_nanyang.sessions s ON s.id=a.session_id) AS last_attendance;

-- Repeated member/field/value observations. Event totals preserve distinct recorded dates.
WITH observations AS (
SELECT 'glowbb' AS workspace, field, participant_id,
 raw AS value,
 recorded FROM glowbb.profile_observations
UNION ALL
SELECT 'glowbb', 'risk_observations.raw', participant_id, raw, imported
FROM glowbb.risk_observations
UNION ALL
SELECT 'centre_glow_bukit_batok' AS workspace, field, participant_id,
 raw AS value,
 recorded FROM centre_glow_bukit_batok.profile_observations
UNION ALL
SELECT 'centre_glow_bukit_batok', 'risk_observations.raw', participant_id, raw, imported
FROM centre_glow_bukit_batok.risk_observations
UNION ALL
SELECT 'centre_seen_bukit_batok' AS workspace, field, participant_id,
 raw AS value,
 recorded FROM centre_seen_bukit_batok.profile_observations
UNION ALL
SELECT 'centre_seen_bukit_batok', 'risk_observations.raw', participant_id, raw, imported
FROM centre_seen_bukit_batok.risk_observations
UNION ALL
SELECT 'centre_glow_nanyang' AS workspace, field, participant_id,
 raw AS value,
 recorded FROM centre_glow_nanyang.profile_observations
UNION ALL
SELECT 'centre_glow_nanyang', 'risk_observations.raw', participant_id, raw, imported
FROM centre_glow_nanyang.risk_observations
UNION ALL
SELECT 'centre_seen_nanyang' AS workspace, field, participant_id,
 raw AS value,
 recorded FROM centre_seen_nanyang.profile_observations
UNION ALL
SELECT 'centre_seen_nanyang', 'risk_observations.raw', participant_id, raw, imported
FROM centre_seen_nanyang.risk_observations
), value_groups AS (
 SELECT workspace,field,participant_id,value,count(*) AS entries,
        count(DISTINCT left(recorded,10)) AS recorded_days
 FROM observations GROUP BY workspace,field,participant_id,value
)
SELECT workspace,field,count(DISTINCT participant_id) AS members,
       sum(entries) AS exact_rows,count(*) AS distinct_member_values,
       sum(entries-1) AS repetitions_after_first_value,
       count(*) FILTER (WHERE recorded_days>1) AS values_on_multiple_recorded_days
FROM value_groups GROUP BY workspace,field ORDER BY workspace,field;

-- Look for attendance-free members, legacy overlap and active source relationships.
WITH affected AS (SELECT DISTINCT participant_id FROM centre_seen_bukit_batok.risk_observations)
SELECT count(*) AS members_with_risk,
 count(*) FILTER (WHERE EXISTS (SELECT 1 FROM centre_seen_bukit_batok.attendance a WHERE a.participant_id=r.participant_id)) AS members_with_local_attendance,
 count(*) FILTER (WHERE EXISTS (SELECT 1 FROM glowbb.attendance a WHERE a.participant_id=r.participant_id)) AS matching_keys_in_legacy,
 count(*) FILTER (WHERE EXISTS (SELECT 1 FROM centre_glow_bukit_batok.attendance a WHERE a.participant_id=r.participant_id)) AS matching_keys_in_glow_bukit_batok,
 count(*) FILTER (WHERE EXISTS (SELECT 1 FROM centre_glow_nanyang.attendance a WHERE a.participant_id=r.participant_id)) AS matching_keys_in_glow_nanyang,
 count(*) FILTER (WHERE EXISTS (SELECT 1 FROM centre_seen_nanyang.attendance a WHERE a.participant_id=r.participant_id)) AS matching_keys_in_seen_nanyang
FROM affected r;

SELECT centre_id,status,count(*) AS programmes FROM glowbb.legacy_allocations GROUP BY centre_id,status ORDER BY 1,2;
SELECT count(*) AS shared_sppb_rows FROM glowbb.sppb_records;
SELECT action,count(*) AS entries,min(created) AS earliest,max(created) AS latest
FROM centre_seen_bukit_batok.audit
WHERE action LIKE '%import%' OR action LIKE '%migration%' OR action LIKE '%restore%' OR action LIKE '%delete%' OR action LIKE '%reset%'
GROUP BY action ORDER BY action;

-- Compare populated registry fields to the current participant snapshot.
-- Counts include historical registry snapshots and therefore are not a deletion list.
WITH pairs AS (
SELECT 'glowbb' AS workspace, p.details::jsonb AS participant, r.details::jsonb AS registry
FROM glowbb.member_registry r JOIN glowbb.participants p ON p.id=r.participant_id
UNION ALL
SELECT 'centre_glow_bukit_batok' AS workspace, p.details::jsonb AS participant, r.details::jsonb AS registry
FROM centre_glow_bukit_batok.member_registry r JOIN centre_glow_bukit_batok.participants p ON p.id=r.participant_id
UNION ALL
SELECT 'centre_seen_bukit_batok' AS workspace, p.details::jsonb AS participant, r.details::jsonb AS registry
FROM centre_seen_bukit_batok.member_registry r JOIN centre_seen_bukit_batok.participants p ON p.id=r.participant_id
UNION ALL
SELECT 'centre_glow_nanyang' AS workspace, p.details::jsonb AS participant, r.details::jsonb AS registry
FROM centre_glow_nanyang.member_registry r JOIN centre_glow_nanyang.participants p ON p.id=r.participant_id
UNION ALL
SELECT 'centre_seen_nanyang' AS workspace, p.details::jsonb AS participant, r.details::jsonb AS registry
FROM centre_seen_nanyang.member_registry r JOIN centre_seen_nanyang.participants p ON p.id=r.participant_id
), fields(field) AS (
 VALUES ('age'),('dob'),('dateOfBirth'),('birthDate'),('gender'),('race'),('cfs'),('riskRaw'),
        ('livingRaw'),('blockRaw'),('streetRaw'),('residentialBlockRaw'),('residentialStreetRaw'),('client'),
        ('boundary'),('maritalRaw'),('preferredLanguage'),('registrationDate'),('cfsAssessedOn')
)
SELECT workspace,field,count(*) FILTER (WHERE participant->>field IS NOT NULL AND registry->>field IS NOT NULL) AS populated_in_both,
 count(*) FILTER (WHERE participant->>field IS NOT NULL AND participant->field=registry->field) AS same_value
FROM pairs CROSS JOIN fields GROUP BY workspace,field ORDER BY workspace,field;

-- Payload bytes are stored value sizes; use relation sizes above for indexes and TOAST overhead.
SELECT 'glowbb' AS workspace, 'backup' AS kind, count(*) AS exact_rows,
       COALESCE(sum(pg_column_size(payload)),0) AS payload_bytes
FROM glowbb.attendance_backups
UNION ALL
SELECT 'glowbb', CASE WHEN expires<extract(epoch FROM now())*1000 THEN 'expired preview' ELSE 'live preview' END,
       count(*),sum(pg_column_size(payload))
FROM glowbb.import_previews GROUP BY 2
UNION ALL
SELECT 'centre_glow_bukit_batok' AS workspace, 'backup' AS kind, count(*) AS exact_rows,
       COALESCE(sum(pg_column_size(payload)),0) AS payload_bytes
FROM centre_glow_bukit_batok.attendance_backups
UNION ALL
SELECT 'centre_glow_bukit_batok', CASE WHEN expires<extract(epoch FROM now())*1000 THEN 'expired preview' ELSE 'live preview' END,
       count(*),sum(pg_column_size(payload))
FROM centre_glow_bukit_batok.import_previews GROUP BY 2
UNION ALL
SELECT 'centre_seen_bukit_batok' AS workspace, 'backup' AS kind, count(*) AS exact_rows,
       COALESCE(sum(pg_column_size(payload)),0) AS payload_bytes
FROM centre_seen_bukit_batok.attendance_backups
UNION ALL
SELECT 'centre_seen_bukit_batok', CASE WHEN expires<extract(epoch FROM now())*1000 THEN 'expired preview' ELSE 'live preview' END,
       count(*),sum(pg_column_size(payload))
FROM centre_seen_bukit_batok.import_previews GROUP BY 2
UNION ALL
SELECT 'centre_glow_nanyang' AS workspace, 'backup' AS kind, count(*) AS exact_rows,
       COALESCE(sum(pg_column_size(payload)),0) AS payload_bytes
FROM centre_glow_nanyang.attendance_backups
UNION ALL
SELECT 'centre_glow_nanyang', CASE WHEN expires<extract(epoch FROM now())*1000 THEN 'expired preview' ELSE 'live preview' END,
       count(*),sum(pg_column_size(payload))
FROM centre_glow_nanyang.import_previews GROUP BY 2
UNION ALL
SELECT 'centre_seen_nanyang' AS workspace, 'backup' AS kind, count(*) AS exact_rows,
       COALESCE(sum(pg_column_size(payload)),0) AS payload_bytes
FROM centre_seen_nanyang.attendance_backups
UNION ALL
SELECT 'centre_seen_nanyang', CASE WHEN expires<extract(epoch FROM now())*1000 THEN 'expired preview' ELSE 'live preview' END,
       count(*),sum(pg_column_size(payload))
FROM centre_seen_nanyang.import_previews GROUP BY 2;

COMMIT;
