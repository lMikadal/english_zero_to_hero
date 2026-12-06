// The part of speech of a vocab entry in Thai. Shown next to the word only when two entries share a headword
// ("ring" verb / "ring" noun, a bonus "address" verb next to the taught noun), so the learner can tell the cards apart.
// Client-safe (pure).
const POS_TH: Readonly<Record<string, string>> = {
  noun: "คำนาม",
  verb: "คำกริยา",
  adjective: "คำคุณศัพท์",
  adverb: "คำวิเศษณ์",
  preposition: "คำบุพบท",
  pronoun: "คำสรรพนาม",
  conjunction: "คำเชื่อม",
  determiner: "คำบ่งชี้นาม",
  exclamation: "คำอุทาน",
  number: "ตัวเลข",
  "modal verb": "กริยาช่วย",
  "auxiliary verb": "กริยาช่วย",
  "indefinite article": "คำนำหน้านาม",
  "definite article": "คำนำหน้านาม",
  "infinitive marker": "to หน้ากริยา",
};

/** `pos` (the vocab entry's English part of speech) in Thai; an unknown value is returned as it is. */
export const posLabelTh = (pos: string): string => POS_TH[pos.trim().toLowerCase()] ?? pos;
