import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WordDetail } from "@/lib/words/server";
import Page from "./page";

const getWordDetail = vi.hoisted(() => vi.fn());
const getGate = vi.hoisted(() => vi.fn());
const notFound = vi.hoisted(() => vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }));
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/navigation")>()), notFound, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/db/client", () => ({ getDb: () => ({ marker: "db" }) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/lib/words/server", () => ({ getWordDetail }));
vi.mock("../../access", () => ({ getGate }));

const RING: WordDetail = {
  id: "v-ring", word: "ring", pos: "verb", ipa: { us: "/rɪŋ/", uk: "/rɪŋ/" }, th: "(กริ่ง) ดัง", topics: ["communication", "home"],
  examples: [{ en: "The phone is ringing.", th: "โทรศัพท์กำลังดัง" }],
  collocations: ["ring a bell"], forms: { past: "rang", pastParticiple: "rung", gradable: "no" },
  list: "3000", level: "A2", status: "learning", nextReview: { date: "2026-12-09", dueNow: false }, origin: { kind: "course", day: 120 },
};
const show = async (id = "v-ring") => render(await Page({ params: Promise.resolve({ id }) }));
const row = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling;

describe("word detail page /words/[id]", () => {
  beforeEach(() => {
    getWordDetail.mockReset();
    getGate.mockReset();
    notFound.mockClear();
    getWordDetail.mockResolvedValue(RING);
    getGate.mockResolvedValue({ currentDay: 130, blocking: null, playableDay: 130 });
  });

  it("the word, its part of speech in Thai, IPA US and UK, listen buttons, the Thai gloss, and a way back to /words", async () => {
    await show();
    expect(getWordDetail).toHaveBeenCalledWith({ marker: "db" }, "local", "v-ring", expect.any(Date));
    expect(screen.getByRole("heading", { level: 1, name: "ring" })).toHaveAttribute("lang", "en");
    expect(screen.getByText("คำกริยา")).toBeInTheDocument();
    expect(screen.getByText("US")).toBeInTheDocument();
    expect(screen.getByText("UK")).toBeInTheDocument();
    expect(screen.getAllByText("/rɪŋ/")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "ฟัง" })).toBeInTheDocument();
    expect(screen.getByText("(กริ่ง) ดัง")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "กลับไปคลังคำ" })).toHaveAttribute("href", "/words");
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("level, status, next review in Thai, topics and the day that teaches it (a link when the learner may open it)", async () => {
    await show();
    expect(row("ระดับ")).toHaveTextContent("A2");
    expect(row("สถานะ")).toHaveTextContent("กำลังเรียน");
    expect(row("ทวนครั้งถัดไป")).toHaveTextContent("9 ธ.ค. 2569");
    expect(row("หมวด")).toHaveTextContent("การสื่อสาร, บ้าน");
    expect(within(row("สอนใน") as HTMLElement).getByRole("link", { name: "บทเรียนวันที่ 120" })).toHaveAttribute("href", "/day/120");
  });

  it("examples with Thai, collocations and forms (labels in Thai, checker notes left out)", async () => {
    await show();
    const examples = screen.getByRole("region", { name: "ตัวอย่างประโยค" });
    expect(within(examples).getByText("The phone is ringing.")).toHaveAttribute("lang", "en");
    expect(within(examples).getByText("โทรศัพท์กำลังดัง")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "คำที่มักใช้คู่กัน" })).getByText("ring a bell")).toHaveAttribute("lang", "en");
    const forms = screen.getByRole("region", { name: "รูปคำ" });
    expect(within(forms).getByText("rang")).toHaveAttribute("lang", "en");
    expect(within(forms).getByText("ช่อง 3")).toBeInTheDocument();
    expect(within(forms).queryByText("no")).toBeNull();
  });

  it("a day the learner may not open yet is plain text, not a link", async () => {
    getGate.mockResolvedValue({ currentDay: 31, blocking: 30, playableDay: 30 });
    getWordDetail.mockResolvedValue({ ...RING, origin: { kind: "course", day: 31 } });
    await show();
    expect(row("สอนใน")).toHaveTextContent("บทเรียนวันที่ 31 (ยังไม่ปลดล็อก)");
    expect(within(row("สอนใน") as HTMLElement).queryByRole("link")).toBeNull();
  });

  it("a bonus word names its deck; no card: no next review row; due now says so", async () => {
    getWordDetail.mockResolvedValue({ ...RING, status: "not_started", nextReview: null, origin: { kind: "bonus", level: "A1" }, collocations: [], forms: {} });
    await show();
    expect(row("มาจาก")).toHaveTextContent("ชุดคำเสริม A1");
    expect(screen.queryByText("ทวนครั้งถัดไป")).toBeNull();
    expect(screen.queryByRole("region", { name: "รูปคำ" })).toBeNull();
    expect(screen.queryByRole("region", { name: "คำที่มักใช้คู่กัน" })).toBeNull();
  });

  it("a card that is due shows ถึงกำหนดทวนแล้ว; a word outside Oxford shows the course's estimated level", async () => {
    getWordDetail.mockResolvedValue({ ...RING, list: "none", level: "A1", nextReview: { date: "2026-12-06", dueNow: true } });
    await show();
    expect(row("ทวนครั้งถัดไป")).toHaveTextContent("ถึงกำหนดทวนแล้ว");
    expect(row("ระดับ")).toHaveTextContent("นอก Oxford 3000 (หลักสูตรประเมินว่า A1)");
  });

  it("an unknown id is the normal not-found page", async () => {
    getWordDetail.mockResolvedValue(null);
    await expect(show("v-nothing")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });

  it("a database error shows the error screen with a retry link to the word", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    getWordDetail.mockRejectedValue(new Error("db down"));
    await show();
    expect(screen.getByRole("alert")).toHaveTextContent("เชื่อมต่อฐานข้อมูลไม่ได้");
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/words/v-ring");
    err.mockRestore();
  });
});
