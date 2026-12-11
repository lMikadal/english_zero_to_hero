// What the jigsaw page may send to the client for one word picture (docs/PROGRESS.md section 8): only the current or a solved
// picture. Server-only: it reads the full picture, answer included, and strips the answer (word, accept, meaningTh,
// fromDay) until the learner has solved it.
// The drawing itself is sent whole and clipped into pieces on the client: a learner who digs in dev tools can see the full
// drawing before buying pieces. Accepted for a single-learner app; the WORD never leaves the server before a right guess.
import { getRewards, isSolved } from "@/db/queries/rewards";
import type { DbOrTx } from "@/db/types";
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import { getJigsawCollection } from "@/lib/content/repo";
import type { PictureView } from "@/lib/rewards/contract";

/** The client's view of a picture: n and a copy of the shapes; the word and Thai meaning only when solved. */
export function toPictureView(picture: JigsawPicture, solved: boolean): PictureView {
  const shapes = picture.shapes.map((s) => ({ ...s }));
  return solved ? { n: picture.n, solved: true, word: picture.word, meaningTh: picture.meaningTh, shapes } : { n: picture.n, solved: false, shapes };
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
