import Link from "next/link";
import { WeakPointList } from "@/components/drill/WeakPointList";
import { buttonClass } from "@/components/ui/button-styles";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { getDb } from "@/db/client";
import { getCurrentUserId } from "@/lib/server/current-user";
import { getWeakPointsPage, type WeakPointsPage } from "@/lib/server/drill-session";

// Every point depends on the learner and the clock: never cache.
export const dynamic = "force-dynamic";

/** /weak-points: every weak point with its status, retest scores and the next step (docs/PROGRESS.md 3.1). */
export default async function WeakPointsRoute() {
  let page: WeakPointsPage;
  try {
    page = await getWeakPointsPage(getDb(), await getCurrentUserId(), new Date());
  } catch (e) {
    console.error("Cannot read the weak points:", e);
    return <DbErrorScreen retryHref="/weak-points" />;
  }
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-14">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl leading-[1.4] font-bold tracking-tight">บทพัฒนาจุดอ่อน</h1>
        <p className="text-sm text-muted">ฝึก แล้วทำบททดสอบ 8 ข้อ (ผ่านเมื่อถูก 7 ข้อขึ้นไป) ผ่านบททดสอบ 2 ครั้งในคนละวันถือว่าแก้ได้แล้ว · ไม่นับสตรีค · คะแนนบทเรียนไม่เปลี่ยน</p>
      </header>
      <WeakPointList points={page.points} fixed={page.fixed} />
      <Link href="/progress" className={buttonClass("secondary")}>กลับไปหน้าพัฒนาการ</Link>
    </main>
  );
}
