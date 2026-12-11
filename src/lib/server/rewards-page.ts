// What /rewards sends to the client (docs/PROGRESS.md section 8). Server-only: it reads the pictures with their answers and
// passes on only what the learner may see: the current picture's OPEN pieces, cut on the server (toBoardView), and the
// solved pictures whole with their word and Thai meaning (never `accept`).
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import type { RewardsState } from "@/lib/rewards/contract";
import type { RewardsPageData } from "@/lib/rewards/view";
import { toBoardView, toPictureView } from "./jigsaw-view";

export function buildRewardsPage(state: RewardsState, collection: readonly JigsawPicture[]): RewardsPageData {
  const byN = new Map(collection.map((p) => [p.n, p]));
  const current = state.picture.status === "open" ? byN.get(state.picture.n) : undefined;
  return {
    balance: state.balance,
    lifetime: state.lifetime,
    level: state.level,
    progress: state.progress,
    checkedInToday: state.checkedInToday,
    picture: state.picture,
    board: current ? toBoardView(current, state.piecesOpen) : null,
    solved: state.solved.flatMap((s) => {
      const p = byN.get(s.n);
      if (!p) return [];
      const view = toPictureView(p, true);
      return view.solved ? [{ n: view.n, word: view.word, meaningTh: view.meaningTh, shapes: view.shapes }] : [];
    }),
  };
}
