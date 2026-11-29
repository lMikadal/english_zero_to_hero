#!/bin/sh
# The automatic backup as `make prod-up` / `make prod-down` take it: auto-backup.sh with a time limit, and it NEVER fails
# (starting or stopping the app must not depend on a backup). Whatever happens is said on screen AND written to the log and
# the state file, so `make prod-backup-auto-status` always has something to show.
#
# Why this is a script and not `timeout 300 sh auto-backup.sh` in the Makefile (2026-11-29, docs/FINDINGS.md): `timeout` runs
# its command in a BACKGROUND process group. From a person's terminal, `docker compose exec -T` then read the terminal, the
# kernel stopped the whole group (SIGTTIN), and after 300 s `timeout` killed it: no log, no state, only "backup failed".
#   - stdin of the whole run is /dev/null: nothing below can read the terminal (every docker call in the scripts also
#     redirects its own stdin; scripts/prod/tty.test.ts keeps both true).
#   - NOT `timeout --foreground`: it would signal only auto-backup.sh at the limit and leave a hung docker client behind,
#     still holding the lock (data/backup-auto.lock), so every later automatic backup would be skipped as "already running".
#     Without it `timeout` stops the whole group.
#   - Ctrl-C in the terminal reaches this script, not the background group: the trap below passes it on.
#   - exit 124 (time limit) or 137 (had to be killed) is reported as a timeout; the run could not record that itself.
#   - interrupted itself, it ends with 128 + the signal (INT 130, TERM 143, HUP 129) after stopping the run.
# The systemd timer does not come through here (it runs auto-backup-run.sh; no terminal, limit TimeoutStartSec).
# Environment: everything auto-backup.sh takes (COMPOSE_CMD, DB_NAME, DB_USER, BACKUP_DIR, KEEP_AUTO, LOG_FILE, STATE_FILE),
# AUTO_BACKUP_TIMEOUT (seconds, default 300), STATUS_TARGET (the make target named in the warning, default prod-backup-auto-status).
set -u
here=$(dirname "$0")
secs="${AUTO_BACKUP_TIMEOUT:-300}"
case "$secs" in ''|*[!0-9]*|0*) secs=300 ;; esac
lock_wait="${AUTO_BACKUP_LOCK_WAIT:-20}" # seconds to wait for a stopped run to let go of the lock
case "$lock_wait" in ''|*[!0-9]*) lock_wait=20 ;; esac
log_file="${LOG_FILE:-}"
status_target="${STATUS_TARGET:-prod-backup-auto-status}"
STATE_FILE="${STATE_FILE:-}"
export STATE_FILE
. "$here/auto-backup-state.sh"

before=$(cat "$STATE_FILE" 2> /dev/null | cksum)

run_id="hook-$$-$(date +%s)"
AUTO_BACKUP_RUN_ID="$run_id" timeout -k 10 "$secs" sh "$here/auto-backup.sh" < /dev/null &
pid=$!
stop() { kill "$pid" 2> /dev/null; wait "$pid" 2> /dev/null; exit "$1"; } # 128 + the signal
trap 'stop 130' INT
trap 'stop 143' TERM
trap 'stop 129' HUP
wait "$pid"
rc=$?
trap - INT TERM HUP
[ "$rc" -ne 0 ] || exit 0

record() { # <message>: the log line and the state, written here because the run could not
  now=$(date '+%F %T')
  if [ -n "$log_file" ]; then
    mkdir -p "$(dirname "$log_file")"
    echo "[$now] auto-backup: FAILED: $1" >> "$log_file"
  fi
  state_set result=FAILED "at=$now" "message=$1" attempt=FAILED "attempt_at=$now"
}
where="${log_file:+ Log: $log_file.}"

case "$rc" in
  124|137)
    # the stopped run may need a moment to die; it must not keep the lock into the next run ("already running")
    # If the lock is still held after the wait, the lock file says by whom: this run's id = a part of it survived (report it);
    # anything else = another automatic backup (the hourly timer) has started meanwhile, which is fine.
    still=""; other=""
    lock="${log_file%.log}.lock"
    if [ -n "$log_file" ] && command -v flock > /dev/null 2>&1; then
      if ! flock -w "$lock_wait" "$lock" true 2> /dev/null; then
        if [ "$(head -n 1 "$lock" 2> /dev/null)" = "$run_id" ]; then
          still=" A part of the stopped run is still alive and holds $lock: until it ends, automatic backups are skipped."
        else
          other=" (another automatic backup is running now)"
        fi
      fi
    fi
    # "no verified backup": a run stopped during verification leaves its -auto file behind, unverified
    record "timed out after $secs s and was stopped before it finished (a docker or pg_dump call took too long). No verified backup came out of this run.$still"
    echo "WARNING: the automatic backup timed out after $secs s and was stopped before it finished$other.$still$where Details: make $status_target. A backup by hand: make ${status_target%-auto-status} (backup อัตโนมัติหมดเวลา $secs วินาที จึงถูกหยุด รอบนี้ยังไม่มี backup ที่ตรวจแล้ว)"
    ;;
  *)
    after=$(cat "$STATE_FILE" 2> /dev/null | cksum)
    [ "$before" != "$after" ] || record "the run ended with exit $rc before it could record a result (see what it printed above)"
    echo "WARNING: the automatic backup failed (exit $rc).$where Details: make $status_target (backup อัตโนมัติล้มเหลว)"
    ;;
esac
exit 0
