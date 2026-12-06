import { BonusLearnApp } from "@/components/bonus/BonusLearnApp";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { getDb } from "@/db/client";
import type { BonusLevel } from "@/lib/bonus/config";
import type { BonusLearnWord } from "@/lib/bonus/contract";
import { getBonusOverview } from "@/lib/bonus/server";
import { vocabCardReader } from "@/lib/content/repo";
import { getCurrentUserId } from "@/lib/server/current-user";
import { getAccent } from "../access";

// The batch depends on the learner's cards: never cache.
export const dynamic = "force-dynamic";

/** /bonus: the next batch of bonus words (lowest open deck, file order; docs/VOCABULARY.md 8). */
export default async function BonusPage() {
  let level: BonusLevel | null = null;
  let words: BonusLearnWord[] = [];
  try {
    const [overview, accent] = await Promise.all([getBonusOverview(getDb(), await getCurrentUserId()), getAccent()]);
    if (overview.next) {
      const { read, sharedPos } = vocabCardReader();
      level = overview.next.level;
      words = overview.next.ids.flatMap((id) => {
        const v = read(id);
        const pos = v && sharedPos(v);
        return v ? [{ vocabId: id, word: v.word, ipa: v.ipa[accent], th: v.th, example: v.examples[0] ? { en: v.examples[0].en, th: v.examples[0].th } : null, ...(pos ? { pos } : {}) }] : [];
      });
    }
  } catch (e) {
    console.error("Cannot load the bonus words:", e);
    return <DbErrorScreen retryHref="/bonus" />;
  }
  return <BonusLearnApp level={level} words={words} />;
}
