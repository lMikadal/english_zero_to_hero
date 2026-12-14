// The owner's account commands (docs/plans/login-plan.md C, PR 2 and 6): `node users.mjs <owner|password|list|add|remove>` in the production
// image (bundled by the Dockerfile, run by scripts/prod/users.sh), `pnpm tsx scripts/users.ts <command>` in dev.
// The ONLY argument is the command name. The password is typed on the terminal (hidden, raw mode, src/lib/auth/terminal.ts);
// it is never taken from an argument, an environment variable or a file. Without a terminal the program refuses, except on
// the CI test path (pipeInputAllowed: CI=true and a _ci/_e2e/_test database). The environment is read for DATABASE_URL and
// CI only (scripts/users.test.ts).
import { closeDb, getDb } from "../src/db/client";
import { installTerminalRestore, pipeInputAllowed, PromptCancelled, readHidden, readPipeLines, readVisibleLine } from "../src/lib/auth/terminal";
import { COMMANDS, describeError, type AccountIO, type CommandName } from "../src/lib/auth/user-commands";

const USAGE =
  "ใช้: users <owner|password|list|add|remove> ไม่รับค่าอื่น รหัสผ่านพิมพ์ใน terminal เท่านั้น " +
  "(usage: users <owner|password|list|add|remove>, nothing else: the password is typed on the terminal only)";

function say(line: string) {
  process.stdout.write(`${line}\n`);
}

async function terminalIO(): Promise<AccountIO> {
  const stdin = process.stdin;
  installTerminalRestore(process, stdin, process.stderr);
  return {
    ask: (label) => readVisibleLine(stdin, process.stdout, label),
    askHidden: (label) => readHidden(stdin, process.stdout, label),
    say,
  };
}

async function pipeIO(): Promise<AccountIO> {
  process.stderr.write("คำเตือน: อ่านคำตอบจาก pipe สำหรับเทสต์ใน CI เท่านั้น (test-only: reading answers from a pipe)\n");
  const lines = await readPipeLines(process.stdin);
  const next = () => {
    const line = lines.shift();
    return line === undefined ? Promise.reject(new PromptCancelled()) : Promise.resolve(line);
  };
  return { ask: next, askHidden: next, say };
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const name = args[0];
  if (args.length !== 1 || !name || !Object.hasOwn(COMMANDS, name)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const command = COMMANDS[name as CommandName];
  let io: AccountIO;
  if (name === "list") io = { ask: () => Promise.reject(new PromptCancelled()), askHidden: () => Promise.reject(new PromptCancelled()), say };
  else if (process.stdin.isTTY) io = await terminalIO();
  else {
    const gate = pipeInputAllowed({ CI: process.env.CI, DATABASE_URL: process.env.DATABASE_URL });
    if (!gate.ok) {
      process.stderr.write(`${gate.reason}\n`);
      return 1;
    }
    io = await pipeIO();
  }
  try {
    return await command(getDb(), io);
  } finally {
    await closeDb().catch(() => {});
  }
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    process.stderr.write(`${describeError(e)}\n`);
    process.exit(1);
  },
);
