// @vitest-environment node
// scripts/prod/smoke.sh against a fake curl that models the app with sign-in enforced (docs/plans/login-plan.md H "smoke").
// Signed out it must prove the door is CLOSED (a page redirects to /login, the API answers 401, /login itself loads);
// with SMOKE_LOGIN=1 it signs in with a throwaway account (name and password from the environment, the password sent on
// stdin, never in curl's argv) and checks the pages as before.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SMOKE = path.join(import.meta.dirname, "smoke.sh");
const GOOD_PASSWORD = "throwaway-smoke-9931";
let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ezh-smoke-"));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

type Mode = "ok" | "open-page" | "open-api" | "login-broken" | "no-redirect-target";

/** A fake curl: understands the flags smoke.sh uses (-s -S -f -o -w -X -H -b -c --data-binary @- --max-time). */
function fakeCurl(mode: Mode) {
  const bin = path.join(tmp, "bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(
    path.join(bin, "curl"),
    `#!/bin/sh
fail=0; out=""; fmt=""; method=GET; jar_in=""; jar_out=""; data=""; url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift ;;
    -w) fmt="$2"; shift ;;
    -X) method="$2"; shift ;;
    -H) shift ;;
    -b) jar_in="$2"; shift ;;
    -c) jar_out="$2"; shift ;;
    --max-time) shift ;;
    --data-binary) [ "$2" = "@-" ] && data="$(cat)"; shift ;;
    --data|-d) echo "password in argv: $2" >> "${tmp}/argv.log"; data="$2"; shift ;;
    -*) case "$1" in *f*) fail=1 ;; esac ;;
    http*) url="$1" ;;
  esac
  shift
done
echo "$method $url" >> "${tmp}/curl.log"
p="\${url#http://127.0.0.1:3195}"
signed=0; [ -n "$jar_in" ] && grep -q ezh_session "$jar_in" 2>/dev/null && signed=1
code=200; body=""; loc=""
case "$method $p" in
  "GET /api/health") body='{"ok":true}' ;;
  "POST /api/auth/login")
    if [ "${mode}" != login-broken ] && printf '%s' "$data" | grep -q '"password":"${GOOD_PASSWORD}"'; then
      code=200; body='{"ok":true}'; [ -n "$jar_out" ] && echo "127.0.0.1 FALSE / FALSE 0 ezh_session abc" > "$jar_out"
    else code=401; body='{"error":"wrong_credentials"}'; fi ;;
  "POST /api/attempts")
    if [ "$signed" = 1 ]; then code=400; elif [ "${mode}" = open-api ]; then code=400; else code=401; fi ;;
  "GET /login") body="<html>English Zero to Hero เข้าสู่ระบบ</html>" ;;
  GET*)
    if [ "$signed" = 1 ] || [ "${mode}" = open-page ]; then body="<html>English Zero to Hero ข้อ 1</html>"
    else code=307; [ "${mode}" = no-redirect-target ] && loc="http://127.0.0.1:3195/elsewhere" || loc="http://127.0.0.1:3195/login?next=%2F"; fi ;;
esac
if [ -n "$out" ]; then [ "$out" = /dev/null ] || printf '%s' "$body" > "$out"; else printf '%s' "$body"; fi
if [ -n "$fmt" ]; then printf '%s' "$fmt" | sed -e "s|%{http_code}|$code|" -e "s|%{redirect_url}|$loc|"; fi
[ "$fail" = 1 ] && [ "$code" -ge 400 ] && exit 22
exit 0
`,
    { mode: 0o755 },
  );
  return { PATH: `${bin}:${process.env.PATH ?? ""}`, TMPDIR: tmp };
}

function smoke(mode: Mode, env: Record<string, string> = {}) {
  const r = spawnSync("sh", [SMOKE, "http://127.0.0.1:3195"], { env: { ...fakeCurl(mode), ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}
const LOGIN = { SMOKE_LOGIN: "1", SMOKE_NAME: "ci-owner", SMOKE_PASSWORD: GOOD_PASSWORD };

describe("smoke.sh signed out (any stack, also after a restore)", () => {
  it("passes when pages redirect to /login, the API answers 401 and /login loads", () => {
    const r = smoke("ok");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/smoke ok/);
    const log = fs.readFileSync(path.join(tmp, "curl.log"), "utf8");
    expect(log).toMatch(/^POST .*\/api\/attempts$/m);
    expect(log).toMatch(/^GET .*\/login$/m);
  });
  it("FAILS when a page opens without signing in (the door is open)", () => {
    const r = smoke("open-page");
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/SMOKE FAIL/);
  });
  it("FAILS when the API answers a signed-out request", () => {
    expect(smoke("open-api").code).not.toBe(0);
  });
  it("FAILS when the redirect goes anywhere but /login", () => {
    expect(smoke("no-redirect-target").code).not.toBe(0);
  });
});

describe("smoke.sh SMOKE_LOGIN=1 (CI: a throwaway owner made with make ci-user-owner)", () => {
  it("signs in and checks the pages; the password goes on stdin, never in curl's arguments", () => {
    const r = smoke("ok", LOGIN);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/smoke ok/);
    const log = fs.readFileSync(path.join(tmp, "curl.log"), "utf8");
    expect(log).toMatch(/^POST .*\/api\/auth\/login$/m);
    expect(log).toMatch(/^GET .*\/day\/1$/m);
    expect(log).toMatch(/^GET .*\/settings$/m);
    expect(fs.existsSync(path.join(tmp, "argv.log"))).toBe(false);
    expect(r.out).not.toContain(GOOD_PASSWORD);
  });
  it("FAILS when the sign-in is refused", () => {
    const r = smoke("login-broken", LOGIN);
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/SMOKE FAIL/);
    expect(r.out).not.toContain(GOOD_PASSWORD);
  });
  it("refuses to run without a name and password", () => {
    expect(smoke("ok", { SMOKE_LOGIN: "1" }).code).not.toBe(0);
  });
  it("leaves no cookie jar behind", () => {
    smoke("ok", LOGIN);
    expect(fs.readdirSync(tmp).filter((f) => f !== "bin" && f !== "curl.log")).toEqual([]);
  });
});
