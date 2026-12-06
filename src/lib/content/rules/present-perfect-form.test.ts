// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPresentPerfectForm } from "./present-perfect-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const v = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
const bank = [v("visit"), v("see", { past: "saw", pastParticiple: "seen" }), v("eat", { past: "ate", pastParticiple: "eaten" }), v("go", { past: "went", pastParticiple: "gone" }), v("be", { past: "was / were", pastParticiple: "been" }), v("buy", { past: "bought", pastParticiple: "bought" }), v("take", { past: "took", pastParticiple: "taken" }), v("say", { past: "said", pastParticiple: "said" }), v("tell", { past: "told", pastParticiple: "told" })];
const say = (text: string): Exercise => ({ id: exId(151, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkPresentPerfectForm(buildContext(data([lessonFile(151, [], [say(text)])], [vocabFile(bank)])));
const rules = (t: string) => run(t).map((p) => `${p.rule}:${p.severity ?? "error"}`);

describe("present-perfect-form: the classic mistakes of Thai learners", () => {
  it("a finished-time word with the present perfect is an error", () => {
    for (const t of ["I have seen him yesterday.", "She has visited Mali last week.", "We have been to Japan in 2020.", "I have eaten rice two days ago.", "Leo has taken the bus last year.", "When have you visited Mali?"]) expect(rules(t), t).toContain("present-perfect-time:error");
    for (const t of ["I have seen him today.", "She has visited Mali this week.", "I saw him yesterday.", "I have never been to Japan.", "We have been here for a week."]) expect(rules(t).filter((r) => r.startsWith("present-perfect-time")), t).toEqual([]);
  });
  it("a finished time of the reporting verb is not the time of a present perfect in the reported clause (d363-write-04)", () => {
    for (const t of ["Yesterday my students asked me what I have seen this year.", "My pupils asked me yesterday what I have seen this year.", "Last week she told me that she has visited Mali.", "Two days ago Leo asked me if I have seen it."]) expect(rules(t).filter((r) => r.startsWith("present-perfect-time")), t).toEqual([]);
    // the finished time inside the reported clause is still the mistake; "that" as a pronoun (not followed by a subject) starts no clause
    for (const t of ["My students asked me what I have seen yesterday.", "She told me that she has visited Mali last week.", "She said that she has seen it yesterday.", "I have said that last week.", "I have told him that two days ago."]) expect(rules(t), t).toContain("present-perfect-time:error");
  });
  it("the past form instead of the participle, and has / have agreement, are errors", () => {
    for (const t of ["I have went to Japan.", "She has saw the temple.", "We have ate rice.", "They have took a bus.", "I has been to Japan.", "She have visited Mali.", "Leo have seen it.", "They has eaten."]) expect(rules(t), t).toContain("present-perfect-form:error");
    for (const t of ["I have gone home.", "She has seen the temple.", "I have bought a bag.", "He has been to Japan.", "I've seen it.", "She hasn't eaten."]) expect(rules(t).filter((r) => r.startsWith("present-perfect-form")), t).toEqual([]);
  });
  it("ever in a statement, a double negative and yet in a positive statement are errors", () => {
    for (const t of ["I have ever been to Japan.", "I have not never been to Japan.", "I haven't never seen it.", "I have visited Mali yet.", "She has eaten yet."]) expect(rules(t), t).toContain("present-perfect-form:error");
    for (const t of ["Have you ever been to Japan?", "I have never been to Japan.", "I have not visited Mali yet.", "She has already eaten.", "She has eaten already.", "It is the best food I have ever eaten.", "Have you eaten yet?"]) expect(rules(t).filter((r) => r.startsWith("present-perfect-form")), t).toEqual([]);
  });
  it("a short answer that starts with No is not a double negative: No, I have never skied", () => {
    for (const t of ["No, I have never visited Mali.", "No, I haven't visited Mali.", "No, never."]) expect(rules(t).filter((r) => r.startsWith("present-perfect-form")), t).toEqual([]);
    for (const t of ["I haven't never seen it.", "She has not never been."]) expect(rules(t), t).toContain("present-perfect-form:error");
  });
  it("never and not in two different clauses is not a double negative", () => {
    for (const t of ["Leo has never visited Mali, and he has not seen it yet.", "I have never been to Japan, and I have not eaten yet."]) expect(rules(t).filter((r) => r.startsWith("present-perfect-form")), t).toEqual([]);
  });
  it("a present perfect reply to a question that carries a finished time is a warning (finished-time-reply)", () => {
    for (const t of ["Ann: Where were you on Saturday, Leo? Leo: I have been to the stadium.", "Where did you go yesterday? I have visited Mali."]) expect(rules(t), t).toContain("finished-time-reply:warning");
    for (const t of ["Ann: Where were you on Saturday, Leo? Leo: I was at the stadium.", "Do you play on Saturday? I have seen it.", "Have you ever been to Japan? Yes, I have.", "Where were you yesterday? I have never visited Mali."]) expect(rules(t).filter((r) => r.startsWith("finished-time-reply")), t).toEqual([]);
  });
  it("a finished time in another clause is not a time word of the perfect clause", () => {
    for (const t of ["Leo's cousin visited Mali two years ago and he has worked there since November.", "I saw him yesterday, and I have visited Mali since."]) expect(rules(t).filter((r) => r.startsWith("present-perfect-time")), t).toEqual([]);
    expect(rules("I have seen him two days ago and she visited Mali."), "same clause").toContain("present-perfect-time:error");
  });
  it("since + a finished time is the start of the period, not a finished time (week 41: since last year, since two days ago is still an error)", () => {
    for (const t of ["Ann has been playing the drums since last year.", "The council has been working on the path since last month.", "I have lived here since last summer.", "Since last week Leo has been going climbing."]) expect(rules(t).filter((r) => r.startsWith("present-perfect-time")), t).toEqual([]);
    for (const t of ["She has visited Mali last week.", "I have seen him last year, and I have known him since."]) expect(rules(t), t).toContain("present-perfect-time:error");
  });
  it("in this decade / week / month / year + a present perfect is a warning: say 'This decade the town has ...' (no in)", () => {
    for (const t of ["The town has visited Mali in this decade.", "In this decade the town has visited Mali.", "She has eaten rice in this week."]) expect(rules(t), t).toContain("in-this-period:warning");
    for (const t of ["This decade the town has visited Mali.", "She has eaten rice this week.", "In this decade the town was small.", "I have seen it today."]) expect(rules(t).filter((r) => r.startsWith("in-this-period")), t).toEqual([]);
  });
  it("did you ever is an error as a model answer, an extra accept is allowed", () => {
    expect(rules("Did you ever go to Japan?")).toContain("present-perfect-form:error");
    const ex = { id: exId(155, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["Have you ever been to Japan", "Did you ever go to Japan"] } as Exercise;
    expect(checkPresentPerfectForm(buildContext(data([lessonFile(155, [], [ex])], [vocabFile(bank)])))).toEqual([]);
  });
  it("I / we have gone to is a warning (they are still there): been is for a visit that is over", () => {
    for (const t of ["I have gone to Japan.", "We have gone to Japan.", "Have you gone to Japan?"]) expect(rules(t), t).toContain("been-gone-person:warning");
    for (const t of ["He has gone to Japan.", "Leo has gone to the hospital.", "I have been to Japan."]) expect(rules(t).filter((r) => r.startsWith("been-gone-person")), t).toEqual([]);
  });
  it("a cast name that is spelled like a past form is the name: Has Rose ever ridden a buffalo? (rose = the past of rise)", () => {
    const withRise = [...bank, v("rise", { past: "rose", pastParticiple: "risen" }), v("ride", { past: "rode", pastParticiple: "ridden" })];
    const go = (text: string) => checkPresentPerfectForm(buildContext(data([lessonFile(199, [], [say(text)])], [vocabFile(withRise)]))).map((p) => p.rule);
    expect(go("Has Rose ever ridden a buffalo?")).toEqual([]);
    expect(go("How long has Rose taught English?")).toEqual([]);
    expect(go("I have rode a buffalo.")).toContain("present-perfect-form");
  });
});

describe("present-perfect-time (week 46): would / should / could have + participle is not the present perfect", () => {
  it("is quiet on a third conditional with a finished time", () => {
    for (const t of ["If I had listened to them, I wouldn't have seen it two years ago.", "I would have seen it yesterday.", "I wouldn't have seen it yesterday.", "You shouldn't have taken it last week.", "I would've seen it yesterday."]) expect(rules(t), t).toEqual([]);
    expect(rules("I have seen him yesterday.")).toEqual(["present-perfect-time:error"]);
  });
});

describe("present-perfect-form (week 48): a perfect modal question (Why can't it have been ...? Could he have seen it?) is not he / it + have", () => {
  it("is quiet when a modal stands before the subject", () => {
    for (const t of ["Why can't it have been Leo's father?", "Could he have seen it?", "Might she have seen it?", "Should he have seen it?"]) expect(rules(t), t).toEqual([]);
    expect(rules("He have seen it.")).toEqual(["present-perfect-form:error"]);
  });
});
