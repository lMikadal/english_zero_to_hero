// Decisions the matching rules cannot make (see match.ts). Each names a bank id and why. Only headword, part of speech
// and level are taken from the Oxford list; the sense words below are ours.
import type { MatchDecisions } from "./match";

export const DECISIONS = {
  /** One part of speech at two levels by sense: the level of the sense the bank entry teaches (its Thai gloss). */
  senseLevel: {
    "v-bank": "A1", // ธนาคาร = the money sense (A1), not a river bank (B1)
    "v-race": "A2", // การแข่งขันวิ่ง = a competition (A2), not a race of people (B1)
    "v-ring-noun": "A2", // แหวน = ring1, the jewellery (A2), not ring2 n. "a phone call" (B1)
  },
  /** The same word and sense, which Oxford labels with another part of speech. */
  otherPos: {
    "v-other": "adjective", // determiner here, adj./pron. in Oxford ("the other one")
    "v-last": "determiner", // "last week": adjective here, det. in Oxford
    "v-lot": "pronoun", // "a lot of": noun here, pron. in Oxford
    "v-born": "verb", // "was born": adjective here, Oxford lists born as v.
    "v-plenty": "pronoun", // "plenty of": noun here, pron. in Oxford
  },
  /** Inflected bank headwords whose Oxford headword is the base form. */
  lemma: {
    "v-these": "this", // plural of this (Oxford lists this det./pron.)
    "v-those": "that", // plural of that
    "v-socks": "sock",
    "v-stairs": "stair",
    "v-glasses": "glass", // แว่นตา: Oxford's glass entry covers glasses (spectacles)
  },
} as const satisfies MatchDecisions;
