import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { WeakPointEntry } from "@/lib/drills/overview";
import { WeakPointList, WeakPointsPracticeCard, type LabelledEntry } from "./WeakPointList";

const TODAY = "2026-06-15";
const session = (score: number, passed: boolean, localDate = "2026-06-14") => ({ sessionId: `s${score}`, completedAt: `${localDate}T05:00:00.000Z`, localDate, graded: 8, score, passed });

function entry(over: Partial<WeakPointEntry> & Pick<WeakPointEntry, "angle" | "key">, th: string, en: string | null = null): LabelledEntry {
  return {
    errorRate: 0.4, attempts: 6, status: "not_started", passedOn: null, tag: `weakness:${over.angle}:${over.key}`, recommended: false, retests: [],
    primary: "drill", secondary: null, note: null, ...over, label: { th, en },
  };
}

const points: LabelledEntry[] = [
  entry({ angle: "phoneme", key: "phoneme:th", primary: null, note: "sound" }, "เสียง θ"),
  entry({ angle: "vocab", key: "vocab:v-cat", status: "in_progress", primary: null, note: "not_enough" }, "คำว่า", "cat"),
  entry({ angle: "exerciseType", key: "dictation", recommended: true, errorRate: 0.5 }, "เขียนตามคำบอก"),
  entry({ angle: "skill", key: "listening", status: "in_progress", primary: "retest", secondary: "drill", recommended: true, retests: [session(0.625, false)] }, "ทักษะการฟัง"),
  entry({ angle: "skill", key: "writing", status: "awaiting_retest", passedOn: TODAY, primary: null, secondary: "drill", note: "tomorrow", retests: [session(0.875, true, TODAY)] }, "ทักษะการเขียน"),
];

const item = (name: RegExp) => screen.getAllByRole("listitem").find((li) => name.test(li.textContent ?? ""))!;

describe("WeakPointList", () => {
  it("shows each point's label, error rate and status, and marks today's recommendations", () => {
    render(<WeakPointList points={points} fixed={[]} />);
    const d = item(/เขียนตามคำบอก/);
    expect(within(d).getByText("ผิด 50%")).toBeInTheDocument();
    expect(within(d).getByText("ยังไม่เริ่ม")).toBeInTheDocument();
    expect(within(d).getByText("แนะนำวันนี้")).toBeInTheDocument();
    expect(within(item(/ทักษะการเขียน/)).queryByText("แนะนำวันนี้")).not.toBeInTheDocument();
  });

  it("gives the right button per status", () => {
    render(<WeakPointList points={points} fixed={[]} />);
    expect(within(item(/เขียนตามคำบอก/)).getByRole("link", { name: /ฝึก/ })).toHaveAttribute("href", "/weak-points/drill?w=weakness%3AexerciseType%3Adictation");
    const listening = item(/ทักษะการฟัง/);
    expect(within(listening).getByRole("link", { name: /ทดสอบ/ })).toHaveAttribute("href", "/weak-points/retest?w=weakness%3Askill%3Alistening");
    expect(within(listening).getByRole("link", { name: /ฝึกอีกรอบ/ })).toBeInTheDocument();
    const writing = item(/ทักษะการเขียน/);
    expect(within(writing).getByText("ผ่านบททดสอบวันนี้แล้ว ทดสอบซ้ำได้พรุ่งนี้")).toBeInTheDocument();
    expect(within(writing).queryByRole("link", { name: /^ทดสอบ/ })).not.toBeInTheDocument();
  });

  it("offers nothing to start for a sound or when there are not enough items, and says why", () => {
    render(<WeakPointList points={points} fixed={[]} />);
    const sound = item(/เสียง θ/);
    expect(within(sound).queryByRole("link")).not.toBeInTheDocument();
    expect(within(sound).getByText(/ยังไม่มีบทฝึกเรื่องเสียง/)).toBeInTheDocument();
    const cat = item(/cat/);
    expect(within(cat).queryByRole("link")).not.toBeInTheDocument();
    expect(within(cat).getByText(/ยังไม่พอ/)).toBeInTheDocument();
  });

  it("lists the scores of past retests", () => {
    render(<WeakPointList points={points} fixed={[]} />);
    expect(within(item(/ทักษะการฟัง/)).getByText(/62%/)).toBeInTheDocument();
  });

  it("lists fixed points with the label แก้ได้แล้ว", () => {
    render(<WeakPointList points={[]} fixed={[{ angle: "skill", key: "reading", tag: "weakness:skill:reading", retests: [session(1, true)], label: { th: "ทักษะการอ่าน", en: null } }]} />);
    const r = item(/ทักษะการอ่าน/);
    expect(within(r).getByText("แก้ได้แล้ว")).toBeInTheDocument();
    expect(within(r).queryByRole("link")).not.toBeInTheDocument();
  });

  it("says so when there is no weak point", () => {
    render(<WeakPointList points={[]} fixed={[]} />);
    expect(screen.getByText(/ยังไม่พบจุดอ่อน/)).toBeInTheDocument();
  });
});

describe("WeakPointsPracticeCard", () => {
  it("shows today's recommended points (at most 2) and a link to the list", () => {
    render(<WeakPointsPracticeCard points={points} />);
    expect(screen.getByText("เขียนตามคำบอก")).toBeInTheDocument();
    expect(screen.getByText("ทักษะการฟัง")).toBeInTheDocument();
    expect(screen.queryByText("ทักษะการเขียน")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /จุดอ่อนทั้งหมด/ })).toHaveAttribute("href", "/weak-points");
  });

  it("is a plain note when nothing is weak", () => {
    render(<WeakPointsPracticeCard points={[]} />);
    expect(screen.getByText(/ยังไม่พบจุดอ่อน/)).toBeInTheDocument();
  });
});
