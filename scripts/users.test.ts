// @vitest-environment node
// What the account commands may read (docs/plans/login-plan.md C): the password comes from the terminal only. The program
// reads no argument but the command name (users-cli.int.test.ts runs it), no environment variable but DATABASE_URL and CI
// (the CI pipe gate), and no file. Static, so a later edit that adds such a path fails here.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repo = path.resolve(import.meta.dirname, "..");
const FILES = ["scripts/users.ts", "src/lib/auth/terminal.ts", "src/lib/auth/user-commands.ts", "src/lib/auth/password-rules.ts", "src/lib/auth/learners.ts"];
const text = (f: string) => fs.readFileSync(path.join(repo, f), "utf8").replace(/^\s*\/\/.*$/gm, "");

describe("no password from argv, the environment or a file", () => {
  it.each(FILES)("%s reads only DATABASE_URL and CI from the environment", (f) => {
    const t = text(f);
    const names = [...t.matchAll(/process\.env\.([A-Za-z_]+)|process\.env\[/g)].map((m) => m[1] ?? "[dynamic]");
    expect(names.filter((n) => n !== "DATABASE_URL" && n !== "CI")).toEqual([]);
    expect(t).not.toMatch(/env\.(PASSWORD|PASS|PW|SECRET)\b/i);
  });

  it.each(FILES)("%s reads no file", (f) => {
    expect(text(f)).not.toMatch(/\breadFile|createReadStream|openSync|from "node:fs"|require\("fs"\)/);
  });

  it("only scripts/users.ts looks at argv, and only at the one position of the command", () => {
    for (const f of FILES.slice(1)) expect(text(f), f).not.toContain("process.argv");
    const uses = [...text("scripts/users.ts").matchAll(/process\.argv[^\n;]*/g)].map((m) => m[0]);
    expect(uses).toEqual(["process.argv.slice(2)"]);
  });

  it("the pipe gate reads the environment it is given, not process.env directly", () => {
    expect(text("src/lib/auth/terminal.ts")).not.toContain("process.env");
  });
});
