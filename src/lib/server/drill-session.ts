// Server side of the weakness drills: the drill or retest set of a weakness for a date and round, built from the learner's
// data and the content files. The drill pages and POST /api/attempts build it the same way (src/lib/drills/session.ts).
import { loadDrillData } from "@/db/queries/drills";
import { getProfile } from "@/db/queries/progress";
import type { DbOrTx } from "@/db/types";
import { getLesson, getVocabEntry } from "@/lib/content/repo";
import type { Lesson, VocabItem } from "@/lib/content/schema";
import { buildDrillSession, type DrillContent, type DrillData, type DrillSession } from "@/lib/drills/session";
import type { Weakness } from "@/lib/progress/weakness";

/** Where lessons and words come from: the content files by default (the attempts handler passes its own seam). */
export type DrillSessionContent = {
  getLesson(day: number): Lesson | null;
  getVocab?(vocabId: string): Pick<VocabItem, "word"> | null;
};
export const repoDrillContent: DrillSessionContent = { getLesson: (d) => getLesson(d), getVocab: (id) => getVocabEntry(id) };

export function drillContent(content: DrillSessionContent): DrillContent {
  const read = content.getVocab ?? getVocabEntry;
  return {
    lesson: (day) => content.getLesson(day),
    word: (id) => {
      try {
        return read(id)?.word ?? null;
      } catch {
        return null; // a bank that fails to load = no word
      }
    },
  };
}

export async function loadLearnerDrillData(db: DbOrTx, userId: string): Promise<DrillData> {
  const profile = await getProfile(db, userId);
  return loadDrillData(db, userId, profile.timezone);
}

/** The drill and retest of `w` for the learner on local date `date`, round `round`. */
export async function loadDrillSession(db: DbOrTx, userId: string, w: Weakness, date: string, round: number, content: DrillSessionContent = repoDrillContent): Promise<DrillSession> {
  return buildDrillSession(await loadLearnerDrillData(db, userId), drillContent(content), w, date, round);
}
