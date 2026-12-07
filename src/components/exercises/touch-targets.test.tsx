// Machine check: every interactive element of every week-1 exercise carries a class that guarantees a 44px
// minimum height (min-h-11 or taller) and a class that keeps it at least 44px wide (min-w-11, w-full, flex-1 ...).
// jsdom has no layout, so this reads the class list, not a measured size; the real size is only confirmed in a
// browser (docs/FEATURE_MAP.md). The no-sound fallback ("ข้าม") and the player's own buttons are checked too.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { vocabIdsFor } from "@/app/(learn)/day/[day]/vocab-ids";
import type { Grade } from "@/lib/answers/grade";
import { weekOne } from "@/lib/answers/test-content";
import { getVocabLookup } from "@/lib/content/repo";
import type { Exercise } from "@/lib/content/schema";
import { renderExercise } from "./registry";
import { smallTargets } from "./touch-target-check";
import { LessonPlayer } from "@/components/player/LessonPlayer";
import { fakeAudio, renderWithAudio } from "./test-helpers";

const handlers = { onAnswer: () => {}, onContinue: () => {} };
const cases = weekOne.flatMap((lesson) => {
  const vocab = getVocabLookup(vocabIdsFor(lesson));
  return lesson.sections.flatMap((s) => s.exercises.map((e) => ({ e, vocab })));
});
const show = (e: Exercise, vocab: ReturnType<typeof getVocabLookup>, result?: Grade): ReactElement => <>{renderExercise(e, { ...handlers, vocab, result })}</>;

describe("touch targets", () => {
  it.each(cases.map((c) => [c.e.id, c] as const))("%s: every interactive element has a 44px minimum height class", (_id, { e, vocab }) => {
    const view = renderWithAudio(show(e, vocab));
    expect(smallTargets(view.container)).toEqual([]);
    if (e.type === "vocab_match") for (const p of e.pairs) fireEvent.click(screen.getByRole("button", { name: vocab[p.vocabId].word }));
    view.rerender(show(e, vocab, { correct: false, score: 0 }));
    expect(smallTargets(view.container)).toEqual([]);
  });

  it("covers all 13 exercise types", () => {
    expect(new Set(cases.map((c) => c.e.type)).size).toBe(13);
  });

  const SOUND = new Set(["listen_choose", "minimal_pair", "dictation", "repeat_after_me", "shadowing"]);
  const soundCases = cases.filter((c) => SOUND.has(c.e.type));
  it.each(soundCases.map((c) => [c.e.id, c] as const))("%s without sound: the fallback and its ข้าม are big enough", async (_id, { e, vocab }) => {
    const view = renderWithAudio(show(e, vocab), fakeAudio(false));
    await waitFor(() => expect(view.container.textContent).toContain("อุปกรณ์นี้"));
    expect(smallTargets(view.container)).toEqual([]);
  });

  it("sees the no-sound ข้าม button at all (the case above is not vacuous)", async () => {
    const listen = cases.find((c) => c.e.type === "listen_choose")!;
    renderWithAudio(show(listen.e, listen.vocab), fakeAudio(false));
    expect(await screen.findByRole("button", { name: "ข้าม" })).toBeInTheDocument();
  });

  it("the player's own buttons (ถัดไป, ข้าม on an unsupported step) are big enough", () => {
    const listen = cases.find((c) => c.e.id === "d001-listen-01")!;
    const roleplay = { ...listen.e, id: "d001-rp-99", type: "roleplay" } as unknown as Exercise; // no turns: not supported
    const lesson = { ...weekOne[0], sections: [{ ...weekOne[0].sections[0], exercises: [roleplay, listen.e] }] };
    const sink = { sendAttempt: () => {}, completeLesson: async () => ({ status: "queued" as const }), completePractice: async () => ({ status: "queued" as const }), completeCheckpoint: async () => ({ status: "queued" as const }), sendReview: () => {}, completeReview: async () => ({ status: "queued" as const }), pendingCount: () => 0, subscribe: () => () => {} };
    const view = renderWithAudio(<LessonPlayer lesson={lesson} vocab={listen.vocab} sink={sink} />, fakeAudio());
    expect(screen.getByText("ยังไม่รองรับ")).toBeInTheDocument();
    expect(smallTargets(view.container)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "ข้าม" }));
    fireEvent.click(screen.getByRole("radio", { name: "Sam" }));
    fireEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    expect(screen.getByRole("button", { name: "ถัดไป" })).toBeInTheDocument();
    expect(smallTargets(view.container)).toEqual([]);
  });

  it("the unsupported card has one background: the surface colour it shows today", () => {
    const listen = cases.find((c) => c.e.id === "d001-listen-01")!;
    const roleplay = { ...listen.e, id: "d001-rp-99", type: "roleplay" } as unknown as Exercise;
    const lesson = { ...weekOne[0], sections: [{ ...weekOne[0].sections[0], exercises: [roleplay] }] };
    const sink = { sendAttempt: () => {}, completeLesson: async () => ({ status: "queued" as const }), completePractice: async () => ({ status: "queued" as const }), completeCheckpoint: async () => ({ status: "queued" as const }), sendReview: () => {}, completeReview: async () => ({ status: "queued" as const }), pendingCount: () => 0, subscribe: () => () => {} };
    renderWithAudio(<LessonPlayer lesson={lesson} vocab={listen.vocab} sink={sink} />, fakeAudio());
    const card = screen.getByText("ยังไม่รองรับ").parentElement!;
    expect(card.className.split(/\s+/).filter((c) => c.startsWith("bg-"))).toEqual(["bg-surface"]);
  });

  it("self-test: small or narrow buttons, links, inputs and radios are caught; tall and wide enough ones pass", () => {
    const { container } = render(
      <div>
        <button className="px-2 text-sm">x</button>
        <a href="#x" className="h-6 w-full">y</a>
        <input className="h-10 w-full" />
        <textarea className="w-full" />
        <span role="radio" aria-checked="false" className="min-h-8 w-full" />
        <button className="min-h-11 min-w-11">ok</button>
        <button className="h-12 w-full">ok</button>
        <button className="min-h-12 flex-1">ok</button>
        <button className="min-h-1 px-2">small</button>
        <button className="min-h-11 px-2">narrow</button>
        <a href="#y" className="min-h-11 w-8">narrow</a>
      </div>,
    );
    expect(smallTargets(container)).toHaveLength(8);
  });
});
