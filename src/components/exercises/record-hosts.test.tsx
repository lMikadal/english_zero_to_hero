// Which exercises carry the "อัดเสียงของฉัน" block (src/components/recording/RecordCompare.tsx), and that recording never
// changes the answer. The block itself is tested in RecordCompare.test.tsx.
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Exercise } from "@/lib/content/schema";
import { installFakeMedia, type FakeMedia } from "@/lib/recording/test-media";
import { renderExercise } from "./registry";
import { exercise, fakeAudio, renderWithAudio, vocabLookup } from "./test-helpers";

let media: FakeMedia;
beforeEach(() => {
  media = installFakeMedia();
});
afterEach(() => media.restore());

const BLOCK = { name: "อัดเสียงของฉัน" } as const;
const settle = () => act(async () => {});

function show(ex: Exercise, reveal?: boolean) {
  const onAnswer = vi.fn();
  const source = fakeAudio();
  const view = renderWithAudio(<>{renderExercise(ex, { vocab: vocabLookup(), onAnswer, onContinue: vi.fn(), reveal })}</>, source);
  return { onAnswer, source, ...view };
}

const REPEAT = exercise("d001-pron-03", "repeat_after_me");
const SPEAKING = [
  REPEAT,
  exercise("d001-speak-01", "shadowing"),
  exercise("d001-speak-02", "speak_answer"),
];

describe("the record block in the speaking exercises", () => {
  it.each(SPEAKING.map((e) => [e.type, e] as const))("%s has it", (_, ex) => {
    show(ex);
    expect(screen.getByRole("region", BLOCK)).toBeInTheDocument();
  });

  it.each(SPEAKING.map((e) => [e.type, e] as const))("%s hides it when the answer is concealed (monthly checkpoint, retest)", (_, ex) => {
    show(ex, false);
    expect(screen.queryByRole("region", BLOCK)).toBeNull();
  });

  it.each([
    exercise("d001-pron-02", "minimal_pair"),
    exercise("d001-pron-01", "phoneme_intro"),
    exercise("d001-listen-01", "listen_choose"),
  ].map((e) => [e.type, e] as const))("%s (no speaking step) has none", (_, ex) => {
    show(ex);
    expect(screen.queryByRole("region", BLOCK)).toBeNull();
  });

  it("repeat_after_me: record, listen to mine, then the original stops mine; the rating is still the only answer", async () => {
    const ex = REPEAT;
    const { onAnswer, source } = show(ex);
    const block = screen.getByRole("region", BLOCK);
    await userEvent.click(within(block).getByRole("button", { name: "อัดเสียง" }));
    await settle();
    await userEvent.click(within(block).getByRole("button", { name: "หยุด" }));
    await settle();
    await userEvent.click(within(block).getByRole("button", { name: "ฟังเสียงของฉัน" }));
    expect(media.audio?.paused).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "ฟัง" }));
    expect(source.play).toHaveBeenLastCalledWith(ex.text, expect.objectContaining({ rate: 1 }));
    expect(media.audio?.paused).toBe(true);
    expect(onAnswer).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "พูดได้" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "self", rating: "ok" });
  });

  it("repeat_after_me: a retry-round remount (new key) discards the recording", async () => {
    const ex = REPEAT;
    const source = fakeAudio();
    const el = (k: string) => <div key={k}>{renderExercise(ex, { vocab: {}, onAnswer: vi.fn(), onContinue: vi.fn() })}</div>;
    const view = renderWithAudio(el("a"), source);
    await userEvent.click(screen.getByRole("button", { name: "อัดเสียง" }));
    await settle();
    await userEvent.click(screen.getByRole("button", { name: "หยุด" }));
    await settle();
    view.rerender(el("b"));
    expect(media.revoked).toEqual(media.created);
    expect(screen.getByRole("button", { name: "อัดเสียง" })).toBeInTheDocument();
  });
});
