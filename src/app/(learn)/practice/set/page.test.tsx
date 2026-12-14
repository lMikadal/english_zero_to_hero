import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readLesson } from "@/lib/answers/test-content";
import type { Lesson } from "@/lib/content/schema";
import { buildPracticeSet, type SetItem } from "@/lib/practice/set";
import { vocabIdsFor } from "../../day/[day]/vocab-ids";
import SetPage from "./page";

const load = vi.hoisted(() => ({ result: null as unknown, calls: [] as unknown[][] }));
const vocabIds = vi.hoisted(() => ({ last: [] as string[] }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/lib/server/practice-set", () => ({
  loadPracticeSet: async (...args: unknown[]) => {
    load.calls.push(args);
    if (load.result instanceof Error) throw load.result;
    return load.result;
  },
}));
vi.mock("@/lib/content/repo", () => ({ getVocabLookup: (ids: string[]) => { vocabIds.last = ids; return {}; } }));
vi.mock("@/components/player/PracticeSetPlayer", () => ({
  PracticeSetPlayer: ({ set, aiWriting, aiConversation }: { set: { skill: string; date: string; n: number; sections: { exercises: { id: string }[] }[] }; aiWriting?: boolean; aiConversation?: boolean }) => (
    <p>PLAYER {set.skill} {set.date} {set.n} {set.sections.flatMap((s) => s.exercises.map((e) => e.id)).join(",")} ai={String(aiWriting)} chat={String(aiConversation)}</p>
  ),
}));

const lessons: { day: number; lesson: Lesson }[] = [1, 2, 3].map((day) => ({ day, lesson: readLesson(day) }));
const ready = (items: SetItem[]) => ({ date: "2026-12-08", items, lessons });
const show = async (q: Record<string, string | string[]>) => render(await SetPage({ searchParams: Promise.resolve(q) }));

describe("practice set page", () => {
  beforeEach(() => {
    load.calls = [];
    load.result = ready(buildPracticeSet(lessons, "reading", "2026-12-08", 1));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("is not a page without one valid skill and a valid n", async () => {
    for (const q of [{}, { skill: "vocabulary" }, { skill: "Listening" }, { skill: ["reading", "reading"] }, { skill: "reading", n: "0" }, { skill: "reading", n: "100" }, { skill: "reading", n: "01" }, { skill: "reading", n: ["1", "2"] }]) {
      await expect(SetPage({ searchParams: Promise.resolve(q) })).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    }
  });

  it("plays the set of the skill and n (n defaults to 1) with the date the server chose", async () => {
    await show({ skill: "reading" });
    expect(load.calls[0].slice(1)).toEqual(["local", "reading", 1, expect.any(Date)]);
    const player = screen.getByText(/^PLAYER reading 2026-12-08 1 /);
    for (const id of ["d001-read-01", "d002-read-01", "d003-read-01"]) expect(player).toHaveTextContent(id);
    await show({ skill: "listening", n: "4" });
    expect(load.calls[1].slice(1, 4)).toEqual(["local", "listening", 4]);
  });

  it("hands the player the server's AI writing flag (docs/plans/ai-plan.md D5): off unless set up", async () => {
    for (const name of ["ANTHROPIC_API_KEY", "AI_WRITING_ENABLED", "AI_WRITING_MODEL", "AI_MONTHLY_CAP_USD", "AI_CLIENT"]) vi.stubEnv(name, "");
    await show({ skill: "reading" });
    expect(screen.getByText(/^PLAYER reading/)).toHaveTextContent("ai=false");
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_WRITING_ENABLED", "true");
    vi.stubEnv("AI_WRITING_MODEL", "claude-haiku-5-5");
    await show({ skill: "writing" });
    expect(screen.getByText(/^PLAYER writing/)).toHaveTextContent("ai=true");
    vi.unstubAllEnvs();
  });

  it("hands the player the server's AI conversation flag (conversationAvailable, PR 8): off unless set up", async () => {
    for (const name of ["ANTHROPIC_API_KEY", "AI_WRITING_ENABLED", "AI_CONVERSATION_ENABLED", "AI_WRITING_MODEL", "AI_CONVERSATION_MODEL", "AI_MONTHLY_CAP_USD", "AI_CLIENT"]) vi.stubEnv(name, "");
    await show({ skill: "speaking" });
    expect(screen.getByText(/^PLAYER speaking/)).toHaveTextContent("chat=false");
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_CONVERSATION_ENABLED", "true");
    vi.stubEnv("AI_CONVERSATION_MODEL", "claude-haiku-5-5");
    await show({ skill: "speaking", n: "2" });
    expect(screen.getAllByText(/^PLAYER speaking/).at(-1)).toHaveTextContent("ai=false chat=true");
    vi.unstubAllEnvs();
  });

  it("looks up the words of the set's lessons only", async () => {
    vocabIds.last = [];
    // writing from days 1-2 only (5 exercises, both days in the set); day 3 is finished but gives nothing to this set
    load.result = { ...ready(buildPracticeSet(lessons.slice(0, 2), "writing", "2026-12-08", 1)), lessons };
    await show({ skill: "writing" });
    expect(screen.getByText(/^PLAYER writing/)).toBeInTheDocument();
    expect([...vocabIds.last].sort()).toEqual([...new Set([...vocabIdsFor(readLesson(1)), ...vocabIdsFor(readLesson(2))])].sort());
  });

  it("says there is not enough yet when the set has fewer than 3 exercises, and links back to /practice", async () => {
    load.result = ready(buildPracticeSet(lessons.slice(0, 2), "reading", "2026-12-08", 1)); // 2 reading exercises
    const { container } = await show({ skill: "reading" });
    expect(screen.getByRole("heading", { level: 1, name: "ข้ออ่านยังไม่พอสำหรับชุดฝึก" })).toBeInTheDocument();
    expect(screen.getByText(/บทที่เรียนจบวันนี้จะเข้าชุดฝึกได้ตั้งแต่พรุ่งนี้/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "กลับไปหน้าฝึกเพิ่ม" })).toHaveAttribute("href", "/practice");
    expect(screen.queryByText(/PLAYER/)).toBeNull();
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("shows the database-error screen with a retry to the same set", async () => {
    load.result = new Error("db down");
    await show({ skill: "writing", n: "2" });
    expect(screen.getByText("เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/practice/set?skill=writing&n=2");
  });

  it("is always rendered dynamically", async () => {
    expect((await import("./page")).dynamic).toBe("force-dynamic");
  });
});
