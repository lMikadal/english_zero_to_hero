#!/bin/sh
# Is this backup restorable? Restores it into a SCRATCH database inside the prod postgres container (never the real
# one), counts a few tables, and drops the scratch database again. Read-only for the real data.
# Usage: verify.sh [<file>]   Environment: COMPOSE_CMD, DB_NAME, DB_USER, BACKUP_DIR (default backups)
# Without a file it takes the newest backup that counts in BACKUP_DIR (backup-list.sh: a real .dump of this database, never a
# .partial / .unverified / .verify-failed leftover) and says which one before it starts.
# The counts it prints are rows in the restored copy: migrations = database versions applied, progress = lesson days started
# or finished, srs_cards = vocabulary review cards, attempts = answers given. Zeros are normal before the first lesson is played.
set -eu
umask 077
: "${COMPOSE_CMD:?COMPOSE_CMD is not set}" "${DB_NAME:?DB_NAME is not set}" "${DB_USER:?DB_USER is not set}"
. "$(dirname "$0")/backup-list.sh"
file="${1:-}"
dir="${BACKUP_DIR:-backups}"
fail() { echo "ERROR: $*" >&2; exit 1; }
if [ -z "$file" ]; then
  newest=$(backup_candidates "$dir" "$DB_NAME" | head -n 1)
  [ -n "$newest" ] || fail "there is no backup of \"$DB_NAME\" in the folder \"$dir\" yet, so there is nothing to verify. Take one first: make prod-backup (ยังไม่มี backup ในโฟลเดอร์ $dir ให้สั่ง make prod-backup ก่อน แล้วค่อยตรวจ)"
  file="$dir/$newest"
  echo "No FILE given: verifying the newest backup: $file (ไม่ได้ระบุ FILE จึงตรวจ backup ล่าสุด)"
fi
[ -s "$file" ] || fail "the backup file \"$file\" does not exist or is empty (ไม่พบไฟล์ หรือไฟล์ว่าง). Without FILE the newest backup is verified: make prod-backup-verify; or name one: make prod-backup-verify FILE=$dir/<name>.dump"

scratch="ezh_verify_$(date +%s)_$$"
# shellcheck disable=SC2086
$COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d postgres -c "CREATE DATABASE $scratch" < /dev/null > /dev/null \
  || fail "postgres is not running (make prod-up) (ฐานข้อมูลไม่ได้รันอยู่)"
drop() {
  rc=$?
  trap - EXIT
  # shellcheck disable=SC2086
  $COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d postgres -c "DROP DATABASE IF EXISTS $scratch WITH (FORCE)" < /dev/null > /dev/null 2>&1 || echo "WARNING: could not drop scratch database $scratch" >&2
  exit "$rc"
}
trap drop EXIT

# shellcheck disable=SC2086
$COMPOSE_CMD exec -T postgres pg_restore --no-owner --no-acl --exit-on-error -U "$DB_USER" -d "$scratch" < "$file" \
  || fail "this backup could NOT be restored: $file (restore กลับไม่ได้)"
for q in "select 'migrations=' || count(*) from drizzle.__drizzle_migrations" "select 'progress=' || count(*) from progress" "select 'srs_cards=' || count(*) from srs_cards" "select 'attempts=' || count(*) from attempts"; do
  # shellcheck disable=SC2086
  $COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d "$scratch" -tAc "$q" < /dev/null || fail "the restored copy of $file is missing expected tables"
done
echo "backup OK (restorable): $file"
