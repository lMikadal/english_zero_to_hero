// The forms of a vocab entry (`forms`, docs/CONTENT_SCHEMA.md) as the word detail page lists them. Pure and client-safe.

const FORM_LABEL_TH: Readonly<Record<string, string>> = {
  plural: "พหูพจน์",
  past: "อดีต (ช่อง 2)",
  pastParticiple: "ช่อง 3",
  ing: "เติม -ing",
  thirdPerson: "เอกพจน์บุรุษที่ 3",
  present: "ปัจจุบัน",
  negative: "ปฏิเสธ",
  comparative: "ขั้นกว่า",
  superlative: "ขั้นสุด",
  adverb: "คำวิเศษณ์",
  adjective: "คำคุณศัพท์",
  object: "กรรม",
  possessive: "แสดงความเป็นเจ้าของ",
  usSpelling: "สะกดแบบ US",
  ukSpelling: "สะกดแบบ UK",
  pattern: "ตามด้วย",
};

const PATTERN_TH: Readonly<Record<string, string>> = {
  ing: "กริยาเติม -ing",
  to: "to + กริยา",
  both: "to + กริยา หรือ กริยาเติม -ing",
};

/** Notes for the content checker, not forms the learner reads. */
const HIDDEN = new Set(["gradable"]);

/** `en`: the value is English (mark it lang="en"). */
export type ShownForm = { key: string; label: string; value: string; en: boolean };

export function shownForms(forms: Readonly<Record<string, string>>): ShownForm[] {
  return Object.entries(forms).flatMap(([key, value]): ShownForm[] => {
    if (HIDDEN.has(key)) return [];
    const label = Object.hasOwn(FORM_LABEL_TH, key) ? FORM_LABEL_TH[key] : key;
    if (key === "pattern" && Object.hasOwn(PATTERN_TH, value)) return [{ key, label, value: PATTERN_TH[value], en: false }];
    return [{ key, label, value, en: true }];
  });
}
