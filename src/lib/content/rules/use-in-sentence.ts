// Rule "use-in-sentence": the model sentences (`samples`) of a use_in_sentence item.
// (That the word exists in the bank and is taught in this lesson or earlier is checked by checkContent in validate.ts; the
// schema requires `en` and a Thai `th` for every sample and allows one or two; the samples are learner-visible English, so
// taught-words, the grammar gates and every other text rule read them through learner-text.ts.)
//  - error: a sample that the learner's own check would refuse: it does not hold a form of the target word, or it has fewer
//    than three words (checkSentence, the very function the player and the server run).
//  - error: the same sample twice; the same word in two use_in_sentence items of one lesson.
//  - error: an item with no `samples` whose fallback would be refused the same way: the player then shows the bank entry's
//    first MAX_MODEL_SENTENCES examples as the model sentences, so those must hold the word and be sentences too.
//  - warning: an item from day USE_IN_SENTENCE_SAMPLES_FROM_DAY on (phase 3) with no `samples`: the player falls back to the
//    bank entry's examples, which often do not show the lesson's grammar point.
import { checkSentence, MAX_MODEL_SENTENCES, MIN_SENTENCE_WORDS } from "@/lib/answers/sentence-check";
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const USE_IN_SENTENCE_RULE = "use-in-sentence";
export const USE_IN_SENTENCE_SAMPLES_FROM_DAY = 151;

export const USE_IN_SENTENCE_PROMPT_RULE = "use-in-sentence-prompt";
export function checkUseInSentence(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, lesson } of ctx.lessons) {
    const seen = new Set<string>();
    for (const ex of lesson.sections.flatMap((s) => s.exercises)) {
      if (ex.type !== "use_in_sentence") continue;
      const error = (message: string) => problems.push({ rule: USE_IN_SENTENCE_RULE, file, id: ex.id, message });
      if (seen.has(ex.vocabId)) error(`${ex.vocabId} is the word of two use_in_sentence items in this lesson: one item per word.`);
      seen.add(ex.vocabId);
      // "ขึ้นต้นด้วย If หรือ When": the prompt fixes the first word, so a model sentence that starts with another word contradicts it
      const first = ex.prompt.match(/ขึ้นต้นด้วย\s+([A-Za-z]+)(?:\s+หรือ\s+([A-Za-z]+))?/);
      if (first) {
        const starts = [first[1], first[2]].filter(Boolean).map((w) => w.toLowerCase());
        (ex.samples ?? []).forEach((sample, i) => {
          if (starts.includes(sample.en.trim().split(/\s+/)[0].toLowerCase())) return;
          problems.push({ rule: USE_IN_SENTENCE_PROMPT_RULE, file, id: ex.id, severity: "warning", message: `the prompt says the sentence starts with ${starts.map((w) => `"${w}"`).join(" or ")}, but samples[${i}] "${sample.en}" starts with another word. Start the sample with it, or change the prompt ("ใช้ If ..." instead of "ขึ้นต้นด้วย If ...").` });
        });
      }
      const entry = ctx.bank.get(ex.vocabId)?.item;
      if (!entry) continue; // reported by the reference check
      if (!ex.samples) {
        if (lesson.day >= USE_IN_SENTENCE_SAMPLES_FROM_DAY) {
          problems.push({ rule: USE_IN_SENTENCE_RULE, severity: "warning", file, id: ex.id, message: `no samples: the learner will see the vocabulary entry's own examples of "${entry.word}", which may not show this lesson's structure. Add one or two samples that do.` });
        }
        // what the player shows instead (UseInSentence.tsx): the same check as for a sample
        entry.examples.slice(0, MAX_MODEL_SENTENCES).forEach((example, i) => {
          const check = checkSentence(example.en, entry);
          const where = `no samples, so the learner sees ${ex.vocabId} examples[${i}] ("${example.en}") as a model sentence, but it`;
          const fix = `Add samples to this item, or change the example in the vocabulary bank.`;
          if (!check.hasWord) error(`${where} does not hold a form of "${entry.word}" that the learner's own check accepts. ${fix}`);
          else if (!check.ok) error(`${where} would not pass the learner's own check: it needs at least ${MIN_SENTENCE_WORDS} words. ${fix}`);
        });
        continue;
      }
      ex.samples.forEach((sample, i) => {
        const check = checkSentence(sample.en, entry);
        if (!check.hasWord) error(`samples[${i}] ("${sample.en}") does not hold a form of "${entry.word}": a model sentence must use the word.`);
        else if (!check.ok) error(`samples[${i}] ("${sample.en}") would not pass the learner's own check: it needs at least ${MIN_SENTENCE_WORDS} words.`);
        if (ex.samples!.findIndex((s) => s.en.trim().toLowerCase() === sample.en.trim().toLowerCase()) < i) error(`samples[${i}] is the same sentence as an earlier sample.`);
      });
    }
  }
  return problems;
}
