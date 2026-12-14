import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DrillPageData } from "@/lib/server/drill-session";
import DrillPage from "./page";
import RetestPage from "../retest/page";

const query = vi.hoisted(() => ({ result: null as unknown as DrillPageData | Error, calls: [] as unknown[][] }));
const notFound = vi.hoisted(() => vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }));
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/navigation")>()), notFound, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/lib/server/drill-session", () => ({
  getDrillPage: async (...args: unknown[]) => {
    query.calls.push(args);
    if (query.result instanceof Error) throw query.result;
    return query.result;
  },
}));
vi.mock("@/lib/content/repo", () => ({ getVocabLookup: () => ({}) }));
vi.mock("@/components/drill/DrillApp", () => ({ DrillApp: (p: { mode: string; items: unknown[] }) => <p>APP {p.mode} {p.items.length}</p> }));

const TAG = "weakness:exerciseType:dictation";
const params = (w: string | string[] | undefined) => ({ searchParams: Promise.resolve(w === undefined ? {} : { w }) });
const blocked = (reason: Extract<DrillPageData, { kind: "blocked" }>["reason"]): DrillPageData => ({ kind: "blocked", reason, tag: TAG, label: { th: "เขียนตามคำบอก", en: null } });

describe("drill and retest pages", () => {
  beforeEach(() => {
    query.calls = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("are not pages without one readable weakness tag", async () => {
    for (const w of [undefined, "dictation", [TAG, TAG]]) {
      await expect(DrillPage(params(w))).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });

  it("asks for the drill or the retest of that weakness and plays it", async () => {
    query.result = {
      kind: "ready", mode: "drill", tag: TAG, label: { th: "เขียนตามคำบอก", en: null }, angle: "exerciseType", items: [], vocabIds: [],
      meta: { weakness: TAG, date: "2026-06-15", round: 0 }, before: 0.4, earlier: [], priorPassOn: null, resume: null, explainTh: null,
    };
    render(await DrillPage(params(TAG)));
    expect(screen.getByText("APP drill 0")).toBeInTheDocument();
    expect(query.calls[0].slice(3)).toEqual([{ angle: "exerciseType", key: "dictation" }, "drill"]);
    render(await RetestPage(params(TAG)));
    expect(query.calls[1].slice(3)).toEqual([{ angle: "exerciseType", key: "dictation" }, "retest"]);
  });

  it("says in Thai why nothing can start, with no start button", async () => {
    const cases: [Extract<DrillPageData, { kind: "blocked" }>["reason"], RegExp][] = [
      ["sound", /ยังไม่มีบทฝึกเรื่องเสียง/],
      ["not_enough", /ยังไม่พอ/],
      ["tomorrow", /ทดสอบซ้ำได้พรุ่งนี้/],
      ["fixed", /แก้ได้แล้ว/],
      ["not_weak", /ตอนนี้ไม่ใช่จุดอ่อน/],
      ["new_today", /พร้อมพรุ่งนี้/],
    ];
    for (const [reason, text] of cases) {
      query.result = blocked(reason);
      const { unmount } = render(await RetestPage(params(TAG)));
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.getByRole("link", { name: "กลับไปหน้าจุดอ่อน" })).toHaveAttribute("href", "/weak-points");
      unmount();
    }
  });

  it("shows the database error screen when it cannot read", async () => {
    query.result = new Error("down");
    render(await DrillPage(params(TAG)));
    expect(screen.getByRole("link", { name: /ลองใหม่/ })).toHaveAttribute("href", `/weak-points/drill?w=${encodeURIComponent(TAG)}`);
  });
});
