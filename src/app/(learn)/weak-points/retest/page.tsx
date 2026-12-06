import { sessionPage, type SearchParams } from "../session-page";

// Built from the learner's data of today: never cache.
export const dynamic = "force-dynamic";

/** /weak-points/retest?w=<weakness tag>: today's retest of one weak point (docs/PROGRESS.md 3.1). */
export default async function RetestRoute({ searchParams }: { searchParams?: SearchParams }) {
  return sessionPage("retest", searchParams);
}
