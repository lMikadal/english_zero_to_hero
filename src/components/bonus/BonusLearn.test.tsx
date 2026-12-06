import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { smallTargets } from "@/components/exercises/touch-target-check";
import type { BonusLearnWord, LearnBonusResponse } from "@/lib/bonus/contract";
import type { CompleteResult } from "@/lib/offline/sink";
import { BonusLearn } from "./BonusLearn";

const WORDS: BonusLearnWord[] = [
  { vocabId: "v-afraid", word: "afraid", ipa: "/əˈfreɪd/", th: "หวาดกลัว", example: { en: "My little brother is afraid of big dogs.", th: "น้องชายของฉันกลัวหมาตัวใหญ่" } },
  { vocabId: "v-become", word: "become", ipa: "/bɪˈkʌm/", th: "กลายเป็น", example: null },
];
const NOW = new Date("2026-11-28T10:00:00.000Z");
const ID = "7b0f6f4e-5c1b-4f55-9a43-0d1c2e3f4a5b";
const done: CompleteResult<LearnBonusResponse> = { status: "done", response: { level: "A1", created: 4, learned: 2, total: 100 } };

function setup(result: CompleteResult<LearnBonusResponse> | Error = done) {
  const learnBonus = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  const view = render(<BonusLearn level="A1" words={WORDS} sink={{ learnBonus }} now={() => NOW} newId={() => ID} />);
  return { learnBonus, ...view };
}
const finish = async () => {
  await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
  await userEvent.click(screen.getByRole("button", { name: "เรียนครบแล้ว บันทึก" }));
};

describe("BonusLearn (/bonus)", () => {
  it("one word at a time: the English word, IPA, a listen button, the Thai meaning and the example with its Thai", () => {
    const { container } = setup();
    expect(screen.getByRole("heading", { level: 1, name: "ชุดคำเสริม A1" })).toBeInTheDocument();
    expect(screen.getByText("คำที่ 1 / 2")).toBeInTheDocument();
    const word = screen.getByText("afraid");
    expect(word).toHaveAttribute("lang", "en");
    expect(screen.getByText("/əˈfreɪd/")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ฟัง" })).toBeInTheDocument();
    expect(screen.getByText("หวาดกลัว")).toBeInTheDocument();
    expect(screen.getByText("My little brother is afraid of big dogs.")).toHaveAttribute("lang", "en");
    expect(screen.getByText("น้องชายของฉันกลัวหมาตัวใหญ่")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ออก กลับไปหน้าฝึกเพิ่ม" })).toHaveAttribute("href", "/practice");
    expect(smallTargets(container)).toEqual([]);
  });

  it("a headword with two entries: the part of speech in Thai under the word", () => {
    const words: BonusLearnWord[] = [{ vocabId: "v-address-verb", word: "address", ipa: "/əˈdres/", th: "กล่าวปราศรัย", example: null, pos: "verb" }, WORDS[1]];
    render(<BonusLearn level="B2" words={words} sink={{ learnBonus: vi.fn() }} now={() => NOW} newId={() => ID} />);
    expect(screen.getByText("address")).toHaveAttribute("lang", "en");
    expect(screen.getByText("คำกริยา")).toBeInTheDocument();
  });

  it("no label for a word with one entry", () => {
    setup();
    expect(screen.queryByText(/^คำ(นาม|กริยา|คุณศัพท์)$/)).toBeNull();
  });

  it("ถัดไป moves on; the last word's button saves the whole batch once, with the request id, the level and the time", async () => {
    const { learnBonus } = setup();
    await userEvent.click(screen.getByRole("button", { name: "ถัดไป" }));
    expect(screen.getByText("คำที่ 2 / 2")).toBeInTheDocument();
    expect(screen.getByText("become")).toBeInTheDocument();
    expect(learnBonus).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "เรียนครบแล้ว บันทึก" }));
    expect(learnBonus).toHaveBeenCalledTimes(1);
    expect(learnBonus).toHaveBeenCalledWith({ id: ID, level: "A1", vocabIds: ["v-afraid", "v-become"], learnedAt: NOW.toISOString() });
    expect(await screen.findByRole("heading", { level: 1, name: "เรียนคำใหม่ 2 คำแล้ว" })).toBeInTheDocument();
    expect(await screen.findByText("ชุด A1 เรียนแล้ว 2 / 100 คำ · คำเหล่านี้จะเข้าคิวทวนคำศัพท์ตั้งแต่พรุ่งนี้")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "กลับไปหน้าฝึกเพิ่ม" })).toHaveAttribute("href", "/practice");
  });

  it("offline: says it will be saved when online (the queue keeps the request)", async () => {
    setup({ status: "queued" });
    await finish();
    expect(await screen.findByText("จะบันทึกเมื่อออนไลน์")).toBeInTheDocument();
  });

  it("a locked deck (409) and another refusal are explained; nothing to retry", async () => {
    setup({ status: "rejected", code: 409, error: "locked_deck" });
    await finish();
    expect(await screen.findByRole("alert")).toHaveTextContent("ชุดนี้ยังไม่เปิด");
    expect(screen.queryByRole("button", { name: "ลองอีกครั้ง" })).toBeNull();
  });

  it("an error lets the learner retry with the SAME request id", async () => {
    const { learnBonus } = setup(new Error("boom"));
    await finish();
    expect(await screen.findByRole("alert")).toHaveTextContent("บันทึกไม่สำเร็จ");
    await userEvent.click(screen.getByRole("button", { name: "ลองอีกครั้ง" }));
    expect(learnBonus).toHaveBeenCalledTimes(2);
    expect((learnBonus.mock.calls as unknown as [{ id: string }][]).map(([r]) => r.id)).toEqual([ID, ID]);
  });

  it("no word left: says so and links back", () => {
    render(<BonusLearn level={null} words={[]} sink={{ learnBonus: vi.fn() }} now={() => NOW} newId={() => ID} />);
    expect(screen.getByRole("heading", { level: 1, name: "ชุดคำเสริม" })).toBeInTheDocument();
    expect(screen.getByText("ตอนนี้ไม่มีคำใหม่ให้เรียน")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "กลับไปหน้าฝึกเพิ่ม" })).toHaveAttribute("href", "/practice");
  });

  it("a batch still waiting in the offline queue: the same words are not offered again, the queued state is shown", () => {
    const learnBonus = vi.fn();
    render(<BonusLearn level="A1" words={WORDS} sink={{ learnBonus }} now={() => NOW} newId={() => ID} pendingSave />);
    expect(screen.getByText("จะบันทึกเมื่อออนไลน์")).toBeInTheDocument();
    expect(screen.queryByText("afraid")).toBeNull();
    expect(screen.queryByRole("button", { name: "ถัดไป" })).toBeNull();
    expect(screen.getByRole("link", { name: "กลับไปหน้าฝึกเพิ่ม" })).toHaveAttribute("href", "/practice");
  });
});
