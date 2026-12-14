#!/bin/sh
# Restore a backup made by backup.sh into the production database: a TRUE REPLACE, all or nothing.
# Usage: restore.sh <file> <confirm>   (confirm must equal the database name)
# Environment (set by the Makefile): COMPOSE_CMD, DB_NAME, DB_USER, BACKUP_DIR, KEEP.
# Optional: ALLOW_OTHER_DB=1 (dump of another database), ALLOW_NEWER=1 (dump newer than this code).
#
# Order: check everything (nothing is touched) -> copy the dump aside -> stop the app -> safety backup (never pruning)
#        -> ONE transaction: drop the app schemas, load the dump, delete every session -> run the normal `up` (migrations, app).
# If anything fails the data is unchanged (the transaction is rolled back) and the app is started again.
set -eu
umask 077

: "${COMPOSE_CMD:?COMPOSE_CMD is not set}" "${DB_NAME:?DB_NAME is not set}" "${DB_USER:?DB_USER is not set}"
file="${1:-}"
confirm="${2:-}"
here=$(dirname "$0")
fail() { echo "ERROR: $*" >&2; exit 1; }

[ -n "$file" ] || fail "say which file. Example: make prod-restore FILE=backups/<name>.dump CONFIRM=$DB_NAME"
[ -s "$file" ] || fail "the backup file \"$file\" does not exist or is empty (ไม่พบไฟล์ หรือไฟล์ว่าง)"
if [ "$confirm" != "$DB_NAME" ]; then
  echo "ERROR: restoring REPLACES everything in database \"$DB_NAME\" with the contents of $file." >&2
  echo "To confirm, run: make prod-restore FILE=$file CONFIRM=$DB_NAME" >&2
  exit 1
fi
case "$(basename "$file")" in
  "ezh-$DB_NAME-"*) ;;
  *) [ "${ALLOW_OTHER_DB:-}" = 1 ] || fail "$file is not named like a backup of \"$DB_NAME\" (ezh-$DB_NAME-...). ไฟล์นี้ไม่ใช่ backup ของฐานข้อมูล $DB_NAME. If you are sure, add ALLOW_OTHER_DB=1" ;;
esac

[ -s "$here/restore-clear-sessions.sql" ] || fail "$here/restore-clear-sessions.sql is missing (the restore would leave devices signed in). Nothing was touched."

# shellcheck disable=SC2086
$COMPOSE_CMD exec -T postgres pg_isready -U "$DB_USER" < /dev/null > /dev/null 2>&1 \
  || fail "postgres is not running. Start the stack first: make prod-up  (ฐานข้อมูลไม่ได้รันอยู่ ให้สั่ง make prod-up ก่อน)"

work=$(mktemp -d "${TMPDIR:-/tmp}/ezh-restore.XXXXXX")
stopped=""
cleanup() {
  rc=$?
  trap - EXIT INT TERM
  if [ -n "$stopped" ]; then
    # the normal start path: postgres, then migrations, then the app
    # shellcheck disable=SC2086
    if ! $COMPOSE_CMD up -d --wait; then
      echo "WARNING: could not start the app again. Run: make prod-up (เปิดแอปกลับไม่สำเร็จ ให้สั่ง make prod-up)" >&2
      [ "$rc" -ne 0 ] || rc=1
    fi
  fi
  rm -rf "$work"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# a private copy: nothing that happens to backups/ (pruning, a mistake) can pull the file away from under us
cp "$file" "$work/in.dump"

# shellcheck disable=SC2086
listing=$($COMPOSE_CMD exec -T postgres pg_restore -l < "$work/in.dump") || fail "$file is not a valid backup file (pg_restore cannot read it)"
dumpdb=$(printf '%s\n' "$listing" | sed -n 's/^; *dbname: *//p' | head -n 1)
if [ "$dumpdb" != "$DB_NAME" ] && [ "${ALLOW_OTHER_DB:-}" != 1 ]; then
  fail "this dump comes from database \"${dumpdb:-unknown}\", not \"$DB_NAME\". ไฟล์นี้เป็นของฐานข้อมูลอื่น. If you are sure, add ALLOW_OTHER_DB=1"
fi

# a dump from a NEWER version of the app has tables this code does not know: refuse unless told otherwise.
# Every step below writes to a file first and checks its own exit status (a pipeline only reports its last command, which
# once hid a failing pg_restore). pg_restore needs `-f -` to print to stdout (pg >= 12).
# shellcheck disable=SC2086
$COMPOSE_CMD exec -T postgres pg_restore --data-only -n drizzle -t __drizzle_migrations -f - < "$work/in.dump" > "$work/migrations.sql" \
  || fail "cannot read the migration list inside $file. ไฟล์ backup อ่านรายการ migration ไม่ได้"
dumpmax=$(awk '/^COPY /{c=1;next} /^\\\.$/{c=0} c{ if ($3+0>m) m=$3+0 } END{printf "%.0f", m}' "$work/migrations.sql")
# shellcheck disable=SC2086
$COMPOSE_CMD run --rm --no-deps -T --entrypoint cat migrate /app/migrations/meta/_journal.json < /dev/null > "$work/journal.json" \
  || fail "cannot read the migration list of the app image. Build it first: make prod-build (ยังไม่ได้ build image)"
journalmax=$(grep -o '"when": *[0-9]*' "$work/journal.json" | grep -o '[0-9]*$' | sort -n | tail -n 1)
[ -n "$journalmax" ] || fail "the migration list of the app image is empty or unreadable"
if [ "${dumpmax:-0}" -gt "$journalmax" ] && [ "${ALLOW_NEWER:-}" != 1 ]; then
  fail "this backup was made by a NEWER version of the app (it has migrations this version does not know). Update first: git pull && make prod-update. backup นี้มาจากแอปเวอร์ชันที่ใหม่กว่า ให้อัปเดตแอปก่อน. To restore anyway: ALLOW_NEWER=1"
fi

# shellcheck disable=SC2086
$COMPOSE_CMD stop app
stopped=1

echo "Taking a safety backup of the current data first ..."
out=$(LABEL=pre-restore PRUNE=0 sh "$here/backup.sh") || fail "the safety backup failed, so nothing was restored and the data is unchanged"
safety=$(printf '%s\n' "$out" | tail -n 1)
echo "Safety backup: $safety"

echo "Restoring $file into $DB_NAME ..."
# shellcheck disable=SC2086
$COMPOSE_CMD exec -T postgres pg_restore --no-owner -f - --no-acl < "$work/in.dump" > "$work/body.sql" \
  || fail "pg_restore could not read the dump. The data is unchanged. Safety backup: $safety (ข้อมูลเดิมไม่เปลี่ยน)"

# DROP + CREATE + the dump + clearing the sessions in ONE transaction: objects that only a newer migration made cannot
# survive an older dump, every device signs in again after a restore (restore-clear-sessions.sql), and a failure anywhere
# rolls everything back
# shellcheck disable=SC2086
{ printf 'DROP SCHEMA IF EXISTS public CASCADE;\nDROP SCHEMA IF EXISTS drizzle CASCADE;\nCREATE SCHEMA public;\n'; cat "$work/body.sql"; cat "$here/restore-clear-sessions.sql"; } \
  | $COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d "$DB_NAME" --single-transaction -v ON_ERROR_STOP=1 -q > /dev/null \
  || fail "the restore failed and was rolled back: the data is unchanged (ข้อมูลเดิมไม่เปลี่ยน). Safety backup: $safety"

echo "Data restored. Starting the app (pending migrations run first) ..."
stopped=""
# shellcheck disable=SC2086
$COMPOSE_CMD up -d --wait \
  || fail "the data was restored but the app did not start (see: make prod-logs). ข้อมูลกู้คืนแล้ว แต่แอปเปิดไม่ขึ้น. Safety backup: $safety"
echo "restore เสร็จ แอปเปิดแล้วที่ http://${APP_BIND:-127.0.0.1}:${APP_PORT:-3100} (restore finished)"
