// All content rule families, in the order they are reported. Each is a pure function of the RuleContext.
import type { ContentData, Problem } from "../loader";
import { buildContext } from "./context";
import { checkAnswerForms } from "./answer-forms";
import { checkArrangeQuestion } from "./arrange-question";
import { checkArrangeWords } from "./arrange-words";
import { checkCast } from "./cast";
import { checkCastFacts } from "./cast-facts";
import { checkCastProps } from "./cast-props";
import { checkCheckpoints } from "./checkpoint";
import { checkGlossUniqueness } from "./gloss";
import { checkGrammarNote, checkGrammarNoteRequired } from "./grammar-note";
import { checkGrammarNoteLength } from "./grammar-note-length";
import { checkFrontedVariant } from "./fronted-variant";
import { checkMinimalPairAccents } from "./minimal-pair-accents";
import { checkStressClaims } from "./stress-claims";
import { checkWordBlocklist } from "./word-blocklist";
import { checkGrammarNotYet } from "./grammar-not-yet";
import { checkPhonemeTagSounds, checkPhonemeTags } from "./phoneme-tags";
import { checkPhraseLint } from "./phrase-lint";
import { checkStativeContinuous } from "./stative-continuous";
import { checkStrictContraction } from "./strict-contraction";
import { checkTryOn } from "./try-on";
import { checkTenselessPastPrompt } from "./tenseless-past-prompt";
import { checkBathVowel } from "./bath-vowel";
import { checkDidPast } from "./did-past";
import { checkLiteralEscape } from "./literal-escape";
import { checkModalBase } from "./modal-base";
import { checkWrongComparative } from "./wrong-comparative";
import { checkInfinitiveForm, checkWantBareVerb } from "./infinitive-form";
import { checkCardPairMismatch } from "./card-pair-mismatch";
import { checkEllipticalAccept, checkPossessiveAccept, checkSynonymComparativeAccept, checkTimeOfDayAccept } from "./translate-variants";
import { checkWeakFormIpa } from "./weak-form-ipa";
import { checkRequestFillBlank } from "./request-fill-blank";
import { checkCastFixedFacts } from "./cast-fixed-facts";
import { checkIrregularFormPractice } from "./irregular-form-practice";
import { checkWrongPastForm } from "./wrong-past-form";
import { checkPronunciation } from "./pronunciation";
import { checkThaiNames } from "./thai-names";
import { checkVocabForms } from "./vocab-forms";
import { checkVocabSpelling } from "./vocab-spelling";
import { checkSoundWords } from "./sound-words";
import { checkNewWordsPerDay, checkVocabMatch, checkWeekRecycle, checkWordExposure } from "./word-load";
import { checkTaughtWords, checkVocabUsedOnItsDay } from "./taught-words";

export function checkContentRules(data: ContentData): Problem[] {
  const ctx = buildContext(data);
  return [...checkTaughtWords(ctx), ...checkGrammarNotYet(ctx), ...checkGrammarNote(ctx), ...checkGrammarNoteRequired(ctx), ...checkGrammarNoteLength(ctx), ...checkWordBlocklist(ctx), ...checkFrontedVariant(ctx), ...checkMinimalPairAccents(ctx), ...checkStressClaims(ctx), ...checkVocabUsedOnItsDay(ctx), ...checkGlossUniqueness(ctx), ...checkPronunciation(ctx), ...checkSoundWords(ctx), ...checkPhonemeTags(ctx), ...checkPhonemeTagSounds(ctx), ...checkPhraseLint(ctx), ...checkTryOn(ctx), ...checkStativeContinuous(ctx), ...checkStrictContraction(ctx), ...checkTenselessPastPrompt(ctx), ...checkBathVowel(ctx), ...checkWrongPastForm(ctx), ...checkDidPast(ctx), ...checkLiteralEscape(ctx), ...checkModalBase(ctx), ...checkWrongComparative(ctx), ...checkInfinitiveForm(ctx), ...checkWantBareVerb(ctx), ...checkCardPairMismatch(ctx), ...checkTimeOfDayAccept(ctx), ...checkPossessiveAccept(ctx), ...checkEllipticalAccept(ctx), ...checkSynonymComparativeAccept(ctx), ...checkWeakFormIpa(ctx), ...checkRequestFillBlank(ctx), ...checkCastFixedFacts(ctx), ...checkIrregularFormPractice(ctx), ...checkArrangeWords(ctx), ...checkArrangeQuestion(ctx), ...checkAnswerForms(ctx), ...checkCast(ctx), ...checkCastProps(ctx), ...checkCastFacts(ctx), ...checkThaiNames(ctx), ...checkVocabForms(ctx), ...checkVocabSpelling(ctx), ...checkWordExposure(ctx), ...checkWeekRecycle(ctx), ...checkVocabMatch(ctx), ...checkNewWordsPerDay(ctx), ...checkCheckpoints(ctx)];
}
