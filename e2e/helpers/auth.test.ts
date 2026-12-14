// The throwaway accounts of the test stacks (docs/plans/login-plan.md K, PR 4): `make e2e` creates the e2e owner with a pipe
// before Playwright runs, e2e/global-setup.ts signs in with the same values once and saves the cookie for every spec; the CI
// prod-image job creates its own owner with `make ci-user-owner` and smoke.sh signs in with it. The values are throwaway
// literals in test/CI files only, and the files must agree (a mismatch would fail only on CI, after a long build).
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AUTH_STATE, CLAIM, E2E_LEARNERS, E2E_OWNER } from "./auth";

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");

describe("e2e owner", () => {
  const mk = read("Makefile");
  it("the Makefile creates exactly this account with a pipe after the stack is up, and smoke signs in with it", () => {
    expect(mk).toMatch(new RegExp(`^E2E_OWNER_NAME = ${E2E_OWNER.name}$`, "m"));
    expect(mk).toMatch(new RegExp(`^E2E_OWNER_PASSWORD = ${E2E_OWNER.password}$`, "m"));
    const e2e = mk.slice(mk.indexOf("\ne2e: "), mk.indexOf("\nlint:"));
    const up = e2e.indexOf("prod-up");
    const create = e2e.indexOf("| $(E2E_PROD) prod-user-owner");
    const smoke = e2e.indexOf("SMOKE_LOGIN=1");
    const playwright = e2e.indexOf("--profile e2e run");
    expect(up).toBeGreaterThan(0);
    expect(create).toBeGreaterThan(up);
    expect(smoke).toBeGreaterThan(create);
    expect(playwright).toBeGreaterThan(smoke);
  });
  it("is a password the account command accepts (8+ characters, not the name)", () => {
    expect([...E2E_OWNER.password].length).toBeGreaterThanOrEqual(8);
    expect(E2E_OWNER.password).not.toBe(E2E_OWNER.name);
    expect(E2E_OWNER.password).toMatch(/^throwaway-/);
  });
  it("global setup signs in once and every spec starts with that cookie (kept under e2e-artifacts/, which uid 1000 may write)", () => {
    const config = read("playwright.config.ts");
    expect(config).toMatch(/globalSetup:\s*"\.\/e2e\/global-setup\.ts"/);
    expect(config).toMatch(/storageState:\s*AUTH_STATE/);
    expect(AUTH_STATE.startsWith("e2e-artifacts/")).toBe(true);
    expect(read("e2e/global-setup.ts")).toContain("/api/auth/login");
  });
  it("API calls of the specs carry the owner's learner claim", () => {
    expect(CLAIM).toEqual({ "learner-claim": "local" });
  });
});

describe("e2e learners (two people on one phone, login PR 6; a third whose session is ended)", () => {
  const mk = read("Makefile");
  it("the Makefile adds exactly these learners with a pipe through prod-user-add, after the owner and before Playwright", () => {
    const e2e = mk.slice(mk.indexOf("\ne2e: "), mk.indexOf("\nlint:"));
    for (const [key, who] of Object.entries(E2E_LEARNERS)) {
      const K = key.toUpperCase();
      expect(mk).toMatch(new RegExp(`^E2E_LEARNER_${K}_NAME = ${who.name}$`, "m"));
      expect(mk).toMatch(new RegExp(`^E2E_LEARNER_${K}_PASSWORD = ${who.password}$`, "m"));
      const add = e2e.indexOf(`'$(E2E_LEARNER_${K}_NAME)' '$(E2E_LEARNER_${K}_PASSWORD)' '$(E2E_LEARNER_${K}_PASSWORD)' | $(E2E_PROD) prod-user-add`);
      expect(add, key).toBeGreaterThan(e2e.indexOf("| $(E2E_PROD) prod-user-owner"));
      expect(add, key).toBeLessThan(e2e.indexOf("--profile e2e run"));
    }
  });
  it("are passwords the account command accepts, and the names differ from the owner's", () => {
    for (const who of Object.values(E2E_LEARNERS)) {
      expect([...who.password].length).toBeGreaterThanOrEqual(8);
      expect(who.password).toMatch(/^throwaway-/);
      expect(who.name).not.toBe(E2E_OWNER.name);
    }
    expect(E2E_LEARNERS.a.name).not.toBe(E2E_LEARNERS.b.name);
  });
});

describe("ci owner (prod-image job)", () => {
  const ci = read(".github/workflows/ci.yml");
  const job = ci.slice(ci.indexOf("\n  prod-image:"));
  it("is created with make ci-user-owner through a pipe, after the stack is up and before the signed-in smoke test", () => {
    const m = /printf '%s\\n%s\\n%s\\n' (\S+) (\S+) (\S+) \| make ci-user-owner/.exec(job);
    expect(m, "printf ... | make ci-user-owner").not.toBeNull();
    const [, name, pw, again] = m!;
    expect(pw).toBe(again);
    expect(pw).toMatch(/^throwaway-/);
    const smoke = new RegExp(`SMOKE_LOGIN=1 SMOKE_NAME=${name} SMOKE_PASSWORD=${pw} sh scripts/prod/smoke.sh`);
    expect(job).toMatch(smoke);
    expect(job.indexOf("make ci-up")).toBeLessThan(job.indexOf("make ci-user-owner"));
    expect(job.indexOf("make ci-user-owner")).toBeLessThan(job.search(smoke));
  });
});
