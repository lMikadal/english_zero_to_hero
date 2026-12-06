import { WordBankList } from "@/components/words/WordBankList";
import { WordSummaryCard } from "@/components/words/WordSummaryCard";
import { WORDS_SHELL, WordsHeader } from "@/components/words/WordsHeader";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { getDb } from "@/db/client";
import { getCurrentUserId } from "@/lib/server/current-user";
import { filtersQuery, parseWordFilters } from "@/lib/words/filters";
import { getWordBank, type WordBankData } from "@/lib/words/server";

// Every status depends on the learner's cards: never cache.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** /words: the word bank (docs/VOCABULARY.md 5). The filters live in the URL; the list is filtered in the browser. */
export default async function WordsPage({ searchParams }: { searchParams?: SearchParams }) {
  const initial = parseWordFilters((await searchParams) ?? {});
  let data: WordBankData;
  try {
    data = await getWordBank(getDb(), await getCurrentUserId());
  } catch (e) {
    console.error("Cannot load the word bank:", e);
    return <DbErrorScreen retryHref={`/words${filtersQuery(initial)}`} />;
  }
  return (
    <main className={WORDS_SHELL}>
      <WordsHeader
        title={<h1 className="text-xl font-bold">คลังคำ</h1>}
        backHref="/practice"
        backLabel="ออก กลับไปหน้าฝึกเพิ่ม"
        back="close"
      />
      <WordSummaryCard summary={data.summary} />
      <WordBankList entries={data.entries} levels={data.levels} initial={initial} />
    </main>
  );
}
