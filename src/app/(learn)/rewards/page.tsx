import { RewardsApp } from "@/components/rewards/RewardsApp";
import { StatusScreen } from "@/components/ui/StatusScreen";
import { buttonClass } from "@/components/ui/button-styles";
import Link from "next/link";
import { getDb } from "@/db/client";
import { getRewards } from "@/db/queries/rewards";
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import { getJigsawCollection } from "@/lib/content/repo";
import type { RewardsPageData } from "@/lib/rewards/view";
import { getCurrentUserId } from "@/lib/server/current-user";
import { buildRewardsPage } from "@/lib/server/rewards-page";
import { loadErrorScreen, rethrowIfSignedOut } from "@/lib/server/page-errors";

// Points, pieces and the current picture depend on the learner and the clock: never cache.
export const dynamic = "force-dynamic";

/**
 * /rewards: points, level and the word jigsaw (docs/PROGRESS.md section 8). The client gets buildRewardsPage's view only: the
 * current picture's open pieces cut on the server, never its answer.
 */
export default async function RewardsPage() {
  let pictures: readonly JigsawPicture[];
  try {
    pictures = getJigsawCollection();
  } catch (e) {
    rethrowIfSignedOut(e);
    console.error("Cannot load the jigsaw pictures:", e);
    return (
      <StatusScreen actions={<><Link href="/rewards" className={buttonClass("primary")}>ลองใหม่</Link><Link href="/" className={buttonClass("secondary")}>กลับหน้าแรก</Link></>}>
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad-soft p-3.5 text-[15px] text-bad-fg">เปิดภาพจิ๊กซอว์ไม่ได้ ลองใหม่อีกครั้ง</p>
      </StatusScreen>
    );
  }
  let data: RewardsPageData;
  try {
    data = buildRewardsPage(await getRewards(getDb(), await getCurrentUserId(), new Date(), pictures), pictures);
  } catch (e) {
    return loadErrorScreen(e, "/rewards", { log: "Cannot read the learner's rewards:" });
  }
  return <RewardsApp data={data} />;
}
