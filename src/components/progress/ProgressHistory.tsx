// The history ("ย้อนหลัง") sections of /progress, below the summary cards. Server components only: plain SVG, no client JS.
import type { ProgressHistory as History } from "@/lib/progress/history";
import { ActivityHistory } from "./ActivityHistory";
import { LessonScoreHistory } from "./LessonScoreHistory";
import { SkillHistory } from "./SkillHistory";
import { WordsHistory } from "./WordsHistory";

export function ProgressHistory({ history }: { history: History }) {
  return (
    <>
      <ActivityHistory activity={history.activity} />
      <LessonScoreHistory weeks={history.lessonScores} />
      <SkillHistory skills={history.skills} />
      <WordsHistory words={history.words} />
    </>
  );
}
