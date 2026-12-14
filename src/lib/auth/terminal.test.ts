// @vitest-environment node
// Terminal input of the account commands (docs/plans/login-plan.md C): the password is typed on a terminal in raw mode
// (no echo, no asterisks), the terminal is put back on every way out, and a pipe is accepted only for the CI test path.
// The same code under a real pseudo-terminal: src/lib/auth/users-cli.int.test.ts.
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { MAX_PASSWORD_CODE_POINTS } from "./password";
import { installTerminalRestore, pipeInputAllowed, PromptCancelled, readHidden, readPipeLines, readVisibleLine } from "./terminal";

class FakeTty extends EventEmitter {
  isTTY = true;
  isRaw = false;
  log: string[] = [];
  setRawMode(on: boolean) {
    this.isRaw = on;
    this.log.push(`raw:${on}`);
    return this;
  }
  resume() {
    this.log.push("resume");
    return this;
  }
  pause() {
    this.log.push("pause");
    return this;
  }
  type(...chunks: (string | Buffer)[]) {
    for (const c of chunks) this.emit("data", typeof c === "string" ? Buffer.from(c) : c);
  }
}
function fakeOut(tty?: FakeTty) {
  const written: string[] = [];
  return {
    written,
    text: () => written.join(""),
    write(s: string) {
      written.push(s);
      tty?.log.push(`write:${s}`);
      return true;
    },
  };
}
const flush = () => new Promise((r) => setImmediate(r));

describe("readHidden", () => {
  it("returns what was typed when Enter is pressed (\\r on a raw terminal, \\n too); nothing typed is written back", async () => {
    for (const enter of ["\r", "\n"]) {
      const tty = new FakeTty();
      const out = fakeOut(tty);
      const p = readHidden(tty, out, "รหัสผ่าน: ");
      await flush();
      tty.type("sec", "ret 1", enter);
      expect(await p).toBe("secret 1");
      expect(out.text()).toContain("รหัสผ่าน: ");
      expect(out.text()).not.toMatch(/sec|\*/);
      expect(out.text().endsWith("\n")).toBe(true);
    }
  });

  it("raw mode is on BEFORE the prompt is written (so nothing typed after the prompt can be echoed) and off after", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(tty), "รหัสผ่าน: ");
    await flush();
    tty.type("abcdefgh\r");
    await p;
    const rawOn = tty.log.indexOf("raw:true");
    const prompt = tty.log.findIndex((l) => l.startsWith("write:รหัสผ่าน"));
    expect(rawOn).toBeGreaterThanOrEqual(0);
    expect(rawOn).toBeLessThan(prompt);
    expect(tty.isRaw).toBe(false);
    expect(tty.listenerCount("data")).toBe(0);
  });

  it("backspace (DEL and ^H) removes the last code point, Ctrl-U the whole line", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("abcx\x7f", "y\b", "d", "\x15", "น้ำ", "\x7f", "x\r");
    expect(await p).toBe("น้x");
  });

  it("a Thai character split across two chunks is decoded whole", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    const b = Buffer.from("รหัสลับมาก\r");
    tty.type(b.subarray(0, 4), b.subarray(4, 11), b.subarray(11));
    expect(await p).toBe("รหัสลับมาก");
  });

  it("arrow keys and other escape sequences, tabs and control characters are ignored", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("ab", "\x1b[A", "\x1b[1;5C", "\x1bOB", "\t", "\x01", "cd\r");
    expect(await p).toBe("abcd");
  });

  it("Ctrl-C cancels: rejects with PromptCancelled, raw mode off, listener gone", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("half", "\x03");
    await expect(p).rejects.toBeInstanceOf(PromptCancelled);
    expect(tty.isRaw).toBe(false);
    expect(tty.listenerCount("data")).toBe(0);
  });

  it("Ctrl-D cancels on an empty line and is ignored after text; the end of input cancels", async () => {
    const a = new FakeTty();
    const pa = readHidden(a, fakeOut(), "");
    await flush();
    a.type("\x04");
    await expect(pa).rejects.toBeInstanceOf(PromptCancelled);
    expect(a.isRaw).toBe(false);

    const b = new FakeTty();
    const pb = readHidden(b, fakeOut(), "");
    await flush();
    b.type("abc\x04def\r");
    expect(await pb).toBe("abcdef");

    const c = new FakeTty();
    const pc = readHidden(c, fakeOut(), "");
    await flush();
    c.type("abc");
    c.emit("end");
    await expect(pc).rejects.toBeInstanceOf(PromptCancelled);
    expect(c.isRaw).toBe(false);
  });

  it("text after Enter in the same chunk is not part of the answer", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("first-one\rsecond");
    expect(await p).toBe("first-one");
  });

  it("a huge paste is kept only up to one code point over the cap (the rule then says too long)", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("a".repeat(MAX_PASSWORD_CODE_POINTS * 3), "\r");
    expect([...(await p)].length).toBe(MAX_PASSWORD_CODE_POINTS + 1);
  });

  it("refuses a stream that is not a terminal (no hidden prompt without raw mode)", async () => {
    const tty = new FakeTty();
    tty.isTTY = false;
    await expect(readHidden(tty, fakeOut(), "")).rejects.toThrow(/terminal/);
  });
});

describe("readVisibleLine (a name, a number: the terminal echoes it in its normal mode)", () => {
  it("returns the line without the line end and never touches raw mode", async () => {
    const tty = new FakeTty();
    const out = fakeOut();
    const p = readVisibleLine(tty, out, "ชื่อ: ");
    await flush();
    tty.type("Ploy Chan\r\n");
    expect(await p).toBe("Ploy Chan");
    expect(tty.log.filter((l) => l.startsWith("raw"))).toEqual([]);
    expect(out.text()).toBe("ชื่อ: ");
    expect(tty.listenerCount("data")).toBe(0);
  });

  it("the end of input (Ctrl-D) cancels", async () => {
    const tty = new FakeTty();
    const p = readVisibleLine(tty, fakeOut(), "");
    await flush();
    tty.emit("end");
    await expect(p).rejects.toBeInstanceOf(PromptCancelled);
  });
});

describe("readPipeLines (CI test path only)", () => {
  async function* chunks(...c: string[]) {
    for (const x of c) yield Buffer.from(x);
  }
  it("splits lines, drops \\r, ignores a missing last newline", async () => {
    expect(await readPipeLines(chunks("Ploy\r\npass", "word1\nlast"))).toEqual(["Ploy", "password1", "last"]);
  });
  it("refuses more than the limit", async () => {
    await expect(readPipeLines(chunks("x".repeat(100)), 50)).rejects.toThrow(/too much input/);
  });
});

describe("pipeInputAllowed: a pipe instead of a terminal, for CI only, never against a real database", () => {
  const url = (db: string) => `postgres://ezh:pw@postgres:5432/${db}`;
  it.each(["english_zero_to_hero_ci", "english_zero_to_hero_e2e", "english_zero_to_hero_test"])("allows CI=true with %s", (db) => {
    expect(pipeInputAllowed({ CI: "true", DATABASE_URL: url(db) })).toEqual({ ok: true });
  });
  it.each([
    [{ DATABASE_URL: url("english_zero_to_hero_ci") }],
    [{ CI: "1", DATABASE_URL: url("english_zero_to_hero_ci") }],
    [{ CI: "false", DATABASE_URL: url("english_zero_to_hero_ci") }],
    [{ GITHUB_ACTIONS: "true", DATABASE_URL: url("english_zero_to_hero_ci") }],
    [{ CI: "true", DATABASE_URL: url("english_zero_to_hero") }],
    [{ CI: "true", DATABASE_URL: url("english_zero_to_hero_dev") }],
    [{ CI: "true", DATABASE_URL: url("english_zero_to_hero_stage") }],
    [{ CI: "true", DATABASE_URL: url("my_ci_db") }],
    [{ CI: "true", DATABASE_URL: url("english_zero_to_hero_ci?x=1") }],
    [{ CI: "true" }],
    [{ CI: "true", DATABASE_URL: "not a url" }],
  ])("refuses %j with a Thai + English message", (env) => {
    const r = pipeInputAllowed(env);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toMatch(/terminal/);
      expect(r.reason).toMatch(/ต้องพิมพ์/);
      expect(r.reason).not.toContain("pw@");
    }
  });
});

describe("installTerminalRestore: echo comes back on every way out", () => {
  function fakeProc() {
    const p = new EventEmitter() as EventEmitter & { exit: ReturnType<typeof vi.fn<(code: number) => void>> };
    p.exit = vi.fn<(code: number) => void>();
    return p;
  }
  it("on exit and on SIGINT / SIGTERM / SIGHUP (exit 128 + n) raw mode is turned off", () => {
    for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]] as const) {
      const tty = new FakeTty();
      tty.setRawMode(true);
      const proc = fakeProc();
      const err = fakeOut();
      installTerminalRestore(proc, tty, err);
      proc.emit(sig);
      expect(tty.isRaw, sig).toBe(false);
      expect(proc.exit).toHaveBeenCalledWith(code);
      expect(err.text()).toMatch(/ยกเลิก/);
    }
    const tty = new FakeTty();
    tty.setRawMode(true);
    const proc = fakeProc();
    installTerminalRestore(proc, tty, fakeOut());
    proc.emit("exit");
    expect(tty.isRaw).toBe(false);
  });
  it("does nothing to a stream that is not a terminal", () => {
    const tty = new FakeTty();
    tty.isTTY = false;
    const proc = fakeProc();
    installTerminalRestore(proc, tty, fakeOut());
    proc.emit("exit");
    expect(tty.log).toEqual([]);
  });
});
