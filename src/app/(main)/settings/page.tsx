import { cookies } from "next/headers";
import Link from "next/link";
import { AccentPicker } from "@/components/settings/AccentPicker";
import { PendingQueueCard } from "@/components/settings/PendingQueueCard";
import { buttonClass } from "@/components/ui/button-styles";
import { SpeedPicker } from "@/components/settings/SpeedPicker";
import { ThemePicker } from "@/components/ui/ThemePicker";
import { getDb } from "@/db/client";
import { getProfile } from "@/db/queries/progress";
import { readAiConfig } from "@/lib/ai/config";
import { aiStatusThai } from "@/lib/ai/status";
import type { Accent } from "@/lib/audio/source";
import { SPEED_COOKIE, parseSpeed } from "@/lib/audio/speed";
import { getCurrentUserId } from "@/lib/server/current-user";
import { THEME_COOKIE, parseTheme } from "@/lib/theme/theme";

// The AI status line reads the server's environment: render per request, never bake it in at build time.
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const speed = parseSpeed(jar.get(SPEED_COOKIE)?.value);
  // the only database read of this page: without it the rest (theme, speed, install, queue) still works
  let accent: Accent | null = null;
  try {
    accent = (await getProfile(getDb(), await getCurrentUserId())).accent;
  } catch (e) {
    console.error("Cannot read the learner's accent:", e);
  }
  // server-side only: the page gets booleans and reasons, never the key (docs/plans/ai-plan.md)
  const ai = readAiConfig(process.env);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-10">
      <h1 className="text-2xl leading-[1.4] font-bold">ตั้งค่า</h1>
      <ThemePicker initial={theme} />
      <p className="text-sm text-muted">ธีมจำไว้ในอุปกรณ์นี้ แต่ละเครื่องตั้งต่างกันได้ ตามเครื่อง: เปลี่ยนสว่างหรือมืดตามการตั้งค่าของมือถือหรือคอมโดยอัตโนมัติ</p>
      {accent ? <AccentPicker initial={accent} /> : <p className="text-sm text-muted">อ่านค่าสำเนียงไม่ได้ในตอนนี้ ลองเปิดหน้านี้ใหม่</p>}
      <SpeedPicker initial={speed} />
      <Link href="/install" className={buttonClass("secondary", "mt-2")}>
        วิธีติดตั้งแอปลงหน้าจอโฮม
      </Link>
      {/* the offline queue on this device: only while something waits (docs/ARCHITECTURE.md 5.1) */}
      <PendingQueueCard />
      <p className="text-sm text-muted">
        <span lang="en">AI</span>: {aiStatusThai(ai)}
      </p>
    </main>
  );
}
