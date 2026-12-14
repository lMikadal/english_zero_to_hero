#!/bin/sh
# Smoke test for a running production stack. Usage: smoke.sh [base url]   (default http://127.0.0.1:3100)
# Used by CI and by hand (docs/FEATURE_MAP.md). Sign-in is enforced (docs/plans/login-plan.md H):
#   - always: the door is CLOSED. Pages redirect to /login, the API answers 401 signed out, /login itself loads.
#   - SMOKE_LOGIN=1: also signs in with SMOKE_NAME / SMOKE_PASSWORD (a throwaway account, e.g. made with
#     make ci-user-owner) and checks the pages. The password goes to curl on stdin, never in its arguments; the cookie jar
#     is a temporary file removed on exit. Signing in makes a session row; nothing else is written.
set -eu
base="${1:-http://127.0.0.1:3100}"
fail() { echo "SMOKE FAIL: $*" >&2; exit 1; }

# wait up to 60 s for the app to answer
i=0
until curl -fsS --max-time 5 "$base/api/health" > /dev/null 2>&1; do
  i=$((i + 1)); [ "$i" -lt 30 ] || fail "$base/api/health did not answer in 60 s"
  sleep 2
done

[ "$(curl -fsS "$base/api/health")" = '{"ok":true}' ] || fail "/api/health body is not {\"ok\":true}"

# signed out: every page goes to /login, the API refuses, /login answers
for p in / /day/1 /settings; do
  got=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$base$p")
  case "$got" in
    "307 $base/login"*) ;;
    *) fail "$p signed out answered \"$got\" (expected 307 to $base/login)" ;;
  esac
done
code=$(printf '{}' | curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' --data-binary @- "$base/api/attempts")
[ "$code" = 401 ] || fail "POST /api/attempts signed out returned $code (expected 401)"
curl -fsS "$base/login" | grep -q "English Zero to Hero" || fail "/login does not contain the app name"
# production build = no dev hot-reload client
curl -fsS "$base/login" | grep -q "hot-reloader" && fail "page contains the dev hot reloader (not a production build)"

if [ "${SMOKE_LOGIN:-}" = 1 ]; then
  name="${SMOKE_NAME:-}"; password="${SMOKE_PASSWORD:-}"
  [ -n "$name" ] && [ -n "$password" ] || fail "SMOKE_LOGIN=1 needs SMOKE_NAME and SMOKE_PASSWORD"
  case "$name$password" in *'"'* | *'\'*) fail "SMOKE_NAME / SMOKE_PASSWORD must not contain \" or \\" ;; esac
  jar=$(mktemp)
  trap 'rm -f "$jar"' EXIT
  code=$(printf '{"name":"%s","password":"%s"}' "$name" "$password" \
    | curl -s -o /dev/null -w '%{http_code}' -c "$jar" -X POST -H 'content-type: application/json' --data-binary @- "$base/api/auth/login")
  [ "$code" = 200 ] || fail "signing in as the smoke account returned $code"
  curl -fsS -b "$jar" "$base/" | grep -q "English Zero to Hero" || fail "/ does not contain the app name"
  curl -fsS -b "$jar" "$base/day/1" | grep -q "ข้อ" || fail "/day/1 does not show the lesson player"
  for p in /practice /review /settings; do
    code=$(curl -s -o /dev/null -w '%{http_code}' -b "$jar" "$base$p")
    [ "$code" = 200 ] || fail "$p returned $code"
  done
fi
echo "smoke ok: $base"
