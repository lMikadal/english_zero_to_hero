import { conversationAvailable } from "@/lib/ai/conversation/available";
import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage, { dynamic } from "./page";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined, speed: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => {
      const value = n === "ezh-theme" ? jar.value : n === "ezh-speed" ? jar.speed : undefined;
      return value ? { name: n, value } : undefined;
    },
  }),
}));
const profile = vi.hoisted(() => ({ accent: "us" as "us" | "uk" | Error }));
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/navigation")>()), useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
const learner = vi.hoisted(() => ({ error: null as Error | null, calls: 0, who: { id: "local", name: "Pim", isOwner: true } }));
vi.mock("@/lib/server/current-user", () => ({
  getCurrentUserId: async () => {
    learner.calls++;
    if (learner.error) throw learner.error;
    return learner.who?.id ?? "local";
  },
  // the account card (login PR 4): the same session read, cached per render in the real module
  getSignedInLearner: async () => {
    if (learner.error) throw learner.error;
    return learner.who;
  },
}));
const spend = vi.hoisted(() => ({ result: null as unknown, calls: [] as unknown[][] }));
vi.mock("@/lib/ai/spend-summary", () => ({
  getAiSpendSummary: async (...args: unknown[]) => {
    spend.calls.push(args);
    if (spend.result instanceof Error) throw spend.result;
    return spend.result;
  },
}));
const zeroFeature = { costMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0 };
const zeroMonth = { start: new Date(0), end: new Date(0), totalMicroUsd: 0, calls: 0, failedCalls: 0, unfinishedCalls: 0, writing: zeroFeature, conversation: zeroFeature, eval: zeroFeature };
const spendSummary = (over: Record<string, unknown> = {}) => ({ view: "household", learners: [{ kind: "owner", name: "Pim", costMicroUsd: 0, writingCalls: 0, conversationCalls: 0 }], thisMonth: zeroMonth, lastMonth: zeroMonth, capMicroUsd: null, leftMicroUsd: null, capReached: false, hasAnyCalls: false, ...over });
vi.mock("@/db/queries/progress", () => ({
  getProfile: async () => {
    if (profile.accent instanceof Error) throw profile.accent;
    return { accent: profile.accent };
  },
}));

describe("Settings page", () => {
  beforeEach(() => {
    jar.value = undefined;
    jar.speed = undefined;
    profile.accent = "us";
    spend.result = spendSummary();
    spend.calls = [];
    learner.error = null;
    learner.calls = 0;
    learner.who = { id: "local", name: "Pim", isOwner: true };
    for (const name of ["ANTHROPIC_API_KEY", "AI_WRITING_ENABLED", "AI_CONVERSATION_ENABLED", "AI_WRITING_MODEL", "AI_CONVERSATION_MODEL", "AI_MONTHLY_CAP_USD", "AI_CLIENT"]) {
      vi.stubEnv(name, "");
    }
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("one quiet line says the AI features are not set up when there is no key (no button, no key field)", async () => {
    const { container } = render(await SettingsPage());
    const line = screen.getByText(/ยังไม่ได้ตั้งค่า/).closest("p")!;
    expect(line).toHaveTextContent("AI: ยังไม่ได้ตั้งค่า ตรวจงานเขียนปิดอยู่ ฝึกสนทนาปิดอยู่");
    expect(line.querySelector('[lang="en"]')).toHaveTextContent("AI");
    expect(container.querySelectorAll("input:not([type=radio])")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /AI|คีย์/ })).toBeNull();
  });

  it("says which feature is on, from the server's settings, and never shows the key or the model", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_WRITING_ENABLED", "true");
    vi.stubEnv("AI_WRITING_MODEL", "claude-haiku-5-5");
    const { container } = render(await SettingsPage());
    expect(screen.getByText(/ตรวจงานเขียนเปิดอยู่/).closest("p")).toHaveTextContent("AI: ตรวจงานเขียนเปิดอยู่ ฝึกสนทนาปิดอยู่");
    expect(container.textContent).not.toContain("test-key-not-real");
    expect(container.textContent).not.toContain("claude-haiku");
  });

  describe("this month's AI spend (docs/plans/ai-plan.md 3.13)", () => {
    const writingOn = () => {
      vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
      vi.stubEnv("AI_WRITING_ENABLED", "true");
      vi.stubEnv("AI_WRITING_MODEL", "claude-haiku-5-5");
    };

    it("nothing configured and no ai_calls row: the page is exactly as before (the AI status line is the last thing)", async () => {
      const { container } = render(await SettingsPage());
      expect(screen.queryByRole("region", { name: "ค่าใช้จ่าย AI" })).toBeNull();
      expect(container.textContent).not.toContain("ใช้ไปเดือนนี้");
      expect(container.querySelector("main")!.lastElementChild).toHaveTextContent(/^AI: ยังไม่ได้ตั้งค่า/);
    });

    it("a key without any feature on and no rows: still hidden", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
      render(await SettingsPage());
      expect(screen.queryByRole("region", { name: "ค่าใช้จ่าย AI" })).toBeNull();
    });

    it("a feature on: the block sits right under the status line, read for this learner now, with the app cap of the environment", async () => {
      writingOn();
      vi.stubEnv("AI_MONTHLY_CAP_USD", "2");
      spend.result = spendSummary({ capMicroUsd: 2_000_000, leftMicroUsd: 2_000_000 });
      const before = Date.now();
      const { container } = render(await SettingsPage());
      const region = screen.getByRole("region", { name: "ค่าใช้จ่าย AI" });
      expect(region).toHaveTextContent("ใช้ไปเดือนนี้ $0.00");
      expect(region).toHaveTextContent("วงเงินของแอป $2.00 เหลือ $2.00");
      expect(container.querySelector("main")!.lastElementChild).toBe(region);
      expect(region.previousElementSibling).toHaveTextContent(/^AI: ตรวจงานเขียนเปิดอยู่/);
      const [, viewer, now, config] = spend.calls[0] as [unknown, { id: string; isOwner: boolean }, Date, { monthlyCapUsd: number | null }];
      expect(viewer).toEqual({ id: "local", isOwner: true });
      expect(now.getTime()).toBeGreaterThanOrEqual(before);
      expect(config.monthlyCapUsd).toBe(2);
    });

    it("the summary is read for the signed-in learner as the server knows them: a learner who is not the owner is asked as such", async () => {
      writingOn();
      learner.who = { id: "ploy", name: "Ploy", isOwner: false };
      spend.result = { view: "learner", thisMonth: zeroMonth, lastMonth: zeroMonth, capSet: false, capReached: false, hasAnyCalls: false };
      render(await SettingsPage());
      expect(spend.calls).toHaveLength(1);
      expect(spend.calls[0][1]).toEqual({ id: "ploy", isOwner: false });
      expect(screen.getByRole("region", { name: "ค่าใช้จ่าย AI" })).toHaveTextContent("คุณใช้ไปเดือนนี้ $0.00");
    });

    it("signed in but the account row is gone (no name, no owner flag): the spend is not read", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      writingOn();
      learner.who = null as unknown as typeof learner.who;
      render(await SettingsPage());
      expect(spend.calls).toHaveLength(0);
      expect(screen.getByRole("region", { name: "ค่าใช้จ่าย AI" })).toHaveTextContent("อ่านยอดใช้ AI ไม่ได้ในตอนนี้");
      error.mockRestore();
    });

    it("nothing configured but rows exist (e.g. the eval, or a feature turned off later): the block is shown", async () => {
      spend.result = spendSummary({ hasAnyCalls: true });
      render(await SettingsPage());
      expect(screen.getByRole("region", { name: "ค่าใช้จ่าย AI" })).toHaveTextContent("ใช้ไปเดือนนี้");
    });

    it("asks for the learner once; when that fails, neither read runs, nothing is left unhandled and the page still renders", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const unhandled = vi.fn();
      process.on("unhandledRejection", unhandled);
      try {
        writingOn();
        render(await SettingsPage());
        expect(learner.calls).toBe(1);
        cleanup();
        learner.error = new Error("db down");
        learner.calls = 0;
        spend.calls = [];
        render(await SettingsPage());
        await new Promise((r) => setTimeout(r, 0));
        expect(learner.calls).toBe(1);
        expect(spend.calls).toHaveLength(0);
        expect(screen.getByText(/อ่านค่าสำเนียงไม่ได้/)).toBeInTheDocument();
        expect(screen.getByRole("region", { name: "ค่าใช้จ่าย AI" })).toHaveTextContent("อ่านยอดใช้ AI ไม่ได้ในตอนนี้");
        expect(unhandled).not.toHaveBeenCalled();
      } finally {
        process.off("unhandledRejection", unhandled);
        error.mockRestore();
      }
    });

    it("the ledger cannot be read: one line when a feature is on, nothing when none is; the rest of the page still works", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      spend.result = new Error("db down");
      const first = render(await SettingsPage());
      expect(screen.queryByRole("region", { name: "ค่าใช้จ่าย AI" })).toBeNull();
      first.unmount();
      writingOn();
      render(await SettingsPage());
      expect(screen.getByRole("region", { name: "ค่าใช้จ่าย AI" })).toHaveTextContent("อ่านยอดใช้ AI ไม่ได้ในตอนนี้");
      expect(screen.getByRole("radiogroup", { name: "ธีม" })).toBeInTheDocument();
      error.mockRestore();
    });
  });

  it.each([
    ["no key", {}],
    ["key, switch on, no model", { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_ENABLED: "true" }],
    ["key, model, switch off", { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_MODEL: "claude-haiku-5-5" }],
    ["on", { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_ENABLED: "true", AI_CONVERSATION_MODEL: "claude-haiku-5-5" }],
    ["on but a bad shared setting", { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_ENABLED: "true", AI_CONVERSATION_MODEL: "claude-haiku-5-5", AI_MONTHLY_CAP_USD: "lots" }],
  ] as const)("the conversation part of the line is exactly what the roleplay screens use (conversationAvailable): %s", async (_name, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    render(await SettingsPage());
    const line = screen.getByText(/ฝึกสนทนา/).closest("p")!;
    expect(/ฝึกสนทนาเปิดอยู่/.test(line.textContent ?? "")).toBe(conversationAvailable(process.env));
  });

  it("has the accent of the learner's profile and the listening speed of this device", async () => {
    profile.accent = "uk";
    jar.speed = "slow";
    render(await SettingsPage());
    expect(screen.getByRole("radiogroup", { name: "สำเนียงเสียงอ่าน" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "อังกฤษ" })).toBeChecked();
    expect(screen.getByRole("radiogroup", { name: "ความเร็วของปุ่มฟัง" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "ช้าลงเล็กน้อย" })).toBeChecked();
  });

  it("when the profile cannot be read, only the accent choice is left out", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    profile.accent = new Error("db down");
    render(await SettingsPage());
    expect(screen.queryByRole("radiogroup", { name: "สำเนียงเสียงอ่าน" })).toBeNull();
    expect(screen.getByText(/อ่านค่าสำเนียงไม่ได้/)).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "ธีม" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "ความเร็วของปุ่มฟัง" })).toBeInTheDocument();
    error.mockRestore();
  });

  it("has the title as h1, the theme picker, and no redundant back link (the main nav is in the layout)", async () => {
    render(await SettingsPage());
    expect(screen.getByRole("heading", { level: 1, name: "ตั้งค่า" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "ธีม" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /กลับ/ })).not.toBeInTheDocument();
  });

  it("links to the install guide (the only link on the page)", async () => {
    render(await SettingsPage());
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/install");
    expect(links[0]).toHaveTextContent("วิธีติดตั้งแอปลงหน้าจอโฮม");
  });

  it("keeps Thai out of lang=en and every Latin text under lang=en", async () => {
    const { container } = render(await SettingsPage());
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("has the waiting-queue card, absent while nothing waits", async () => {
    const { PendingQueueCard } = await import("@/components/settings/PendingQueueCard");
    const page = (await SettingsPage()) as unknown as { props: { children: { type: unknown }[] } };
    expect(page.props.children.some((c) => c && c.type === PendingQueueCard)).toBe(true);
    render(await SettingsPage());
    expect(screen.queryByRole("region", { name: "รายการที่รอส่ง" })).toBeNull();
  });

  it("tells the waiting-queue card whether this learner is the owner (only the owner may drop another learner's answers)", async () => {
    const { PendingQueueCard } = await import("@/components/settings/PendingQueueCard");
    const page = (await SettingsPage()) as unknown as { props: { children: { type: unknown; props: { isOwner?: boolean } }[] } };
    expect(page.props.children.find((c) => c && c.type === PendingQueueCard)?.props.isOwner).toBe(true);
  });

  it("is rendered on every request (the AI status comes from the server's environment, never baked in at build time)", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("defaults to ตามเครื่อง without a cookie", async () => {
    render(await SettingsPage());
    expect(screen.getByRole("radio", { name: "ตามเครื่อง" })).toBeChecked();
  });

  it("shows the stored choice from the cookie", async () => {
    jar.value = "dark";
    render(await SettingsPage());
    expect(screen.getByRole("radio", { name: "มืด" })).toBeChecked();
  });

  it("ignores a garbage cookie", async () => {
    jar.value = "neon";
    render(await SettingsPage());
    expect(screen.getByRole("radio", { name: "ตามเครื่อง" })).toBeChecked();
  });
});
