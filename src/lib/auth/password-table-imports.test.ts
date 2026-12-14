// @vitest-environment node
// Password hashes are reached through the auth module only (docs/plans/login-plan.md B): ESLint refuses a value import of
// the userPassword table anywhere else, so a page or handler cannot read or write hashes by accident.
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const lint = async (code: string, filePath: string) => {
  const [res] = await new ESLint({ cwd: process.cwd() }).lintText(code, { filePath });
  return res.messages.filter((m) => m.ruleId === "no-restricted-imports");
};
// files with their own stricter ban (practice/checkpoint/review handlers) report that one too: count the password-hash ban only
const lintPw = async (code: string, filePath: string) => (await lint(code, filePath)).filter((m) => m.message.includes("password hashes"));
const use = (from: string) => `import { userPassword } from "${from}";\nvoid userPassword;\n`;

describe("no-restricted-imports: userPassword", () => {
  it.each([
    ["src/lib/server/settings-handler.ts", "@/db/schema"],
    ["src/app/(main)/settings/page.tsx", "@/db/schema"],
    ["src/lib/server/current-user.ts", "@/db/auth-schema"],
    ["src/db/queries/progress.ts", "../schema"],
    ["src/db/queries/rewards.ts", "../auth-schema"],
    ["src/db/queries/srs.ts", "../auth-schema"],
    ["src/lib/server/practice-set.ts", "@/db/schema"],
    ["src/lib/server/checkpoint-complete-handler.ts", "@/db/schema"],
    ["src/lib/server/review-handler.ts", "@/db/schema"],
    ["src/components/review/ReviewApp.tsx", "@/db/schema"],
    ["scripts/ai-eval.ts", "../src/db/schema"],
  ])("is an error in %s (from %s)", async (file, from) => {
    expect(await lintPw(use(from), file)).toHaveLength(1);
  });

  it.each([
    ["src/lib/auth/accounts.ts", "@/db/schema"],
    ["src/lib/auth/anything/deeper.ts", "@/db/auth-schema"],
    ["src/db/queries/auth.ts", "../schema"],
    ["scripts/users.ts", "../src/db/schema"],
    ["src/db/schema.ts", "./auth-schema"],
    ["src/lib/auth/accounts.int.test.ts", "@/db/schema"],
  ])("is allowed in %s", async (file, from) => {
    expect(await lintPw(use(from), file)).toHaveLength(0);
  });

  it("a type-only import is fine anywhere, and other tables stay importable", async () => {
    expect(await lint(`import type { userPassword } from "@/db/schema";\nexport type T = typeof userPassword;\n`, "src/lib/server/settings-handler.ts")).toHaveLength(0);
    expect(await lint(`import { user, profiles } from "@/db/schema";\nvoid [user, profiles];\n`, "src/lib/server/settings-handler.ts")).toHaveLength(0);
  });

  it("the existing bans still hold in the auth files (ts-fsrs, the review tables)", async () => {
    expect(await lint(`import { fsrs } from "ts-fsrs";\nvoid fsrs;\n`, "src/lib/auth/accounts.ts")).toHaveLength(1);
    expect(await lint(`import { srsCards } from "@/db/schema";\nvoid srsCards;\n`, "src/lib/auth/accounts.ts")).toHaveLength(1);
  });
});
