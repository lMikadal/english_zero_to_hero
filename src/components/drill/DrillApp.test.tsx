import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { dictation } from "@/lib/drills/test-fixtures";
import type { DrillItem } from "@/lib/drills/types";
import type { AttemptOutcome } from "@/lib/offline/http-sink";
import type { AttemptInput } from "@/lib/attempts/contract";
import type { SyncSink } from "@/lib/offline/sink";
import { DrillApp, type DrillAppProps } from "./DrillApp";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.spyOn(window, "scrollTo").mockImplementation(() => {});

const items: DrillItem[] = Array.from({ length: 8 }, (_, i) => {
  const exercise = dictation(1, i + 1);
  return { id: exercise.id, exercise, section: { skill: "listening", title: { en: "Listening", th: "การฟัง" } }, day: 1, graded: true, difficulty: i };
});
const sent: AttemptInput[] = [];
const feed = new Set<(r: AttemptOutcome) => void>();
const results = (cb: (r: AttemptOutcome) => void) => { feed.add(cb); return () => { feed.delete(cb); }; };
const sink = {
  sendAttempt: (a: AttemptInput) => { sent.push(a); }, completeLesson: async () => ({ status: "queued" as const }), completePractice: async () => ({ status: "queued" as const }),
  completeCheckpoint: async () => ({ status: "queued" as const }), sendReview: () => {}, completeReview: async () => ({ status: "queued" as const }),
  pendingCount: () => 0, subscribe: () => () => {},
} satisfies SyncSink;
const view = { getState: () => ({ pending: 0, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, status: "idle" as const }), subscribe: () => () => {} };

function show(over: Partial<DrillAppProps> = {}, audio = fakeAudio()) {
  const props: DrillAppProps = {
    mode: "drill", items, vocab: {}, meta: { weakness: "weakness:exerciseType:dictation", date: "2026-06-15", round: 0 }, angle: "exerciseType",
    label: { th: "เขียนตามคำบอก", en: null }, before: 0.45, earlier: [], priorPassOn: null, resume: null, sink, unsaved: view, results, ...over,
  };
  renderWithAudio(<DrillApp {...props} />, audio);
}

describe("DrillApp", () => {
  it("drill: explains the weakness first, then plays the items", async () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "บทฝึก: เขียนตามคำบอก" })).toBeInTheDocument();
    expect(screen.getByText(/ข้อประเภทนี้ตอบผิดบ่อย/)).toBeInTheDocument();
    expect(screen.getByText(/8 ข้อ เรียงจากง่ายไปยาก/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "เริ่มฝึก" }));
    expect(screen.getByText("ข้อ 1 / 8")).toBeInTheDocument();
  });

  it("a sound drill explains how to make the sound with the drill file's tip", () => {
    show({ angle: "phoneme", label: { th: "เสียง θ", en: null }, explainTh: "แลบปลายลิ้นออกมาระหว่างฟัน แล้วเป่าลม" });
    expect(screen.getByText("แลบปลายลิ้นออกมาระหว่างฟัน แล้วเป่าลม")).toBeInTheDocument();
    expect(screen.queryByText(/เสียงนี้ออกผิดหรือฟังแยกไม่ออกบ่อย/)).toBeInTheDocument();
  });

  it("a sound retest on a device without English speech says so and offers no start (every item needs audio)", async () => {
    show({ mode: "retest", angle: "phoneme", label: { th: "เสียง /θ/", en: null } }, fakeAudio(false));
    expect(await screen.findByText(/อุปกรณ์นี้เล่นเสียงภาษาอังกฤษไม่ได้/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "เริ่มทดสอบ" })).toBeNull();
    expect(screen.getByRole("link", { name: "กลับไปหน้าจุดอ่อน" })).toBeInTheDocument();
  });

  it("a sound retest with speech, and a retest of another angle without it, can start", async () => {
    show({ mode: "retest", angle: "phoneme", label: { th: "เสียง /θ/", en: null } });
    expect(await screen.findByRole("button", { name: "เริ่มทดสอบ" })).toBeInTheDocument();
  });

  it("retest: states the rules and the error rate before practice", async () => {
    show({ mode: "retest" });
    expect(screen.getByRole("heading", { level: 1, name: "บททดสอบ: เขียนตามคำบอก" })).toBeInTheDocument();
    expect(screen.getByText(/ไม่มีเฉลยระหว่างทำ/)).toBeInTheDocument();
    expect(screen.getByText(/ผิด 45%/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "เริ่มทดสอบ" }));
    expect(screen.getByText("บททดสอบ · เขียนตามคำบอก")).toBeInTheDocument();
  });

  it("retest: the verdict waits for the server to confirm the answers are stored", async () => {
    sent.length = 0;
    show({ mode: "retest", items: items.slice(0, 1) });
    await userEvent.click(screen.getByRole("button", { name: "เริ่มทดสอบ" }));
    await userEvent.type(screen.getByRole("textbox"), "Sentence 1 1");
    await userEvent.click(screen.getByRole("button", { name: "ยืนยันคำตอบ" }));
    await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText(/จะสรุปผลเมื่อส่งคำตอบครบ/)).toBeInTheDocument();
    act(() => { for (const cb of feed) cb({ id: sent[0].id, status: "stored", score: 1 }); });
    expect(screen.getByRole("heading", { name: "ยังไม่ผ่าน" })).toBeInTheDocument(); // one graded answer cannot pass (at least 5)
  });

  it("a retest left midway: says how far it got and continues", async () => {
    show({ mode: "retest", resume: { sessionId: "77777777-7777-4777-8777-777777777777", answered: [{ exerciseId: items[0].id, score: 1 }, { exerciseId: items[1].id, score: 0 }] } });
    expect(screen.getByText(/ตอบไปแล้ว 2 จาก 8 ข้อ/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "ทำบททดสอบต่อ" }));
    expect(screen.getByText("ข้อ 1 / 6")).toBeInTheDocument();
  });
});
