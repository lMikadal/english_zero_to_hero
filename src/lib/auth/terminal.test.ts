// @vitest-environment node
// Terminal input of the account commands (docs/plans/login-plan.md C): the password is typed on a terminal in raw mode
// (no echo, no asterisks), the terminal is put back on every way out, and a pipe is accepted only for the CI test path.
// The same code under a real pseudo-terminal: src/lib/auth/users-cli.int.test.ts.
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { MAX_PASSWORD_CODE_POINTS } from "./password";
import { InputRefused, installTerminalRestore, pipeInputAllowed, PromptCancelled, readHidden, readPipeLines, readVisibleLine, VISIBLE_MAX_CODE_POINTS } from "./terminal";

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

  it("backspace (DEL and ^H) removes a whole grapheme cluster (Thai base + tone mark + vowel), Ctrl-U the whole line", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("abcx\x7f", "y\b", "d", "\x15", "กน\u0e49\u0e33", "\x7f", "x\r");
    expect(await p).toBe("กx");
  });

  it("a Thai character split across two chunks is decoded whole", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    const b = Buffer.from("รหัสลับมาก\r");
    tty.type(b.subarray(0, 4), b.subarray(4, 11), b.subarray(11));
    expect(await p).toBe("รหัสลับมาก");
  });

  it.each([
    ["Tab", "\t"],
    ["Ctrl-A", "\x01"],
    ["an arrow key", "\x1b[A"],
    ["Ctrl+arrow", "\x1b[1;5C"],
    ["SS3 arrow", "\x1bOB"],
    ["a C1 control", "\u0085"],
    ["Ctrl-D after text", "\x04"],
  ])("%s is not silently dropped: the entry is refused at Enter (InputRefused), raw mode off", async (_n, key) => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("ab", key, "cdefgh\r");
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(InputRefused);
    expect((e as Error).message).toContain("รหัสผ่านมีอักขระที่พิมพ์ไม่ได้ ลองใหม่");
    expect((e as Error).message).not.toMatch(/abcd/);
    expect(tty.isRaw).toBe(false);
  });

  it("a lone ESC does not swallow the Enter that follows (the entry ends, refused)", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("abcdefgh", "\x1b", "\r");
    await expect(p).rejects.toBeInstanceOf(InputRefused);
    const t2 = new FakeTty();
    const p2 = readHidden(t2, fakeOut(), "");
    await flush();
    t2.type("abc", "\x1b[", "\r");
    await expect(p2).rejects.toBeInstanceOf(InputRefused);
  });

  it("Ctrl-C cancels even inside an escape sequence", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("ab\x1b", "\x03");
    await expect(p).rejects.toBeInstanceOf(PromptCancelled);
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

  it("Ctrl-D cancels on an empty line; the end of input cancels", async () => {
    const a = new FakeTty();
    const pa = readHidden(a, fakeOut(), "");
    await flush();
    a.type("\x04");
    await expect(pa).rejects.toBeInstanceOf(PromptCancelled);
    expect(a.isRaw).toBe(false);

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

  it("over-long input is refused at Enter, never truncated (and not kept in memory past the cap)", async () => {
    const tty = new FakeTty();
    const p = readHidden(tty, fakeOut(), "");
    await flush();
    tty.type("a".repeat(MAX_PASSWORD_CODE_POINTS + 1), "\r");
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(InputRefused);
    expect((e as Error).message).toContain(String(MAX_PASSWORD_CODE_POINTS));
    const t2 = new FakeTty();
    const p2 = readHidden(t2, fakeOut(), "");
    await flush();
    t2.type("a".repeat(MAX_PASSWORD_CODE_POINTS), "\r");
    expect([...(await p2)].length).toBe(MAX_PASSWORD_CODE_POINTS);
  });

  it("refuses a stream that is not a terminal (no hidden prompt without raw mode)", async () => {
    const tty = new FakeTty();
    tty.isTTY = false;
    await expect(readHidden(tty, fakeOut(), "")).rejects.toThrow(/terminal/);
  });
});

describe("readVisibleLine (a name, a number): the same line editor in raw mode, echoing (no dependence on the pty's IUTF8)", () => {
  it("echoes what is typed, returns the line on Enter, raw on before the prompt and off after", async () => {
    const tty = new FakeTty();
    const out = fakeOut(tty);
    const p = readVisibleLine(tty, out, "ชื่อ: ");
    await flush();
    tty.type("Ploy Chan\r");
    expect(await p).toBe("Ploy Chan");
    expect(tty.log.indexOf("raw:true")).toBeLessThan(tty.log.findIndex((l) => l.startsWith("write:ชื่อ")));
    expect(tty.isRaw).toBe(false);
    expect(out.text()).toContain("Ploy Chan");
    expect(out.text().endsWith("\n")).toBe(true);
    expect(tty.listenerCount("data")).toBe(0);
  });

  it("backspace removes a whole Thai grapheme and redraws the line (no half character left on screen)", async () => {
    const tty = new FakeTty();
    const out = fakeOut();
    const p = readVisibleLine(tty, out, "ชื่อ: ");
    await flush();
    tty.type("พลอยน\u0e49\u0e33", "\x7f", "\r");
    expect(await p).toBe("พลอย");
    // the redraw: carriage return, clear the line, the prompt and the text again
    expect(out.text()).toContain("\r\x1b[2Kชื่อ: พลอย");
  });

  it("a control character or escape sequence refuses the entry at Enter (Thai message); over-long is refused", async () => {
    const tty = new FakeTty();
    const p = readVisibleLine(tty, fakeOut(), "");
    await flush();
    tty.type("Pl\toy\r");
    await expect(p).rejects.toBeInstanceOf(InputRefused);
    const t2 = new FakeTty();
    const p2 = readVisibleLine(t2, fakeOut(), "");
    await flush();
    t2.type("x".repeat(VISIBLE_MAX_CODE_POINTS + 1), "\r");
    await expect(p2).rejects.toBeInstanceOf(InputRefused);
  });

  it("Ctrl-C and the end of input cancel", async () => {
    const tty = new FakeTty();
    const p = readVisibleLine(tty, fakeOut(), "");
    await flush();
    tty.emit("end");
    await expect(p).rejects.toBeInstanceOf(PromptCancelled);
    const t2 = new FakeTty();
    const p2 = readVisibleLine(t2, fakeOut(), "");
    await flush();
    t2.type("Pl\x03");
    await expect(p2).rejects.toBeInstanceOf(PromptCancelled);
    expect(t2.isRaw).toBe(false);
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
