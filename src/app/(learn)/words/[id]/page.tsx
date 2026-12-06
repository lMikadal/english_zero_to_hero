import { notFound } from "next/navigation";
import { WordDetailView } from "@/components/words/WordDetailView";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { getDb } from "@/db/client";
import { isDayUnlocked } from "@/lib/attempts/unlock";
import { getCurrentUserId } from "@/lib/server/current-user";
import { getWordDetail, type WordDetail } from "@/lib/words/server";
import { getGate } from "../../access";

// The status and the next review depend on the learner: never cache.
export const dynamic = "force-dynamic";

/** /words/[id]: one word of the bank. An id that is not in the bank is the app's not-found page. */
export default async function WordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let word: WordDetail | null;
  let playableDay: number;
  try {
    const userId = await getCurrentUserId();
    [word, { playableDay }] = await Promise.all([getWordDetail(getDb(), userId, id, new Date()), getGate()]);
  } catch (e) {
    console.error(`Cannot load the word ${id}:`, e);
    return <DbErrorScreen retryHref={`/words/${encodeURIComponent(id)}`} />;
  }
  if (!word) notFound();
  // the day page's own rule: a day opens when day <= the highest playable day (a blocking checkpoint holds the next one back)
  const canOpenDay = word.origin.kind === "course" && word.origin.day !== null && isDayUnlocked(word.origin.day, playableDay);
  return <WordDetailView word={word} canOpenDay={canOpenDay} />;
}
