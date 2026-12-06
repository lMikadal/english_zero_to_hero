// All content rule families, in the order they are reported. Each is a pure function of the RuleContext.
import type { ContentData, Problem } from "../loader";
import { buildContext } from "./context";
import { checkAFewThai } from "./a-few-thai";
import { checkAnswerForms } from "./answer-forms";
import { checkArrangeQuestion } from "./arrange-question";
import { checkArrangeWords } from "./arrange-words";
import { checkCast } from "./cast";
import { checkCastFacts } from "./cast-facts";
import { checkCastProps } from "./cast-props";
import { checkCheckpoints } from "./checkpoint";
import { checkBonusExamples, checkBonusWords } from "./bonus";
import { checkGlossUniqueness } from "./gloss";
import { checkGlossHeadword } from "./gloss-headword";
import { checkGrammarNote, checkGrammarNoteRequired } from "./grammar-note";
import { checkGrammarNoteLength } from "./grammar-note-length";
import { checkIdiomNote, checkIdiomNoteCount, checkIdiomOnce } from "./idiom-note";
import { checkFrontedVariant } from "./fronted-variant";
import { checkMinimalPairAccents } from "./minimal-pair-accents";
import { checkStressClaims } from "./stress-claims";
import { checkWordBlocklist } from "./word-blocklist";
import { checkGrammarNotYet } from "./grammar-not-yet";
import { checkPhonemeTagSounds, checkPhonemeTags } from "./phoneme-tags";
import { checkNoteExampleAccept } from "./note-example-accept";
import { checkPhonemeIntroExamples } from "./phoneme-intro-examples";
import { checkPhraseLint } from "./phrase-lint";
import { checkReviewDictation } from "./review-dictation";
import { checkStativeContinuous } from "./stative-continuous";
import { checkStrictContraction } from "./strict-contraction";
import { checkTryOn } from "./try-on";
import { checkTenselessPastPrompt } from "./tenseless-past-prompt";
import { checkBathVowel } from "./bath-vowel";
import { checkDidPast } from "./did-past";
import { checkLiteralEscape } from "./literal-escape";
import { checkBedGloss } from "./bed-gloss";
import { checkBlankChoices } from "./blank-choices";
import { checkAsleepSleepingAccept, checkBeforeSpeakingOrder } from "./instruction-order";
import { checkClauseOrderAccept, checkConditionalForm, checkUnlessIfNotAccept, checkZeroWhenAccept } from "./conditional-form";
import { checkCountability } from "./countability";
import { checkFutureFormsAccept, checkPcFutureTime } from "./future-arrangement";
import { checkPossessivePairAccept } from "./possessive-pair-accept";
import { checkPhaseReviewCoverage } from "./phase-review-coverage";
import { checkPresentPerfectForm } from "./present-perfect-form";
import { checkMannerAdverbForm } from "./manner-adverb-form";
import { checkPatternForms } from "./pattern-forms";
import { checkDurationFacts } from "./duration-facts";
import { checkForSinceForm } from "./for-since-form";
import { checkParticiplePractice } from "./participle-practice";
import { checkExtraAcceptWords } from "./extra-accept-words";
import { checkStructureNotYet } from "./structure-not-yet";
import { checkPlacePrepositions } from "./place-prepositions";
import { checkStrictSpelling } from "./strict-spelling";
import { checkSuddenlyTense } from "./suddenly-tense";
import { checkQuestionOrder, checkSubjectQuestion } from "./question-order";
import { checkDomesticFlight } from "./domestic-flight";
import { checkHavePolicyAccepts } from "./have-policy-accepts";
import { checkProhibitionAccepts } from "./prohibition-accepts";
import { checkHaveToForm, checkModalBase, checkModalDoSupport, checkWouldLikeForm } from "./modal-base";
import { checkDeductionForm, checkMaybeForm } from "./deduction-form";
import { checkWrongComparative } from "./wrong-comparative";
import { checkMissingTheSuperlative, checkSuperlativeGroup, checkWrongSuperlative } from "./wrong-superlative";
import { checkInfinitiveForm, checkWantBareVerb } from "./infinitive-form";
import { checkCardPairMismatch } from "./card-pair-mismatch";
import { checkEllipticalAccept, checkLookForwardAccept, checkPossessiveAccept, checkStillOrderAccept, checkSynonymComparativeAccept, checkTagItemInstruction, checkTimeOfDayAccept } from "./translate-variants";
import { checkWeakFormIpa } from "./weak-form-ipa";
import { checkRequestFillBlank } from "./request-fill-blank";
import { checkCastFixedFacts } from "./cast-fixed-facts";
import { checkIrregularFormPractice } from "./irregular-form-practice";
import { checkWrongPastForm } from "./wrong-past-form";
import { checkLonePastPerfect, checkPastPerfectForm, checkReflexiveForm, checkThereWasPlural } from "./past-perfect-form";
import { checkPronunciation } from "./pronunciation";
import { checkThaiNames } from "./thai-names";
import { checkVocabForms } from "./vocab-forms";
import { checkVocabSpelling } from "./vocab-spelling";
import { checkSoundWords } from "./sound-words";
import { checkSpellWord } from "./spell-word";
import { checkCouldAbleForm, checkEdIngFeeling, checkSecondConditionalForm } from "./unreal-form";
import { checkAsAsForm, checkBothEitherForm, checkMakeDoForm, checkPassiveForm, checkPassiveVagueAgent } from "./collocation-forms";
import { checkButComma, checkFirstDeterminer, checkPosSense, checkSampleCopiesModel, checkThaiSynonymAccept, checkUseInSentenceCopy } from "./sense-and-style";
import { checkRelativeAccept, checkRelativeForm } from "./relative-form";
import { checkCardPlanningNote, checkModelLength } from "./model-length";
import { checkModelMeetsChecklist, checkOpenerNotLast, checkStudentAccept } from "./finale-checks";
import { checkIfWhetherAccept, checkReportedCommandForm, checkReportedForm, checkReportedQuestionOrder, checkReportedSameDayShift, checkReportedThatAccept } from "./reported-form";
import { checkItAdjToAccept, checkItAdjToForm } from "./it-adj-to-form";
import { checkThirdConditionalForm, checkThirdConditionalMixed } from "./third-conditional-form";
import { checkBodyPartPossessive, checkModalOf, checkMustPastObligation, checkNonDefiningThat, checkWishCouldPast, checkWishForm, checkWishWould } from "./regret-form";
import { checkBeUsedToForm, checkCausativeAccept, checkUsedToIng } from "./used-to-form";
import { checkHowAboutForm, checkLetsForm, checkQuestionTagForm, checkSuggestionAccept, checkWhyDontWeForm } from "./suggestion-form";
import { checkAlthoughBut, checkDespiteAccept, checkDespiteForm, checkForTo, checkHoweverAccept, checkHoweverPunctuation, checkPurposeAccept, checkSoThatTo, checkTtsSymbols, checkTurnOpensHowever } from "./linking-form";
import { checkPhrasalAccept, checkPhrasalBlank, checkPhrasalOrder } from "./phrasal-form";
import { checkUseInSentence } from "./use-in-sentence";
import { checkRoleplay } from "./roleplay";
import { checkLearnerSampleVoice } from "./learner-voice";
import { checkNewWordsPerDay, checkVocabMatch, checkWeekRecycle, checkWordExposure } from "./word-load";
import { checkTaughtWords, checkVocabUsedOnItsDay } from "./taught-words";

export function checkContentRules(data: ContentData): Problem[] {
  const ctx = buildContext(data);
  // One rule per line, so two branches that each add a rule merge without a conflict.
  return [
    ...checkSpellWord(ctx),
    ...checkRoleplay(ctx),
    ...checkLearnerSampleVoice(ctx),
    ...checkUseInSentence(ctx),
    ...checkUseInSentenceCopy(ctx),
    ...checkSampleCopiesModel(ctx),
    ...checkReviewDictation(ctx),
    ...checkTaughtWords(ctx),
    ...checkGrammarNotYet(ctx),
    ...checkGrammarNote(ctx),
    ...checkGrammarNoteRequired(ctx),
    ...checkGrammarNoteLength(ctx),
    ...checkIdiomNote(ctx),
    ...checkIdiomNoteCount(ctx),
    ...checkNoteExampleAccept(ctx),
    ...checkWordBlocklist(ctx),
    ...checkFrontedVariant(ctx),
    ...checkMinimalPairAccents(ctx),
    ...checkStressClaims(ctx),
    ...checkVocabUsedOnItsDay(ctx),
    ...checkGlossUniqueness(ctx),
    ...checkBonusWords(ctx),
    ...checkBonusExamples(ctx),
    ...checkGlossHeadword(ctx),
    ...checkPronunciation(ctx),
    ...checkSoundWords(ctx),
    ...checkPhonemeTags(ctx),
    ...checkPhonemeTagSounds(ctx),
    ...checkPhonemeIntroExamples(ctx),
    ...checkPhraseLint(ctx),
    ...checkTryOn(ctx),
    ...checkStativeContinuous(ctx),
    ...checkReportedForm(ctx),
    ...checkReportedThatAccept(ctx),
    ...checkReportedSameDayShift(ctx),
    ...checkReportedQuestionOrder(ctx),
    ...checkReportedCommandForm(ctx),
    ...checkIfWhetherAccept(ctx),
    ...checkAlthoughBut(ctx),
    ...checkHoweverPunctuation(ctx),
    ...checkSoThatTo(ctx),
    ...checkForTo(ctx),
    ...checkPurposeAccept(ctx),
    ...checkHoweverAccept(ctx),
    ...checkTtsSymbols(ctx),
    ...checkTurnOpensHowever(ctx),
    ...checkDespiteForm(ctx),
    ...checkDespiteAccept(ctx),
    ...checkItAdjToForm(ctx),
    ...checkItAdjToAccept(ctx),
    ...checkThirdConditionalForm(ctx),
    ...checkThirdConditionalMixed(ctx),
    ...checkModalOf(ctx),
    ...checkWishForm(ctx),
    ...checkWishWould(ctx),
    ...checkMustPastObligation(ctx),
    ...checkNonDefiningThat(ctx),
    ...checkBodyPartPossessive(ctx),
    ...checkWishCouldPast(ctx),
    ...checkBeUsedToForm(ctx),
    ...checkUsedToIng(ctx),
    ...checkCausativeAccept(ctx),
    ...checkHowAboutForm(ctx),
    ...checkLetsForm(ctx),
    ...checkWhyDontWeForm(ctx),
    ...checkSuggestionAccept(ctx),
    ...checkQuestionTagForm(ctx),
    ...checkLookForwardAccept(ctx),
    ...checkStillOrderAccept(ctx),
    ...checkTagItemInstruction(ctx),
    ...checkIdiomOnce(ctx),
    ...checkModelLength(ctx),
    ...checkCardPlanningNote(ctx),
    ...checkModelMeetsChecklist(ctx),
    ...checkOpenerNotLast(ctx),
    ...checkStudentAccept(ctx),
    ...checkStrictContraction(ctx),
    ...checkTenselessPastPrompt(ctx),
    ...checkBathVowel(ctx),
    ...checkWrongPastForm(ctx),
    ...checkPastPerfectForm(ctx),
    ...checkReflexiveForm(ctx),
    ...checkThereWasPlural(ctx),
    ...checkLonePastPerfect(ctx),
    ...checkDidPast(ctx),
    ...checkLiteralEscape(ctx),
    ...checkModalBase(ctx),
    ...checkModalDoSupport(ctx),
    ...checkDeductionForm(ctx),
    ...checkMaybeForm(ctx),
    ...checkHaveToForm(ctx),
    ...checkWouldLikeForm(ctx),
    ...checkWrongComparative(ctx),
    ...checkWrongSuperlative(ctx),
    ...checkMissingTheSuperlative(ctx),
    ...checkSuperlativeGroup(ctx),
    ...checkInfinitiveForm(ctx),
    ...checkWantBareVerb(ctx),
    ...checkCardPairMismatch(ctx),
    ...checkTimeOfDayAccept(ctx),
    ...checkPossessiveAccept(ctx),
    ...checkEllipticalAccept(ctx),
    ...checkSynonymComparativeAccept(ctx),
    ...checkAsleepSleepingAccept(ctx),
    ...checkWeakFormIpa(ctx),
    ...checkRequestFillBlank(ctx),
    ...checkBlankChoices(ctx),
    ...checkBeforeSpeakingOrder(ctx),
    ...checkBedGloss(ctx),
    ...checkCountability(ctx),
    ...checkStrictSpelling(ctx),
    ...checkSuddenlyTense(ctx),
    ...checkPlacePrepositions(ctx),
    ...checkPhaseReviewCoverage(ctx),
    ...checkPresentPerfectForm(ctx),
    ...checkExtraAcceptWords(ctx),
    ...checkParticiplePractice(ctx),
    ...checkForSinceForm(ctx),
    ...checkDurationFacts(ctx),
    ...checkPatternForms(ctx),
    ...checkAFewThai(ctx),
    ...checkConditionalForm(ctx),
    ...checkClauseOrderAccept(ctx),
    ...checkUnlessIfNotAccept(ctx),
    ...checkZeroWhenAccept(ctx),
    ...checkSecondConditionalForm(ctx),
    ...checkCouldAbleForm(ctx),
    ...checkEdIngFeeling(ctx),
    ...checkMakeDoForm(ctx),
    ...checkBothEitherForm(ctx),
    ...checkAsAsForm(ctx),
    ...checkPassiveForm(ctx),
    ...checkPassiveVagueAgent(ctx),
    ...checkRelativeForm(ctx),
    ...checkRelativeAccept(ctx),
    ...checkPhrasalOrder(ctx),
    ...checkPhrasalAccept(ctx),
    ...checkPhrasalBlank(ctx),
    ...checkPosSense(ctx),
    ...checkFirstDeterminer(ctx),
    ...checkButComma(ctx),
    ...checkThaiSynonymAccept(ctx),
    ...checkFutureFormsAccept(ctx),
    ...checkPcFutureTime(ctx),
    ...checkMannerAdverbForm(ctx),
    ...checkStructureNotYet(ctx),
    ...checkPossessivePairAccept(ctx),
    ...checkQuestionOrder(ctx),
    ...checkSubjectQuestion(ctx),
    ...checkDomesticFlight(ctx),
    ...checkHavePolicyAccepts(ctx),
    ...checkProhibitionAccepts(ctx),
    ...checkCastFixedFacts(ctx),
    ...checkIrregularFormPractice(ctx),
    ...checkArrangeWords(ctx),
    ...checkArrangeQuestion(ctx),
    ...checkAnswerForms(ctx),
    ...checkCast(ctx),
    ...checkCastProps(ctx),
    ...checkCastFacts(ctx),
    ...checkThaiNames(ctx),
    ...checkVocabForms(ctx),
    ...checkVocabSpelling(ctx),
    ...checkWordExposure(ctx),
    ...checkWeekRecycle(ctx),
    ...checkVocabMatch(ctx),
    ...checkNewWordsPerDay(ctx),
    ...checkCheckpoints(ctx),
  ];
}
