import { cookies } from "next/headers";
import Link from "next/link";
import { AccentPicker } from "@/components/settings/AccentPicker";
import { AccountCard } from "@/components/settings/AccountCard";
import { AiSpendBlock } from "@/components/settings/AiSpendBlock";
import { PendingQueueCard } from "@/components/settings/PendingQueueCard";
import { buttonClass } from "@/components/ui/button-styles";
import { SpeedPicker } from "@/components/settings/SpeedPicker";
import { ThemePicker } from "@/components/ui/ThemePicker";
import { getDb } from "@/db/client";
import { getProfile } from "@/db/queries/progress";
import { readAiConfig } from "@/lib/ai/config";
import { getAiSpendSummary, type AiSpendSummary } from "@/lib/ai/spend-summary";
import { aiStatusThai } from "@/lib/ai/status";
import type { Accent } from "@/lib/audio/source";
import { SPEED_COOKIE, parseSpeed } from "@/lib/audio/speed";
import { getCurrentUserId, getSignedInLearner, type SignedInLearner } from "@/lib/server/current-user";
import { THEME_COOKIE, parseTheme } from "@/lib/theme/theme";
import { rethrowIfSignedOut } from "@/lib/server/page-errors";

// The AI status line reads the server's environment: render per request, never bake it in at build time.
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const speed = parseSpeed(jar.get(SPEED_COOKIE)?.value);
  // server-side only: the page gets booleans and reasons, never the key (docs/plans/ai-plan.md)
  const ai = readAiConfig(process.env);
  // the database reads of this page: without them the rest (theme, speed, install, queue) still works
  let accent: Accent | null = null;
  let spend: AiSpendSummary | "unavailable" = "unavailable";
  // the learner, asked once; without it neither read runs (and nothing is left as an unhandled rejection)
  let userId: string | null = null;
  // who is signed in (the card "บัญชี"): the same session read as getCurrentUserId (cached per render)
  let learner: SignedInLearner | null = null;
  try {
    userId = await getCurrentUserId();
    learner = await getSignedInLearner();
  } catch (e) {
    rethrowIfSignedOut(e, "/settings");
    console.error("Cannot identify the learner:", e);
  }
  if (userId !== null) {
    try {
      accent = (await getProfile(getDb(), userId)).accent;
    } catch (e) {
      rethrowIfSignedOut(e);
      console.error("Cannot read the learner's accent:", e);
    }
  }
  // who sees what is decided by the summary from the owner flag of the session's account (docs/plans/login-plan.md G):
  // without the account row there is no flag, so nothing is read
  if (learner !== null) {
    try {
      spend = await getAiSpendSummary(getDb(), { id: learner.id, isOwner: learner.isOwner }, new Date(), ai);
    } catch (e) {
      rethrowIfSignedOut(e);
      console.error("Cannot read this month's AI spend:", e);
    }
  }
  // the spend block only once AI is in use: a feature on, or any ai_calls row (docs/plans/ai-plan.md 3.13)
  const aiInUse = ai.writing.on || ai.conversation.on;
  const showSpend = spend === "unavailable" ? aiInUse : aiInUse || spend.hasAnyCalls;
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-10">
      <h1 className="text-2xl leading-[1.4] font-bold">ตั้งค่า</h1>
      {/* docs/plans/login-plan.md I: on top, who is signed in and signing out of this device */}
      {learner ? <AccountCard name={learner.name} isOwner={learner.isOwner} /> : null}
      <ThemePicker initial={theme} />
      <p className="text-sm text-muted">ธีมจำไว้ในอุปกรณ์นี้ แต่ละเครื่องตั้งต่างกันได้ ตามเครื่อง: เปลี่ยนสว่างหรือมืดตามการตั้งค่าของมือถือหรือคอมโดยอัตโนมัติ</p>
      {accent ? <AccentPicker initial={accent} /> : <p className="text-sm text-muted">อ่านค่าสำเนียงไม่ได้ในตอนนี้ ลองเปิดหน้านี้ใหม่</p>}
      <SpeedPicker initial={speed} />
      <Link href="/install" className={buttonClass("secondary", "mt-2")}>
        วิธีติดตั้งแอปลงหน้าจอโฮม
      </Link>
      {/* the offline queue on this device: only while something waits (docs/ARCHITECTURE.md 5.1); the owner may drop a
          removed learner's answers (docs/plans/login-plan.md F.4) */}
      <PendingQueueCard isOwner={learner?.isOwner ?? false} />
      <p className="text-sm text-muted">
        <span lang="en">AI</span>: {aiStatusThai(ai)}
      </p>
      {showSpend ? <AiSpendBlock summary={spend} /> : null}
    </main>
  );
}
