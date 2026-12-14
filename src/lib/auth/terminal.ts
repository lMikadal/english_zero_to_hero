// Terminal input of the account commands (docs/plans/login-plan.md C). Every answer is read on a terminal in raw mode by one
// hand-written line editor: the password is not echoed (no asterisks either), a name is echoed by the editor; raw mode is
// switched on BEFORE the prompt is written (so no key typed after the prompt can be echoed by the terminal) and off again
// on every way out. A pipe instead of a terminal is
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

/**
 * An answer the line editor refuses at Enter: it had a character that is not stored (Tab, a control or arrow key ...) or
 * was over the length cap. Refused instead of silently dropped or truncated, so what is stored is always exactly what the
 * owner believes they typed. The message is Thai + English and never repeats the input; the command asks again.
 */
export class InputRefused extends Error {
  override name = "InputRefused";
}

/** Longest visible answer (a name is at most 40, a choice a few digits). */
export const VISIBLE_MAX_CODE_POINTS = 200;

type EditorOptions = { echo: boolean; max: number; unprintable: string; tooLong: string };

// Backspace removes the last grapheme cluster (Thai base + tone mark + vowel together). Intl.Segmenter is in Node's full
// ICU (Node 26, the dev and production images); without it backspace removes one code point.
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
function dropLastGrapheme(text: string): string {
  if (text === "") return text;
  if (!segmenter) return [...text].slice(0, -1).join("");
  let last = 0;
  for (const seg of segmenter.segment(text)) last = seg.index;
  return text.slice(0, last);
}

/**
 * The one line editor of the commands, in raw mode (so it does not depend on the pty's IUTF8 or line discipline). Raw mode
 * is switched on BEFORE the label is written and off on every way out. `echo: false` writes nothing of what is typed (no
 * asterisks); `echo: true` writes each character and redraws the line after an edit.
 * Enter (\r or \n) ends the line, also inside an escape sequence; Ctrl-C (also inside one) cancels; Ctrl-D cancels on an
 * empty line; Backspace (DEL, ^H) removes a grapheme; Ctrl-U empties the line (and forgets refused keys). Any other control
 * character, an escape sequence (arrow keys ...), Ctrl-D after text or input past `max` code points makes Enter refuse the
 * line (InputRefused). Text after Enter in the same chunk is dropped.
 */
function readEdited(input: TtyInput, output: Output, label: string, o: EditorOptions): Promise<string> {
  if (!input.isTTY) return Promise.reject(new Error("this prompt needs a terminal"));
  return new Promise((resolve, reject) => {
    let text = "";
    let count = 0;
    let unprintable = false;
    let tooLong = false;
    let escape: "none" | "esc" | "csi" = "none";
    let stop = () => {};
    const redraw = () => {
      if (o.echo) output.write(`\r\x1b[2K${label}${text}`);
    };
    const finish = (result: string | Error) => {
      stop();
      try {
        input.setRawMode(false);
      } finally {
        output.write("\n");
        if (typeof result === "string") resolve(result);
        else reject(result);
      }
    };
    const onData = (s: string) => {
      for (const ch of s) {
        const code = ch.codePointAt(0)!;
        const enter = ch === "\r" || ch === "\n";
        if (escape !== "none" && !enter && ch !== "\x03") {
          // inside ESC [ params final-byte, ESC O x, or ESC + one character: nothing of it is stored
          if (escape === "esc") escape = ch === "[" || ch === "O" ? "csi" : "none";
          else if (code >= 0x40 && code <= 0x7e) escape = "none";
          continue;
        }
        escape = "none";
        if (enter) {
          if (unprintable) return finish(new InputRefused(o.unprintable));
          if (tooLong) return finish(new InputRefused(o.tooLong));
          return finish(text);
        }
        if (ch === "\x03") return finish(new PromptCancelled());
        if (ch === "\x04") {
          if (text === "" && !unprintable && !tooLong) return finish(new PromptCancelled());
          unprintable = true;
        } else if (ch === "\x7f" || ch === "\b") {
          text = dropLastGrapheme(text);
          count = [...text].length;
          redraw();
        } else if (ch === "\x15") {
          text = "";
          count = 0;
          unprintable = false;
          tooLong = false;
          redraw();
        } else if (ch === "\x1b") {
          escape = "esc";
          unprintable = true;
        } else if (code < 0x20 || (code >= 0x80 && code < 0xa0)) {
          unprintable = true;
        } else if (count >= o.max) {
          tooLong = true; // nothing past the cap is kept, and Enter refuses: never a silent truncation
        } else {
          text += ch;
          count++;
          if (o.echo) output.write(ch);
        }
      }
    };
    input.setRawMode(true);
    output.write(label);
    stop = listen(input, onData, () => finish(new PromptCancelled()));
  });
}

/** Reads a hidden line (a password) on a terminal: nothing is echoed. Rejects with PromptCancelled or InputRefused. */
export function readHidden(input: TtyInput, output: Output, label: string): Promise<string> {
  return readEdited(input, output, label, {
    echo: false,
    max: MAX_PASSWORD_CODE_POINTS,
    unprintable: "รหัสผ่านมีอักขระที่พิมพ์ไม่ได้ ลองใหม่ (Tab ปุ่มลูกศร และปุ่มควบคุมใช้ไม่ได้ / unprintable character, type it again)",
    tooLong: `รหัสผ่านยาวเกิน ${MAX_PASSWORD_CODE_POINTS} ตัวอักษร ลองใหม่ (password too long)`,
  });
}

/** Reads a visible line (a name, a number) on a terminal, echoed by the editor. Rejects with PromptCancelled or InputRefused. */
export function readVisibleLine(input: TtyInput, output: Output, label: string): Promise<string> {
  return readEdited(input, output, label, {
    echo: true,
    max: VISIBLE_MAX_CODE_POINTS,
    unprintable: "คำตอบมีอักขระที่พิมพ์ไม่ได้ ลองใหม่ (Tab ปุ่มลูกศร และปุ่มควบคุมใช้ไม่ได้ / unprintable character, type it again)",
    tooLong: `ยาวเกิน ${VISIBLE_MAX_CODE_POINTS} ตัวอักษร ลองใหม่ (too long)`,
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
