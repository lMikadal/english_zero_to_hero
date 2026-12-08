import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PracticeSetPlay } from "./LessonPlayer";
import { PracticeSetPlayer } from "./PracticeSetPlayer";

const mounts = vi.hoisted(() => ({ n: 0 }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/offline/http-sink", () => ({ getSyncSink: () => ({}) }));
vi.mock("./UnsavedNote", () => ({ UnsavedGuard: () => null }));
vi.mock("./LessonPlayer", async () => {
  const { useState } = await import("react");
  return {
    LessonPlayer: ({ set, onDone }: { set: PracticeSetPlay; onDone?: () => void }) => {
      const [id] = useState(() => ++mounts.n);
      onDone?.();
      return <p>{`mount ${id}: ${set.skill} ${set.date} ${set.n}`}</p>;
    },
  };
});

const set = (over: Partial<PracticeSetPlay> = {}): PracticeSetPlay => ({ skill: "reading", date: "2026-12-08", n: 1, sections: [], ...over });

describe("PracticeSetPlayer", () => {
  it("keeps the set it was opened with when the page is rendered again after midnight (the end screen is not replaced by a new set)", () => {
    const { rerender } = render(<PracticeSetPlayer set={set()} vocab={{}} />);
    expect(screen.getByText("mount 1: reading 2026-12-08 1")).toBeInTheDocument();
    rerender(<PracticeSetPlayer set={set({ date: "2026-12-09" })} vocab={{}} />);
    expect(screen.getByText("mount 1: reading 2026-12-08 1")).toBeInTheDocument();
  });

  it("another set (n + 1) or another skill is a new player", () => {
    const { rerender } = render(<PracticeSetPlayer set={set()} vocab={{}} />);
    const first = mounts.n;
    rerender(<PracticeSetPlayer set={set({ n: 2 })} vocab={{}} />);
    expect(screen.getByText(`mount ${first + 1}: reading 2026-12-08 2`)).toBeInTheDocument();
  });

  it("does not ask the router to render the page again when the set ends", () => {
    render(<PracticeSetPlayer set={set()} vocab={{}} />);
    expect(refresh).not.toHaveBeenCalled();
  });
});
