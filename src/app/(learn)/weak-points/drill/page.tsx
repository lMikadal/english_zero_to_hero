import { sessionPage, type SearchParams } from "../session-page";

// Built from the learner's data of today: never cache.
export const dynamic = "force-dynamic";

/** /weak-points/drill?w=<weakness tag>: today's drill of one weak point (docs/PROGRESS.md 3.1). */
export default async function DrillRoute({ searchParams }: { searchParams?: SearchParams }) {
  return sessionPage("drill", searchParams);
}
