// The part of docs/PROGRESS.md section 5 that the summary after a lesson shows: nothing is computed here, it is
// estimatePace's answer in the shape that travels in the completion response.
import { estimatePace, type PaceStatus } from "./pace";

export type LessonPlan = {
  status: PaceStatus;
  /** expected day - lessons done - 1; zero or negative = on track */
  daysBehind: number;
  /** "YYYY-MM-DD" in the learner's zone, or null when it cannot be projected (no lesson finished in the last 14 days) */
  projectedFinish: string | null;
};

/** null when the plan cannot be computed at all (a start date that is not a date): the summary then leaves the line out. */
export function lessonPlan(input: Parameters<typeof estimatePace>[0]): LessonPlan | null {
  try {
    const pace = estimatePace(input);
    return { status: pace.status, daysBehind: pace.daysBehind, projectedFinish: pace.projectedFinish.kind === "date" ? pace.projectedFinish.date : null };
  } catch {
    return null;
  }
}
