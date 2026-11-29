#!/bin/sh
# The automatic daily backup. Run by the systemd user timer, by `make prod-up` / `prod-down` (only when the newest backup
# is old) and by hand (make prod-backup-auto-run / stage-backup-auto-run). It NEVER starts Docker or the stack: when either
# is not running it logs one SKIP line and exits 0 (a skip is not a failure).
# Rules: at most one automatic backup per MIN_AGE_HOURS (22): it is skipped when the newest backup of ANY kind is younger.
# The new file is verified by restoring it into a scratch database (verify.sh; the data is small, a few seconds). Until
# that has succeeded its name ends in -auto.dump.unverified, which no backup pattern (*.dump) matches; only then is it renamed
# to -auto.dump and old automatic backups pruned (own window KEEP_AUTO, manual ones are never touched). So a run that is
# killed at any point (time limit, Ctrl-C, power loss) never leaves an unverified file that looks like a backup.
# Leftovers of such runs (*.dump.unverified, *.dump.partial) are deleted by the next run once they are an hour old.
# A failure exits 1 (systemd shows it), is written to the log and to STATE_FILE (make prod-status shows "FAILED at ...").
# Environment (set by the Makefile): COMPOSE_CMD, DB_NAME, DB_USER, BACKUP_DIR, KEEP_AUTO (default 14), LOG_FILE, STATE_FILE;
# optional: MIN_AGE_HOURS (22), DOCKER_CMD (docker), VERIFY (full | list | none; default full).
# Every docker call is given its stdin (/dev/null or the dump file): `docker compose exec -T` reads stdin, and a read from the
# terminal in a background process group stops the script (see auto-backup-hook.sh; guard: scripts/prod/tty.test.ts).
set -eu
umask 077
: "${COMPOSE_CMD:?COMPOSE_CMD is not set}" "${DB_NAME:?DB_NAME is not set}" "${DB_USER:?DB_USER is not set}"
here=$(dirname "$0")
dir="${BACKUP_DIR:-backups}"
keep="${KEEP_AUTO:-14}"
minh="${MIN_AGE_HOURS:-22}"
log_file="${LOG_FILE:-}"
state_file="${STATE_FILE:-}"
docker_cmd="${DOCKER_CMD:-docker}"
verify="${VERIFY:-full}"

. "$here/auto-backup-state.sh"
. "$here/backup-list.sh"
sock="${DOCKER_SOCKET:-/var/run/docker.sock}"

printf %s "$keep" | grep -Eq '^[1-9][0-9]*$' || { echo "ERROR: KEEP_AUTO (BACKUP_KEEP_AUTO) must be a whole number of at least 1 (no leading zero), got '$keep'" >&2; exit 1; }
printf %s "$minh" | grep -Eq '^[0-9]+$' || { echo "ERROR: MIN_AGE_HOURS must be a whole number, got '$minh'" >&2; exit 1; }

log() {
  line="[$(date '+%F %T')] auto-backup: $*"
  echo "$line"
  [ -n "$log_file" ] || return 0
  mkdir -p "$(dirname "$log_file")"
  echo "$line" >> "$log_file"
  # keep the latest ~1000 lines only
  if [ "$(wc -l < "$log_file")" -gt 1000 ]; then
    tail -n 1000 "$log_file" > "$log_file.tmp" && mv "$log_file.tmp" "$log_file"
  fi
}
STATE_FILE="$state_file"
export STATE_FILE
fail() {
  log "FAILED: $*"
  echo "auto-backup FAILED: $*${log_file:+ (log: $log_file)}" >&2
  now_t=$(date '+%F %T')
  state_set result=FAILED "at=$now_t" "message=$(printf '%s' "$*" | tr '\n' ' ' | cut -c1-300)" attempt=FAILED "attempt_at=$now_t"
  exit 1
}
skip() { log "SKIP: $*"; state_set "attempt=SKIP: $*" "attempt_at=$(date '+%F %T')"; exit 0; }

# one run at a time (timer + prod-up could meet)
if [ -n "$log_file" ]; then
  mkdir -p "$(dirname "$log_file")"
  # opened for append: a second run must not empty the file of the run that holds the lock
  exec 9>> "${log_file%.log}.lock"
  flock -n 9 || skip "another automatic backup is already running"
  # who holds it: the hook reads this after a time limit to tell a leftover of its own run from another run
  printf '%s\n' "${AUTO_BACKUP_RUN_ID:-pid-$$}" > "${log_file%.log}.lock"
fi

# Leftovers of runs that were killed: an automatic backup that was never verified, and dumps that were never finished (also
# from `make prod-backup`, which takes no lock: hence the hour, a dump being written is younger). A .verify-failed file is
# evidence and is never deleted here.
if [ -d "$dir" ]; then
  find "$dir" -maxdepth 1 -type f \( -name "ezh-$DB_NAME-*.dump.unverified" -o -name "ezh-$DB_NAME-*.dump.partial" \) -mmin +60 2> /dev/null | sort | while IFS= read -r stale; do
    rm -f -- "$stale" && log "removed leftover of an interrupted run: $stale"
  done
fi

# Docker must already be up; this script never wakes it (`docker info` could socket-activate a stopped daemon, so it is only
# asked when the socket exists and the service is active). Socket missing or service inactive = quiet skip; Docker up but
# unusable (permissions, daemon trouble) = a real failure that must be seen.
[ -e "$sock" ] || skip "Docker is not running, nothing to back up (Docker ไม่ได้เปิดอยู่ ข้ามไปก่อน)"
active_cmd="${DOCKER_ACTIVE_CMD:-}"
if [ -z "$active_cmd" ]; then
  if command -v systemctl > /dev/null 2>&1 && systemctl cat docker.service > /dev/null 2>&1; then active_cmd="systemctl is-active --quiet docker.service"; else active_cmd="true"; fi
fi
$active_cmd || skip "the Docker service is not active, nothing to back up (Docker ไม่ได้เปิดอยู่ ข้ามไปก่อน)"
"$docker_cmd" info < /dev/null > /dev/null 2>&1 || fail "Docker is up but 'docker info' fails (permission or daemon problem: is this user in the docker group?)"
# shellcheck disable=SC2086
running=$($COMPOSE_CMD ps --status running -q postgres < /dev/null 2>&1) || fail "cannot ask docker compose about the stack: $running"
[ -n "$running" ] || skip "the production stack is not running (make prod-up), nothing to back up (ยังไม่ได้ make prod-up ข้ามไปก่อน)"
# shellcheck disable=SC2086
has=$($COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d "$DB_NAME" -tAc "select to_regclass('drizzle.__drizzle_migrations')" < /dev/null 2>&1) || fail "cannot read the database: $has"
[ -n "$has" ] || skip "no data yet (first install), nothing to back up"

now=$(date -u +%s)

# leftover scratch databases from an interrupted verification (older than an hour) are dropped
# shellcheck disable=SC2086
for sdb in $($COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d postgres -tAc "select datname from pg_database where datname like 'ezh_verify_%'" < /dev/null 2> /dev/null || true); do
  ep="${sdb#ezh_verify_}"; ep="${ep%%_*}"
  case "$ep" in ''|*[!0-9]*) continue ;; esac
  if [ $((now - ep)) -gt 3600 ]; then
    # shellcheck disable=SC2086
    $COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d postgres -c "DROP DATABASE IF EXISTS $sdb WITH (FORCE)" < /dev/null > /dev/null 2>&1 && log "dropped leftover scratch database $sdb" || true
  fi
done

# The newest backup that COUNTS (names carry a UTC time stamp): at least 1 KB, not dated in the future (wrong clock), and either
# an -auto file (verified when it was made) or one that pg_restore can list. Empty or junk files must not look like a backup.
newest=""; newest_epoch=0
for f in $(backup_candidates "$dir" "$DB_NAME"); do
  case "$f" in
    *-auto.dump) ;;
    *)
      # shellcheck disable=SC2086
      $COMPOSE_CMD exec -T postgres pg_restore -l < "$dir/$f" > /dev/null 2>&1 || continue ;;
  esac
  newest="$f"; newest_epoch=$(backup_epoch "$f" "$DB_NAME"); break
done
if [ -n "$newest" ]; then
  age=$(((now - newest_epoch) / 3600))
  [ "$age" -ge "$minh" ] || skip "the newest backup ($newest) is $age hours old; a new automatic one is taken after $minh hours"
fi

out=$(LABEL=auto KEEP="$keep" PRUNE=0 BACKUP_DIR="$dir" HOLD_EXT=.unverified sh "$here/backup.sh" 2>&1) || fail "the backup itself failed: $out"
held=$(printf '%s\n' "$out" | tail -n 1)
[ -s "$held" ] || fail "no backup file was written: $out"
file="${held%.unverified}" # its name once it is verified
[ "$file" != "$held" ] || fail "the backup was not written under a temporary name: $held"

case "$verify" in
  full)
    vrc=0
    vout=$(sh "$here/verify.sh" "$held" 2>&1) || vrc=$?
    # 3 = the check could not run (verify.sh): nothing says the dump is bad, so it is not set aside; it stays unverified
    # (not a backup, removed by a later run) and this run fails
    [ "$vrc" -ne 3 ] || fail "the new backup could not be checked (it was not set aside, and does not count as a backup): $vout"
    [ "$vrc" -eq 0 ] || { mv "$held" "$file.verify-failed"; fail "the new backup could not be restored, it was set aside as $file.verify-failed: $vout"; }
    how="verified by restoring it into a scratch database" ;;
  list)
    # shellcheck disable=SC2086
    $COMPOSE_CMD exec -T postgres pg_restore -l < "$held" > /dev/null 2>&1 || { mv "$held" "$file.verify-failed"; fail "pg_restore cannot read the new backup, it was set aside as $file.verify-failed"; }
    how="readable by pg_restore" ;;
  none) how="not verified" ;;
  *) fail "VERIFY must be full, list or none, got '$verify'" ;;
esac
mv "$held" "$file" || fail "could not rename the verified backup $held to $file"

sh "$here/prune-backups.sh" "$dir" "$DB_NAME" "$keep" "$file" auto || log "WARNING: pruning old automatic backups failed"
now_t=$(date '+%F %T')
state_set result=ok "at=$now_t" "file=$file" "message=" "ok_at=$now_t" attempt=ok "attempt_at=$now_t"
log "backup ok: $file ($how)"
