// What the weak-points list shows per point: status, retest scores, today's recommendation and the next action
// (docs/PROGRESS.md 3.1). Pure: it only combines weakPoints / recommendDrills / evaluateWeakness.
import { localDate, resolveTimeZone } from "@/lib/progress/dates";
import { evaluateWeakness, recommendDrills, weakPoints, type DrillStatus, type SessionResult, type WeakPoint } from "@/lib/progress/drills";
import type { AttemptLike } from "@/lib/progress/types";
import { parseWeaknessTag, weaknessTag, type Angle, type Weakness } from "@/lib/progress/weakness";
import type { WeakPointLabel } from "@/lib/progress/labels";
import { hasRole } from "@/lib/progress/sources";

export type DrillStep = "drill" | "retest";
/**
 * `sound`: the sound has no drill file (content/drills/); `not_enough`: today's round cannot be built; `tomorrow`: passed today, retest again from
 * tomorrow; `new_today`: found only today (sets are built from what happened before the day began), ready tomorrow.
 */
export type WeakPointNote = "sound" | "not_enough" | "tomorrow" | "new_today" | null;
/** Whether today's round of a weakness can be played: yes, the content cannot fill it, it became weak only today, or it is a sound without a drill file. */
export type Availability = "ok" | "not_enough" | "new_today" | "sound";
export type NextSteps = { primary: DrillStep | null; secondary: DrillStep | null; note: WeakPointNote };

/**
 * The buttons of one point. `available` = today's round of this weakness can be built (a drill and a retest).
 * not started -> ฝึก; in progress -> ทดสอบ (+ ฝึกอีกรอบ); awaiting a retest -> ทดสอบ (+ ฝึก), or "พรุ่งนี้" when it passed today.
 */
export function nextSteps(p: { angle: Angle; status: DrillStatus; passedOn: string | null }, today: string, available: Availability): NextSteps {
  if (available === "sound") return { primary: null, secondary: null, note: "sound" };
  const tomorrow = p.status === "awaiting_retest" && p.passedOn === today;
  if (available !== "ok") return { primary: null, secondary: null, note: tomorrow ? "tomorrow" : available };
  if (tomorrow) return { primary: null, secondary: "drill", note: "tomorrow" };
  if (p.status === "not_started") return { primary: "drill", secondary: null, note: null };
  return { primary: "retest", secondary: "drill", note: null };
}

export type WeakPointEntry = WeakPoint & NextSteps & { tag: string; recommended: boolean; retests: SessionResult[] };
export type FixedEntry = Weakness & { tag: string; retests: SessionResult[] };
/** The same, with the Thai label the screens show (weakPointLabel). */
export type LabelledEntry = WeakPointEntry & { label: WeakPointLabel };
export type LabelledFixed = FixedEntry & { label: WeakPointLabel };

/** The list: weakPoints() with their actions, today's recommendations (max 2) marked, and the fixed ones apart. */
export function weakPointEntries(args: {
  attempts: readonly AttemptLike[];
  now: Date;
  timeZone: string;
  /** Whether today's round of the weakness can be played. */
  available(w: Weakness): Availability;
}): { today: string; points: WeakPointEntry[]; fixed: FixedEntry[] } {
  const tz = resolveTimeZone(args.timeZone);
  const today = localDate(args.now, tz);
  const points = weakPoints(args.attempts, args.now, tz);
  const recommended = new Set(recommendDrills(points, today).map((p) => weaknessTag(p)));
  const entries = points.map((p): WeakPointEntry => {
    const w = { angle: p.angle, key: p.key };
    const ev = evaluateWeakness(args.attempts, w, args.now, tz);
    return { ...p, ...nextSteps(p, today, args.available(w)), tag: weaknessTag(w), recommended: recommended.has(weaknessTag(w)), retests: ev.sessions };
  });

  // fixed weaknesses are not in weakPoints(): find them among the weaknesses that have drill activity
  const listed = new Set(entries.map((e) => e.tag));
  const tags = new Set<string>();
  for (const a of args.attempts) if (hasRole(a.source, "drillActivity")) for (const t of a.tags) if (parseWeaknessTag(t)) tags.add(t);
  const fixed: FixedEntry[] = [];
  for (const tag of [...tags].sort()) {
    const w = parseWeaknessTag(tag)!;
    if (listed.has(tag)) continue;
    const ev = evaluateWeakness(args.attempts, w, args.now, tz);
    if (ev.status === "fixed") fixed.push({ ...w, tag, retests: ev.sessions });
  }
  return { today, points: entries, fixed };
}
