// The throwaway owner of the e2e stack (login PR 4). The Makefile's e2e target creates it (E2E_OWNER_NAME /
// E2E_OWNER_PASSWORD, kept equal by e2e/helpers/auth.test.ts); e2e/global-setup.ts signs in once and saves the cookie to
// AUTH_STATE, which every spec starts with (playwright.config.ts). login.spec.ts starts signed out instead.
export const E2E_OWNER = { name: "e2e-owner", password: "throwaway-e2e-pass-4821" } as const;

/**
 * Throwaway learners that `make e2e` adds with `prod-user-add` (a pipe, after the owner): the two people who share one
 * phone in e2e/two-learners.spec.ts and offline.spec.ts (docs/plans/login-plan.md K, PR 6). Kept equal to the Makefile's
 * E2E_LEARNER_* by e2e/helpers/auth.test.ts.
 */
export const E2E_LEARNERS = {
  a: { name: "e2e-learner-a", password: "throwaway-e2e-a-5307" },
  b: { name: "e2e-learner-b", password: "throwaway-e2e-b-6618" },
  // the learner whose session is ended server-side (offline.spec.ts scene (2), signed-out.spec.ts): never A or B, whose
  // homes two-learners.spec.ts checks
  c: { name: "e2e-learner-c", password: "throwaway-e2e-c-7742" },
} as const;

/** under e2e-artifacts/ (the folder uid 1000 may write, see playwright.config.ts); outside outputDir, which is wiped */
export const AUTH_STATE = "e2e-artifacts/auth/owner.json";

/** the owner's learner claim: the API refuses a write without it (docs/plans/login-plan.md L.3) */
export const CLAIM = { "learner-claim": "local" } as const;
