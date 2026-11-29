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
 * FAKE_HANG=<text>: calls whose arguments contain <text> never finish (a hung pg_dump).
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
  case "$*" in *"$FAKE_HANG"*) sleep 600 ;; esac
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
    child.kill("SIGTERM"); // the same trap handles INT, TERM and HUP
    expect(await exited).toBe(130);
    const r = hook(env({ AUTO_BACKUP_TIMEOUT: "30" }));
    expect(r.out, r.out).toMatch(/backup ok/);
    expect(r.out).not.toMatch(/already running/);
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
    expect(bare).toEqual([]);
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
