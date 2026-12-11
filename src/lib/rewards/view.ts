// What the rewards page (/rewards) receives from the server (src/lib/server/rewards-page.ts). Client-safe: types only.
// The board of the current picture carries ONLY the opened pieces' drawing, already cut to each piece's box on the server
// (src/lib/jigsaw/clip.ts), and never the answer; a solved picture comes whole, with its word and Thai meaning.
import type { PictureToken } from "@/lib/content/jigsaw-schema";
import type { RewardsTotals } from "./contract";
import type { LevelProgress } from "./level";
import type { PictureStatus } from "./pictures";

/** One path to draw; colours are token names of globals.css (`none` = not painted). */
export type DrawnShape = { d: string; stroke: PictureToken; fill: PictureToken; width: number };

/** The current picture's board: number and, for each OPEN piece (ascending), its drawing. Closed pieces are not listed. */
export type BoardView = { n: number; pieces: { piece: number; shapes: DrawnShape[] }[] };

/** A solved picture for the gallery and for the reveal after a right guess. */
export type SolvedView = { n: number; word: string; meaningTh: string; shapes: DrawnShape[] };

export type RewardsPageData = RewardsTotals & {
  progress: LevelProgress;
  checkedInToday: boolean;
  /** the current picture, or why there is none */
  picture: PictureStatus;
  /** null when there is no current picture (or it is missing from the collection) */
  board: BoardView | null;
  /** by n */
  solved: SolvedView[];
};
