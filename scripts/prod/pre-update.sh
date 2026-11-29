#!/bin/sh
# Take a labelled backup before migrations can change the real data.
# Environment: COMPOSE_CMD, DB_NAME, DB_USER, BACKUP_DIR, KEEP, and
#   MODE=always      back up whenever the database already has data (used by make prod-update)
#   MODE=if-pending  back up only when the image has a migration the database lacks (used by make prod-up)
#   SKIP=1           do nothing
# First install (no data yet) never needs a backup. A failing backup stops the update (non-zero exit).
set -eu
: "${COMPOSE_CMD:?COMPOSE_CMD is not set}" "${DB_NAME:?DB_NAME is not set}" "${DB_USER:?DB_USER is not set}"
mode="${MODE:-always}"
[ "${SKIP:-}" != 1 ] || exit 0
here=$(dirname "$0")

# shellcheck disable=SC2086
$COMPOSE_CMD up -d --wait postgres
# shellcheck disable=SC2086
has=$($COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d "$DB_NAME" -tAc "select to_regclass('drizzle.__drizzle_migrations')" < /dev/null)
if [ -z "$has" ]; then
  echo "No data yet (first install): no backup needed."
  exit 0
fi

if [ "$mode" = if-pending ]; then
  # drizzle applies every migration whose timestamp is newer than the newest one stored in the database: same test here
  # shellcheck disable=SC2086
  dbmax=$($COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d "$DB_NAME" -tAc "select coalesce(max(created_at),0) from drizzle.__drizzle_migrations" < /dev/null)
  jf=$(mktemp "${TMPDIR:-/tmp}/ezh-journal.XXXXXX")
  trap 'rm -f "$jf"' EXIT
  # written to a file first: a pipeline would only report the status of its last command
  # shellcheck disable=SC2086
  $COMPOSE_CMD run --rm --no-deps -T --entrypoint cat migrate /app/migrations/meta/_journal.json < /dev/null > "$jf" \
    || { echo "ERROR: cannot read the migration list of the app image (make prod-build first)" >&2; exit 1; }
  journalmax=$(grep -o '"when": *[0-9]*' "$jf" | grep -o '[0-9]*$' | sort -n | tail -n 1)
  [ -n "$journalmax" ] || { echo "ERROR: cannot read the migration list of the app image (make prod-build first)" >&2; exit 1; }
  if [ "$journalmax" -le "${dbmax:-0}" ]; then
    echo "No pending migrations: no backup needed."
    exit 0
  fi
  echo "Pending migrations found: taking a backup first."
fi

if [ "${VERIFY_PRE_UPDATE:-1}" = 0 ]; then
  LABEL=pre-update sh "$here/backup.sh"
  exit 0
fi

# This backup is the safety net of the update, so it is PROVEN restorable (restored into a scratch database, verify.sh: a few
# seconds for this data) before anything goes on. One that cannot be restored stops the update. Old pre-update backups are
# pruned only afterwards, so a bad new one never costs a good old one. VERIFY_PRE_UPDATE=0 skips the verification.
# verify.sh exit 3 = the check could not run: the update stops as well, but the backup is NOT set aside (it is not known bad).
dir="${BACKUP_DIR:-backups}"
out=$(LABEL=pre-update PRUNE=0 sh "$here/backup.sh")
file=$(printf '%s\n' "$out" | tail -n 1)
[ -s "$file" ] || { echo "ERROR: the pre-update backup was not written: $out" >&2; exit 1; }
p="${MAKE_PREFIX:-prod}"
vrc=0
sh "$here/verify.sh" "$file" || vrc=$?
if [ "$vrc" -eq 3 ]; then
  # the check could not run: the backup is kept as it is (nothing says it is bad), but an unproven safety net stops the update
  {
    echo "ERROR: the pre-update backup could not be checked (see the message above), so the update was stopped. Nothing was changed: the app and its data are as they were, and the backup is kept: $file"
    echo "Try again: make $p-update. If the check keeps failing and you want to update anyway, without a proven backup: make $p-update VERIFY_PRE_UPDATE=0"
    echo "ข้อผิดพลาด: ตรวจ backup ไม่ได้ จึงหยุดการอัปเดต ยังไม่มีอะไรถูกเปลี่ยน แอปและข้อมูลเหมือนเดิม และ backup ยังอยู่ ลองสั่ง make $p-update อีกครั้ง ถ้ายังตรวจไม่ได้และต้องการอัปเดตต่อโดยไม่ตรวจ: make $p-update VERIFY_PRE_UPDATE=0"
  } >&2
  exit 1
fi
if [ "$vrc" -ne 0 ]; then
  mv "$file" "$file.verify-failed"
  {
    echo "ERROR: the pre-update backup could not be restored into a scratch database, so the update was stopped. Nothing was changed: the app and its data are as they were. The file was set aside as $file.verify-failed. Send this message to the developer."
    echo "To update anyway, WITHOUT a proven backup and at your own risk: make $p-update VERIFY_PRE_UPDATE=0"
    echo "ข้อผิดพลาด: backup ก่อนอัปเดตกู้คืนทดสอบไม่ผ่าน จึงหยุดการอัปเดต ยังไม่มีอะไรถูกเปลี่ยน แอปและข้อมูลเหมือนเดิม ส่งข้อความนี้ให้ผม ถ้าจะอัปเดตต่อโดยไม่มี backup ที่ตรวจแล้ว (เป็นความเสี่ยงของคุณเอง): make $p-update VERIFY_PRE_UPDATE=0"
  } >&2
  exit 1
fi
sh "$here/prune-backups.sh" "$dir" "$DB_NAME" "${KEEP:-14}" "$file" manual
echo "pre-update backup verified: $file (ตรวจแล้วว่ากู้คืนได้)"
