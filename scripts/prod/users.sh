#!/bin/sh
# The owner's account commands for the production stack (docs/plans/login-plan.md C, docs/DEPLOYMENT.md):
#   make prod-user-owner     name + password of the owner (run again to rename or change the password)
#   make prod-user-password  a new password for a learner; signs that learner out on every device
#   make prod-user-list      the accounts (names, owner, password set or not, sessions, last seen; never a hash)
# Usage: users.sh <owner|password|list>   with COMPOSE_CMD (the prod compose command) and MAKE_PREFIX (prod/stage/ci) set by make.
#
# The command runs in a one-off container of the `migrate` service (it has DATABASE_URL and opens no port), next to the
# running app. owner / password get THIS terminal: no -T, so `docker compose run` gives the container a TTY and the program
# reads the password there in raw mode (nothing on screen, nothing in argv, env, history or logs). `exec` keeps it in the
# terminal's foreground process group (a background group cannot read the terminal: scripts/prod/tty.test.ts).
# Without a terminal they refuse, except for the ci project (make ci-user-owner with a pipe, the CI test path): only there
# CI=true is passed, and the program still refuses unless the database name ends in _ci, _e2e or _test.
set -eu

[ "$#" -eq 1 ] || { echo "usage: users.sh <owner|password|list> (ใช้: users.sh <owner|password|list>)" >&2; exit 2; }
cmd="$1"
case "$cmd" in
  owner|password) ;;
  list)
    # nothing to type: no terminal needed
    exec $COMPOSE_CMD run --rm -T migrate node users.mjs list < /dev/null ;;
  *) echo "unknown command '$cmd': owner, password or list (คำสั่งที่มี: owner, password, list)" >&2; exit 2 ;;
esac

pipe_env=""
if [ ! -t 0 ]; then
  if [ "${MAKE_PREFIX:-}" = ci ]; then
    pipe_env="-T -e CI=true"
  else
    echo "ERROR: ต้องพิมพ์รหัสผ่านในหน้าต่าง terminal โดยตรง ให้พิมพ์ make prod-user-$cmd เองใน terminal (a terminal is required: the password is never read from a pipe, an argument, an environment variable or a file)" >&2
    exit 1
  fi
fi

exec $COMPOSE_CMD run --rm $pipe_env migrate node users.mjs "$cmd"
