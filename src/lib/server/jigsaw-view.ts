// What the jigsaw page may send to the client for one word picture (docs/PROGRESS.md section 8): only the current or a solved
// picture. Server-only: it reads the full picture, answer included, and strips the answer (word, accept, meaningTh,
// fromDay) until the learner has solved it.
// getPictureView sends the drawing whole (for a solved picture, and for callers that need it). The rewards page does NOT use
// it for the current picture: toBoardView cuts the drawing on the server to the BOXES of the open pieces
// (src/lib/jigsaw/clip.ts: a band of a neighbouring closed piece still comes along, see there), and the answer never reaches
// the page before a right guess.
import { getRewards, isSolved } from "@/db/queries/rewards";
import type { DbOrTx } from "@/db/types";
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import { getJigsawCollection } from "@/lib/content/repo";
import { clipShapesToPiece } from "@/lib/jigsaw/clip";
import type { PictureView } from "@/lib/rewards/contract";
import type { BoardView } from "@/lib/rewards/view";

/** The client's view of a picture: n and a copy of the shapes; the word and Thai meaning only when solved. */
export function toPictureView(picture: JigsawPicture, solved: boolean): PictureView {
  const shapes = picture.shapes.map((s) => ({ ...s }));
  return solved ? { n: picture.n, solved: true, word: picture.word, meaningTh: picture.meaningTh, shapes } : { n: picture.n, solved: false, shapes };
}

/**
 * The board of an UNSOLVED picture: its number and, for each open piece (ascending, duplicates dropped), the drawing cut to
 * that piece's box on the server. A closed piece contributes nothing; the answer is never read.
 */
export function toBoardView(picture: Pick<JigsawPicture, "n" | "shapes">, piecesOpen: readonly number[]): BoardView {
  const open = [...new Set(piecesOpen)].sort((a, b) => a - b);
  return { n: picture.n, pieces: open.map((piece) => ({ piece, shapes: clipShapesToPiece(picture.shapes, piece) })) };
}

/**
 * Picture `n` for this learner, or null unless it is solved or is the current picture (docs/PROGRESS.md section 8): a later
 * picture, or one whose lesson is not done yet, is not shown at all, so a page that takes n from the URL gives no free look.
 * Also null when the collection has no such picture. `collection`: a test seam (default content/jigsaw/; broken = throws).
 */
export async function getPictureView(db: DbOrTx, userId: string, n: number, now: Date, collection: () => readonly JigsawPicture[] = getJigsawCollection): Promise<PictureView | null> {
  const all = collection();
  const picture = all.find((p) => p.n === n);
  if (!picture) return null;
  if (await isSolved(db, userId, n)) return toPictureView(picture, true);
  const state = await getRewards(db, userId, now, all);
  return state.picture.status === "open" && state.picture.n === n ? toPictureView(picture, false) : null;
}
