// @vitest-environment node
// What the rewards page sends to the client (docs/PROGRESS.md section 8): never the answer of an unsolved picture, and never
// the drawing of a closed piece. Checked on every real picture of content/jigsaw/ (all of them: the cuts are pure and fast).
import { describe, expect, it } from "vitest";
import { getJigsawCollection } from "@/lib/content/repo";
import { pieceBounds, pointsOf } from "@/lib/jigsaw/clip";
import { carriesSecret } from "@/lib/jigsaw/leak-check";
import type { RewardsState } from "@/lib/rewards/contract";
import { levelProgress } from "@/lib/rewards/level";
import { buildRewardsPage } from "./rewards-page";

const collection = getJigsawCollection();

function stateWith(over: Partial<RewardsState> = {}): RewardsState {
  const lifetime = over.lifetime ?? 11;
  const spent = over.spent ?? 4;
  return {
    balance: lifetime - spent, lifetime, level: levelProgress(lifetime).level, lessonPoints: 10, checkInPoints: 1, spent,
    progress: levelProgress(lifetime), today: "2026-12-11", checkedInToday: false,
    picture: { status: "open", n: 1 }, piecesOpen: [], solved: [],
    ...over,
  };
}

/** Everything about a picture that must not reach the client before it is solved. */
const secretsOf = (n: number, open: number[]): string[] => {
  const p = collection.find((x) => x.n === n)!;
  const inOpen = ([x, y]: [number, number]) => open.some((i) => { const b = pieceBounds(i); return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; });
  // the answer always; and the source of every shape that lies wholly outside the open pieces' boxes
  return [p.word, ...(p.accept ?? []), p.meaningTh, ...p.shapes.filter((s) => !pointsOf(s.d).some(inOpen)).map((s) => s.d)];
};

/** The middle of a cell, farther from its edges than any neighbour's knob and stroke pad reach. */
const coreOf = (piece: number) => {
  const x = (piece % 3) * 100, y = Math.floor(piece / 3) * 100;
  return ([px, py]: [number, number]) => px > x + 35 && px < x + 65 && py > y + 35 && py < y + 65;
};

const OPENINGS: number[][] = [[], [4], [0, 2, 6, 8], [0, 1, 2, 3, 5, 6, 7, 8], [0, 1, 2, 3, 4, 5, 6, 7]];

describe("buildRewardsPage: no leak before the picture is solved", () => {
  it("the cases below run over the real pictures: numbered 1..N with no gap", () => {
    expect(collection.length).toBeGreaterThan(0);
    expect(collection.map((p) => p.n)).toEqual(collection.map((_, i) => i + 1));
  });

  for (const p of collection) {
    for (const open of OPENINGS) {
      it(`picture ${p.n} (${open.length} pieces open): no word, spelling, meaning or hidden shape; only the open pieces' drawing`, () => {
        const solved = collection.filter((q) => q.n < p.n).map((q) => ({ n: q.n, piecesOpen: 3, solvedAt: "2026-12-10T01:00:00.000Z" }));
        const data = buildRewardsPage(stateWith({ picture: { status: "open", n: p.n }, piecesOpen: open, solved }), collection);
        const board = data.board!;
        const sent = JSON.stringify({ ...data, solved: [] }); // the gallery holds only pictures solved before, checked below
        for (const secret of secretsOf(p.n, open)) expect(carriesSecret(sent, secret), secret).toBe(false);
        expect(board.pieces.map((x) => x.piece)).toEqual(open);
        for (const { piece, shapes } of board.pieces) {
          for (const s of shapes) expect(pointsOf(s.d).every(([x, y]) => { const b = pieceBounds(piece); return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; })).toBe(true);
        }
        const all = board.pieces.flatMap((x) => x.shapes.flatMap((s) => pointsOf(s.d)));
        for (let closed = 0; closed < 9; closed++) {
          if (open.includes(closed)) continue;
          expect(all.some(coreOf(closed)), `a point in the middle of closed piece ${closed}`).toBe(false);
        }
        // the gallery: only pictures solved before, never the current one
        expect(data.solved.map((s) => s.n)).toEqual(solved.map((s) => s.n));
        expect(data.solved.some((s) => s.word === p.word)).toBe(false);
      });
    }
  }
});

describe("buildRewardsPage: the other states", () => {
  it("passes the numbers through: balance, lifetime, level progress, today's check-in", () => {
    const data = buildRewardsPage(stateWith({ lifetime: 40, spent: 8, checkedInToday: true }), collection);
    expect(data).toMatchObject({ balance: 32, lifetime: 40, level: 3, progress: { level: 3, toNext: 14, nextLevelAt: 54 }, checkedInToday: true });
  });

  it("no current picture: no board, and why (finish day X, or all solved)", () => {
    expect(buildRewardsPage(stateWith({ picture: { status: "finish_day", day: 3 } }), collection)).toMatchObject({ picture: { status: "finish_day", day: 3 }, board: null });
    expect(buildRewardsPage(stateWith({ picture: { status: "all_solved" } }), collection)).toMatchObject({ picture: { status: "all_solved" }, board: null });
  });

  // a fixture of the first two real pictures, so "a picture that is not in the collection" holds whatever its size
  const two = collection.slice(0, 2);

  it("the gallery: each solved picture whole, with its word and Thai meaning, by n; one that left the collection is skipped", () => {
    const solved = [1, 2, 3].map((n) => ({ n, piecesOpen: 2, solvedAt: "2026-12-10T01:00:00.000Z" }));
    const data = buildRewardsPage(stateWith({ picture: { status: "all_solved" }, solved }), two);
    expect(data.solved.map(({ n, word, meaningTh }) => ({ n, word, meaningTh }))).toEqual(two.map(({ n, word, meaningTh }) => ({ n, word, meaningTh })));
    expect(data.solved[0].shapes).toEqual(two[0].shapes);
    expect(JSON.stringify(data.solved)).not.toContain("accept");
  });

  it("a current picture missing from the collection gives no board (nothing invented)", () => {
    expect(buildRewardsPage(stateWith({ picture: { status: "open", n: 3 } }), two).board).toBeNull();
  });
});
