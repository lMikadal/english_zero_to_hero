// The production scripts under a TERMINAL. Every other test here (and CI, and the agents) runs them with no terminal, which
// hid a defect until the owner's first real `make prod` (2026-11-29, docs/FINDINGS.md): `make prod-up` ran the automatic
// backup as `timeout 300 sh auto-backup.sh`. `timeout` puts its command in a BACKGROUND process group, and
// `docker compose exec -T` / `run -T` read their stdin: a background read from the terminal stops the whole group (SIGTTIN),
// so the script sat there until `timeout` killed it after 300 s. No log, no state, only "the automatic backup failed".
//
// These tests give the scripts a real pseudo-terminal (`script -qec`, util-linux) and a fake `docker compose` that reads its
// stdin the way the real one does. The same thing against real Docker is the CI step "under a terminal" of the job
// `prod-image` (make ci-up under `script`) and docs/FEATURE_MAP.md.
// @vitest-environment node
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// several tests wait for a real time limit of a few seconds, twice in one case
vi.setConfig({ testTimeout: 90_000 });

const dir = path.resolve(import.meta.dirname);
const script = (name: string) => path.join(dir, name);
const repoRoot = path.resolve(dir, "../..");
const DB = "english_zero_to_hero";

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ezh-tty-"));
  fs.writeFileSync(path.join(tmp, "docker.sock"), "");
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/**
 * A fake `docker compose` that behaves like the real one where it matters here: `exec` and `run` READ THEIR STDIN while the
 * command runs (a reader beside the command, in the same process group). On a terminal, in a background process group, that
 * read stops the group; with stdin from /dev/null or a file it ends at once.
 * FAKE_HANG=<text>: calls whose arguments contain <text> never finish (a hung pg_dump); FAKE_HANG_CMD replaces the `sleep 600`.
 * FAKE_FAIL=<text>: those calls fail.
 */
function fakeCompose(): string {
  const bin = path.join(tmp, "fake-compose");
  fs.writeFileSync(
    bin,
    `#!/bin/sh
echo "$*" >> "${path.join(tmp, "calls.log")}"
reader=""
trap '[ -z "$reader" ] || kill "$reader" 2> /dev/null' EXIT
case "$1" in
  exec|run)
    exec 3<&0
    cat <&3 > /dev/null &
    reader=$!
    sleep 0.2 ;; # the reader has reached its read by now
esac
if [ -n "\${FAKE_HANG:-}" ]; then
  case "$*" in *"$FAKE_HANG"*) eval "\${FAKE_HANG_CMD:-sleep 600}" ;; esac
fi
if [ -n "\${FAKE_FAIL:-}" ]; then
  case "$*" in *"$FAKE_FAIL"*) echo "fake failure" >&2; exit 1 ;; esac
fi
case "$*" in
  *"ps --status running"*) echo "abc123" ;;
  *pg_dump*) printf 'PGDMP-fake-dump-bytes'; head -c 2048 /dev/zero | tr '\\\\0' x ;;
  *"pg_restore -l"*) echo "; dbname: ${DB}" ;;
  *_journal.json*) printf '{"entries":[{"idx":0,"when":1},{"idx":1,"when":2000}]}' ;;
  *to_regclass*) echo "drizzle.__drizzle_migrations" ;;
  *"max(created_at)"*) echo "1000" ;;
  *"count(*)"*) echo "7" ;;
esac
exit 0
`,
    { mode: 0o755 },
  );
  return bin;
}
function fakeDocker(): string {
  const bin = path.join(tmp, "fake-docker");
  fs.writeFileSync(bin, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  return bin;
}

const backups = () => path.join(tmp, "backups");
const stateFile = () => path.join(tmp, "data", "backup-auto.state");
const logFile = () => path.join(tmp, "data", "backup-auto.log");
const read = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
const dumps = () => (fs.existsSync(backups()) ? fs.readdirSync(backups()).sort() : []);
const env = (extra: Record<string, string> = {}) => ({
  PATH: process.env.PATH ?? "",
  COMPOSE_CMD: fakeCompose(),
  DOCKER_CMD: fakeDocker(),
  DB_NAME: DB,
  DB_USER: "ezh",
  BACKUP_DIR: backups(),
  KEEP: "14",
  KEEP_AUTO: "14",
  STATE_FILE: stateFile(),
  LOG_FILE: logFile(),
  DOCKER_SOCKET: path.join(tmp, "docker.sock"),
  DOCKER_ACTIVE_CMD: "true",
  ...extra,
});

/** Runs a shell command line on a pseudo-terminal, as a person's terminal does; `out` is everything it printed there. */
function onTerminal(command: string, e: Record<string, string>) {
  const started = Date.now();
  const r = spawnSync("script", ["-qec", command, "/dev/null"], { env: e as unknown as NodeJS.ProcessEnv, encoding: "utf8", timeout: 120_000 });
  if (r.error) throw new Error(`cannot run util-linux "script" (needed for a pseudo-terminal): ${String(r.error)}`);
  return { code: r.status, out: (r.stdout + r.stderr).replace(/\r/g, ""), seconds: (Date.now() - started) / 1000 };
}
const sh = (file: string, args = "") => `sh '${script(file)}' ${args}`;

describe("the tools this file needs exist where the tests run", () => {
  it("util-linux `script` gives a real terminal, and coreutils `timeout` puts its command in a background group there", () => {
    const r = onTerminal("test -t 0 && test -t 1 && echo is-a-terminal; timeout 5 sh -c 'awk \"{print \\\"fg=\\\" \\$8 \\\" me=\\\" \\$5}\" /proc/$$/stat'; echo end", { PATH: process.env.PATH ?? "" });
    expect(r.out).toContain("is-a-terminal");
    const m = r.out.match(/fg=(\d+) me=(\d+)/);
    expect(m, r.out).not.toBeNull();
    expect(m![1], "the command under `timeout` is not in the terminal's foreground group").not.toBe(m![2]);
  });

  it("the fake compose stops like the real one: a background `exec` on a terminal never finishes, with stdin from /dev/null it does", () => {
    const e = env();
    const hung = onTerminal(`timeout 3 ${e.COMPOSE_CMD} exec -T postgres true; echo rc=$?`, e);
    expect(hung.out).toContain("rc=124");
    const fine = onTerminal(`timeout 3 ${e.COMPOSE_CMD} exec -T postgres true < /dev/null; echo rc=$?`, e);
    expect(fine.out).toContain("rc=0");
  });
});

describe("scripts in a background process group of a terminal (what `timeout` does to its command)", () => {
  it("auto-backup.sh takes its backup instead of stopping at the first docker call", () => {
    const r = onTerminal(`timeout 30 ${sh("auto-backup.sh")}; echo rc=$?`, env());
    expect(r.out, r.out).toContain("rc=0");
    expect(dumps()).toHaveLength(1);
    expect(read(stateFile())).toMatch(/^result=ok$/m);
    expect(read(logFile())).toMatch(/backup ok/);
  });

  it("backup.sh and verify.sh", () => {
    const e = env();
    const b = onTerminal(`timeout 20 ${sh("backup.sh")}; echo rc=$?`, e);
    expect(b.out, b.out).toContain("rc=0");
    expect(dumps()).toHaveLength(1);
    const v = onTerminal(`timeout 20 ${sh("verify.sh", `'${path.join(backups(), dumps()[0])}'`)}; echo rc=$?`, e);
    expect(v.out, v.out).toContain("rc=0");
    expect(v.out).toContain("backup OK");
  });

  it("pre-update.sh (both modes)", () => {
    for (const mode of ["always", "if-pending"]) {
      const r = onTerminal(`timeout 20 ${sh("pre-update.sh")}; echo rc=$?`, env({ MODE: mode }));
      expect(r.out, `${mode}: ${r.out}`).toContain("rc=0");
    }
    expect(dumps().filter((f) => f.endsWith("-pre-update.dump")).length).toBeGreaterThanOrEqual(1);
  });

  it("restore.sh", () => {
    const e = env();
    onTerminal(`${sh("backup.sh")} < /dev/null`, e);
    const file = path.join(backups(), dumps()[0]);
    const r = onTerminal(`timeout 40 ${sh("restore.sh", `'${file}' ${DB}`)}; echo rc=$?`, e);
    expect(r.out, r.out).toContain("rc=0");
    expect(r.out).toContain("restore finished");
  });
});

describe("auto-backup-hook.sh: what `make prod-up` / `prod-down` run", () => {
  const hook = (e: Record<string, string>) => onTerminal(`${sh("auto-backup-hook.sh")}; echo rc=$?`, e);

  it("on a terminal: the backup is taken, nothing is warned about", () => {
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toContain("rc=0");
    expect(r.out).toMatch(/backup ok/);
    expect(r.out).not.toMatch(/WARNING/);
    expect(r.out, "the first run has no state file yet: that must not print a shell error").not.toMatch(/No such file/);
    expect(dumps()).toHaveLength(1);
    expect(read(stateFile())).toMatch(/^result=ok$/m);
  });

  it("gives the whole run no terminal to read from, so a docker call added later without its own redirect cannot stop it", () => {
    // a compose command that reads the stdin it is GIVEN (no redirect of its own): the hook's /dev/null is what saves it
    const e = env({ AUTO_BACKUP_TIMEOUT: "30" });
    const reads = path.join(tmp, "reads-stdin");
    fs.writeFileSync(reads, `#!/bin/sh\ncase "$1" in ps) cat > /dev/null ;; esac\nexec "${e.COMPOSE_CMD}" "$@"\n`, { mode: 0o755 });
    const r = hook({ ...e, COMPOSE_CMD: reads });
    expect(r.out, r.out).toContain("rc=0");
    expect(read(stateFile())).toMatch(/^result=ok$/m);
  });

  it("a run that hangs is stopped after AUTO_BACKUP_TIMEOUT seconds and SAYS SO: on screen, in the log and in the state file", () => {
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "3", FAKE_HANG: "pg_dump" }));
    expect(r.out, r.out).toContain("rc=0"); // starting or stopping the app is never blocked
    expect(r.seconds).toBeLessThan(30);
    expect(r.out).toMatch(/WARNING: the automatic backup timed out after 3 s/);
    expect(r.out).toContain(logFile());
    expect(r.out).toMatch(/หมดเวลา/);
    expect(read(logFile())).toMatch(/auto-backup: FAILED: timed out after 3 s/);
    const st = read(stateFile());
    expect(st).toMatch(/^result=FAILED$/m);
    expect(st).toMatch(/^message=timed out after 3 s/m);
    expect(st).toMatch(/^attempt=FAILED$/m);
    expect(dumps().filter((f) => f.endsWith(".dump"))).toHaveLength(0);
  });

  it("after a timeout nothing of the run is left behind holding the lock: the next run works", () => {
    hook(env({ AUTO_BACKUP_TIMEOUT: "3", FAKE_HANG: "pg_dump" }));
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toMatch(/backup ok/);
    expect(read(stateFile())).toMatch(/^result=ok$/m);
  });

  it("interrupting the hook (Ctrl-C reaches it, not the background run) stops the whole run: nothing keeps the lock", async () => {
    const child = spawn("sh", [script("auto-backup-hook.sh")], { env: env({ AUTO_BACKUP_TIMEOUT: "60", FAKE_HANG: "pg_dump" }) as unknown as NodeJS.ProcessEnv, stdio: "ignore" });
    const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
    // wait until the run is inside the hung pg_dump
    for (let i = 0; i < 100 && !read(path.join(tmp, "calls.log")).includes("pg_dump"); i++) await new Promise((r) => setTimeout(r, 100));
    expect(read(path.join(tmp, "calls.log"))).toContain("pg_dump");
    child.kill("SIGTERM");
    expect(await exited).toBe(143); // 128 + the signal: 130 is for Ctrl-C only (next test)
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toMatch(/backup ok/);
    expect(r.out).not.toMatch(/already running/);
  });

  it("ends with 128 + the signal that interrupted it: INT 130, TERM 143, HUP 129", async () => {
    for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]] as const) {
      fs.rmSync(path.join(tmp, "calls.log"), { force: true });
      const child = spawn("sh", [script("auto-backup-hook.sh")], { env: env({ AUTO_BACKUP_TIMEOUT: "60", FAKE_HANG: "pg_dump" }) as unknown as NodeJS.ProcessEnv, stdio: "ignore" });
      const exited = new Promise<number | null>((resolve) => child.on("exit", (c) => resolve(c)));
      for (let i = 0; i < 100 && !read(path.join(tmp, "calls.log")).includes("pg_dump"); i++) await new Promise((r) => setTimeout(r, 100));
      child.kill(signal);
      expect(await exited, signal).toBe(code);
    }
  });

  // What holds the lock after a timeout decides the message: a surviving part of THIS run is a problem to report; another run
  // (the hourly timer) that has just started is not. The run writes its id into the lock file, the hook compares.
  const lockFile = () => path.join(tmp, "data", "backup-auto.lock");
  it("after a timeout, a part of the stopped run that survives and keeps the lock is reported", () => {
    // `setsid` takes the hung call out of the group that `timeout` stops; it inherits the lock
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "2", AUTO_BACKUP_LOCK_WAIT: "1", FAKE_HANG: "pg_dump", FAKE_HANG_CMD: "setsid sleep 8" }));
    expect(r.out, r.out).toMatch(/timed out after 2 s/);
    expect(r.out).toMatch(/still alive/);
    expect(read(stateFile())).toMatch(/^message=.*still alive/m);
  });
  it("after a timeout, a lock held by ANOTHER automatic backup is not called a leftover of this run", () => {
    // the survivor rewrites the lock file the way another run does when it takes the lock
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "2", AUTO_BACKUP_LOCK_WAIT: "1", FAKE_HANG: "pg_dump", FAKE_HANG_CMD: `echo other-run > '${lockFile()}'; setsid sleep 8` }));
    expect(r.out, r.out).toMatch(/timed out after 2 s/);
    expect(r.out).not.toMatch(/still alive/);
    expect(r.out).toMatch(/another automatic backup is running now/);
    expect(read(stateFile())).not.toMatch(/still alive/);
  });

  it("an ordinary failure keeps the script's own, precise record and the warning says where to read it", () => {
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30", FAKE_FAIL: "pg_dump", STATUS_TARGET: "stage-backup-auto-status" }));
    expect(r.out, r.out).toContain("rc=0");
    expect(r.out).toMatch(/WARNING: the automatic backup failed/);
    expect(r.out).toContain("make stage-backup-auto-status");
    expect(r.out).toContain(logFile());
    expect(read(stateFile())).toMatch(/^message=the backup itself failed/m);
  });

  it("a run that dies before it can record anything is recorded by the hook (never 'failed' with nothing to read)", () => {
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30", DB_NAME: "" })); // the script stops at its first line of checks
    expect(r.out, r.out).toContain("rc=0");
    expect(r.out).toMatch(/WARNING: the automatic backup failed/);
    const st = read(stateFile());
    expect(st).toMatch(/^result=FAILED$/m);
    expect(st).toMatch(/^message=.*exit \d+/m);
    expect(read(logFile())).toMatch(/auto-backup: FAILED: .*exit \d+/);
  });

  it("works the same with no terminal at all (CI, agents)", () => {
    const r = spawnSync("sh", [script("auto-backup-hook.sh")], { env: env({ AUTO_BACKUP_TIMEOUT: "30" }) as unknown as NodeJS.ProcessEnv, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(read(stateFile())).toMatch(/^result=ok$/m);
  });

  it("a timeout that is not a whole number of seconds falls back to 300 instead of running without a limit", () => {
    const text = fs.readFileSync(script("auto-backup-hook.sh"), "utf8");
    expect(text).toMatch(/AUTO_BACKUP_TIMEOUT:-300/);
    const r = spawnSync("sh", [script("auto-backup-hook.sh")], { env: env({ AUTO_BACKUP_TIMEOUT: "soon" }) as unknown as NodeJS.ProcessEnv, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(read(stateFile())).toMatch(/^result=ok$/m);
  });
});

describe("static guard: no docker call in scripts/prod reads the terminal by accident", () => {
  // one logical line per command: backslash continuations joined, comments dropped
  const logicalLines = (text: string) =>
    text.replace(/\\\n/g, " ").split("\n").map((l) => l.trim()).filter((l) => l !== "" && !l.startsWith("#"));
  const scripts = fs.readdirSync(dir).filter((f) => f.endsWith(".sh"));
  // exec / run take over stdin; everything else (`ps`, `up -d`, `down`, `stop`, `docker network ...`, `docker info`) does not read it
  const READS_STDIN = /\$(?:COMPOSE_CMD|PROBE_EXEC|compose)\b(?: (?:exec|run)\b|(?= wget))/;
  // fed on purpose: a file (`< "$file"`), /dev/null, or the left side of a pipe
  const FED = /<\s*(?:\/dev\/null|"\$[^"]+")|\|\s*\$COMPOSE_CMD (?:exec|run)\b/;

  it("finds the calls it is meant to guard", () => {
    const all = scripts.flatMap((f) => logicalLines(fs.readFileSync(script(f), "utf8")).filter((l) => READS_STDIN.test(l)));
    expect(all.length).toBeGreaterThanOrEqual(20);
  });

  it("every `docker compose exec` / `run` is given its stdin: a file, a pipe or /dev/null", () => {
    const bare = scripts.flatMap((f) =>
      logicalLines(fs.readFileSync(script(f), "utf8")).filter((l) => READS_STDIN.test(l) && !FED.test(l)).map((l) => `${f}: ${l}`),
    );
    // the ONE exception: users.sh gives the terminal to the account commands on purpose (a hidden password prompt); it runs
    // in the foreground and refuses without a terminal (describe "users.sh" below)
    expect(bare).toEqual(['users.sh: exec $COMPOSE_CMD run --rm --no-deps $pipe_env migrate node users.mjs "$cmd"']);
  });

  it("every bare `docker` / `$docker_cmd` call is given its stdin too", () => {
    // in command position only (start of a command, after `$(`, `|`, `;`, `&&`, `||`, `{`), so messages that mention docker do not count
    const BARE = /(?:^|\$\(|[|;&{]\s*|\b(?:if|then|do|!)\s+)(?:docker|"\$docker_cmd")\s/;
    const lines = scripts.flatMap((f) => logicalLines(fs.readFileSync(script(f), "utf8")).filter((l) => BARE.test(l)).map((l) => `${f}: ${l}`));
    expect(lines.length, "net-fix.sh (2) and auto-backup.sh (docker info)").toBeGreaterThanOrEqual(3);
    expect(lines.filter((l) => !/<\s*\/dev\/null/.test(l))).toEqual([]);
  });

  it("the Makefile runs the automatic backup of prod-up / prod-down through the hook, never under a bare `timeout`", () => {
    const mk = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");
    expect(mk).not.toMatch(/timeout \d+ sh scripts\/prod/);
    expect(mk.match(/sh scripts\/prod\/auto-backup-hook\.sh/g) ?? []).toHaveLength(2);
    expect(mk).toMatch(/^AUTO_BACKUP_TIMEOUT \?= 300$/m);
    // every `timeout` in the scripts gives its command no terminal to read
    for (const f of scripts) {
      for (const l of logicalLines(fs.readFileSync(script(f), "utf8")).filter((x) => /(^|[\s;(])timeout /.test(x))) expect(l, `${f}: ${l}`).toMatch(/<\s*\/dev\/null/);
    }
  });
});

// An automatic backup counts only once it is VERIFIED. Until then its file is `<name>-auto.dump.unverified`: no pattern that
// looks for backups (`*.dump`) sees it. A run killed in the middle (time limit, Ctrl-C, power loss) used to leave a complete
// `-auto.dump` that nobody had verified, and the 22-hour rule trusted it (docs/FINDINGS.md, 2026-11-29).
describe("an automatic backup that was never verified is not a backup", () => {
  // Guard: in these tests every reading of the clock is one second later than the one before. A test that builds the same
  // file name from two readings (`put(nameAt(30, ...))`, then `nameAt(30, ...)` again in the assertion) fails here EVERY
  // time, instead of only when a second happens to turn between the two (seen three times on 2026-11-30 in full runs).
  let testStart = 0; // ONE reading of the clock per test: every file name of the test is built from it (nameAt)
  beforeEach(() => {
    const real = Date.now.bind(Date);
    testStart = real();
    let readings = 0;
    vi.spyOn(Date, "now").mockImplementation(() => real() + readings++ * 1000);
  });
  afterEach(() => vi.restoreAllMocks());

  const hook = (e: Record<string, string>) => onTerminal(`${sh("auto-backup-hook.sh")}; echo rc=$?`, e);
  const all = () => (fs.existsSync(backups()) ? fs.readdirSync(backups()).sort() : []);
  const autos = () => all().filter((f) => f.endsWith("-auto.dump"));
  const unverified = () => all().filter((f) => f.endsWith("-auto.dump.unverified"));
  const old = (f: string, hours: number) => {
    const t = new Date(Date.now() - hours * 3600_000);
    fs.utimesSync(path.join(backups(), f), t, t);
  };
  const BIG = "x".repeat(4096);
  const put = (name: string) => {
    fs.mkdirSync(backups(), { recursive: true });
    fs.writeFileSync(path.join(backups(), name), BIG);
  };
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const nameAt = (hoursAgo: number, tail: string) => `ezh-${DB}-${stamp(new Date(testStart - hoursAgo * 3600_000))}${tail}`;

  it("a normal run ends with one -auto.dump and nothing unverified", () => {
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toMatch(/backup ok/);
    expect(autos()).toHaveLength(1);
    expect(unverified()).toHaveLength(0);
    expect(read(stateFile())).toContain(autos()[0]);
  });

  it("a run stopped DURING verification leaves no -auto.dump, only a file marked unverified", () => {
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "3", FAKE_HANG: "CREATE DATABASE" }));
    expect(r.out, r.out).toMatch(/timed out after 3 s/);
    expect(autos()).toEqual([]);
    expect(unverified()).toHaveLength(1);
  });

  it("the next run does not take that leftover for a backup: it takes a new one and verifies it", () => {
    hook(env({ AUTO_BACKUP_TIMEOUT: "3", FAKE_HANG: "CREATE DATABASE" }));
    expect(unverified()).toHaveLength(1);
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toMatch(/backup ok: .*-auto\.dump \(verified/);
    expect(r.out).not.toMatch(/SKIP/);
    expect(autos()).toHaveLength(1);
    expect(read(stateFile())).toMatch(/^result=ok$/m);
  });

  it("leftovers older than an hour (unverified dumps, .partial of a dump killed midway) are deleted and logged; younger ones may still be in use and stay", () => {
    const running = nameAt(0, ".dump.partial"); // a manual backup that is running right now (it takes no lock)
    const stale = [nameAt(30, "-auto.dump.unverified"), nameAt(29, ".dump.partial"), nameAt(28, "-auto.dump.partial")];
    const kept = [nameAt(27, "-auto.dump.verify-failed"), "notes.dump.partial"]; // evidence of a failed verification; not ours
    for (const f of [...stale, ...kept]) {
      put(f);
      old(f, 5);
    }
    put(running);
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toMatch(/backup ok/);
    const left = all();
    expect(left.filter((f) => f.endsWith(".unverified"))).toEqual([]);
    expect(left.filter((f) => f.endsWith(".partial")).sort()).toEqual([running, "notes.dump.partial"].sort());
    expect(left.some((f) => f.endsWith(".verify-failed"))).toBe(true);
    expect((read(logFile()).match(/removed leftover/g) ?? []).length).toBe(3);
  });

  it("the cleanup happens even when the run then skips (stack down, fresh backup)", () => {
    put(nameAt(30, "-auto.dump.unverified"));
    old(nameAt(30, "-auto.dump.unverified"), 5);
    put(nameAt(1, ".dump"));
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toMatch(/SKIP: the newest backup/);
    expect(unverified()).toEqual([]);
  });

  it("an unverified leftover never counts for the 22-hour rule, however fresh it is", () => {
    put(nameAt(0, "-auto.dump.unverified"));
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toMatch(/backup ok/);
    expect(r.out).not.toMatch(/SKIP/);
  });

  it("status never shows a leftover as the newest backup", () => {
    put(nameAt(0, "-auto.dump.unverified"));
    put(nameAt(0, ".dump.partial"));
    const status = () =>
      spawnSync("sh", [script("auto-backup-status.sh"), "--brief"], {
        env: { PATH: process.env.PATH ?? "", BACKUP_DIR: backups(), DB_NAME: DB, STATE_FILE: stateFile(), UNIT: "ezh-test-backup", UNIT_DIR: path.join(tmp, "units"), LOG_FILE: logFile() } as unknown as NodeJS.ProcessEnv,
        encoding: "utf8",
      }).stdout;
    expect(status()).toMatch(/backups: none/);
    put(nameAt(30, "-auto.dump"));
    const out = status();
    expect(out).toContain(`newest is ${nameAt(30, "-auto.dump")}`);
    expect(out).not.toMatch(/unverified|partial/);
  });

  it("pruning never counts or deletes a leftover (it is not in any window)", () => {
    put(nameAt(3, "-auto.dump.unverified"));
    put(nameAt(2, "-auto.dump"));
    put(nameAt(1, "-auto.dump"));
    const r = spawnSync("sh", [script("prune-backups.sh"), backups(), DB, "1", "", "auto"], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(all()).toEqual([nameAt(1, "-auto.dump"), nameAt(3, "-auto.dump.unverified")].sort());
  });

  it("backup.sh that is terminated in the middle of the dump removes its .partial file", async () => {
    const child = spawn("sh", [script("backup.sh")], { env: env({ FAKE_HANG: "pg_dump" }) as unknown as NodeJS.ProcessEnv, stdio: "ignore", detached: true });
    const exited = new Promise<number | null>((resolve) => child.on("exit", (c) => resolve(c)));
    for (let i = 0; i < 100 && !read(path.join(tmp, "calls.log")).includes("pg_dump"); i++) await new Promise((r) => setTimeout(r, 100));
    expect(all().filter((f) => f.endsWith(".partial"))).toHaveLength(1);
    process.kill(-child.pid!, "SIGTERM"); // the whole group, as `timeout` does
    expect(await exited).not.toBe(0);
    expect(all()).toEqual([]);
  });

  it("the throwaway stacks remove these files with their backups (stage-down, ci-down, e2e-down)", () => {
    const mk = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");
    for (const d of ["backups-stage", "backups-ci", "backups-e2e"]) expect(mk).toMatch(new RegExp(`rm -f ${d}/\\*\\.dump ${d}/\\*\\.partial ${d}/\\*\\.unverified ${d}/\\*\\.verify-failed`));
  });
});

// The owner's account commands (docs/plans/login-plan.md C, PR 2): `make prod-user-owner` / `prod-user-password` run
// scripts/prod/users.sh, which hands the TERMINAL to `docker compose run` (no -T: compose then gives the container a TTY,
// and the program reads the password in raw mode there). It must run in the terminal's foreground group (a background
// group cannot read the terminal: the defect above), and without a terminal it refuses, except for the ci project.
describe("users.sh: the account commands get the terminal", () => {
  /** a fake compose that records its arguments, whether stdin is a terminal, and whether it is in the foreground group */
  function fakeUsersCompose(): string {
    const bin = path.join(tmp, "fake-users-compose");
    fs.writeFileSync(
      bin,
      `#!/bin/sh
if [ "$1" = ps ]; then
  echo "ARGS $*" >> "${path.join(tmp, "calls.log")}"
  [ -n "\${FAKE_DB_DOWN:-}" ] || echo abc123
  exit 0
fi
if [ "$1" = exec ]; then
  echo "ARGS $*" >> "${path.join(tmp, "calls.log")}"
  case "$*" in *psql*)
    [ -z "\${FAKE_COUNT_FAIL:-}" ] || { echo "fake psql failure" >&2; exit 1; }
    echo "\${FAKE_LEARNERS:-1}"; exit 0 ;;
  esac
  [ -z "\${FAKE_DUMP_FAIL:-}" ] || { echo "fake dump failure" >&2; exit 1; }
  case "$*" in *pg_dump*) printf 'PGDMP-fake-dump-bytes' ;; esac
  exit 0
fi
{
  echo "ARGS $*"
  if [ -t 0 ]; then echo "stdin=terminal"; else echo "stdin=other"; fi
  set -- $(cat /proc/$$/stat | sed 's/.*) //')
  # after the command name: state ppid pgrp session tty_nr tpgid
  [ "$3" = "$6" ] && echo "group=foreground" || echo "group=background"
} >> "${path.join(tmp, "calls.log")}"
exit 0
`,
      { mode: 0o755 },
    );
    return bin;
  }
  const calls = () => read(path.join(tmp, "calls.log"));
  const usersEnv = (prefix: string) => ({
    PATH: process.env.PATH ?? "",
    COMPOSE_CMD: fakeUsersCompose(),
    MAKE_PREFIX: prefix,
    // what PROD_SCRIPT_ENV gives backup.sh (user-remove takes a backup first)
    DB_NAME: DB,
    DB_USER: "ezh",
    BACKUP_DIR: path.join(tmp, "backups"),
    KEEP: "14",
  });
  const backups = () => (fs.existsSync(path.join(tmp, "backups")) ? fs.readdirSync(path.join(tmp, "backups")) : []);

  it.each(["owner", "password", "add", "remove"])("%s on a terminal: compose run in the foreground with the terminal, no -T, no CI", (cmd) => {
    const r = onTerminal(`${sh("users.sh", cmd)}; echo rc=$?`, usersEnv("prod"));
    expect(r.out, r.out).toContain("rc=0");
    const c = calls();
    expect(c).toContain(`ARGS run --rm --no-deps migrate node users.mjs ${cmd}`);
    expect(c).toContain("stdin=terminal");
    expect(c).toContain("group=foreground");
    const runs = c.split("\n").filter((l) => l.startsWith("ARGS run"));
    expect(runs).toHaveLength(1);
    expect(runs[0]).not.toMatch(/ -T\b|CI=/);
  });

  it.each(["prod", "stage", "", "e2ex", "xci"])("owner / password / add / remove without a terminal (%j): refused before compose, Thai + English", (prefix) => {
    for (const cmd of ["owner", "password", "add", "remove"]) {
      const r = spawnSync("sh", [script("users.sh"), cmd], { env: usersEnv(prefix) as unknown as NodeJS.ProcessEnv, input: "Ploy\nsecret-pw\nsecret-pw\n", encoding: "utf8" });
      expect(r.status, `${prefix} ${cmd}`).not.toBe(0);
      expect(r.stderr).toMatch(/terminal/);
      expect(r.stderr).toMatch(/ต้องพิมพ์/);
      expect(calls()).toBe("");
    }
  });

  // ci: the prod-image CI job (make ci-user-owner); e2e: the throwaway e2e stack (make e2e creates its test owner, login PR 4)
  it.each(["ci", "e2e"])("the %s project with a pipe (the CI test path): compose gets the pipe and CI=true, nothing else does", (prefix) => {
    const r = spawnSync("sh", [script("users.sh"), "owner"], { env: usersEnv(prefix) as unknown as NodeJS.ProcessEnv, input: "Ploy\nx\nx\n", encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    expect(calls()).toMatch(/ARGS run --rm --no-deps -T -e CI=true migrate node users\.mjs owner/);
    // on a terminal the project is like any other: no CI=true
    fs.rmSync(path.join(tmp, "calls.log"));
    onTerminal(`${sh("users.sh", "owner")}`, usersEnv(prefix));
    expect(calls()).not.toContain("CI=true");
  });

  it("list needs no terminal: -T and no stdin, on a terminal or not", () => {
    const r = onTerminal(`${sh("users.sh", "list")}; echo rc=$?`, usersEnv("prod"));
    expect(r.out, r.out).toContain("rc=0");
    expect(calls()).toContain("ARGS run --rm --no-deps -T migrate node users.mjs list");
    expect(calls()).toContain("stdin=other");
  });

  it.each(["owner", "password", "list"])("%s with the database not running: never starts it (--no-deps), says to start the app first", (cmd) => {
    const r = onTerminal(`${sh("users.sh", cmd)}; echo rc=$?`, { ...usersEnv("prod"), FAKE_DB_DOWN: "1" });
    expect(r.out, r.out).toContain("rc=1");
    expect(r.out).toContain("make prod-up");
    expect(r.out).toMatch(/แอปไม่ได้เปิดอยู่/);
    expect(calls()).toMatch(/ARGS ps --status running -q postgres/);
    expect(calls()).not.toMatch(/ARGS (run|up|start)/);
  });

  // login plan C: "prod-user-remove ทำ prod-backup ก่อนลบ"
  it("remove: a backup of the database first (label pre-remove, its own window of 5), then the command with the terminal", () => {
    const r = onTerminal(`${sh("users.sh", "remove")}; echo rc=$?`, usersEnv("prod"));
    expect(r.out, r.out).toContain("rc=0");
    const c = calls();
    const dump = c.indexOf("ARGS exec -T postgres pg_dump");
    const run = c.indexOf("ARGS run --rm --no-deps migrate node users.mjs remove");
    expect(dump, c).toBeGreaterThan(-1);
    expect(run).toBeGreaterThan(dump);
    expect(backups()).toEqual([expect.stringMatching(new RegExp(`^ezh-${DB}-\\d{8}-\\d{6}-pre-remove\\.dump$`))]);
    expect(r.out).toMatch(/backup/);
    expect(r.out).toMatch(/pre-remove\.dump/);
  });

  // the backup is taken only when there is a learner to remove: a run with nobody to remove used to leave a dump anyway
  it("remove: counts the removable learners first (read-only, no terminal), before the backup", () => {
    const r = onTerminal(`${sh("users.sh", "remove")}; echo rc=$?`, usersEnv("prod"));
    expect(r.out, r.out).toContain("rc=0");
    const c = calls();
    const count = c.indexOf("ARGS exec -T postgres psql");
    expect(count, c).toBeGreaterThan(-1);
    expect(count).toBeLessThan(c.indexOf("ARGS exec -T postgres pg_dump"));
    expect(c).toMatch(/psql[^\n]*NOT is_owner/);
  });

  it("remove with nobody to remove: no backup, the command never runs, says so (Thai + English), exit 1", () => {
    const r = onTerminal(`${sh("users.sh", "remove")}; echo rc=$?`, { ...usersEnv("prod"), FAKE_LEARNERS: "0" });
    expect(r.out, r.out).toContain("rc=1");
    expect(calls()).not.toMatch(/pg_dump|ARGS run/);
    expect(backups()).toEqual([]);
    expect(r.out).toMatch(/ไม่มีผู้เรียนที่ลบได้/);
    expect(r.out).toMatch(/nobody to remove/);
  });

  it("remove when the count cannot be read: the backup is still taken and the command decides (never less safe)", () => {
    const r = onTerminal(`${sh("users.sh", "remove")}; echo rc=$?`, { ...usersEnv("prod"), FAKE_COUNT_FAIL: "1" });
    expect(r.out, r.out).toContain("rc=0");
    expect(backups()).toHaveLength(1);
    expect(calls()).toContain("ARGS run --rm --no-deps migrate node users.mjs remove");
  });

  it("remove: the backup fails = refused, the command never runs, nothing deleted (Thai + English)", () => {
    const r = onTerminal(`${sh("users.sh", "remove")}; echo rc=$?`, { ...usersEnv("prod"), FAKE_DUMP_FAIL: "1" });
    expect(r.out, r.out).toContain("rc=1");
    expect(calls()).not.toMatch(/ARGS run/);
    expect(r.out).toMatch(/ไม่ได้ลบอะไร/);
    expect(r.out).toMatch(/nothing was deleted/);
  });

  it("add takes no backup (it only adds a learner)", () => {
    onTerminal(`${sh("users.sh", "add")}`, usersEnv("prod"));
    expect(calls()).not.toMatch(/pg_dump/);
    expect(backups()).toEqual([]);
  });

  it.each(["ci", "e2e"])("the %s project: add and remove with a pipe (the e2e learners), remove still backs up first", (prefix) => {
    for (const cmd of ["add", "remove"]) {
      const r = spawnSync("sh", [script("users.sh"), cmd], { env: usersEnv(prefix) as unknown as NodeJS.ProcessEnv, input: "Fon\nx\nx\n", encoding: "utf8" });
      expect(r.status, r.stderr).toBe(0);
      expect(calls()).toMatch(new RegExp(`ARGS run --rm --no-deps -T -e CI=true migrate node users\\.mjs ${cmd}`));
    }
    expect(backups()).toHaveLength(1);
  });

  it.each([["delete"], ["rm"], [""], ["owner extra"], ["remove local"]])("refuses %j (exit 2, compose never called)", (args) => {
    const r = onTerminal(`${sh("users.sh", args)}; echo rc=$?`, usersEnv("prod"));
    expect(r.out, r.out).toContain("rc=2");
    expect(calls()).toBe("");
  });
});
