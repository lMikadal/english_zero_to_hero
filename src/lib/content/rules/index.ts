// All content rule families, in the order they are reported. Each is a pure function of the RuleContext.
import type { ContentData, Problem } from "../loader";
import { isBonusFile } from "@/lib/bonus/config";
import { buildContext, type RuleContext } from "./context";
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
import { checkPhonemeDrillHardFinals, checkPhonemeDrillInstructions } from "./phoneme-drill-items";
import { checkPhonemeDrillBalance, checkPhonemeDrillCopies, checkPhonemeDrillFiles, checkPhonemeDrillPairs, checkPhonemeDrillShared, checkPhonemeDrillWords } from "./phoneme-drill";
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
import { checkJigsawCollection, checkJigsawLessons } from "./jigsaw";

/** Rules that compare bonus entries with the course (they read the whole bank and report the bonus side). */
const BONUS_AWARE: readonly ((ctx: RuleContext) => Problem[])[] = [checkGlossUniqueness, checkBonusWords, checkBonusExamples];

/**
 * Every rule, run so that the bonus decks (content/vocab/oxford-3000-bonus/) can never change a course result:
 * 1. the course rules run on the context as built: `ctx.bank` is the course bank (buildContext keeps the decks in
 *    `ctx.bonus`), so a bonus "record" verb cannot lend its IPA, forms or part of speech to the taught "record" noun;
 * 2. the same rules run once more on the bonus entries alone (no lessons, no checkpoints, nothing taught), and only the
 *    problems inside the bonus files are kept: the entry checks (vocab-forms, word-blocklist, bath-vowel ...) still apply;
 * 3. BONUS_AWARE rules read `ctx.bonus` as well; their problems land on the bonus side.
 * Problems keep the order of the rule list.
 */
export function checkContentRules(data: ContentData): Problem[] {
  const ctx = buildContext(data);
  const entriesOnly: RuleContext = { lessons: [], checkpoints: [], units: [], taughtIn: new Map(), bank: ctx.bonus, bonus: new Map(), drills: [], pictures: [] };
  return allRules().flatMap((rule) =>
    BONUS_AWARE.includes(rule)
      ? rule(ctx)
      : [...rule(ctx), ...(entriesOnly.bank.size ? rule(entriesOnly).filter((p) => isBonusFile(p.file)) : [])],
  );
}

function allRules(): ((ctx: RuleContext) => Problem[])[] {
  // One rule per line, so two branches that each add a rule merge without a conflict.
  return [
    checkJigsawCollection,
    checkJigsawLessons,
    checkSpellWord,
    checkRoleplay,
    checkLearnerSampleVoice,
    checkUseInSentence,
    checkUseInSentenceCopy,
    checkSampleCopiesModel,
    checkReviewDictation,
    checkTaughtWords,
    checkGrammarNotYet,
    checkGrammarNote,
    checkGrammarNoteRequired,
    checkGrammarNoteLength,
    checkIdiomNote,
    checkIdiomNoteCount,
    checkNoteExampleAccept,
    checkWordBlocklist,
    checkFrontedVariant,
    checkMinimalPairAccents,
    checkStressClaims,
    checkVocabUsedOnItsDay,
    checkGlossUniqueness,
    checkBonusWords,
    checkBonusExamples,
    checkGlossHeadword,
    checkPronunciation,
    checkSoundWords,
    checkPhonemeTags,
    checkPhonemeTagSounds,
    checkPhonemeIntroExamples,
    checkPhraseLint,
    checkTryOn,
    checkStativeContinuous,
    checkReportedForm,
    checkReportedThatAccept,
    checkReportedSameDayShift,
    checkReportedQuestionOrder,
    checkReportedCommandForm,
    checkIfWhetherAccept,
    checkAlthoughBut,
    checkHoweverPunctuation,
    checkSoThatTo,
    checkForTo,
    checkPurposeAccept,
    checkHoweverAccept,
    checkTtsSymbols,
    checkTurnOpensHowever,
    checkDespiteForm,
    checkDespiteAccept,
    checkItAdjToForm,
    checkItAdjToAccept,
    checkThirdConditionalForm,
    checkThirdConditionalMixed,
    checkModalOf,
    checkWishForm,
    checkWishWould,
    checkMustPastObligation,
    checkNonDefiningThat,
    checkBodyPartPossessive,
    checkWishCouldPast,
    checkBeUsedToForm,
    checkUsedToIng,
    checkCausativeAccept,
    checkHowAboutForm,
    checkLetsForm,
    checkWhyDontWeForm,
    checkSuggestionAccept,
    checkQuestionTagForm,
    checkLookForwardAccept,
    checkStillOrderAccept,
    checkTagItemInstruction,
    checkIdiomOnce,
    checkModelLength,
    checkCardPlanningNote,
    checkModelMeetsChecklist,
    checkOpenerNotLast,
    checkStudentAccept,
    checkStrictContraction,
    checkTenselessPastPrompt,
    checkBathVowel,
    checkWrongPastForm,
    checkPastPerfectForm,
    checkReflexiveForm,
    checkThereWasPlural,
    checkLonePastPerfect,
    checkDidPast,
    checkLiteralEscape,
    checkModalBase,
    checkModalDoSupport,
    checkDeductionForm,
    checkMaybeForm,
    checkHaveToForm,
    checkWouldLikeForm,
    checkWrongComparative,
    checkWrongSuperlative,
    checkMissingTheSuperlative,
    checkSuperlativeGroup,
    checkInfinitiveForm,
    checkWantBareVerb,
    checkCardPairMismatch,
    checkTimeOfDayAccept,
    checkPossessiveAccept,
    checkEllipticalAccept,
    checkSynonymComparativeAccept,
    checkAsleepSleepingAccept,
    checkWeakFormIpa,
    checkRequestFillBlank,
    checkBlankChoices,
    checkBeforeSpeakingOrder,
    checkBedGloss,
    checkCountability,
    checkStrictSpelling,
    checkSuddenlyTense,
    checkPlacePrepositions,
    checkPhaseReviewCoverage,
    checkPresentPerfectForm,
    checkExtraAcceptWords,
    checkParticiplePractice,
    checkForSinceForm,
    checkDurationFacts,
    checkPatternForms,
    checkAFewThai,
    checkConditionalForm,
    checkClauseOrderAccept,
    checkUnlessIfNotAccept,
    checkZeroWhenAccept,
    checkSecondConditionalForm,
    checkCouldAbleForm,
    checkEdIngFeeling,
    checkMakeDoForm,
    checkBothEitherForm,
    checkAsAsForm,
    checkPassiveForm,
    checkPassiveVagueAgent,
    checkRelativeForm,
    checkRelativeAccept,
    checkPhrasalOrder,
    checkPhrasalAccept,
    checkPhrasalBlank,
    checkPosSense,
    checkFirstDeterminer,
    checkButComma,
    checkThaiSynonymAccept,
    checkFutureFormsAccept,
    checkPcFutureTime,
    checkMannerAdverbForm,
    checkStructureNotYet,
    checkPossessivePairAccept,
    checkQuestionOrder,
    checkSubjectQuestion,
    checkDomesticFlight,
    checkHavePolicyAccepts,
    checkProhibitionAccepts,
    checkCastFixedFacts,
    checkIrregularFormPractice,
    checkArrangeWords,
    checkArrangeQuestion,
    checkAnswerForms,
    checkCast,
    checkCastProps,
    checkCastFacts,
    checkThaiNames,
    checkVocabForms,
    checkVocabSpelling,
    checkWordExposure,
    checkWeekRecycle,
    checkVocabMatch,
    checkNewWordsPerDay,
    checkCheckpoints,
    checkPhonemeDrillFiles,
    checkPhonemeDrillWords,
    checkPhonemeDrillPairs,
    checkPhonemeDrillBalance,
    checkPhonemeDrillCopies,
    checkPhonemeDrillShared,
    checkPhonemeDrillInstructions,
    checkPhonemeDrillHardFinals,
  ];
}
