-- Rewards backfill (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์"): every past study day in activity_days becomes one check-in
-- (1 point), source 'backfill', checked_in_at = midnight UTC of that date. Insert only: a date that already has a check-in
-- keeps it (ON CONFLICT DO NOTHING on the primary key), so running this twice changes nothing.
INSERT INTO "check_ins" ("user_id", "local_date", "id", "checked_in_at", "source")
SELECT "user_id", "local_date", gen_random_uuid(), ("local_date"::timestamp AT TIME ZONE 'UTC'), 'backfill'
FROM "activity_days"
ON CONFLICT DO NOTHING;
