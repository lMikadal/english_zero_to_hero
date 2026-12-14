import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// ts-fsrs is wrapped by ONE file (docs/plans/vocab-review-plan.md 4.1): everything else talks to src/lib/srs/scheduler.ts.
// Its own tests and the golden-vector generator may import the library to compare against it.
const TS_FSRS_ONLY_IN_ADAPTER = { group: ["ts-fsrs", "ts-fsrs/*"], message: "Only src/lib/srs/scheduler.ts imports ts-fsrs; use its applyRating / previewRatings." };

// The review tables are reached through ONE module (docs/plans/vocab-review-plan.md 5.4): other code asks it, and cannot
// bypass it (e.g. a review written without its card, or a due date computed outside initialDues).
const SRS_TABLES_ONLY_IN_QUERIES = {
  group: ["@/db/schema", "**/db/schema", "./schema", "../schema"],
  importNames: ["srsCards", "srsReviews"],
  allowTypeImports: true,
  message: "Use the functions in src/db/queries/srs.ts; only that module imports srsCards / srsReviews as values.",
};

// Password hashes are reached through the auth module only (docs/plans/login-plan.md B): only src/lib/auth/**,
// src/db/queries/auth.ts and scripts/users.ts import the userPassword table as a value. Tested by
// src/lib/auth/password-table-imports.test.ts.
const USER_PASSWORD_ONLY_IN_AUTH = {
  group: ["@/db/schema", "**/db/schema", "./schema", "../schema", "@/db/auth-schema", "**/db/auth-schema", "./auth-schema", "../auth-schema"],
  importNames: ["userPassword"],
  allowTypeImports: true,
  message: "Only src/lib/auth/**, src/db/queries/auth.ts and scripts/users.ts touch password hashes; use src/lib/auth/accounts.ts.",
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{js,jsx,cjs,mjs,ts,tsx,mts,cts}"],
    ignores: ["src/lib/srs/scheduler.ts", "src/lib/srs/scheduler.*.test.ts", "src/lib/srs/scheduler.test.ts", "scripts/srs-golden.mjs"],
    rules: { "no-restricted-imports": ["error", { patterns: [TS_FSRS_ONLY_IN_ADAPTER, SRS_TABLES_ONLY_IN_QUERIES, USER_PASSWORD_ONLY_IN_AUTH] }] },
  },
  {
    // the schema, the Drizzle wiring (namespace import) and integration tests that inspect rows may import every table (the ts-fsrs ban stays)
    // (both exempt file lists are pinned by src/lib/srs/eslint-rules.test.ts)
    files: ["src/db/schema.ts", "src/db/client.ts", "src/db/test-utils.ts", "src/**/*.int.test.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [TS_FSRS_ONLY_IN_ADAPTER] }] },
  },
  {
    // the srs query module may import the review tables, but not the password hashes
    files: ["src/db/queries/srs.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [TS_FSRS_ONLY_IN_ADAPTER, USER_PASSWORD_ONLY_IN_AUTH] }] },
  },
  {
    // the auth module may import userPassword (the ts-fsrs and review-table bans stay)
    files: ["src/lib/auth/**", "src/db/queries/auth.ts", "scripts/users.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [TS_FSRS_ONLY_IN_ADAPTER, SRS_TABLES_ONLY_IN_QUERIES] }] },
  },
  {
    // The review's arithmetic is pure: time is a parameter, never read from the clock (docs/plans/vocab-review-plan.md 4.2).
    files: ["src/lib/srs/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "MemberExpression[object.name='Date'][property.name='now']", message: "Do not read the clock in src/lib/srs: pass `now` in." },
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "Do not read the clock in src/lib/srs: pass `now` in." },
      ],
    },
  },
  {
    // A replay never writes progress or profiles (docs/plans/replay-plan.md 4.5): the practice handlers may not even import the writers.
    files: ["src/lib/server/practice-*.ts"],
    ignores: ["src/lib/server/practice-*.test.ts", "src/lib/server/practice-*.int.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            TS_FSRS_ONLY_IN_ADAPTER, // this block replaces the general no-restricted-imports rule for these files, so repeat it
            USER_PASSWORD_ONLY_IN_AUTH,
            // tables come only through query functions; types may come from the schema
            { group: ["@/db/schema", "**/db/schema"], allowTypeImports: true, message: "A practice handler reads tables through @/db/queries/practice only." },
            // namespace imports are rejected whenever allowImportNames is used
            { group: ["@/db/queries/progress", "**/db/queries/progress"], allowImportNames: ["getProfile", "getStreak", "touchStreak"], message: "A practice handler must not write progress or profiles." },
            { group: ["@/db/queries/attempts", "**/db/queries/attempts"], message: "A practice handler must not write progress." },
          ],
        },
      ],
    },
  },
  {
    // A checkpoint sitting never writes progress, profiles, attempts or the review cards (docs/plans/checkpoint-plan.md 3.5 item 34):
    // the checkpoint handlers may not even import the writers. Its own table comes through @/db/queries/checkpoints.
    files: ["src/lib/server/checkpoint-*.ts"],
    ignores: ["src/lib/server/checkpoint-*.test.ts", "src/lib/server/checkpoint-*.int.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            TS_FSRS_ONLY_IN_ADAPTER, // this block replaces the general no-restricted-imports rule for these files, so repeat it
            USER_PASSWORD_ONLY_IN_AUTH,
            { group: ["@/db/schema", "**/db/schema"], allowTypeImports: true, message: "A checkpoint handler reads and writes tables through @/db/queries/checkpoints (and the read-only practice/progress queries) only." },
            // namespace imports are rejected whenever allowImportNames is used
            { group: ["@/db/queries/progress", "**/db/queries/progress"], allowImportNames: ["getProfile", "getStreak", "touchStreak"], message: "A checkpoint handler must not write progress or profiles." },
            { group: ["@/db/queries/attempts", "**/db/queries/attempts"], message: "A checkpoint handler must not write attempts or progress." },
            { group: ["@/db/queries/srs", "**/db/queries/srs", "@/lib/srs/cards", "**/lib/srs/cards"], message: "A checkpoint handler must not touch the review cards." },
          ],
        },
      ],
    },
  },
  {
    // A review only touches the review tables and the streak (docs/plans/vocab-review-plan.md PR 3): the review handlers
    // may not import the progress writers or the attempts queries, like the practice handlers.
    files: ["src/lib/server/review-*.ts"],
    ignores: ["src/lib/server/review-*.test.ts", "src/lib/server/review-*.int.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            TS_FSRS_ONLY_IN_ADAPTER, // this block replaces the general no-restricted-imports rule for these files, so repeat it
            USER_PASSWORD_ONLY_IN_AUTH,
            // tables come only through query functions (the review tables only through queries/srs); types may come from the schema
            { group: ["@/db/schema", "**/db/schema"], allowTypeImports: true, message: "A review handler reads tables through @/db/queries/srs (and the read-only practice/progress queries) only." },
            // namespace imports are rejected whenever allowImportNames is used
            { group: ["@/db/queries/progress", "**/db/queries/progress"], allowImportNames: ["getProfile", "getStreak", "touchStreak"], message: "A review handler must not write progress or profiles." },
            { group: ["@/db/queries/attempts", "**/db/queries/attempts"], message: "A review handler must not write progress." },
          ],
        },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "coverage/**", "playwright-report/**", "test-results/**", "e2e-artifacts/**", "next-env.d.ts", ".claude/**"]),
  {
    // The vocabulary review UI (docs/plans/vocab-review-plan.md 4.4 item 13): the learner's zone comes ONLY from
    // ReviewQueue.timeZone (never the device), and the clock is read in one place (ReviewApp / the page) and passed in as `now`.
    // This block replaces the general no-restricted-imports for these files, so the existing bans are repeated.
    files: ["src/components/review/**/*.{ts,tsx}", "src/app/(learn)/review/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [TS_FSRS_ONLY_IN_ADAPTER, SRS_TABLES_ONLY_IN_QUERIES, USER_PASSWORD_ONLY_IN_AUTH] }],
      "no-restricted-syntax": [
        "error",
        { selector: "CallExpression[callee.property.name='resolvedOptions']", message: "The review UI takes the time zone from ReviewQueue.timeZone only; never read the device's zone (resolvedOptions)." },
        { selector: "MemberExpression[object.name='Date'][property.name='now']", message: "Do not read the clock in the review UI: take `now` as a prop (ReviewApp injects the clock)." },
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "Do not read the clock in the review UI: take `now` as a prop (ReviewApp injects the clock)." },
      ],
    },
  },
]);
