// The drill and retest pages share this (one feature, one folder: src/app/(learn)/weak-points/).
import Link from "next/link";
import { notFound } from "next/navigation";
import { DrillApp } from "@/components/drill/DrillApp";
import { drillHref, NOTE_TH, WEAK_POINTS_PATH } from "@/components/drill/view";
import { buttonClass } from "@/components/ui/button-styles";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { StatusScreen } from "@/components/ui/StatusScreen";
import { getDb } from "@/db/client";
import { getVocabLookup } from "@/lib/content/repo";
import type { DrillMode } from "@/lib/drills/types";
import { parseWeaknessTag } from "@/lib/progress/weakness";
import { getCurrentUserId } from "@/lib/server/current-user";
import { getDrillPage, type DrillPageData } from "@/lib/server/drill-session";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TEXT = "text-[15px] leading-relaxed text-muted";

const BLOCKED_TH: Record<Extract<DrillPageData, { kind: "blocked" }>["reason"], { title: string; text: string }> = {
  sound: { title: "ยังไม่มีบทฝึกเรื่องเสียง", text: NOTE_TH.sound },
  not_enough: { title: "ข้อยังไม่พอ", text: NOTE_TH.not_enough },
  tomorrow: { title: "ทดสอบซ้ำได้พรุ่งนี้", text: "วันนี้ผ่านบททดสอบของจุดนี้แล้ว การทดสอบซ้ำต้องเป็นอีกวันเพื่อยืนยันว่าจำได้จริง" },
  fixed: { title: "แก้ได้แล้ว", text: "จุดนี้ผ่านบททดสอบครบ 2 วันแล้ว ถ้ากลับมาผิดบ่อยในบทเรียนอีก จะขึ้นในรายการให้ฝึกใหม่" },
  new_today: { title: "บทฝึกพร้อมพรุ่งนี้", text: "เพิ่งพบจุดนี้วันนี้ ข้อในบทฝึกมาจากบทที่เรียนจบก่อนวันนี้ บทฝึกจึงพร้อมพรุ่งนี้" },
  not_weak: { title: "ตอนนี้ไม่ใช่จุดอ่อน", text: "ตอนนี้ไม่ใช่จุดอ่อน: อัตราผิดในบทเรียน 14 วันล่าสุดต่ำกว่าเกณฑ์ หรือยังมีข้อไม่พอ" },
};

export async function sessionPage(mode: DrillMode, searchParams: SearchParams | undefined) {
  const raw = ((await searchParams) ?? {}).w;
  const w = typeof raw === "string" ? parseWeaknessTag(raw) : null;
  if (!w || typeof raw !== "string") notFound();

  let page: DrillPageData;
  try {
    page = await getDrillPage(getDb(), await getCurrentUserId(), new Date(), w, mode);
  } catch (e) {
    console.error(`Cannot build the ${mode} of ${raw}:`, e);
    return <DbErrorScreen retryHref={drillHref(raw, mode)} />;
  }
  if (page.kind === "blocked") {
    const t = BLOCKED_TH[page.reason];
    return (
      <StatusScreen title={t.title} actions={<Link href={WEAK_POINTS_PATH} className={buttonClass("primary")}>กลับไปหน้าจุดอ่อน</Link>}>
        <p className="text-[15px] font-semibold">{page.label.th}{page.label.en ? <>{" "}<span lang="en">{page.label.en}</span></> : null}</p>
        <p className={TEXT}>{t.text}</p>
      </StatusScreen>
    );
  }
  return (
    <DrillApp
      mode={page.mode} items={page.items} vocab={getVocabLookup(page.vocabIds)} meta={page.meta} angle={page.angle} label={page.label}
      before={page.before} earlier={page.earlier} priorPassOn={page.priorPassOn} resume={page.resume} explainTh={page.explainTh}
    />
  );
}
