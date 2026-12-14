import Link from "next/link";
import { notFound } from "next/navigation";
import { PracticeSetPlayer } from "@/components/player/PracticeSetPlayer";
import { buttonClass } from "@/components/ui/button-styles";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { StatusScreen } from "@/components/ui/StatusScreen";
import { getDb } from "@/db/client";
import { writingFeedbackAvailable } from "@/lib/ai/writing/available";
import { conversationAvailable } from "@/lib/ai/conversation/available";
import { getVocabLookup } from "@/lib/content/repo";
import { PRACTICE_SET_MIN, parseSetN, practiceSetHref, setSections } from "@/lib/practice/set";
import { REPLAY_SKILL_LABEL_TH, parseReplaySkill } from "@/lib/practice/replay";
import { getCurrentUserId } from "@/lib/server/current-user";
import { loadPracticeSet } from "@/lib/server/practice-set";
import { vocabIdsFor } from "../../day/[day]/vocab-ids";

// Built from the learner's finished lessons and today's date: never cache.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** /practice/set?skill=<skill>&n=<n>: today's n-th practice set of one skill (เลือกฝึกเอง, docs/plans/replay-plan.md 9). */
export default async function PracticeSetPage({ searchParams }: { searchParams?: SearchParams }) {
  const q = (await searchParams) ?? {};
  const skill = parseReplaySkill(q.skill);
  const n = parseSetN(q.n);
  if (skill === null || skill === "invalid" || n === "invalid") notFound();

  let loaded: Awaited<ReturnType<typeof loadPracticeSet>>;
  try {
    loaded = await loadPracticeSet(getDb(), await getCurrentUserId(), skill, n, new Date());
  } catch (e) {
    console.error(`Cannot build the practice set ${skill} ${n}:`, e);
    return <DbErrorScreen retryHref={practiceSetHref(skill, n)} />;
  }
  const { date, items, lessons } = loaded;

  if (items.length < PRACTICE_SET_MIN) {
    return (
      <StatusScreen
        title={`ข้อ${REPLAY_SKILL_LABEL_TH[skill]}ยังไม่พอสำหรับชุดฝึก`}
        actions={<Link href="/practice" className={buttonClass("primary")}>กลับไปหน้าฝึกเพิ่ม</Link>}
      >
        <p className="text-[15px] leading-relaxed text-muted">
          ชุดฝึกต้องมีอย่างน้อย {PRACTICE_SET_MIN} ข้อจากบทที่เรียนจบแล้ว บทที่เรียนจบวันนี้จะเข้าชุดฝึกได้ตั้งแต่พรุ่งนี้
        </p>
      </StatusScreen>
    );
  }

  // the words of the lessons the set's exercises come from (vocab_match, spell_word, use_in_sentence look them up)
  const days = new Set(items.map((i) => i.day));
  const vocabIds = [...new Set(lessons.filter((l) => days.has(l.day)).flatMap((l) => vocabIdsFor(l.lesson)))];
  return <PracticeSetPlayer set={{ skill, date, n, sections: setSections(items) }} vocab={getVocabLookup(vocabIds)} aiWriting={writingFeedbackAvailable()} aiConversation={conversationAvailable()} />;
}
