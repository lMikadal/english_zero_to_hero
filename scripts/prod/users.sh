#!/bin/sh
# The owner's account commands for the production stack (docs/plans/login-plan.md C, docs/DEPLOYMENT.md):
#   make prod-user-owner     name + password of the owner (run again to rename or change the password)
#   make prod-user-password  a new password for a learner; signs that learner out on every device
#   make prod-user-list      the accounts (names, owner, password set or not, sessions, last seen; never a hash)
#   make prod-user-add       a second learner (a name and a password; the learner may type the password themself)
#   make prod-user-remove    a learner and ALL their learning data (cannot be undone): when there is a learner to remove, a
#                            backup of the whole database is taken first (label pre-remove, the newest 5 are kept:
#                            prune-backups.sh), and the command asks for the name typed out
# Usage: users.sh <owner|password|list|add|remove>   with COMPOSE_CMD (the prod compose command) and MAKE_PREFIX (prod/stage/ci/e2e) set by make.
#
# The command runs in a one-off container of the `migrate` service (it has DATABASE_URL and opens no port), next to the
# running app. --no-deps, like the other prod scripts: it never starts the database as a side effect; when the stack is
# down it says to start the app first (make prod-up) and does nothing. owner / password / add / remove get THIS terminal: no -T, so `docker compose run` gives the container a TTY and the program
# reads the password there in raw mode (nothing on screen, nothing in argv, env, history or logs). `exec` keeps it in the
# terminal's foreground process group (a background group cannot read the terminal: scripts/prod/tty.test.ts).
# Without a terminal they refuse, except for the two throwaway test projects: ci (make ci-user-owner with a pipe, the CI
# prod-image job) and e2e (make e2e creates its test owner, login PR 4): only there
# CI=true is passed, and the program still refuses unless the database name ends in _ci, _e2e or _test.
set -eu

[ "$#" -eq 1 ] || { echo "usage: users.sh <owner|password|list|add|remove> (ใช้: users.sh <owner|password|list|add|remove>)" >&2; exit 2; }
cmd="$1"
case "$cmd" in
  owner|password|add|remove) ;;
  list) ;;
  *) echo "unknown command '$cmd': owner, password, list, add or remove (คำสั่งที่มี: owner, password, list, add, remove)" >&2; exit 2 ;;
esac
here=$(dirname "$0")

db_running() {
  [ -n "$($COMPOSE_CMD ps --status running -q postgres < /dev/null 2> /dev/null)" ]
}
need_db() {
  db_running && return 0
  prefix="${MAKE_PREFIX:-prod}"
  echo "ERROR: แอปไม่ได้เปิดอยู่ (ฐานข้อมูลยังไม่ทำงาน) เปิดแอปก่อนด้วย make $prefix-up แล้วลองใหม่ ไม่มีอะไรเปลี่ยน (the app is not running: start it with make $prefix-up first)" >&2
  exit 1
}

if [ "$cmd" = list ]; then
  need_db
  # nothing to type: no terminal needed
  exec $COMPOSE_CMD run --rm --no-deps -T migrate node users.mjs list < /dev/null
fi

pipe_env=""
if [ ! -t 0 ]; then
  case "${MAKE_PREFIX:-}" in ci | e2e) piped=1 ;; *) piped=0 ;; esac
  if [ "$piped" = 1 ]; then
    pipe_env="-T -e CI=true"
  else
    echo "ERROR: ต้องพิมพ์รหัสผ่านในหน้าต่าง terminal โดยตรง ให้พิมพ์ make prod-user-$cmd เองใน terminal (a terminal is required: the password is never read from a pipe, an argument, an environment variable or a file)" >&2
    exit 1
  fi
fi

need_db
if [ "$cmd" = remove ]; then
  # nobody the command could remove (only the owner): say so and stop, with no backup. The same rule as removeCommand
  # (src/lib/auth/user-commands.ts: not the owner, not local, has a name). Read-only; when the count cannot be read (an older
  # schema, psql missing) the backup is taken anyway and the command decides.
  removable=$($COMPOSE_CMD exec -T postgres psql -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT count(*) FROM \"user\" WHERE NOT is_owner AND id <> 'local' AND login_name IS NOT NULL" < /dev/null 2> /dev/null) || removable=""
  if [ "$removable" = 0 ]; then
    echo "ไม่มีผู้เรียนที่ลบได้ (มีแต่บัญชีของเจ้าของ ซึ่งลบไม่ได้) ไม่มีอะไรเปลี่ยน ไม่ได้ทำ backup (nobody to remove, no backup taken)" >&2
    exit 1
  fi
  # removing a learner cannot be undone: a backup of the whole database first (its own window of 5, never the file just
  # made: prune-backups.sh). It is taken even if the owner then cancels; without it, nothing is removed.
  echo "ทำ backup ของฐานข้อมูลก่อนลบ (a backup first) ..."
  if ! out=$(LABEL=pre-remove sh "$here/backup.sh"); then
    echo "ERROR: ทำ backup ก่อนลบไม่สำเร็จ จึงไม่ได้ลบอะไร (the backup failed, so nothing was deleted)" >&2
    exit 1
  fi
  echo "backup: $out (กู้คืนได้ด้วย make prod-restore FILE=$out CONFIRM=<ชื่อฐานข้อมูล> ซึ่งย้อนข้อมูลของทุกคน)"
fi
exec $COMPOSE_CMD run --rm --no-deps $pipe_env migrate node users.mjs "$cmd"
