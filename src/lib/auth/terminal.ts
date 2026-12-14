// Terminal input of the account commands (docs/plans/login-plan.md C). The password is read on a terminal in raw mode,
// written by hand: nothing is echoed (no asterisks either), raw mode is switched on BEFORE the prompt is written (so no key
// typed after the prompt can be echoed by the terminal) and off again on every way out. A pipe instead of a terminal is
// accepted only on the CI test path (pipeInputAllowed). Nothing here reads process.env, argv or a file.
import { StringDecoder } from "node:string_decoder";
import { MAX_PASSWORD_CODE_POINTS } from "./password";

/** process.stdin, or a fake in the tests */
export type TtyInput = {
  isTTY?: boolean;
  setRawMode(on: boolean): unknown;
  on(event: "data" | "end", listener: (chunk: Buffer | string) => void): unknown;
  removeListener(event: "data" | "end", listener: (chunk: Buffer | string) => void): unknown;
  resume(): unknown;
  pause(): unknown;
};
export type Output = { write(s: string): unknown };

/** Ctrl-C, Ctrl-D on an empty line or the end of input at a prompt: the command stops and changes nothing. */
export class PromptCancelled extends Error {
  override name = "PromptCancelled";
  constructor() {
    super("ยกเลิกแล้ว ไม่มีอะไรเปลี่ยน (cancelled, nothing changed)");
  }
}

/** Longest answer kept: one code point over the password cap, so the rules still say "too long" for a huge paste. */
const KEEP = MAX_PASSWORD_CODE_POINTS + 1;

function listen(input: TtyInput, onData: (s: string) => void, onEnd: () => void): () => void {
  const decoder = new StringDecoder("utf8");
  const data = (chunk: Buffer | string) => onData(typeof chunk === "string" ? chunk : decoder.write(chunk));
  input.on("data", data);
  input.on("end", onEnd);
  input.resume();
  return () => {
    input.removeListener("data", data);
    input.removeListener("end", onEnd);
    input.pause();
  };
}

/** Reads a hidden line (a password) from a terminal in raw mode. Rejects with PromptCancelled on Ctrl-C / Ctrl-D / end. */
export function readHidden(input: TtyInput, output: Output, label: string): Promise<string> {
  if (!input.isTTY) return Promise.reject(new Error("a hidden prompt needs a terminal"));
  return new Promise((resolve, reject) => {
    let chars: string[] = [];
    let escape: "none" | "esc" | "csi" = "none";
    let stop = () => {};
    const finish = (result: string | null) => {
      stop();
      try {
        input.setRawMode(false);
      } finally {
        output.write("\n");
        if (result === null) reject(new PromptCancelled());
        else resolve(result);
      }
    };
    const onData = (s: string) => {
      for (const ch of s) {
        const code = ch.codePointAt(0)!;
        // escape sequences (arrow keys ...): ESC [ params final-byte, or ESC + one character
        if (escape === "esc") {
          escape = ch === "[" || ch === "O" ? "csi" : "none";
          continue;
        }
        if (escape === "csi") {
          if (code >= 0x40 && code <= 0x7e) escape = "none";
          continue;
        }
        if (ch === "\r" || ch === "\n") return finish(chars.join(""));
        if (ch === "\x03") return finish(null); // Ctrl-C
        if (ch === "\x04") {
          if (chars.length === 0) return finish(null); // Ctrl-D on an empty line
          continue;
        }
        if (ch === "\x7f" || ch === "\b") chars.pop();
        else if (ch === "\x15") chars = []; // Ctrl-U
        else if (ch === "\x1b") escape = "esc";
        else if (code >= 0x20 && code !== 0x7f && !(code >= 0x80 && code < 0xa0) && chars.length < KEEP) chars.push(ch);
      }
    };
    input.setRawMode(true);
    output.write(label);
    stop = listen(input, onData, () => finish(null));
  });
}

/** Reads one visible line (a name, a number) in the terminal's normal mode: the terminal echoes and edits it. */
export function readVisibleLine(input: TtyInput, output: Output, label: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let line = "";
    output.write(label);
    const stop = listen(
      input,
      (s) => {
        line += s;
        const nl = line.indexOf("\n");
        if (nl < 0) return;
        stop();
        resolve(line.slice(0, nl).replace(/\r$/, ""));
      },
      () => {
        stop();
        reject(new PromptCancelled());
      },
    );
  });
}

/** All lines of a pipe (CI test path only), at most `maxBytes`. */
export async function readPipeLines(input: AsyncIterable<Buffer | string>, maxBytes = 64 * 1024): Promise<string[]> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const chunk of input) {
    const b = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    size += b.length;
    if (size > maxBytes) throw new Error("too much input on stdin");
    parts.push(b);
  }
  const text = Buffer.concat(parts).toString("utf8");
  const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

// Only the throwaway databases of CI (make ci-*), e2e (make e2e) and the integration tests. Never the real database
// (english_zero_to_hero), dev (_dev) or stage (_stage).
const PIPE_DATABASE = /^[a-z_][a-z0-9_]*_(ci|e2e|test)$/;

const NEEDS_TERMINAL =
  "ต้องพิมพ์รหัสผ่านในหน้าต่าง terminal โดยตรง: คำสั่งนี้ไม่รับรหัสผ่านจาก pipe, argument, ตัวแปร environment หรือไฟล์ " +
  "(a terminal is required: the password is never read from a pipe, an argument, an environment variable or a file)";

/**
 * May the password come from a pipe instead of a terminal? Only for CI: `CI=true` AND the database is a CI / e2e / test
 * one (name ends in _ci, _e2e or _test). The production image does not set CI, `make prod-user-*` never passes it
 * (scripts/prod/users.sh passes it for the ci project only), and the real database name fails the second test anyway.
 */
export function pipeInputAllowed(env: Record<string, string | undefined>): { ok: true } | { ok: false; reason: string } {
  if (env.CI !== "true") return { ok: false, reason: NEEDS_TERMINAL };
  let name = "";
  try {
    const url = new URL(env.DATABASE_URL ?? "");
    name = url.search || url.hash ? "" : decodeURIComponent(url.pathname.slice(1));
  } catch {
    return { ok: false, reason: NEEDS_TERMINAL };
  }
  return PIPE_DATABASE.test(name) ? { ok: true } : { ok: false, reason: NEEDS_TERMINAL };
}

type Proc = { on(event: string, listener: () => void): unknown; exit(code: number): unknown };

/** Raw mode off on exit and on SIGINT / SIGTERM / SIGHUP (then exit 128 + n), whatever the program was doing. */
export function installTerminalRestore(proc: Proc, input: TtyInput, err: Output): void {
  if (!input.isTTY) return;
  const restore = () => {
    try {
      input.setRawMode(false);
    } catch {
      // the terminal is gone: nothing to put back
    }
  };
  proc.on("exit", restore);
  for (const [signal, n] of [["SIGINT", 2], ["SIGTERM", 15], ["SIGHUP", 1]] as const) {
    proc.on(signal, () => {
      restore();
      err.write("\nยกเลิกแล้ว (cancelled)\n");
      proc.exit(128 + n);
    });
  }
}
