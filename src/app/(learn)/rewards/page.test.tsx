import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getJigsawCollection as realCollection } from "@/lib/content/repo";
import { pieceBounds, pointsOf } from "@/lib/jigsaw/clip";
import { carriesSecret } from "@/lib/jigsaw/leak-check";
import type { RewardsState } from "@/lib/rewards/contract";
import type { RewardsPageData } from "@/lib/rewards/view";
import { levelProgress } from "@/lib/rewards/level";
import Page, { dynamic } from "./page";

const getRewards = vi.hoisted(() => vi.fn());
const broken = vi.hoisted(() => ({ on: false }));
vi.mock("@/db/client", () => ({ getDb: () => ({ marker: "db" }) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/db/queries/rewards", () => ({ getRewards }));
vi.mock("@/lib/content/repo", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/content/repo")>();
  return {
    ...real,
    getJigsawCollection: () => {
      if (broken.on) throw new Error("content/jigsaw: bad file");
      return real.getJigsawCollection();
    },
  };
});
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/navigation")>()), useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/offline/http-sink", () => ({
  getSyncSink: () => ({
    buyPiece: async () => ({ status: "queued" }),
    getState: () => ({ pending: 0, pendingAttempts: 0, pendingReviews: 0, pendingReviewCompletions: 0, pendingBonus: 0, pendingCheckIns: 0, pendingPieces: 0, status: "idle" }),
    subscribe: () => () => {},
  }),
}));

const pictures = realCollection();
function state(over: Partial<RewardsState> = {}): RewardsState {
  return {
    balance: 7, lifetime: 11, level: 2, lessonPoints: 10, checkInPoints: 1, spent: 4, progress: levelProgress(11), today: "2026-12-11",
    checkedInToday: true, picture: { status: "open", n: 1 }, piecesOpen: [], solved: [], ...over,
  };
}

describe("/rewards page", () => {
  beforeEach(() => {
    getRewards.mockReset();
    getRewards.mockResolvedValue(state());
    broken.on = false;
  });

  it("is rendered per request", () => expect(dynamic).toBe("force-dynamic"));

  it("reads the learner's rewards with the server clock and the picture collection, and shows the page", async () => {
    render(await Page());
    expect(getRewards).toHaveBeenCalledWith({ marker: "db" }, "local", expect.any(Date), pictures);
    expect(screen.getByRole("heading", { level: 1, name: "จิ๊กซอว์คำศัพท์" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "ภาพที่ 1" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  // The guarantee of docs/PROGRESS.md section 8, on the real pictures: the rendered page and the props handed to the client
  // carry neither the answer nor the drawing of a closed piece.
  for (const p of pictures) {
    for (const open of [[], [4], [0, 1, 2, 3, 5, 6, 7, 8]]) {
      it(`picture ${p.n} unsolved, ${open.length} pieces open: no word, spelling, meaning or hidden drawing in the HTML or the props`, async () => {
        const solved = pictures.filter((q) => q.n < p.n).map((q) => ({ n: q.n, piecesOpen: 1, solvedAt: "2026-12-10T01:00:00.000Z" }));
        getRewards.mockResolvedValue(state({ picture: { status: "open", n: p.n }, piecesOpen: open, solved }));
        const element = await Page();
        const { container } = render(element);
        // The gallery shows the pictures solved before with their words and meanings, and a short answer can sit inside one
        // of those (นม in ขนมปัง, ไฟ in รถไฟ). So: no trace at all in the page and props without the gallery, and in the
        // gallery, no entry that is this picture or says its word or meaning.
        const data = (element.props as { data: RewardsPageData }).data;
        const props = JSON.stringify({ ...element.props, data: { ...data, solved: [] } });
        const gallery = container.querySelector('section[aria-label="ภาพที่ทายถูกแล้ว"]');
        expect(gallery === null).toBe(solved.length === 0);
        const galleryTexts = gallery ? [...gallery.querySelectorAll("*")].map((e) => e.textContent?.trim()) : [];
        gallery?.remove();
        const html = container.innerHTML;
        expect(data.solved.map((s) => s.n)).toEqual(solved.map((s) => s.n));
        for (const answer of [p.word, ...(p.accept ?? []), p.meaningTh]) {
          expect(data.solved.some((s) => s.word === answer || s.meaningTh === answer), `gallery props: ${answer}`).toBe(false);
          expect(galleryTexts, `gallery: ${answer}`).not.toContain(answer);
        }
        // a source shape that lies wholly outside every open piece's box must not be sent in any form
        const inOpen = ([x, y]: [number, number]) => open.some((i) => { const b = pieceBounds(i); return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; });
        const hidden = p.shapes.filter((s) => !pointsOf(s.d).some(inOpen)).map((s) => s.d);
        if (open.length === 0) expect(hidden).toHaveLength(p.shapes.length);
        // the gallery draws the pictures solved before whole; a shape drawn identically in one of them (a shared ground
        // line or sun) is on the page because of that picture and says nothing about this one
        const shownWhole = new Set(pictures.filter((q) => q.n < p.n).flatMap((q) => q.shapes.map((s) => s.d)));
        for (const secret of [p.word, ...(p.accept ?? []), p.meaningTh, ...hidden.filter((d) => !shownWhole.has(d))]) {
          expect(carriesSecret(html, secret), `html: ${secret}`).toBe(false);
          expect(carriesSecret(props, secret), `props: ${secret}`).toBe(false);
        }
        for (const el of container.querySelectorAll("[aria-label], [title], [alt], [data-testid]")) {
          const text = ["aria-label", "title", "alt", "data-testid"].map((a) => el.getAttribute(a) ?? "").join(" ");
          expect(carriesSecret(text, p.word), text).toBe(false);
        }
      });
    }
  }

  it("no picture yet: which day to finish", async () => {
    getRewards.mockResolvedValue(state({ picture: { status: "finish_day", day: 3 }, piecesOpen: [] }));
    render(await Page());
    expect(screen.getByText("ภาพถัดไปจะมาเมื่อเรียนวันที่ 3 จบ")).toBeInTheDocument();
  });

  it("a database error shows the retry screen pointing back to /rewards", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    getRewards.mockRejectedValue(new Error("db down"));
    render(await Page());
    expect(screen.getByRole("alert")).toHaveTextContent("เชื่อมต่อฐานข้อมูลไม่ได้");
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/rewards");
    err.mockRestore();
  });

  it("a broken picture collection: a Thai error, not a made-up state", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    broken.on = true;
    render(await Page());
    expect(screen.getByRole("alert")).toHaveTextContent("เปิดภาพจิ๊กซอว์ไม่ได้ ลองใหม่อีกครั้ง");
    expect(getRewards).not.toHaveBeenCalled();
    err.mockRestore();
  });
});
