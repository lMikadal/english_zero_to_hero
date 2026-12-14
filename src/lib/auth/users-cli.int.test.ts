// @vitest-environment node
// The real program (scripts/users.ts) under a real pseudo-terminal (util-linux `script`), against the test database
// (docs/plans/login-plan.md C, PR 2). Keys are written only after the prompt has appeared, as a person types: anything the
// terminal echoed would be in the transcript. After every run `stty -a` shows the terminal was put back (echo, icanon).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanDatabase, connectTestDb, testDatabaseUrl } from "@/db/test-utils";
import { verifyPassword } from "./password";

vi.setConfig({ testTimeout: 90_000 });

const repo = path.resolve(import.meta.dirname, "../../..");
const tsx = path.join(repo, "node_modules/.bin/tsx");
const program = path.join(repo, "scripts/users.ts");
const { sql } = connectTestDb();
const PW = "pumpkin field 77";

beforeEach(() => cleanDatabase(sql));
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

/** A clean environment: no CI unless asked (the container sets CI=true), the test database. */
function env(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "/tmp", DATABASE_URL: testDatabaseUrl(), ...extra } as unknown as NodeJS.ProcessEnv;
}

/**
 * Runs `command` on a pseudo-terminal. `keys`: [text that must have appeared, keys to type then]. Resolves with the whole
 * transcript (\r removed) and the exit code of `script` (= the command's).
 */
function onTerminal(command: string, keys: [RegExp, string][], e = env(), after?: (out: string) => boolean): Promise<{ out: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn("script", ["-qec", command, "/dev/null"], { env: e, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let seen = 0; // how much of the transcript earlier prompts have used up
    let afterDone = false;
    const step = () => {
      const next = keys[0];
      if (!next) {
        if (after && !afterDone) afterDone = after(out.slice(seen));
        return;
      }
      const rest = out.slice(seen);
      const m = rest.match(next[0]);
      if (!m) return;
      seen += (m.index ?? 0) + m[0].length;
      keys.shift();
      child.stdin.write(next[1]);
      step();
    };
    child.stdout.on("data", (d) => {
      out += d.toString();
      step();
    });
    child.stderr.on("data", (d) => (out += d.toString()));
    child.on("error", reject);
    const timer = setTimeout(() => child.kill("SIGKILL"), 60_000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      child.stdin.end();
      resolve({ out: out.replace(/\r/g, ""), code });
    });
  });
}
const run = (cmd: string) => `'${tsx}' '${program}' ${cmd}; rc=$?; stty -a | tr ' ' '\\n' | grep -E '^-?(echo|icanon)$' | tr '\\n' ' '; echo "rc=$rc"`;
const echoRestored = (out: string) => {
  expect(out, out).toMatch(/(^|\s)echo(\s|$)/);
  expect(out).toMatch(/(^|\s)icanon(\s|$)/);
  expect(out).not.toMatch(/-echo\b|-icanon\b/);
};
const owner = async () => (await sql`SELECT u.login_name, u.is_owner, p.hash FROM "user" u LEFT JOIN user_password p ON p.user_id = u.id WHERE u.id = 'local'`)[0];

describe("scripts/users.ts on a terminal", () => {
  it("user-owner: the name is echoed, the password twice is not; the account is set; the terminal is back to normal", async () => {
    const r = await onTerminal(run("owner"), [
      [/login name\)?: $/m, "Ploy\r"],
      [/รหัสผ่าน.*: $/m, `${PW}\r`],
      [/อีกครั้ง.*: $/m, `${PW}\r`],
    ]);
    expect(r.out, r.out).toContain("rc=0");
    expect(r.out).toContain("ตั้งชื่อและรหัสผ่านของเจ้าของแล้ว");
    expect(r.out).toContain("Ploy");
    expect(r.out).not.toContain(PW.slice(0, 7));
    expect(r.out).not.toMatch(/scrypt\$|\*\*\*/);
    echoRestored(r.out);
    const o = await owner();
    expect(o.login_name).toBe("Ploy");
    expect(o.is_owner).toBe(true);
    expect(await verifyPassword(PW, o.hash)).toBe(true);
  });

  it("Ctrl-C at the hidden prompt: cancelled, nothing written, exit 130, echo is back", async () => {
    const r = await onTerminal(run("owner"), [
      [/login name\)?: $/m, "Ploy\r"],
      [/รหัสผ่าน.*: $/m, "half\x03"],
    ]);
    expect(r.out, r.out).toContain("rc=130");
    expect(r.out).toMatch(/ยกเลิก/);
    expect(r.out).not.toContain("half");
    echoRestored(r.out);
    expect(await owner()).toBeUndefined();
  });

  it("SIGTERM while the hidden prompt is open (raw mode on): terminal restored, nothing written, exit 143", async () => {
    const killer = (out: string) => {
      if (!/อีกครั้ง.*: $/m.test(out)) return false;
      // every process of this program (tsx and its node child), as a stop from outside would
      for (const pid of fs.readdirSync("/proc").filter((d) => /^\d+$/.test(d))) {
        let cmd = "";
        try {
          cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
        } catch {
          continue;
        }
        if (cmd.includes(program) && cmd.includes("owner") && !cmd.includes("stty")) process.kill(Number(pid), "SIGTERM");
      }
      return true;
    };
    const r = await onTerminal(run("owner"), [
      [/login name\)?: $/m, "Ploy\r"],
      [/รหัสผ่าน.*: $/m, `${PW}\r`],
    ], env(), killer);
    expect(r.out, r.out).toMatch(/rc=143/);
    expect(r.out).toMatch(/ยกเลิก/);
    expect(r.out).not.toContain(PW.slice(0, 7));
    echoRestored(r.out);
    expect(await owner()).toBeUndefined();
  });

  it("user-list and user-password on a terminal", async () => {
    await onTerminal(run("owner"), [
      [/login name\)?: $/m, "Ploy\r"],
      [/รหัสผ่าน.*: $/m, `${PW}\r`],
      [/อีกครั้ง.*: $/m, `${PW}\r`],
    ]);
    const list = await onTerminal(run("list"), []);
    expect(list.out, list.out).toContain("rc=0");
    expect(list.out).toMatch(/Ploy.*เจ้าของ/);
    const NEW = "new pumpkin 88";
    const r = await onTerminal(run("password"), [
      [/หมายเลข.*: $/m, "1\r"],
      [/รหัสผ่าน.*: $/m, `${NEW}\r`],
      [/อีกครั้ง.*: $/m, `${NEW}\r`],
    ]);
    expect(r.out, r.out).toContain("rc=0");
    expect(r.out).toContain("ตั้งรหัสผ่านใหม่ของ Ploy แล้ว");
    expect(r.out).not.toContain(NEW.slice(0, 7));
    echoRestored(r.out);
    expect(await verifyPassword(NEW, (await owner()).hash)).toBe(true);
  });

  it("user-add then user-remove on a terminal: the new learner's password is hidden; remove needs the name typed out", async () => {
    await onTerminal(run("owner"), [
      [/login name\)?: $/m, "Ploy\r"],
      [/รหัสผ่าน.*: $/m, `${PW}\r`],
      [/อีกครั้ง.*: $/m, `${PW}\r`],
    ]);
    const FON = "fon types this 55";
    const add = await onTerminal(run("add"), [
      [/login name\)?: $/m, "Fon\r"],
      [/รหัสผ่าน.*: $/m, `${FON}\r`],
      [/อีกครั้ง.*: $/m, `${FON}\r`],
    ]);
    expect(add.out, add.out).toContain("rc=0");
    expect(add.out).toMatch(/พิมพ์รหัสผ่านเองได้/);
    expect(add.out).toContain("สร้างบัญชีของ Fon แล้ว");
    expect(add.out).not.toContain(FON.slice(0, 8));
    echoRestored(add.out);
    const [fon] = await sql`SELECT u.id, p.hash FROM "user" u JOIN user_password p ON p.user_id = u.id WHERE u.login_name = 'Fon'`;
    expect(await verifyPassword(FON, fon.hash)).toBe(true);

    const rm = await onTerminal(run("remove"), [
      [/หมายเลข.*: $/m, "1\r"],
      [/พิมพ์ชื่อ Fon.*: $/m, "Fon\r"],
    ]);
    expect(rm.out, rm.out).toContain("rc=0");
    expect(rm.out).toMatch(/ย้อนกลับไม่ได้/);
    expect(rm.out).toContain("ลบบัญชี Fon และข้อมูลทั้งหมดแล้ว");
    echoRestored(rm.out);
    expect(await sql`SELECT id FROM "user" WHERE id = ${fon.id}`).toEqual([]);
  });

  it("a database that cannot be reached: a short message without the connection string, exit 1, echo is back", async () => {
    const r = await onTerminal(run("owner"), [], env({ DATABASE_URL: "postgres://ezh:SECRETDBPW@127.0.0.1:1/english_zero_to_hero_test" }));
    expect(r.out, r.out).toContain("rc=1");
    expect(r.out).toMatch(/เชื่อมต่อฐานข้อมูลไม่ได้/);
    expect(r.out).not.toContain("SECRETDBPW");
    echoRestored(r.out);
  });
});

describe("scripts/users.ts without a terminal", () => {
  const piped = (args: string[], input: string, e: NodeJS.ProcessEnv) =>
    spawnSync(tsx, [program, ...args], { env: e, input, encoding: "utf8", timeout: 60_000 });

  it("refuses with a Thai + English message and writes nothing (no CI)", async () => {
    const r = piped(["owner"], `Ploy\n${PW}\n${PW}\n`, env());
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/ต้องพิมพ์/);
    expect(r.stderr).toMatch(/terminal/);
    expect(await owner()).toBeUndefined();
  });

  it("refuses with CI=true when the database is not a CI / e2e / test one, before connecting", async () => {
    const r = piped(["owner"], `Ploy\n${PW}\n${PW}\n`, env({ CI: "true", DATABASE_URL: "postgres://ezh:x@127.0.0.1:1/english_zero_to_hero" }));
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/ต้องพิมพ์/);
    expect(r.stderr).not.toMatch(/เชื่อมต่อฐานข้อมูลไม่ได้/);
  });

  it("CI=true with the test database: reads the lines from the pipe (with a warning), sets the owner", async () => {
    const r = piped(["owner"], `Ploy\n${PW}\n${PW}\n`, env({ CI: "true" }));
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stderr).toMatch(/pipe/);
    expect(r.stdout).toContain("ตั้งชื่อและรหัสผ่านของเจ้าของแล้ว");
    expect(r.stdout + r.stderr).not.toContain(PW);
    expect(await verifyPassword(PW, (await owner()).hash)).toBe(true);
  });

  it("user-list needs no terminal and no CI (nothing secret is read)", async () => {
    const r = piped(["list"], "", env());
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/ยังไม่มีบัญชี/);
  });

  it("takes nothing but the command name: an extra argument or an unknown command is refused (exit 2), nothing read or written", async () => {
    for (const args of [["owner", PW], ["owner", "--password", PW], ["password", "Ploy"], ["add", "Fon"], ["remove", "Fon"], ["delete"], []]) {
      const r = piped(args, `Ploy\n${PW}\n${PW}\n`, env({ CI: "true" }));
      expect(r.status, args.join(" ")).toBe(2);
      expect(r.stderr).toMatch(/owner|password|list/);
      expect(r.stdout + r.stderr).not.toContain(PW);
    }
    expect(await owner()).toBeUndefined();
  });
});
