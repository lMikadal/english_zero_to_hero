// Tests for the shell scripts behind `make prod-*` (POSIX sh, run on the host by make).
// The scripts talk to Docker through $COMPOSE_CMD, so the tests swap in a fake command that records its
// arguments and prints canned output instead of running pg_dump / psql.
// @vitest-environment node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AI_MODELS } from "../../src/lib/ai/config";

const dir = path.resolve(import.meta.dirname);
const script = (name: string) => path.join(dir, name);
const repoRoot = path.resolve(dir, "../..");

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ezh-prod-"));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function run(file: string, args: string[], env: Record<string, string> = {}) {
  const r = spawnSync("sh", [script(file), ...args], {
    env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv,
    encoding: "utf8",
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function envFile(content: string): string {
  const f = path.join(tmp, ".env.prod");
  fs.writeFileSync(f, content);
  return f;
}

const GOOD = "POSTGRES_PASSWORD=abcdEFGH1234ijklMNOP5678\nPOSTGRES_DB=english_zero_to_hero\n";

describe("env-get.sh (the one parser for .env.prod values)", () => {
  const get = (content: string, key: string, def = "") => run("env-get.sh", [envFile(content), key, def]).out;

  it("returns the last assignment, trimmed", () => {
    expect(get("A=1\nA=  2  \n", "A")).toBe("2");
  });
  it("strips quotes and carriage returns the same way everywhere", () => {
    expect(get('A="abc"\r\n', "A")).toBe("abc");
    expect(get("A='abc'\n", "A")).toBe("abc");
    expect(get("A=abc\r\n", "A")).toBe("abc");
  });
  it("ignores comments and falls back to the default", () => {
    expect(get("# A=1\n", "A", "dflt")).toBe("dflt");
    expect(get("A=\n", "A", "dflt")).toBe("dflt");
  });
  it("does not treat a longer key as the key", () => {
    expect(get("APP_PORT_X=1\n", "APP_PORT", "3100")).toBe("3100");
  });
});

describe("check-env.sh", () => {
  it("accepts a strong password", () => {
    expect(run("check-env.sh", [envFile(GOOD)]).code).toBe(0);
  });

  it("refuses a missing file and tells the user how to create it", () => {
    const r = run("check-env.sh", [path.join(tmp, "nope")]);
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("make prod-init");
  });

  it("refuses the value shipped in .env.prod.example", () => {
    const r = run("check-env.sh", [path.join(repoRoot, ".env.prod.example")]);
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/POSTGRES_PASSWORD/);
  });

  it.each([
    ["no password", "POSTGRES_DB=english_zero_to_hero\n"],
    ["empty password", "POSTGRES_PASSWORD=\n"],
    ["short password", "POSTGRES_PASSWORD=abc123\n"],
    ["a repetitive password", "POSTGRES_PASSWORD=ezhezhezhezhezhezhezh\n"],
    ["a placeholder", "POSTGRES_PASSWORD=change-me-please-change-me\n"],
    ["characters that break the connection URL", "POSTGRES_PASSWORD=abcdEFGH1234ijkl@MNOP5678\n"],
    ["BACKUP_KEEP=00", GOOD + "BACKUP_KEEP=00\n"],
    ["BACKUP_KEEP=0", GOOD + "BACKUP_KEEP=0\n"],
    ["BACKUP_KEEP=abc", GOOD + "BACKUP_KEEP=abc\n"],
    ["a POSTGRES_USER with odd characters", GOOD + "POSTGRES_USER=ezh;drop\n"],
    ["a POSTGRES_DB with odd characters", "POSTGRES_PASSWORD=abcdEFGH1234ijklMNOP5678\nPOSTGRES_DB=a/b\n"],
    ["a POSTGRES_DB with upper case", "POSTGRES_PASSWORD=abcdEFGH1234ijklMNOP5678\nPOSTGRES_DB=Prod\n"],
    ["a non-numeric APP_PORT", GOOD + "APP_PORT=abc\n"],
    ["S3: APP_BIND=0.0.0.0 (open to everyone)", GOOD + "APP_BIND=0.0.0.0\n"],
    ["S3: APP_BIND=::", GOOD + "APP_BIND=::\n"],
    ["S5: an `export ` prefix (make ignores it, compose honours it)", GOOD + "export POSTGRES_DB=english_zero_to_hero\n"],
    ["S5: an inline comment after a value", GOOD + "APP_PORT=3100 # my port\n"],
  ])("refuses %s", (_name, content) => {
    expect(run("check-env.sh", [envFile(content)]).code).not.toBe(0);
  });

  it("accepts BACKUP_KEEP=14", () => {
    expect(run("check-env.sh", [envFile(GOOD + "BACKUP_KEEP=14\n")]).code).toBe(0);
  });

  it("refuses a database name that belongs to dev", () => {
    const r = run("check-env.sh", [envFile(GOOD + "POSTGRES_DB=english_zero_to_hero_dev\n")]);
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("_dev");
  });

  it("ignores comments and does not execute the file", () => {
    const marker = path.join(tmp, "executed");
    const f = envFile(`# POSTGRES_PASSWORD=short\n${GOOD}touch ${marker}\n`);
    expect(run("check-env.sh", [f]).code).toBe(0);
    expect(fs.existsSync(marker)).toBe(false);
  });
});

describe("check-env.sh: the optional AI settings (docs/plans/ai-plan.md)", () => {
  // a stand-in, deliberately not shaped like a real key (src/lib/ai/secret-scan.test.ts)
  const KEY = "ANTHROPIC_API_KEY=test-key-not-real\n";
  const AI_ON = KEY + "AI_WRITING_ENABLED=true\nAI_WRITING_MODEL=claude-haiku-5-5\nAI_CONVERSATION_ENABLED=false\nAI_CONVERSATION_MODEL=claude-sonnet-5-5\nAI_MONTHLY_CAP_USD=2.50\n";

  it("accepts the AI entries of .env.prod.example as shipped (all empty) once the password is real", () => {
    const example = fs.readFileSync(path.join(repoRoot, ".env.prod.example"), "utf8").replace(/^POSTGRES_PASSWORD=.*$/m, "POSTGRES_PASSWORD=abcdEFGH1234ijklMNOP5678");
    const r = run("check-env.sh", [envFile(example)]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
  });

  it("accepts a complete, valid AI setup without a warning", () => {
    const r = run("check-env.sh", [envFile(GOOD + AI_ON)]);
    expect(r.code).toBe(0);
    expect(r.err).toBe("");
  });

  it.each(AI_MODELS)("accepts the model id %s", (model) => {
    expect(run("check-env.sh", [envFile(GOOD + KEY + `AI_CONVERSATION_MODEL=${model}\n`)]).code).toBe(0);
  });

  it("knows exactly the model ids of src/lib/ai/config.ts", () => {
    const sh = fs.readFileSync(script("check-env.sh"), "utf8");
    const line = sh.split("\n").find((l) => /^ai_models=/.test(l)) ?? "";
    expect(line.replace(/^ai_models=["']?|["']$/g, "").split(/\s+/)).toEqual([...AI_MODELS]);
  });

  it.each([
    ["a flag that is not true/false", "AI_WRITING_ENABLED=yes\n", "AI_WRITING_ENABLED"],
    ["a flag written 1", "AI_CONVERSATION_ENABLED=1\n", "AI_CONVERSATION_ENABLED"],
    ["a flag in capitals", "AI_WRITING_ENABLED=TRUE\n", "AI_WRITING_ENABLED"],
    ["an unknown model id", "AI_WRITING_MODEL=claude-3-haiku\n", "AI_WRITING_MODEL"],
    ["another provider's model", "AI_CONVERSATION_MODEL=gpt-4o\n", "AI_CONVERSATION_MODEL"],
    ["a cap that is not a number", "AI_MONTHLY_CAP_USD=5$\n", "AI_MONTHLY_CAP_USD"],
    ["a zero cap", "AI_MONTHLY_CAP_USD=0\n", "AI_MONTHLY_CAP_USD"],
    ["a zero cap with decimals", "AI_MONTHLY_CAP_USD=0.00\n", "AI_MONTHLY_CAP_USD"],
    ["a negative cap", "AI_MONTHLY_CAP_USD=-1\n", "AI_MONTHLY_CAP_USD"],
    ["AI_CLIENT=fake (tests only, never production)", "AI_CLIENT=fake\n", "AI_CLIENT"],
    ["any AI_CLIENT at all", "AI_CLIENT=real\n", "AI_CLIENT"],
  ])("refuses %s, naming the variable and never printing the key", (_name, line, name) => {
    const r = run("check-env.sh", [envFile(GOOD + AI_ON + line)]);
    expect(r.code).not.toBe(0);
    expect(r.err).toContain(name);
    expect(r.out + r.err).not.toContain("test-key-not-real");
  });

  // built at run time so this file itself never holds a key-shaped string (src/lib/ai/secret-scan.test.ts)
  const PASTED = ["sk", "ant", "api03", "Zz9".repeat(12)].join("-");
  it.each([
    ["AI_WRITING_MODEL", GOOD + KEY + `AI_WRITING_ENABLED=true\nAI_WRITING_MODEL=${PASTED}\n`],
    ["AI_WRITING_ENABLED", GOOD + KEY + `AI_WRITING_ENABLED=${PASTED}\n`],
    ["AI_MONTHLY_CAP_USD", GOOD + KEY + `AI_MONTHLY_CAP_USD=${PASTED}\n`],
    ["AI_CLIENT", GOOD + KEY + `AI_CLIENT=${PASTED}\n`],
  ])("a key pasted after %s= is refused and never printed", (name, content) => {
    const r = run("check-env.sh", [envFile(content)]);
    expect(r.code).not.toBe(0);
    expect(r.err).toContain(name);
    expect(r.out + r.err).not.toContain(PASTED);
    expect(r.out + r.err).not.toContain("Zz9Zz9");
  });

  it("no AI message of the script prints a value (only names and what is allowed)", () => {
    const sh = fs.readFileSync(script("check-env.sh"), "utf8");
    const ai = sh.slice(sh.indexOf("# Claude-backed features"));
    const messages = [...ai.matchAll(/\b(?:fail|warn) "([^"]*)"/g)].map((m) => m[1]);
    expect(messages.length).toBeGreaterThan(0);
    for (const m of messages) expect(m, m).not.toMatch(/\$(enabled|model|cap|ai_key|\{?[a-z_]+\}?=)|=\$/);
  });

  it("warns (and still starts) when a feature is switched on without a key: it stays off", () => {
    const r = run("check-env.sh", [envFile(GOOD + "AI_WRITING_ENABLED=true\nAI_WRITING_MODEL=claude-haiku-5-5\n")]);
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/WARNING/);
    expect(r.err).toContain("ANTHROPIC_API_KEY");
  });

  it("warns (and still starts) when a feature is switched on without a model: it stays off", () => {
    const r = run("check-env.sh", [envFile(GOOD + KEY + "AI_CONVERSATION_ENABLED=true\n")]);
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/WARNING/);
    expect(r.err).toContain("AI_CONVERSATION_MODEL");
    expect(r.err).not.toContain("test-key-not-real");
  });
});

describe("production compose: the AI settings", () => {
  const compose = fs.readFileSync(path.join(repoRoot, "docker-compose.prod.yml"), "utf8");
  const app = compose.slice(compose.indexOf("\n  app:"), compose.indexOf("\nnetworks:"));

  it.each(["ANTHROPIC_API_KEY", "AI_WRITING_ENABLED", "AI_CONVERSATION_ENABLED", "AI_WRITING_MODEL", "AI_CONVERSATION_MODEL", "AI_MONTHLY_CAP_USD"])(
    "passes %s to the app, empty when unset (never a compose error, never a default)",
    (name) => {
      expect(app).toMatch(new RegExp(`^\\s+${name}: \\$\\{${name}:-\\}$`, "m"));
    },
  );

  it("gives the AI settings to the app only (not to postgres or the migrate job)", () => {
    expect(compose.slice(0, compose.indexOf("\n  app:"))).not.toMatch(/ANTHROPIC|AI_/);
  });

  it("no production compose file sets AI_CLIENT (the fake Claude client is for tests only)", () => {
    const files = fs.readdirSync(repoRoot).filter((f) => /^docker-compose.*prod.*\.ya?ml$/.test(f));
    expect(files).toContain("docker-compose.prod.yml");
    for (const f of files) expect(fs.readFileSync(path.join(repoRoot, f), "utf8"), f).not.toContain("AI_CLIENT");
  });

  it.each([".env.example", ".env.prod.example"])("%s lists every AI setting, empty", (file) => {
    const text = fs.readFileSync(path.join(repoRoot, file), "utf8");
    for (const name of ["ANTHROPIC_API_KEY", "AI_WRITING_ENABLED", "AI_CONVERSATION_ENABLED", "AI_WRITING_MODEL", "AI_CONVERSATION_MODEL", "AI_MONTHLY_CAP_USD"]) {
      expect(text, name).toMatch(new RegExp(`^${name}=$`, "m"));
    }
    expect(text).not.toMatch(/^AI_CLIENT=/m);
  });
});

/**
 * A stand-in for `docker compose ...`: logs every call and prints canned output.
 * FAKE_FAIL=<text> makes only the calls whose arguments contain <text> fail.
 */
function fakeCompose(): { cmd: string; log: string } {
  const log = path.join(tmp, "calls.log");
  const bin = path.join(tmp, "fake-compose");
  fs.writeFileSync(
    bin,
    `#!/bin/sh
echo "$*" >> "${log}"
if [ -n "\${FAKE_FAIL:-}" ]; then
  case "$*" in *"$FAKE_FAIL"*) echo "fake failure" >&2; exit 1 ;; esac
fi
case "$*" in
  *pg_dump*) printf 'PGDMP-fake-dump-bytes' ;;
  *"pg_restore -l"*) echo "; dbname: \${FAKE_DBNAME:-english_zero_to_hero}" ;;
  *"pg_restore --data-only"*) printf 'COPY drizzle.__drizzle_migrations (id, hash, created_at) FROM stdin;\\n1\\tabc\\t%s\\n\\\\.\\n' "\${FAKE_DUMP_MAX:-1000}" ;;
  *"pg_restore --no-owner -f -"*) echo "SELECT 1;" ;;
  *_journal.json*) printf '{"entries":[{"idx":0,"when":1},{"idx":1,"when":%s}]}' "\${FAKE_JOURNAL_MAX:-2000}" ;;
  *to_regclass*) echo "\${FAKE_HAS_TABLE-drizzle.__drizzle_migrations}" ;;
  *"max(created_at)"*) echo "\${FAKE_DB_MAX:-2000}" ;;
  *"count(*)"*) echo "7" ;;
esac
exit 0
`,
    { mode: 0o755 },
  );
  return { cmd: bin, log };
}

const calls = (log: string) => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : []);
const DB = "english_zero_to_hero";
const name = (stamp: string, label = "") => `ezh-${DB}-${stamp}${label ? `-${label}` : ""}.dump`;

describe("backup.sh", () => {
  const base = (cmd: string, extra: Record<string, string> = {}) => ({
    COMPOSE_CMD: cmd,
    BACKUP_DIR: path.join(tmp, "backups"),
    DB_NAME: DB,
    DB_USER: "ezh",
    ...extra,
  });

  it("writes a timestamped non-empty dump, prints its path and leaves no partial file", () => {
    const { cmd } = fakeCompose();
    const r = run("backup.sh", [], base(cmd));
    expect(r.code).toBe(0);
    const file = r.out.trim().split("\n").pop()!;
    expect(file).toMatch(/ezh-english_zero_to_hero-\d{8}-\d{6}\.dump$/);
    expect(fs.readFileSync(file, "utf8")).toBe("PGDMP-fake-dump-bytes");
    expect(fs.readdirSync(path.join(tmp, "backups")).filter((n) => n.includes("partial"))).toEqual([]);
  });

  it("makes the folder 700 and the dump 600 (it holds all the learner's data)", () => {
    const { cmd } = fakeCompose();
    const r = run("backup.sh", [], base(cmd));
    const file = r.out.trim().split("\n").pop()!;
    expect((fs.statSync(path.dirname(file)).mode & 0o777).toString(8)).toBe("700");
    expect((fs.statSync(file).mode & 0o777).toString(8)).toBe("600");
  });

  it("deletes nothing and leaves no file when pg_dump fails", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    fs.writeFileSync(path.join(backups, name("20200101-000000")), "old");
    const r = run("backup.sh", [], base(cmd, { FAKE_FAIL: "pg_dump", KEEP: "1" }));
    expect(r.code).not.toBe(0);
    expect(fs.readdirSync(backups)).toEqual([name("20200101-000000")]);
  });

  it("keeps only the newest KEEP backups of this database", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    for (const d of ["20200101", "20200102", "20200103"]) fs.writeFileSync(path.join(backups, name(`${d}-000000`)), "x");
    fs.writeFileSync(path.join(backups, "ezh-other_db-20190101-000000.dump"), "x");
    expect(run("backup.sh", [], base(cmd, { KEEP: "2" })).code).toBe(0);
    const left = fs.readdirSync(backups).sort();
    expect(left).toHaveLength(3);
    expect(left).toContain("ezh-other_db-20190101-000000.dump");
    expect(left).not.toContain(name("20200101-000000"));
  });

  it.each(["0", "00", "000", "-1", "1.5", "abc", " ", "08x"])("refuses KEEP=%s (and deletes nothing)", (keep) => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    fs.writeFileSync(path.join(backups, name("20200101-000000")), "x");
    const r = run("backup.sh", [], base(cmd, { KEEP: keep }));
    expect(r.code).not.toBe(0);
    expect(fs.readdirSync(backups)).toEqual([name("20200101-000000")]);
  });

  it("keeps labelled safety backups in their own window of 5 and never evicts normal backups for them", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    const normal = ["20200101", "20200102"].map((d) => name(`${d}-000000`));
    normal.forEach((n) => fs.writeFileSync(path.join(backups, n), "x"));
    for (let i = 1; i <= 7; i++) fs.writeFileSync(path.join(backups, name(`2020020${i}-000000`, "pre-update")), "x");
    expect(run("backup.sh", [], base(cmd, { KEEP: "2", LABEL: "pre-update" })).code).toBe(0);
    const left = fs.readdirSync(backups);
    expect(left.filter((n) => n.includes("pre-update"))).toHaveLength(5);
    expect(normal.every((n) => left.includes(n))).toBe(true);
  });

  it("S1: the new backup survives even when later-named files exist (clock behind / timezone change)", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    for (const d of ["29990101", "29990102", "29990103"]) fs.writeFileSync(path.join(backups, name(`${d}-000000`)), "x");
    const r = run("backup.sh", [], base(cmd, { KEEP: "3" }));
    expect(r.code).toBe(0);
    const file = r.out.trim().split("\n").pop()!;
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.statSync(file).size).toBeGreaterThan(0);
  });

  it("S1: a -pre-update backup survives pruning of its own window too", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    for (let i = 1; i <= 6; i++) fs.writeFileSync(path.join(backups, name(`2999020${i}-000000`, "pre-update")), "x");
    const r = run("backup.sh", [], base(cmd, { KEEP: "3", LABEL: "pre-update" }));
    expect(fs.existsSync(r.out.trim().split("\n").pop()!)).toBe(true);
  });

  it("S1: -pre-restore backups are never pruned automatically (may be the only copy of the latest data)", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    for (let i = 1; i <= 9; i++) fs.writeFileSync(path.join(backups, name(`2020010${i}-000000`, "pre-restore")), "x");
    expect(run("backup.sh", [], base(cmd, { KEEP: "1" })).code).toBe(0);
    expect(fs.readdirSync(backups).filter((n) => n.includes("pre-restore"))).toHaveLength(9);
  });

  it("S1: two backups in the same second do not overwrite each other", () => {
    const { cmd } = fakeCompose();
    const a = run("backup.sh", [], base(cmd)).out.trim().split("\n").pop()!;
    const b = run("backup.sh", [], base(cmd)).out.trim().split("\n").pop()!;
    expect(a).not.toBe(b);
    expect(fs.existsSync(a) && fs.existsSync(b)).toBe(true);
  });

  it("S1: time stamps are UTC", () => {
    const { cmd } = fakeCompose();
    const file = run("backup.sh", [], { ...base(cmd), TZ: "Asia/Bangkok" }).out.trim().split("\n").pop()!;
    const m = path.basename(file).match(/-(\d{8})-(\d{2})(\d{4})\.dump$/)!;
    const utcHour = new Date().getUTCHours();
    expect(Math.abs(Number(m[2]) - utcHour) % 24 <= 1 || Math.abs(Number(m[2]) - utcHour) >= 23).toBe(true);
  });

  it("warns (stderr) when backups with time stamps in the FUTURE exist, and still succeeds", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    fs.writeFileSync(path.join(backups, name("29990101-000000")), "x");
    const r = run("backup.sh", [], base(cmd, { KEEP: "3" }));
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/clock/i);
    expect(r.err).toContain(name("29990101-000000"));
    expect(r.err).toMatch(/[ก-๙]/);
  });

  it("does not warn when no backup is from the future", () => {
    const { cmd } = fakeCompose();
    expect(run("backup.sh", [], base(cmd)).err).toBe("");
  });

  it("does not prune at all when PRUNE=0", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    for (const d of ["20200101", "20200102", "20200103"]) fs.writeFileSync(path.join(backups, name(`${d}-000000`)), "x");
    expect(run("backup.sh", [], base(cmd, { KEEP: "1", PRUNE: "0" })).code).toBe(0);
    expect(fs.readdirSync(backups)).toHaveLength(4);
  });

  // prod-user-remove leaves one -pre-remove backup per run (scripts/prod/users.sh): its own window of 5, like -pre-update
  it("-pre-remove backups have their own window of 5: the oldest go, the new one stays, no other label or window is touched", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    const others = [name("20200101-000000"), name("20200102-000000", "pre-update"), name("20200103-000000", "pre-restore"), name("20200104-000000", "auto")];
    others.forEach((n) => fs.writeFileSync(path.join(backups, n), "x"));
    const old = Array.from({ length: 7 }, (_, i) => name(`2020020${i + 1}-000000`, "pre-remove"));
    old.forEach((n) => fs.writeFileSync(path.join(backups, n), "x"));
    const r = run("backup.sh", [], base(cmd, { KEEP: "14", LABEL: "pre-remove" }));
    expect(r.code).toBe(0);
    const made = path.basename(r.out.trim().split("\n").pop()!);
    expect(made).toMatch(/-pre-remove\.dump$/);
    const left = fs.readdirSync(backups);
    expect(left.filter((n) => n.endsWith("-pre-remove.dump")).sort()).toEqual([...old.slice(-4), made].sort());
    expect(others.every((n) => left.includes(n))).toBe(true);
  });

  it("a manual backup prunes the -pre-remove window too, and an automatic one never does", () => {
    const { cmd } = fakeCompose();
    const backups = path.join(tmp, "backups");
    fs.mkdirSync(backups);
    const removes = Array.from({ length: 7 }, (_, i) => name(`2020020${i + 1}-000000`, "pre-remove"));
    removes.forEach((n) => fs.writeFileSync(path.join(backups, n), "x"));
    expect(spawnSync("sh", [path.join(dir, "prune-backups.sh"), backups, DB, "1", "", "auto"], { encoding: "utf8" }).status).toBe(0);
    expect(fs.readdirSync(backups).filter((n) => n.endsWith("-pre-remove.dump"))).toHaveLength(7);
    expect(run("backup.sh", [], base(cmd, { KEEP: "14" })).code).toBe(0);
    expect(fs.readdirSync(backups).filter((n) => n.endsWith("-pre-remove.dump")).sort()).toEqual(removes.slice(-5));
  });
});

describe("restore.sh", () => {
  const backups = () => path.join(tmp, "backups");
  const base = (cmd: string, extra: Record<string, string> = {}) => ({
    COMPOSE_CMD: cmd,
    BACKUP_DIR: backups(),
    DB_NAME: DB,
    DB_USER: "ezh",
    ...extra,
  });
  /** a dump inside BACKUP_DIR (so pruning could reach it), named like make prod-backup names it */
  const dump = (stamp = "20200101-000000") => {
    fs.mkdirSync(backups(), { recursive: true });
    const f = path.join(backups(), name(stamp));
    fs.writeFileSync(f, "PGDMP-something");
    return f;
  };

  it("refuses without CONFIRM=<database name> and touches nothing", () => {
    const { cmd, log } = fakeCompose();
    const r = run("restore.sh", [dump(), ""], base(cmd));
    expect(r.code).not.toBe(0);
    expect(r.err).toContain(`CONFIRM=${DB}`);
    expect(calls(log)).toEqual([]);
  });

  it("refuses the wrong CONFIRM", () => {
    const { cmd, log } = fakeCompose();
    expect(run("restore.sh", [dump(), "english_zero_to_hero_dev"], base(cmd)).code).not.toBe(0);
    expect(calls(log)).toEqual([]);
  });

  it("refuses a missing or empty file", () => {
    const { cmd, log } = fakeCompose();
    expect(run("restore.sh", [path.join(tmp, "missing.dump"), DB], base(cmd)).code).not.toBe(0);
    const empty = path.join(tmp, name("20200101-000000"));
    fs.writeFileSync(empty, "");
    expect(run("restore.sh", [empty, DB], base(cmd)).code).not.toBe(0);
    expect(calls(log)).toEqual([]);
  });

  it("says postgres is not running (not 'invalid backup') when it cannot be reached", () => {
    const { cmd, log } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_FAIL: "pg_isready" }));
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/not running/i);
    expect(r.err).not.toMatch(/not a valid backup/i);
    expect(calls(log).some((c) => c.includes("stop app"))).toBe(false);
  });

  it("takes a fresh backup BEFORE it restores; restores in one transaction; ends with the normal up path (migrations)", () => {
    const { cmd, log } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd));
    expect(r.code).toBe(0);
    const c = calls(log);
    const at = (needle: string) => c.findIndex((x) => x.includes(needle));
    const restoreIdx = c.findIndex((x) => x.includes("psql") && x.includes("--single-transaction"));
    expect(at("pg_dump")).toBeGreaterThan(-1);
    expect(restoreIdx).toBeGreaterThan(at("pg_dump"));
    expect(at("stop app")).toBeLessThan(restoreIdx);
    expect(c[c.length - 1]).toContain("up -d --wait");
    expect(c.some((x) => x.includes("start app"))).toBe(false);
    expect(c[restoreIdx]).toContain("ON_ERROR_STOP=1");
    expect(fs.readdirSync(backups()).some((n) => n.includes("pre-restore"))).toBe(true);
  });

  it("drops and recreates the app schemas in the same transaction as the restore (true replace)", () => {
    const { cmd } = fakeCompose();
    const sent = path.join(tmp, "psql-stdin");
    // capture what is piped into psql
    const wrap = path.join(tmp, "wrap");
    fs.writeFileSync(wrap, `#!/bin/sh\ncase "$*" in *--single-transaction*) cat > "${sent}" ;; esac\nexec "${cmd}" "$@"\n`, { mode: 0o755 });
    expect(run("restore.sh", [dump(), DB], base(wrap)).code).toBe(0);
    const sql = fs.readFileSync(sent, "utf8");
    expect(sql).toMatch(/DROP SCHEMA IF EXISTS public CASCADE/);
    expect(sql).toMatch(/DROP SCHEMA IF EXISTS drizzle CASCADE/);
    expect(sql).toMatch(/CREATE SCHEMA public/);
    expect(sql.indexOf("DROP SCHEMA")).toBeLessThan(sql.indexOf("SELECT 1;"));
  });

  it("login plan H: signs every device out — clears the sessions table AFTER the dump is loaded, in the same transaction", () => {
    const { cmd } = fakeCompose();
    const sent = path.join(tmp, "psql-stdin");
    const wrap = path.join(tmp, "wrap");
    fs.writeFileSync(wrap, `#!/bin/sh\ncase "$*" in *--single-transaction*) cat > "${sent}" ;; esac\nexec "${cmd}" "$@"\n`, { mode: 0o755 });
    expect(run("restore.sh", [dump(), DB], base(wrap)).code).toBe(0);
    const sql = fs.readFileSync(sent, "utf8");
    const clear = fs.readFileSync(path.join(repoRoot, "scripts/prod/restore-clear-sessions.sql"), "utf8");
    expect(clear).toMatch(/DELETE FROM public\.sessions/);
    expect(sql).toContain(clear);
    expect(sql.indexOf(clear)).toBeGreaterThan(sql.indexOf("SELECT 1;"));
  });

  it("A1: restoring the OLDEST backup of KEEP files works and the file survives", () => {
    const { cmd } = fakeCompose();
    const oldest = dump("20200101-000000");
    dump("20200102-000000");
    dump("20200103-000000");
    const r = run("restore.sh", [oldest, DB], base(cmd, { KEEP: "3" }));
    expect(r.code).toBe(0);
    expect(fs.existsSync(oldest)).toBe(true);
    expect(fs.readdirSync(backups()).filter((n) => !n.includes("pre-restore"))).toHaveLength(3);
  });

  it("A1: the safety backup never evicts normal backups", () => {
    const { cmd } = fakeCompose();
    const files = ["20200101", "20200102", "20200103"].map((d) => dump(`${d}-000000`));
    expect(run("restore.sh", [files[0], DB], base(cmd, { KEEP: "1" })).code).toBe(0);
    expect(files.every((f) => fs.existsSync(f))).toBe(true);
  });

  it("does not restore when the safety backup fails (only pg_dump fails)", () => {
    const { cmd, log } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_FAIL: "pg_dump" }));
    expect(r.code).not.toBe(0);
    const c = calls(log);
    expect(c.some((x) => x.includes("pg_dump"))).toBe(true);
    expect(c.some((x) => x.includes("--single-transaction"))).toBe(false);
    expect(c[c.length - 1]).toContain("up -d --wait");
  });

  it("when pg_restore fails: non-zero exit, nothing applied, data-unchanged message with the safety backup path, app restarted", () => {
    const { cmd, log } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_FAIL: "pg_restore --no-owner -f -" }));
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/unchanged/i);
    expect(r.err).toContain("pre-restore.dump");
    const c = calls(log);
    expect(c.some((x) => x.includes("--single-transaction"))).toBe(false);
    expect(c[c.length - 1]).toContain("up -d --wait");
  });

  it("when the transaction fails: non-zero exit, says it was rolled back and the data is unchanged", () => {
    const { cmd, log } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_FAIL: "--single-transaction" }));
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/unchanged/i);
    expect(calls(log)[calls(log).length - 1]).toContain("up -d --wait");
  });

  it("B2: refuses a dump whose newest migration is newer than this code, unless ALLOW_NEWER=1", () => {
    const { cmd, log } = fakeCompose();
    const env = { FAKE_DUMP_MAX: "3000", FAKE_JOURNAL_MAX: "2000" };
    const r = run("restore.sh", [dump(), DB], base(cmd, env));
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/ALLOW_NEWER=1/);
    expect(r.err).toMatch(/[ก-๙]/); // Thai as well as English
    expect(calls(log).some((x) => x.includes("stop app"))).toBe(false);
    expect(run("restore.sh", [dump(), DB], base(cmd, { ...env, ALLOW_NEWER: "1" })).code).toBe(0);
  });

  it("B2: an older or equal dump is fine", () => {
    const { cmd } = fakeCompose();
    expect(run("restore.sh", [dump(), DB], base(cmd, { FAKE_DUMP_MAX: "2000", FAKE_JOURNAL_MAX: "2000" })).code).toBe(0);
  });

  it("B4: refuses a file named for another database, unless ALLOW_OTHER_DB=1", () => {
    const { cmd, log } = fakeCompose();
    fs.mkdirSync(backups(), { recursive: true });
    const other = path.join(backups(), "ezh-other_db-20200101-000000.dump");
    fs.writeFileSync(other, "PGDMP");
    const r = run("restore.sh", [other, DB], base(cmd));
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("ALLOW_OTHER_DB=1");
    expect(calls(log).some((x) => x.includes("stop app"))).toBe(false);
    expect(run("restore.sh", [other, DB], base(cmd, { ALLOW_OTHER_DB: "1" })).code).toBe(0);
  });

  it("B4: refuses a dump whose own header names another database (even with the right file name)", () => {
    const { cmd, log } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_DBNAME: "english_zero_to_hero_dev" }));
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("english_zero_to_hero_dev");
    expect(calls(log).some((x) => x.includes("stop app"))).toBe(false);
    expect(run("restore.sh", [dump(), DB], base(cmd, { FAKE_DBNAME: "english_zero_to_hero_dev", ALLOW_OTHER_DB: "1" })).code).toBe(0);
  });

  it("M1: reads the dump's newest migration with `pg_restore ... -f -` (pg >= 12 needs -f), and says so when that fails", () => {
    const { cmd, log } = fakeCompose();
    expect(run("restore.sh", [dump(), DB], base(cmd)).code).toBe(0);
    const c = calls(log).find((x) => x.includes("pg_restore --data-only"))!;
    expect(c).toMatch(/ -f -(\s|$)/);
    fs.writeFileSync(log, "");
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_FAIL: "pg_restore --data-only" }));
    expect(r.code).not.toBe(0);
    expect(calls(log).some((x) => x.includes("stop app"))).toBe(false);
  });

  it("M1: cannot read the migration list of the image -> refuses (does not guess)", () => {
    const { cmd, log } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_FAIL: "_journal.json" }));
    expect(r.code).not.toBe(0);
    expect(calls(log).some((x) => x.includes("stop app"))).toBe(false);
  });

  it("S2: exits non-zero and prints no success line when the app does not start afterwards", () => {
    const { cmd } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_FAIL: "up -d --wait" }));
    expect(r.code).not.toBe(0);
    expect(r.out).not.toMatch(/เสร็จ|finished/i);
  });

  it("S2: success prints one final line with the address of the app", () => {
    const { cmd } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { APP_BIND: "127.0.0.1", APP_PORT: "3100" }));
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n").pop()).toContain("http://127.0.0.1:3100");
  });

  it("S5: starts the stack again when interrupted (INT/TERM are trapped, not only EXIT)", () => {
    expect(fs.readFileSync(script("restore.sh"), "utf8")).toMatch(/trap [^\n]*INT[^\n]*TERM|trap [^\n]*TERM[^\n]*INT/);
  });

  it("refuses a file that is not a valid backup", () => {
    const { cmd } = fakeCompose();
    const r = run("restore.sh", [dump(), DB], base(cmd, { FAKE_FAIL: "pg_restore -l" }));
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/not a valid backup/i);
  });
});

describe("pre-update.sh (backup before migrations)", () => {
  const base = (cmd: string, mode: string, extra: Record<string, string> = {}) => ({
    COMPOSE_CMD: cmd,
    BACKUP_DIR: path.join(tmp, "backups"),
    DB_NAME: DB,
    DB_USER: "ezh",
    MODE: mode,
    ...extra,
  });
  const labelled = () => (fs.existsSync(path.join(tmp, "backups")) ? fs.readdirSync(path.join(tmp, "backups")).filter((n) => n.includes("-pre-update")) : []);

  it("always: backs up when the database already has data", () => {
    const { cmd } = fakeCompose();
    expect(run("pre-update.sh", [], base(cmd, "always")).code).toBe(0);
    expect(labelled()).toHaveLength(1);
  });

  it("always: first install (no migrations table) takes no backup", () => {
    const { cmd } = fakeCompose();
    expect(run("pre-update.sh", [], base(cmd, "always", { FAKE_HAS_TABLE: "" })).code).toBe(0);
    expect(labelled()).toHaveLength(0);
  });

  it("if-pending: backs up when the image has a migration the database lacks", () => {
    const { cmd } = fakeCompose();
    expect(run("pre-update.sh", [], base(cmd, "if-pending", { FAKE_JOURNAL_MAX: "3000", FAKE_DB_MAX: "2000" })).code).toBe(0);
    expect(labelled()).toHaveLength(1);
  });

  it("if-pending: no backup when the database is up to date", () => {
    const { cmd } = fakeCompose();
    expect(run("pre-update.sh", [], base(cmd, "if-pending", { FAKE_JOURNAL_MAX: "2000", FAKE_DB_MAX: "2000" })).code).toBe(0);
    expect(labelled()).toHaveLength(0);
  });

  it("fails (so the update stops) when the backup fails", () => {
    const { cmd } = fakeCompose();
    expect(run("pre-update.sh", [], base(cmd, "always", { FAKE_FAIL: "pg_dump" })).code).not.toBe(0);
  });

  it("SKIP=1 does nothing", () => {
    const { cmd, log } = fakeCompose();
    expect(run("pre-update.sh", [], base(cmd, "if-pending", { SKIP: "1" })).code).toBe(0);
    expect(calls(log)).toEqual([]);
  });
});

describe("verify.sh (is this backup restorable?)", () => {
  const base = (cmd: string, extra: Record<string, string> = {}) => ({ COMPOSE_CMD: cmd, DB_NAME: DB, DB_USER: "ezh", ...extra });
  const dump = () => {
    const f = path.join(tmp, name("20200101-000000"));
    fs.writeFileSync(f, "PGDMP-something");
    return f;
  };

  it("restores into a scratch database (never the real one), prints counts and drops the scratch database", () => {
    const { cmd, log } = fakeCompose();
    const r = run("verify.sh", [dump()], base(cmd));
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/ok/i);
    const c = calls(log);
    const create = c.findIndex((x) => /CREATE DATABASE ezh_verify_/.test(x));
    const drop = c.findIndex((x) => /DROP DATABASE .*ezh_verify_/.test(x));
    expect(create).toBeGreaterThan(-1);
    expect(drop).toBeGreaterThan(create);
    expect(c.filter((x) => x.includes("pg_restore")).every((x) => !x.includes(`-d ${DB}`) || x.includes("ezh_verify_"))).toBe(true);
    expect(c.some((x) => x.includes("stop app"))).toBe(false);
  });

  it("drops the scratch database and fails when the restore fails", () => {
    const { cmd, log } = fakeCompose();
    const r = run("verify.sh", [dump()], base(cmd, { FAKE_FAIL: "--exit-on-error" }));
    expect(r.code).not.toBe(0);
    expect(calls(log).some((x) => /DROP DATABASE .*ezh_verify_/.test(x))).toBe(true);
  });

  it("refuses a missing file and names the path it looked for", () => {
    const { cmd, log } = fakeCompose();
    const missing = path.join(tmp, "nope.dump");
    const r = run("verify.sh", [missing], base(cmd));
    expect(r.code).not.toBe(0);
    expect(r.err).toContain(missing);
    expect(calls(log)).toEqual([]);
  });

  // 2026-11-29: the owner typed `make prod-backup-verify` and got "ERROR:  does not exist or is empty" (an empty name).
  describe("with no file: the newest backup that counts (the rule of the automatic backup)", () => {
    const dir = () => path.join(tmp, "backups");
    const BIG = "x".repeat(2048);
    const put = (f: string, body = BIG) => {
      fs.mkdirSync(dir(), { recursive: true });
      fs.writeFileSync(path.join(dir(), f), body);
    };
    const go = (cmd: string, extra: Record<string, string> = {}) => run("verify.sh", [], base(cmd, { BACKUP_DIR: dir(), ...extra }));

    it("verifies the newest real .dump of this database, says which one first, and ends with the usual OK line", () => {
      const { cmd, log } = fakeCompose();
      put(name("20260101-000000"));
      put(name("20260102-000000", "pre-update"));
      put(name("20260103-000000", "auto"));
      const r = go(cmd);
      expect(r.code, r.err).toBe(0);
      const chosen = path.join(dir(), name("20260103-000000", "auto"));
      const lines = r.out.trim().split("\n");
      expect(lines[0]).toContain(chosen);
      expect(lines[0]).toMatch(/newest backup/);
      expect(lines[0]).toMatch(/ล่าสุด/);
      expect(lines.at(-1)).toBe(`backup OK (restorable): ${chosen}`);
      expect(calls(log).some((x) => /CREATE DATABASE ezh_verify_/.test(x))).toBe(true);
    });

    it("never picks a leftover, a set-aside file, a tiny file, a file dated in the future or another database's backup", () => {
      const { cmd } = fakeCompose();
      put(name("20260101-000000"));
      put(`${name("20260105-000000", "auto")}.unverified`);
      put(`${name("20260106-000000")}.partial`);
      put(`${name("20260107-000000", "auto")}.verify-failed`);
      put(name("20260108-000000"), "tiny");
      put(name("20990101-000000"));
      put("ezh-english_zero_to_hero_stage-20260109-000000.dump");
      const r = go(cmd);
      expect(r.code, r.err).toBe(0);
      expect(r.out.trim().split("\n").at(-1)).toBe(`backup OK (restorable): ${path.join(dir(), name("20260101-000000"))}`);
    });

    it("no backup at all: says so in Thai and English, points to make prod-backup, touches nothing", () => {
      const { cmd, log } = fakeCompose();
      for (const prepare of [() => {}, () => put(`${name("20260105-000000", "auto")}.unverified`)]) {
        prepare();
        const r = go(cmd);
        expect(r.code).not.toBe(0);
        expect(r.err).toContain(dir());
        expect(r.err).toMatch(/no backup/i);
        expect(r.err).toContain("make prod-backup");
        expect(r.err).toMatch(/ยังไม่มี backup/);
        expect(r.err).not.toMatch(/ERROR:\s{2}/); // never an empty name again
      }
      expect(calls(log)).toEqual([]);
    });

    it("with a file given nothing changes: that file is verified, whatever is newest in the folder", () => {
      const { cmd } = fakeCompose();
      put(name("20260101-000000"));
      put(name("20260103-000000"));
      const given = path.join(dir(), name("20260101-000000"));
      const r = run("verify.sh", [given], base(cmd, { BACKUP_DIR: dir() }));
      expect(r.code).toBe(0);
      expect(r.out).not.toMatch(/newest backup/);
      expect(r.out.trim().split("\n").at(-1)).toBe(`backup OK (restorable): ${given}`);
    });

    it("the Makefile passes the backup folder, and restore still demands FILE and CONFIRM (a restore is never defaulted)", () => {
      const mk = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");
      expect(mk).toMatch(/prod-backup-verify:[^\n]*\n\t@\$\(PROD_SCRIPT_ENV\) sh scripts\/prod\/verify\.sh '\$\(FILE\)'/);
      expect(mk).toMatch(/PROD_SCRIPT_ENV = [^\n]*BACKUP_DIR=\$\(PROD_BACKUPS\)/);
      const { cmd, log } = fakeCompose();
      put(name("20260101-000000"));
      const env = { COMPOSE_CMD: cmd, DB_NAME: DB, DB_USER: "ezh", BACKUP_DIR: dir() };
      const none = run("restore.sh", ["", ""], env);
      expect(none.code).not.toBe(0);
      expect(none.err).toMatch(/say which file/);
      const noConfirm = run("restore.sh", [path.join(dir(), name("20260101-000000")), ""], env);
      expect(noConfirm.code).not.toBe(0);
      expect(noConfirm.err).toContain(`CONFIRM=${DB}`);
      const missing = run("restore.sh", [path.join(dir(), "nope.dump"), DB], env);
      expect(missing.code).not.toBe(0);
      expect(missing.err).toContain(path.join(dir(), "nope.dump"));
      expect(calls(log)).toEqual([]);
    });
  });
});

// The pre-update backup is the safety net of an update, and for an owner who updates often it is the newest backup there is
// (the automatic, verified one is skipped for 22 hours after it): so it is proven restorable before the update goes on.
describe("pre-update.sh verifies the backup it takes", () => {
  const dir = () => path.join(tmp, "backups");
  const env = (cmd: string, extra: Record<string, string> = {}) => ({ COMPOSE_CMD: cmd, BACKUP_DIR: dir(), DB_NAME: DB, DB_USER: "ezh", MODE: "always", ...extra });
  const files = () => (fs.existsSync(dir()) ? fs.readdirSync(dir()).sort() : []);

  it("restores it into a scratch database after the dump and says it is verified", () => {
    const { cmd, log } = fakeCompose();
    const r = run("pre-update.sh", [], env(cmd));
    expect(r.code, r.err).toBe(0);
    const c = calls(log);
    const dumpAt = c.findIndex((x) => x.includes("pg_dump"));
    const verifyAt = c.findIndex((x) => /CREATE DATABASE ezh_verify_/.test(x));
    expect(dumpAt).toBeGreaterThan(-1);
    expect(verifyAt).toBeGreaterThan(dumpAt);
    expect(c.some((x) => /DROP DATABASE .*ezh_verify_/.test(x))).toBe(true);
    expect(files()).toHaveLength(1);
    expect(files()[0]).toMatch(/-pre-update\.dump$/);
    expect(r.out).toMatch(/pre-update backup verified/);
    expect(r.out).toContain(path.join(dir(), files()[0]));
  });

  it("a backup that cannot be restored STOPS the update: non-zero exit, the file is set aside, the message says nothing was changed", () => {
    const { cmd } = fakeCompose();
    const r = run("pre-update.sh", [], env(cmd, { FAKE_FAIL: "--exit-on-error" }));
    expect(r.code).not.toBe(0);
    expect(files()).toHaveLength(1);
    expect(files()[0]).toMatch(/-pre-update\.dump\.verify-failed$/);
    expect(r.err).toMatch(/could not be restored/);
    expect(r.err).toMatch(/update (was|is) stopped/i);
    expect(r.err).toMatch(/หยุดการอัปเดต/);
  });

  it("older pre-update backups are pruned only after the new one is verified", () => {
    const { cmd } = fakeCompose();
    fs.mkdirSync(dir(), { recursive: true });
    for (let d = 1; d <= 5; d++) fs.writeFileSync(path.join(dir(), name(`2026010${d}-000000`, "pre-update")), "PGDMP-old");
    expect(run("pre-update.sh", [], env(cmd, { FAKE_FAIL: "--exit-on-error" })).code).not.toBe(0);
    expect(files().filter((f) => f.endsWith("-pre-update.dump"))).toHaveLength(5); // nothing lost when the new one is bad
    expect(run("pre-update.sh", [], env(cmd)).code).toBe(0);
    const kept = files().filter((f) => f.endsWith("-pre-update.dump"));
    expect(kept).toHaveLength(5);
    expect(kept).not.toContain(name("20260101-000000", "pre-update"));
  });

  // Review of PR #87: "the check could not run" (postgres busy, no room for the scratch database) is not "the backup is bad".
  it("when the check itself cannot run: the update stops, but the backup stays a normal .dump and the message says how to go on", () => {
    const { cmd } = fakeCompose();
    const r = run("pre-update.sh", [], env(cmd, { FAKE_FAIL: "CREATE DATABASE" }));
    expect(r.code).not.toBe(0);
    expect(files()).toHaveLength(1);
    expect(files()[0]).toMatch(/-pre-update\.dump$/); // not branded .verify-failed: nothing says it is bad
    expect(r.err).toMatch(/could not be checked/);
    expect(r.err).not.toMatch(/could not be restored/);
    expect(r.err).toMatch(/update was stopped/i);
    expect(r.err).toMatch(/Nothing was changed/);
    expect(r.err).toMatch(/try again/i);
    expect(r.err).toContain("make prod-update VERIFY_PRE_UPDATE=0");
    expect(r.err).toMatch(/ตรวจ backup ไม่ได้/);
    expect(r.err).toMatch(/หยุดการอัปเดต/);
  });

  it("a backup that cannot be restored: the message also names VERIFY_PRE_UPDATE=0, with the warning that it is at the owner's own risk", () => {
    const { cmd } = fakeCompose();
    const r = run("pre-update.sh", [], env(cmd, { FAKE_FAIL: "--exit-on-error" }));
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("make prod-update VERIFY_PRE_UPDATE=0");
    expect(r.err).toMatch(/at your own risk/);
    expect(r.err).toMatch(/ความเสี่ยงของคุณเอง/);
  });

  it("messages name the targets of the stack they run for (stage, ci), not always prod", () => {
    const { cmd } = fakeCompose();
    const stage = run("pre-update.sh", [], env(cmd, { FAKE_FAIL: "CREATE DATABASE", MAKE_PREFIX: "stage" }));
    expect(stage.err).toContain("make stage-update VERIFY_PRE_UPDATE=0");
    expect(stage.err).not.toMatch(/make prod-/);
    const none = run("verify.sh", [], { COMPOSE_CMD: cmd, DB_NAME: DB, DB_USER: "ezh", BACKUP_DIR: path.join(tmp, "empty"), MAKE_PREFIX: "ci" });
    expect(none.err).toContain("make ci-backup");
    expect(none.err).not.toMatch(/make prod-/);
    const mk = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");
    expect(mk).toMatch(/PROD_SCRIPT_ENV = [^\n]*MAKE_PREFIX='\$\(patsubst ezh_%,%,\$\(PROD_PROJECT\)\)'/);
  });

  it("verify.sh by hand shows the same distinction: exit 3 and 'could not be checked' when it cannot run, exit 1 when the restore fails", () => {
    const { cmd } = fakeCompose();
    fs.mkdirSync(dir(), { recursive: true });
    const f = path.join(dir(), name("20260101-000000"));
    fs.writeFileSync(f, "PGDMP-something");
    const base = { COMPOSE_CMD: cmd, DB_NAME: DB, DB_USER: "ezh", BACKUP_DIR: dir() };
    const cannot = run("verify.sh", [f], { ...base, FAKE_FAIL: "CREATE DATABASE" });
    expect(cannot.code).toBe(3);
    expect(cannot.err).toMatch(/could not be checked/);
    expect(cannot.err).toMatch(/says nothing about the backup/);
    expect(cannot.err).toMatch(/ตรวจ backup ไม่ได้/);
    expect(cannot.err).not.toMatch(/could NOT be restored/);
    const bad = run("verify.sh", [f], { ...base, FAKE_FAIL: "--exit-on-error" });
    expect(bad.code).toBe(1);
    expect(bad.err).toMatch(/could NOT be restored/);
  });

  it("VERIFY_PRE_UPDATE=0 turns the verification off (the way out if the scratch restore itself is the problem)", () => {
    const { cmd, log } = fakeCompose();
    const r = run("pre-update.sh", [], env(cmd, { VERIFY_PRE_UPDATE: "0" }));
    expect(r.code).toBe(0);
    expect(calls(log).some((x) => /ezh_verify_/.test(x))).toBe(false);
    expect(r.out).not.toMatch(/verified/);
    expect(files()[0]).toMatch(/-pre-update\.dump$/);
  });

  it("no backup, so no verification, when there is nothing to back up or no migration is pending", () => {
    const { cmd, log } = fakeCompose();
    expect(run("pre-update.sh", [], env(cmd, { FAKE_HAS_TABLE: "" })).code).toBe(0);
    expect(run("pre-update.sh", [], env(cmd, { MODE: "if-pending", FAKE_JOURNAL_MAX: "2000", FAKE_DB_MAX: "2000" })).code).toBe(0);
    expect(calls(log).some((x) => /ezh_verify_/.test(x))).toBe(false);
  });
});

describe("Makefile guards", () => {
  const makefile = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");

  it("C6: no target passes -v / --volumes (or removes a volume) for the production project", () => {
    const bad = makefile.split("\n").filter((l) => {
      const touchesVolumes = /(\s-v\b|--volumes|volume\s+(rm|prune)|system\s+prune)/.test(l) && !/^\s*#/.test(l);
      return touchesVolumes && !l.includes("-p ezh_stage") && !l.includes("-p ezh_ci") && !l.includes("-p ezh_e2e") && !l.includes("-v /app/.next");
    });
    expect(bad).toEqual([]);
  });

  it("A3: the dev app lookup is limited to the dev compose project, so a running prod/stage app is never picked", () => {
    const appUp = makefile.slice(makefile.indexOf("APP_UP ="), makefile.indexOf("RUN ="));
    expect(appUp).toContain("com.docker.compose.project=");
  });

  it("C4: prod-status does not hard-code 127.0.0.1", () => {
    const status = makefile.slice(makefile.indexOf("prod-status:"), makefile.indexOf("prod-migrate:"));
    expect(status).not.toContain("127.0.0.1");
  });

  it("every prod-* env value comes from the one parser", () => {
    expect(makefile).toContain("scripts/prod/env-get.sh");
    expect(makefile).not.toMatch(/sed -n 's\/\^\$\(1\)=/);
  });

  it("S5: the 'is up' message says stage for the stage stack", () => {
    expect(makefile).toMatch(/is up: http/);
    expect(makefile).toContain("stage");
    const up = makefile.slice(makefile.indexOf("prod-up:"), makefile.indexOf("prod-update:"));
    expect(up).not.toMatch(/echo "production is up/);
    expect(up).toMatch(/stage/);
  });

  const hasMake = spawnSync("make", ["--version"]).status === 0;
  const dry = (target: string) =>
    spawnSync("make", ["-n", "-C", repoRoot, target, "FILE=x", "CONFIRM=y"], { encoding: "utf8", env: { PATH: process.env.PATH ?? "" } as unknown as NodeJS.ProcessEnv }).stdout;

  it.skipIf(!hasMake)("M2: stage and prod resolve to different images", () => {
    const prod = dry("prod-build").match(/PROD_IMAGE=(\S+)/)?.[1];
    const stage = dry("stage-build").match(/PROD_IMAGE=(\S+)/)?.[1];
    expect(prod).toBeTruthy();
    expect(stage).toBeTruthy();
    expect(stage).not.toBe(prod);
    expect(prod).toBe("ezh-prod-app:latest");
  });

  it.skipIf(!hasMake)("M2: stage uses its own backup folder, prod keeps backups/", () => {
    expect(dry("prod-backup")).toMatch(/BACKUP_DIR=backups(\s|$)/);
    expect(dry("stage-backup")).toMatch(/BACKUP_DIR=backups-stage(\s|$)/);
  });

  it("M2 (text check, runs without make): the image tag and the backup folder are derived from the project name", () => {
    expect(makefile).toMatch(/^PROD_IMAGE\s*[:?]?=.*PROD_PROJECT.*-app:latest/m);
    expect(makefile).toMatch(/^PROD\s*:?=.*PROD_IMAGE=\$\(PROD_IMAGE\)/m);
    expect(makefile).toMatch(/BACKUP_DIR=\$\(PROD_BACKUPS\)/);
    expect(makefile).toMatch(/^PROD_BACKUPS\s*[:?]?=.*PROD_PROJECT/m);
  });

  it("M2: backups-stage/ is git-ignored", () => {
    expect(fs.readFileSync(path.join(repoRoot, ".gitignore"), "utf8")).toMatch(/^backups-stage\/$/m);
  });
});

describe("roundtrip.sh (only ever for stage or ci, never the real app)", () => {
  /** a fake `docker compose` that logs and answers the few queries the script makes, and a fake `make` */
  function setup(opts: { failBackup?: number } = {}) {
    const log = path.join(tmp, "rt.log");
    const bin = path.join(tmp, "fakebin");
    fs.mkdirSync(bin);
    fs.writeFileSync(
      path.join(bin, "compose"),
      `#!/bin/sh
echo "COMPOSE $*" >> "${log}"
case "$*" in
  *"select current"*) if grep -q "set current = 7" "${log}"; then echo 7; else echo 42; fi ;;
  *"count(*)"*) echo 5 ;;
esac
exit 0
`,
      { mode: 0o755 },
    );
    fs.writeFileSync(
      path.join(bin, "make"),
      `#!/bin/sh
echo "MAKE $*" >> "${log}"
n=$(grep -c '^MAKE -s [a-z]*-backup$' "${log}" || true)
case "$*" in
  *-backup) [ "$n" = "${opts.failBackup ?? 0}" ] && { echo "backup failed" >&2; exit 1; }
            f="${tmp}/dump-$n.dump"; echo x > "$f"; echo "$f"; exit 0 ;;
  *-restore*) echo "ERROR: this backup was made by a NEWER version of the app" >&2; exit 1 ;;
esac
exit 0
`,
      { mode: 0o755 },
    );
    return { log, bin, cmd: path.join(bin, "compose") };
  }
  const env = (s: ReturnType<typeof setup>, extra: Record<string, string> = {}) => ({
    PATH: `${s.bin}:${process.env.PATH ?? ""}`,
    COMPOSE_CMD: `${s.cmd} -p ezh_stage -f docker-compose.prod.yml`,
    DB_NAME: "english_zero_to_hero_stage",
    DB_USER: "ezh",
    APP_PORT: "3190",
    ...extra,
  });
  const logged = (log: string) => (fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "");

  it.each([
    ["prod", {}],
    ["ezh_prod", {}],
    ["PROD", {}],
    ["", {}],
    ["stage ", {}],
    ["stage;prod", {}],
    ["../prod", {}],
    ["stage", { COMPOSE_CMD: "docker compose -p ezh_prod -f docker-compose.prod.yml --env-file .env.prod" }],
    ["stage", { DB_NAME: "english_zero_to_hero" }],
    ["ci", { DB_NAME: "english_zero_to_hero_stage" }],
    ["stage", { COMPOSE_CMD: "docker compose -p ezh_stage_x -f docker-compose.prod.yml" }],
    ["stage", { I_AM_THROWAWAY: "1", DB_NAME: "english_zero_to_hero" }],
  ])("refuses target %j with %j and touches nothing", (target, extra) => {
    const s = setup();
    const r = run("roundtrip.sh", [target], env(s, extra));
    expect(r.code).not.toBe(0);
    expect(logged(s.log)).toBe("");
    expect(r.err).not.toContain("I_AM_THROWAWAY");
  });

  it("the script has no override variable and no hint to set one", () => {
    expect(fs.readFileSync(script("roundtrip.sh"), "utf8")).not.toContain("I_AM_THROWAWAY");
  });

  it("happy path (stage): marker written, refusal must say NEWER, marker deleted at the end", () => {
    const s = setup();
    // the fake make's restore always refuses with NEWER, so only the refusal part can pass here
    const r = run("roundtrip.sh", ["stage"], env(s, { FAKE_MARKER: "7" }));
    expect(r.out + r.err).toMatch(/refused|NEWER/);
    expect(logged(s.log)).toMatch(/delete from "user" where id = 'roundtrip-marker'/);
  });

  it("when backup #2 fails the future migration row and the marker user are still deleted", () => {
    const s = setup({ failBackup: 2 });
    const r = run("roundtrip.sh", ["stage"], env(s));
    expect(r.code).not.toBe(0);
    const l = logged(s.log);
    expect(l).toMatch(/insert into drizzle\.__drizzle_migrations/);
    const futureDel = l.lastIndexOf("delete from drizzle.__drizzle_migrations where hash = 'future'");
    expect(futureDel).toBeGreaterThan(l.indexOf("insert into drizzle.__drizzle_migrations"));
    expect(l).toMatch(/delete from "user" where id = 'roundtrip-marker'/);
  });

  it("when backup #1 fails the script stops (the failure is not swallowed by a pipe)", () => {
    const s = setup({ failBackup: 1 });
    const r = run("roundtrip.sh", ["stage"], env(s));
    expect(r.code).not.toBe(0);
    expect(logged(s.log)).not.toMatch(/insert into drizzle\.__drizzle_migrations/);
  });

  it("a restore that fails WITHOUT the word NEWER is not accepted as the refusal", () => {
    const s = setup();
    fs.appendFileSync(path.join(s.bin, "make"), "");
    const mk = fs.readFileSync(path.join(s.bin, "make"), "utf8").replace("NEWER version", "something else");
    fs.writeFileSync(path.join(s.bin, "make"), mk);
    const r = run("roundtrip.sh", ["stage"], env(s, { FAKE_MARKER: "7" }));
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/NEWER/);
  });
});

describe("Makefile: ci stack and stage cleanup", () => {
  const makefile = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");
  it("has ci-* targets on their own project, and roundtrip is only reachable with a stage/ci project", () => {
    expect(makefile).toMatch(/^ci-init:/m);
    expect(makefile).toMatch(/^ci-down:/m);
    expect(makefile).toMatch(/PROD_ENV=\.env\.ci PROD_PROJECT=ezh_ci/);
    expect(makefile).toMatch(/scripts\/prod\/roundtrip\.sh '\$\(patsubst ezh_%,%,\$\(PROD_PROJECT\)\)'/);
  });
  it("stage-down also removes backups-stage/", () => {
    const down = makefile.slice(makefile.indexOf("stage-down:"), makefile.indexOf("stage-%:"));
    expect(down).toContain("backups-stage");
  });
  it("ci.yml uses the ci project, never ezh_prod, and no longer sets I_AM_THROWAWAY", () => {
    const ci = fs.readFileSync(path.join(repoRoot, ".github/workflows/ci.yml"), "utf8");
    const job = ci.slice(ci.indexOf("prod-image:"));
    expect(job).toContain("ezh-ci-app:latest");
    expect(job).toContain("make ci-roundtrip");
    expect(job).not.toContain("ezh_prod");
    expect(job).not.toContain("I_AM_THROWAWAY");
  });
});

// ---- ALLOWED_IPS (device allow-list), docs/DEPLOYMENT.md -------------------------------------------------------------
const cases = JSON.parse(fs.readFileSync(path.join(repoRoot, "src/lib/access/allowlist-cases.json"), "utf8")) as { valid: string[]; invalid: string[]; valid_with_warning: string[] };

describe("allowed-ips.sh and check-env.sh: ALLOWED_IPS is validated before anything starts", () => {
  // the SAME table as src/lib/access/allowlist.test.ts, so the shell validator and the app parser cannot drift apart
  it.each(cases.valid)("allowed-ips.sh accepts %j", (v) => {
    const r = run("allowed-ips.sh", [v]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
  });
  it.each(cases.invalid)("allowed-ips.sh rejects %j and names the entry", (v) => {
    const r = run("allowed-ips.sh", [v]);
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/ALLOWED_IPS/);
  });
  it.each(cases.valid_with_warning)("S4: allowed-ips.sh accepts %j but warns that it is very broad (exit 0)", (v) => {
    const r = run("allowed-ips.sh", [v]);
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/WARNING.*broad/);
  });
  it("S4: no warning for a normal list", () => {
    expect(run("allowed-ips.sh", ["100.101.102.103, 100.64.0.0/10, fd7a:115c:a1e0::/48"]).err).toBe("");
  });
  it("M1: ALLOWED_IPS works only with APP_BIND=127.0.0.1 (otherwise docker's proxy hides the real client address)", () => {
    for (const bind of ["172.17.0.1", "100.101.102.103", "192.168.1.5"]) {
      const r = run("check-env.sh", [envFile(`${GOOD}ALLOWED_IPS=100.101.102.103\nAPP_BIND=${bind}\n`)]);
      expect(r.code).not.toBe(0);
      expect(r.err).toMatch(/ALLOWED_IPS works only with APP_BIND=127\.0\.0\.1/);
      expect(r.err).toContain("tailscale serve");
    }
    expect(run("check-env.sh", [envFile(`${GOOD}ALLOWED_IPS=100.101.102.103\nAPP_BIND=127.0.0.1\n`)]).code).toBe(0);
    expect(run("check-env.sh", [envFile(`${GOOD}ALLOWED_IPS=100.101.102.103\n`)]).code).toBe(0); // default bind is 127.0.0.1
  });
  it("M1: an empty ALLOWED_IPS is still fine with another APP_BIND (feature off, as before)", () => {
    expect(run("check-env.sh", [envFile(`${GOOD}ALLOWED_IPS=\nAPP_BIND=100.101.102.103\n`)]).code).toBe(0);
    expect(run("check-env.sh", [envFile(`${GOOD}APP_BIND=100.101.102.103\n`)]).code).toBe(0);
  });
  it("names the offending entry", () => {
    expect(run("allowed-ips.sh", ["100.101.102.103, oops"]).err).toContain('"oops"');
  });
  it.each(cases.valid)("check-env.sh accepts ALLOWED_IPS=%j", (v) => {
    expect(run("check-env.sh", [envFile(`${GOOD}ALLOWED_IPS=${v}\n`)]).code).toBe(0);
  });
  it.each(cases.invalid.filter((v) => !v.includes("#") && !v.includes("'")))("check-env.sh refuses ALLOWED_IPS=%j", (v) => {
    const r = run("check-env.sh", [envFile(`${GOOD}ALLOWED_IPS=${v}\n`)]);
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/ALLOWED_IPS/);
  });
  it("check-env.sh also refuses a quoted bad value and a malformed TRUSTED_PROXIES", () => {
    expect(run("check-env.sh", [envFile(`${GOOD}ALLOWED_IPS="100.101.102.103, oops"\n`)]).code).not.toBe(0);
    expect(run("check-env.sh", [envFile(`${GOOD}ALLOWED_IPS=100.101.102.103\nTRUSTED_PROXIES=nope\n`)]).code).not.toBe(0);
  });
  it("check-env.sh accepts a list unset in the file (feature off)", () => {
    expect(run("check-env.sh", [envFile(GOOD)]).code).toBe(0);
  });
  it(".env.prod.example documents ALLOWED_IPS (empty by default) and is still refused only for its password", () => {
    const ex = fs.readFileSync(path.join(repoRoot, ".env.prod.example"), "utf8");
    expect(ex).toMatch(/^ALLOWED_IPS=$/m);
    expect(ex).toContain("tailscale status");
    expect(run("check-env.sh", [path.join(repoRoot, ".env.prod.example")]).err).toMatch(/POSTGRES_PASSWORD/);
  });
});

describe("access-check.sh (prod-status / stage-status / CI self-check)", () => {
  type Mode = "ok" | "open" | "closed" | "believe-ezh-xff" | "believe-empty-ezh-xff" | "empty-xff-is-local" | "fwd-host-is-local";
  /** a fake curl that models the app with ALLOWED_IPS=100.101.102.103; each non-"ok" mode simulates one protection being broken */
  function fakeBin(mode: Mode) {
    const bin = path.join(tmp, "bin");
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(
      path.join(bin, "curl"),
      `#!/bin/sh
xffp=0; xff=""; fwdhost=0; ezhp=0; ezh=""; ezhxp=0; ezhx=""; url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -H) h="$2"; n="\${h%%[:;]*}"; v="\${h#*[:;]}"; v="\${v# }"
        case "$n" in
          X-Forwarded-For) xffp=1; xff="$v" ;;
          X-Forwarded-Host) fwdhost=1 ;;
          X-Ezh-Peer) ezhp=1; ezh="$v" ;;
          X-Ezh-Xff) ezhxp=1; ezhx="$v" ;;
        esac; shift ;;
    http*) url="$1" ;;
  esac
  shift
done
echo "$url xff=[$xff] xffp=$xffp fwdhost=$fwdhost ezhxff=[$ezhx]/$ezhxp ezhpeer=[$ezh]" >> "${tmp}/curl.log"
listed="\${FAKE_LISTED:-100.101.102.103}"
case "${mode}" in
  open) printf 200; exit 0 ;;
  closed) printf 403; exit 0 ;;
  believe-ezh-xff) [ -n "$ezhx" ] && xff="$ezhx" && xffp=1 ;;
  believe-empty-ezh-xff) [ "$ezhxp" = 1 ] && [ -z "$ezhx" ] && { printf 200; exit 0; } ;;
esac
if [ -n "$xff" ]; then [ "$xff" = "$listed" ] && printf 200 || printf 403; exit 0; fi
if [ "$xffp" = 1 ]; then [ "${mode}" = empty-xff-is-local ] && printf 200 || printf 403; exit 0; fi
if [ "$fwdhost" = 1 ]; then [ "${mode}" = fwd-host-is-local ] && printf 200 || printf 403; exit 0; fi
printf 200
`,
      { mode: 0o755 },
    );
    return { PATH: `${bin}:${process.env.PATH ?? ""}`, TMPDIR: tmp };
  }
  const check = (mode: Mode, allowed = "100.101.102.103, 100.64.0.0/10", extra: Record<string, string> = {}) =>
    run("access-check.sh", ["http://127.0.0.1:3100", allowed], { ...fakeBin(mode), ...extra });

  it("passes and says ok when the app enforces the list on / , /api/health and a _next/static path", () => {
    const r = check("ok");
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/access ok/);
    const log = fs.readFileSync(path.join(tmp, "curl.log"), "utf8");
    for (const p of ["/api/health", "/_next/static/", "xff=[192.0.2.1]", "xff=[100.101.102.103]"]) expect(log).toContain(p);
    expect(log).toMatch(/127\.0\.0\.1:3100\/ xff=\[192\.0\.2\.1\]/);
  });
  it("prints the list it enforces", () => {
    expect(check("ok").out).toContain("100.101.102.103, 100.64.0.0/10");
  });
  it("FAILS (exit 1) when an unlisted address is let in (feature not enforced)", () => {
    const r = check("open");
    expect(r.code).toBe(1);
    expect(r.out + r.err).toMatch(/access FAIL/);
  });
  it("FAILS when the host itself is locked out (peer stamp broken: everything 403)", () => {
    const r = check("closed");
    expect(r.code).toBe(1);
    expect(r.out + r.err).toMatch(/access FAIL/);
  });
  it("an unreachable app prints 000 once, not twice", () => {
    const bin = path.join(tmp, "bin");
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, "curl"), "#!/bin/sh\nprintf 000\nexit 7\n", { mode: 0o755 });
    const r = run("access-check.sh", ["http://127.0.0.1:1", "100.101.102.103"], { PATH: `${bin}:${process.env.PATH ?? ""}` });
    expect(r.code).toBe(1);
    expect(r.err).toContain("got 000");
    expect(r.err).not.toContain("000000");
  });
  it.each([
    ["S1: a forged X-Ezh-Xff with an unlisted X-Forwarded-For is believed", "believe-ezh-xff"],
    ["S1: an empty forged X-Ezh-Xff turns an unlisted address into 'this machine'", "believe-empty-ezh-xff"],
    ["S2: an empty X-Forwarded-For counts as the host", "empty-xff-is-local"],
    ["S2: X-Forwarded-Host alone counts as the host", "fwd-host-is-local"],
  ] as const)("FAILS when protection is broken: %s", (_name, mode) => {
    const r = check(mode);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/access FAIL/);
  });
  it("sends every probe (so none of them can silently go missing)", () => {
    check("ok");
    const log = fs.readFileSync(path.join(tmp, "curl.log"), "utf8");
    expect(log).toMatch(/xff=\[192\.0\.2\.1\] xffp=1 fwdhost=0 ezhxff=\[\]\/1/); // forged empty X-Ezh-Xff
    expect(log).toMatch(/xff=\[192\.0\.2\.1\] xffp=1 fwdhost=0 ezhxff=\[100\.101\.102\.103\]\/1/); // forged listed X-Ezh-Xff
    expect(log).toMatch(/xff=\[\] xffp=1 /); // empty X-Forwarded-For
    expect(log).toMatch(/xff=\[\] xffp=0 fwdhost=1 /); // X-Forwarded-Host alone
  });
  it("with an empty list: no requests, one Thai+English reminder, exit 0", () => {
    const r = check("ok", "");
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/ALLOWED_IPS/);
    expect(r.out).toMatch(/[ก-๙]/);
    expect(r.out).toMatch(/every device/i);
    expect(fs.existsSync(path.join(tmp, "curl.log"))).toBe(false);
  });
  it("--note prints the list or the reminder without touching the network", () => {
    expect(run("access-check.sh", ["--note", ""]).out).toMatch(/every device/i);
    expect(run("access-check.sh", ["--note", "100.101.102.103"]).out).toContain("100.101.102.103");
  });
  it("a listed range that contains the test address is reported, not mistaken for a broken app", () => {
    const r = check("ok", "192.0.2.0/24", { FAKE_LISTED: "192.0.2.0" });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/192\.0\.2\.1/);
    expect(r.out).toMatch(/skipp/i);
  });
  describe("PROBE_EXEC (requests made from another container on the project network)", () => {
    const probe = (body: string) => {
      const f = path.join(tmp, "probe.sh");
      fs.writeFileSync(f, `#!/bin/sh\necho "$*" >> "${tmp}/probe.log"\n${body}\n`, { mode: 0o755 });
      return f;
    };
    const refuse = 'echo "wget: server returned error: HTTP/1.1 403 Forbidden" >&2; exit 1';
    const run2 = (body: string, extra: Record<string, string> = {}) => check("ok", undefined, { PROBE_EXEC: probe(body), PROBE_GATEWAY: "172.30.10.1", ...extra });
    it("passes when both forged requests are refused, and sends the forged peer + empty x-ezh-xff one", () => {
      const r = run2(refuse);
      expect(r.code).toBe(0);
      expect(r.out).toMatch(/other container/i);
      const log = fs.readFileSync(path.join(tmp, "probe.log"), "utf8");
      expect(log).toMatch(/X-Forwarded-For: 100\.101\.102\.103/);
      expect(log).toMatch(/X-Ezh-Peer: 172\.30\.10\.1/);
      expect(log).toMatch(/X-Ezh-Xff:/);
    });
    it("FAILS when a forged X-Forwarded-For from another container is not refused", () => {
      const r = run2('case "$*" in *X-Ezh-Peer*) echo "wget: HTTP/1.1 403" >&2; exit 1;; *) echo "{\\"ok\\":true}";; esac');
      expect(r.code).toBe(1);
      expect(r.err).toMatch(/access FAIL/);
    });
    it("FAILS when a forged X-Ezh-Peer (the gateway) is believed", () => {
      const r = run2('case "$*" in *X-Ezh-Peer*) echo "HTTP/1.1 200 OK" >&2;; *) echo "wget: HTTP/1.1 403 Forbidden" >&2; exit 1;; esac');
      expect(r.code).toBe(1);
      expect(r.err).toMatch(/access FAIL/);
    });
    it("FAILS when PROBE_GATEWAY is missing (the probe cannot be built)", () => {
      expect(check("ok", undefined, { PROBE_EXEC: probe(refuse) }).code).toBe(1);
    });
  });
});

describe("production network: dedicated subnet, narrow trusted proxies, allow-list wiring", () => {
  const compose = fs.readFileSync(path.join(repoRoot, "docker-compose.prod.yml"), "utf8");
  const makefile = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");
  const ci = fs.readFileSync(path.join(repoRoot, ".github/workflows/ci.yml"), "utf8");

  it("compose gives the project its own subnet from PROD_NET_PREFIX", () => {
    expect(compose).toMatch(/ipam:/);
    expect(compose).toMatch(/subnet:\s*"?\$\{PROD_NET_PREFIX[^}]*\}\.0\/24/);
  });
  it("the app gets ALLOWED_IPS and TRUSTED_PROXIES; the default trusts loopback and the network gateway ONLY", () => {
    expect(compose).toMatch(/ALLOWED_IPS:\s*\$\{ALLOWED_IPS:-\}/);
    const line = compose.split("\n").find((l) => /TRUSTED_PROXIES:/.test(l)) ?? "";
    expect(line).toMatch(/127\.0\.0\.0\/8/);
    expect(line).toMatch(/::1/);
    expect(line).toMatch(/\$\{PROD_NET_PREFIX[^}]*\}\.1/);
    expect(line).not.toContain("172.16.0.0/12");
  });
  const hasMake = spawnSync("make", ["--version"]).status === 0;
  const dry = (target: string) =>
    spawnSync("make", ["-n", "-C", repoRoot, target], { encoding: "utf8", env: { PATH: process.env.PATH ?? "" } as unknown as NodeJS.ProcessEnv }).stdout;
  it.skipIf(!hasMake)("prod, stage and ci get different /24 networks", () => {
    const prefix = (t: string) => dry(t).match(/PROD_NET_PREFIX=(\d+\.\d+\.\d+)/)?.[1];
    const [p, s, c] = [prefix("prod-up"), prefix("stage-up"), prefix("ci-up")];
    expect(p).toBe("172.30.10");
    expect(s).toBe("172.30.20");
    expect(c).toBe("172.30.30");
  });
  it("a project with another name still gets its own subnet (derived from the name), never the prod one", () => {
    expect(makefile).toMatch(/PROD_NET_PREFIX\s*=/);
    expect(makefile).toContain("cksum");
  });
  it.skipIf(!hasMake)("prod-status runs the self-check, prod-up prints the note", () => {
    expect(dry("prod-status")).toContain("scripts/prod/access-check.sh");
    expect(dry("prod-up")).toMatch(/access-check\.sh --note/);
    expect(dry("stage-status")).toContain("scripts/prod/access-check.sh");
  });
  it("S5: postgres drops NET_RAW (a container on the project network could otherwise ARP-spoof the gateway)", () => {
    const pg = compose.slice(compose.indexOf("  postgres:"), compose.indexOf("  # one-shot"));
    expect(pg).toMatch(/cap_drop:\s*\n\s*- NET_RAW/);
  });
  it("S1: the in-network probe knows the gateway (Makefile and CI pass PROBE_GATEWAY)", () => {
    expect(makefile).toMatch(/PROBE_GATEWAY='?\$\(PROD_NET_PREFIX\)\.1/);
    expect(ci).toMatch(/PROBE_GATEWAY=172\.30\.30\.1/);
  });
  it("CI sets ALLOWED_IPS in .env.ci and runs the access self-check (peer stamp must fail closed AND be noticed)", () => {
    const job = ci.slice(ci.indexOf("prod-image:"));
    expect(job).toMatch(/ALLOWED_IPS=/);
    expect(job).toContain("scripts/prod/access-check.sh");
    expect(job.indexOf("ALLOWED_IPS=")).toBeLessThan(job.indexOf("make ci-up\n"));
  });
});

describe("net-fix.sh (the project network moves to its dedicated subnet once, without losing data)", () => {
  // Found on stage: when compose recreates a network with another subnet it restarts postgres WITHOUT its DNS alias, so the
  // migration fails with "getaddrinfo ENOTFOUND postgres". Stopping the containers first (never the volume) avoids it.
  // S3: it must also know the new subnet is free BEFORE it stops anything.
  /** `networks` = lines "name subnet" returned for `docker network ls/inspect` */
  function setup(networks: string[]) {
    const bin = path.join(tmp, "bin");
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(tmp, "networks.txt"), networks.join("\n") + "\n");
    fs.writeFileSync(
      path.join(bin, "docker"),
      `#!/bin/sh
echo "docker $*" >> "${tmp}/calls.log"
# docker network ls --format '{{.Name}}'  -> names ; docker network inspect <name> -f ... -> that network's subnets
case "$*" in
  "network ls"*) cut -d' ' -f1 "${tmp}/networks.txt" ;;
  "network inspect"*) n=$3; l=$(grep "^$n " "${tmp}/networks.txt") || exit 1; echo "\${l#* }" ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o755 },
    );
    fs.writeFileSync(path.join(bin, "fakecompose"), `#!/bin/sh\necho "compose $*" >> "${tmp}/calls.log"\n`, { mode: 0o755 });
    return { PATH: `${bin}:${process.env.PATH ?? ""}`, COMPOSE_CMD: path.join(bin, "fakecompose") };
  }
  const calls = () => (fs.existsSync(path.join(tmp, "calls.log")) ? fs.readFileSync(path.join(tmp, "calls.log"), "utf8") : "");

  it("does nothing when the network does not exist yet", () => {
    const r = run("net-fix.sh", ["ezh_prod_default", "172.30.10"], setup(["bridge 172.17.0.0/16"]));
    expect(r.code).toBe(0);
    expect(calls()).not.toContain("compose");
  });
  it("does nothing when the subnet is already the dedicated one", () => {
    expect(run("net-fix.sh", ["ezh_prod_default", "172.30.10"], setup(["ezh_prod_default 172.30.10.0/24"])).code).toBe(0);
    expect(calls()).not.toContain("compose");
  });
  it("stops the containers (compose down, never with volumes) when the subnet differs and is free, and says why", () => {
    const r = run("net-fix.sh", ["ezh_prod_default", "172.30.10"], setup(["ezh_prod_default 172.19.0.0/16", "bridge 172.17.0.0/16", "other 172.20.0.0/16"]));
    expect(r.code).toBe(0);
    expect(calls()).toMatch(/compose down\s*$/m);
    expect(calls()).not.toMatch(/-v\b|--volumes/);
    expect(r.out).toContain("network ezh_prod_default uses 172.19.0.0/16; moving it to 172.30.10.0/24");
  });
  it.each([
    ["the same /24", "172.30.10.0/24"],
    ["a bigger network that contains it", "172.30.0.0/16"],
    ["a smaller network inside it", "172.30.10.128/25"],
  ])("S3: overlap with %s -> refuses with a Thai+English message naming the network and stops NOTHING", (_n, subnet) => {
    const r = run("net-fix.sh", ["ezh_prod_default", "172.30.10"], setup(["ezh_prod_default 172.19.0.0/16", `customnet ${subnet}`]));
    expect(r.code).toBe(1);
    expect(r.err).toContain("customnet");
    expect(r.err).toContain(subnet);
    expect(r.err).toMatch(/[ก-๙]/);
    expect(r.err).toMatch(/still running|ยังทำงาน/i);
    expect(calls()).not.toContain("compose");
  });
  it("S3: a network with no subnet info or an IPv6-only one does not count as a conflict", () => {
    const r = run("net-fix.sh", ["ezh_prod_default", "172.30.10"], setup(["ezh_prod_default 172.19.0.0/16", "v6only fd00::/64", "none "]));
    expect(r.code).toBe(0);
    expect(calls()).toMatch(/compose down/);
  });
  it("S3: `check` mode only looks: it reports a conflict (exit 1) but never runs compose, even when a move is needed", () => {
    const need = run("net-fix.sh", ["ezh_prod_default", "172.30.10", "check"], setup(["ezh_prod_default 172.19.0.0/16"]));
    expect(need.code).toBe(0);
    expect(calls()).not.toContain("compose");
    const clash = run("net-fix.sh", ["ezh_prod_default", "172.30.10", "check"], setup(["ezh_prod_default 172.19.0.0/16", "customnet 172.30.10.0/24"]));
    expect(clash.code).toBe(1);
    expect(calls()).not.toContain("compose");
  });
  it("S3: prod-update checks for a conflict first, then backup -> build -> (move only if needed, inside prod-up) -> up", () => {
    const mk = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");
    const upd = mk.slice(mk.indexOf("prod-update:"), mk.indexOf("prod-down:"));
    const check = upd.indexOf("net-fix.sh");
    expect(check).toBeGreaterThan(-1);
    expect(upd.slice(check, check + 200)).toMatch(/\bcheck\b/);
    expect(upd.indexOf("pre-update.sh")).toBeGreaterThan(check);
    expect(upd.indexOf("--no-print-directory prod-build")).toBeGreaterThan(upd.indexOf("pre-update.sh"));
    expect(upd.indexOf("--no-print-directory prod-up")).toBeGreaterThan(upd.indexOf("--no-print-directory prod-build"));
    expect(upd.match(/net-fix\.sh/g)).toHaveLength(1); // the real move is the one inside prod-up, after the build
    const up = mk.slice(mk.indexOf("prod-up:"), mk.indexOf("prod-update:"));
    expect(up).toContain("net-fix.sh");
    expect(up.indexOf("net-fix.sh")).toBeLessThan(up.indexOf("pre-update.sh"));
    expect(up.indexOf("pre-update.sh")).toBeLessThan(up.indexOf("up -d"));
  });
});

// ---- the owner's account commands (docs/plans/login-plan.md C, PR 2) ---------------------------------------------------
describe("Makefile, Dockerfile, compose: the account commands user-owner / user-password / user-list / user-add / user-remove", () => {
  const makefile = fs.readFileSync(path.join(repoRoot, "Makefile"), "utf8");
  const dockerfile = fs.readFileSync(path.join(repoRoot, "Dockerfile"), "utf8");
  const recipe = (target: string) => {
    const m = makefile.match(new RegExp(`^${target}:([^\\n]*)\\n((?:\\t[^\\n]*\\n)+)`, "m"));
    expect(m, target).not.toBeNull();
    return { deps: m![1], body: m![2] };
  };
  const CMDS = ["owner", "password", "list", "add", "remove"];

  it.each(CMDS)("dev user-%s: a throwaway app container with the terminal (no -T, not $(RUN), which is exec -T when the app is up)", (cmd) => {
    const { deps, body } = recipe(`user-${cmd}`);
    expect(deps).toContain("postgres-up");
    expect(body).toContain(`$(COMPOSE) run --rm --no-deps app pnpm tsx scripts/users.ts ${cmd}`);
    expect(body).not.toMatch(/-T\b|\$\(RUN\)/);
  });

  it.each(CMDS)("prod-user-%s: checks the env file, then scripts/prod/users.sh with the prod script env (works while the app runs)", (cmd) => {
    const { deps, body } = recipe(`prod-user-${cmd}`);
    expect(deps).toContain("prod-check");
    expect(body).toMatch(new RegExp(`^\\t@\\$\\(PROD_SCRIPT_ENV\\) sh scripts/prod/users\\.sh ${cmd}$`, "m"));
    expect(body).not.toMatch(/CI=|-T\b/);
  });

  it("the prod script env carries no secret value and names the project (users.sh lets only ci use a pipe)", () => {
    const env = makefile.match(/^PROD_SCRIPT_ENV = (.*)$/m)![1];
    expect(env).not.toMatch(/PASSWORD/);
    expect(env).toContain("MAKE_PREFIX='$(patsubst ezh_%,%,$(PROD_PROJECT))'");
  });

  it("prod-user-remove has no backup step of its own: users.sh takes it after checking the database runs (tty.test.ts)", () => {
    expect(recipe("prod-user-remove").body).not.toMatch(/backup/);
    // pruned in its own window of 5 (prune-backups.sh), not kept forever: one file per run used to pile up
    const users = fs.readFileSync(path.join(repoRoot, "scripts/prod/users.sh"), "utf8");
    expect(users).toMatch(/LABEL=pre-remove sh "\$here\/backup\.sh"/);
    expect(users).not.toMatch(/PRUNE=0/);
    expect(fs.readFileSync(path.join(repoRoot, "scripts/prod/prune-backups.sh"), "utf8")).toMatch(/-pre-remove\\\.dump\\\$" 5$/m);
  });

  it("make e2e adds its three throwaway learners with a pipe through prod-user-add, after the owner (e2e/helpers/auth.ts)", () => {
    const e2e = makefile.slice(makefile.indexOf("\ne2e: "), makefile.indexOf("\nlint:"));
    const ownerAt = e2e.indexOf("prod-user-owner");
    const adds = [...e2e.matchAll(/\| \$\(E2E_PROD\) prod-user-add/g)];
    expect(adds).toHaveLength(3);
    for (const a of adds) expect(a.index).toBeGreaterThan(ownerAt);
  });

  it("all ten targets are .PHONY and listed by make help", () => {
    const phony = makefile.match(/^\.PHONY:(.*)$/m)![1].split(/\s+/);
    for (const c of CMDS) {
      expect(phony).toContain(`user-${c}`);
      expect(phony).toContain(`prod-user-${c}`);
      expect(makefile).toMatch(new RegExp(`^(prod-)?user-${c}:.*## `, "m"));
    }
  });

  it("the production image bundles scripts/users.ts as users.mjs next to migrate.mjs (no tsx, no pnpm there)", () => {
    expect(dockerfile).toMatch(/esbuild scripts\/users\.ts --bundle --platform=node --format=esm --target=node26[^\n]*\n?[^\n]*--outfile=\/app\/migrate\/users\.mjs/);
    expect(dockerfile).toMatch(/^COPY --from=build --chown=node:node \/app\/migrate\/users\.mjs \.\/users\.mjs$/m);
  });

  it("the migrate service the commands run in has the database and no CI switch", () => {
    const compose = fs.readFileSync(path.join(repoRoot, "docker-compose.prod.yml"), "utf8");
    const migrate = compose.slice(compose.indexOf("  migrate:"), compose.indexOf("  app:"));
    expect(migrate).toContain("DATABASE_URL");
    expect(compose).not.toMatch(/^\s+CI:/m);
  });
});
