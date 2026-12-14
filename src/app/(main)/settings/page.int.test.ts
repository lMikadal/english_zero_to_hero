// @vitest-environment node
// /settings against a real Postgres, signed in through a real session (docs/plans/login-plan.md G, M4): the owner sees
// the household's AI spend and each learner's; a learner who is not the owner gets a page whose HTML holds their own
// figures only, never another learner's name, spend or counts, nor the household total. The AI is "on" with a fake key;
// nothing here calls the API.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { aiCalls } from "@/db/schema";
import { cleanDatabase, connectTestDb, testDatabaseUrl } from "@/db/test-utils";
import { testSession } from "@/lib/server/test-helpers";

const jar = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "ezh_session" && jar.token ? { name: n, value: jar.token } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/navigation")>()), useRouter: () => ({ refresh: () => {}, replace: () => {} }) }));

const { default: SettingsPage } = await import("./page");
const { sql, db } = connectTestDb();

const OWNER_COST = 777_777; // $0.78
const PLOY_COST = 30_000; // $0.03
const REMOVED_COST = 4_440_000; // $4.44

async function call(userId: string | null, feature: "writing" | "conversation", cost: number) {
  const at = new Date(Date.now() - 60_000);
  await db.insert(aiCalls).values({ userId, feature, model: "claude-haiku-5-5", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, costMicroUsd: cost, outcome: "ok", createdAt: at, finishedAt: at });
}

/** The page's HTML, and its text without tags (Latin words sit in their own lang="en" spans). */
async function page(): Promise<{ html: string; text: string }> {
  const html = renderToStaticMarkup(createElement("div", null, await SettingsPage()));
  return { html, text: html.replace(/<[^>]+>/g, "") };
}

let ownerToken: string;
let ployToken: string;

beforeAll(() => {
  // the page uses the app's own client (getDb), which reads DATABASE_URL: point it at the test database.
  process.env.DATABASE_URL = testDatabaseUrl();
});
beforeEach(async () => {
  await cleanDatabase(sql);
  for (const [k, v] of Object.entries({ ANTHROPIC_API_KEY: "test-key-not-real", AI_WRITING_ENABLED: "true", AI_WRITING_MODEL: "claude-haiku-5-5", AI_CONVERSATION_ENABLED: "", AI_CONVERSATION_MODEL: "", AI_MONTHLY_CAP_USD: "5", AI_CLIENT: "" })) vi.stubEnv(k, v);
  ownerToken = await testSession(db, { name: "Pimchanok" });
  ployToken = await testSession(db, { userId: "ploy", name: "Ploy", owner: false });
  await call("local", "writing", OWNER_COST);
  await call("local", "conversation", 0);
  await call("ploy", "conversation", PLOY_COST);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await cleanDatabase(sql);
  await closeDb();
  await sql.end();
});

describe("/settings: the AI spend block per signed-in learner", () => {
  it("the owner: the household total, one line per learner, the cap and what is left", async () => {
    jar.token = ownerToken;
    const { text } = await page();
    expect(text).toContain("ทั้งบ้านใช้ไปเดือนนี้ $0.81");
    expect(text).toContain("Pimchanok: $0.78, ตรวจงานเขียน 1 ครั้ง, คุยกับ AI 1 รอบ");
    expect(text).toContain("Ploy: $0.03, ตรวจงานเขียน 0 ครั้ง, คุยกับ AI 1 รอบ");
    expect(text).toContain("วงเงินของแอป $5.00 เหลือ $4.19");
  });

  it("a learner who is not the owner: own figures and the shared-cap line; no name, spend or count of anyone else, no household figure", async () => {
    await call(null, "writing", REMOVED_COST);
    jar.token = ployToken;
    const { html, text } = await page();
    expect(text).toContain("คุณใช้ไปเดือนนี้ $0.03");
    expect(text).toContain("คุยกับ AI 1 รอบ");
    expect(text).toContain("ตรวจงานเขียน 0 ครั้ง");
    expect(text).toContain("วงเงินของแอปใช้ร่วมกันทั้งบ้าน");
    for (const leak of ["Pimchanok", "$0.78", "$0.81", "$5.25", "$5.00", "ทั้งบ้านใช้ไป", "ผู้เรียนที่ลบแล้ว", "$4.44", "ตรวจงานเขียน 1 ครั้ง", "เหลือ $"]) {
      expect(html, leak).not.toContain(leak);
      expect(text, leak).not.toContain(leak);
    }
  });

  it("the shared cap reached by the owner's spend: the learner sees the cap-reached text, still without any amount but their own", async () => {
    await call("local", "writing", 5_000_000);
    jar.token = ployToken;
    const { html, text } = await page();
    expect(text).toContain("ถึงวงเงินเดือนนี้แล้ว");
    expect(text).toContain("คุณใช้ไปเดือนนี้ $0.03");
    for (const leak of ["Pimchanok", "$5.78", "$5.81", "$5.00"]) expect(html, leak).not.toContain(leak);
    jar.token = ownerToken;
    expect((await page()).text).toContain("ถึงวงเงินเดือนนี้แล้ว");
  });
});
