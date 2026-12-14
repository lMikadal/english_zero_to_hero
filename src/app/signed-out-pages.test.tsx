// @vitest-environment node
// docs/plans/login-plan.md E: a page whose session ended between the proxy and the page (deleted by user-password on
// another machine, expired that very second) must send the learner to /login, never show "cannot reach the database".
// Settings, /today and the (learn) layout stand for every page (the source check in page-errors.test.ts covers the rest).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotSignedInError } from "@/lib/auth/errors";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/server/current-user", () => ({
  getCurrentUserId: async () => {
    throw new NotSignedInError();
  },
  getSignedInLearner: async () => {
    throw new NotSignedInError();
  },
}));

async function redirectOf(run: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await run();
  } catch (e) {
    return (e as { digest?: string }).digest;
  }
  return undefined;
}

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

describe("a signed-out page goes to /login, not to the database error screen", () => {
  it("/settings", async () => {
    const { default: SettingsPage } = await import("./(main)/settings/page");
    expect(await redirectOf(() => SettingsPage())).toMatch(/^NEXT_REDIRECT;replace;\/login\?next=%2Fsettings;307;/);
  });
  it("/today", async () => {
    const { default: TodayPage } = await import("./today/page");
    expect(await redirectOf(() => TodayPage())).toMatch(/^NEXT_REDIRECT;replace;\/login\?next=%2Ftoday;307;/);
  });
  it("the (learn) layout", async () => {
    const { default: LearnLayout } = await import("./(learn)/layout");
    expect(await redirectOf(() => LearnLayout({ children: null }))).toMatch(/^NEXT_REDIRECT;replace;\/login/);
  });
  it("home", async () => {
    const { default: Home } = await import("./(main)/page");
    expect(await redirectOf(() => Home())).toMatch(/^NEXT_REDIRECT;replace;\/login(\?|;)/);
  });
});
