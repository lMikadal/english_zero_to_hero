import { describe, expect, it } from "vitest";
import { MAX_CHUNK_CHARS, splitForSpeech } from "./speech-chunks";

// Copies of the longest audio texts in the course (d365-listen-01, 245 words; d336-listen-01, 138 words). Copied, not
// read from content/, so the test does not depend on which lessons exist.
const D365 =
  "My year of English. A year ago, my English was not very good. I could read reports at the hospital, but I was too shy to speak. When a family asked me a question in English, I often called a colleague. I wish I had started earlier! Then I made a plan, and I have been learning English for a year now, thirty minutes every day. What was hard? Listening was the hardest thing. People spoke so fast, and at first I understood almost nothing. The grammar was difficult too, and the past perfect was the most difficult of all. What helped me? First, I listened to short stories every morning in the car. Also, I practised conversations with Emma, who is very patient. She told me not to worry about mistakes. For example, I once asked a patient's mother, \"How old are you?\" when I wanted to ask, \"How are you?\" We both laughed. What can I do now? I can have a conversation with a patient's family, write a polite email and give a short presentation at work. Last month I read a whole book in English! My next goal is my trip to England in the spring. If everything goes well, I will visit museums and talk to people there in English. I'm a little nervous, but I'm ready. If I had stopped in the first month, I would never have come this far. So don't stop. A little every day works.";
const D336 =
  "Hi, I'm Rose, and I want to tell you about Songkran. Songkran, which is the Thai New Year, is in the middle of April. It is a national holiday, so many people go back to their families. In the morning, families gather and go to the temple to pray. Then young people pour a little water over the hands of elderly people, because they respect them. In the afternoon, the fun starts: people throw water at everyone in the street, and children have water fights. It is the hottest time of the year, so the water feels great. Chiang Mai, where my mother lives, has the biggest water fights of all. If you visit Thailand in April, put your phone in a plastic bag, and don't throw water at people on motorbikes. I wish Songkran were every month!";

const words = (s: string) => s.split(/\s+/).filter(Boolean);
/** Every chunk is one or more whole sentences: it ends with sentence punctuation (maybe a closing quote). */
const endsSentence = (s: string) => /[.!?]["'”’)]*$/.test(s);

describe("splitForSpeech", () => {
  it("leaves a text up to the limit as one piece, exactly as given", () => {
    expect(splitForSpeech("hello")).toEqual(["hello"]);
    const two = "So don't stop. A little every day works.";
    expect(splitForSpeech(two)).toEqual([two]);
    const atLimit = "a".repeat(MAX_CHUNK_CHARS - 1) + ".";
    expect(splitForSpeech(atLimit)).toEqual([atLimit]);
  });

  // Review of PR #129: one sentence of 300 characters is about 20 s, past Chrome's cut-off, so it is cut too.
  describe("a single sentence longer than the limit", () => {
    const clause = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

    it("is cut at the last , ; or : before the limit, and re-joins to the same text", () => {
      const text = `${clause(12)}, ${clause(8)}; ${clause(10)}: ${clause(9)}, ${clause(12)}, ${clause(6)} and the end.`;
      expect(text.length).toBeGreaterThan(2 * MAX_CHUNK_CHARS);
      const chunks = splitForSpeech(text);
      expect(chunks.length).toBeGreaterThan(2);
      expect(chunks.join(" ")).toBe(text);
      for (const c of chunks) expect(c.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
      for (const c of chunks.slice(0, -1)) expect(c).toMatch(/[,;:]$/);
    });

    it("without punctuation is cut at the last space before the limit", () => {
      const text = `${clause(50)} end.`;
      expect(text.length).toBeGreaterThan(2 * MAX_CHUNK_CHARS);
      const chunks = splitForSpeech(text);
      expect(chunks.length).toBeGreaterThan(2);
      expect(chunks.join(" ")).toBe(text);
      for (const c of chunks) expect(c.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
      // Each cut is at the LAST space: the next word would not have fitted.
      for (let i = 0; i < chunks.length - 1; i++) expect(chunks[i].length + 1 + chunks[i + 1].split(" ")[0].length).toBeGreaterThan(MAX_CHUNK_CHARS);
    });

    it("a single 200-character word has nowhere to cut and stays whole", () => {
      const word = "a".repeat(200);
      expect(splitForSpeech(word)).toEqual([word]);
      const text = `Short start. ${word} short end.`;
      const chunks = splitForSpeech(text);
      expect(chunks.join(" ")).toBe(text);
      expect(chunks).toContain(word);
    });
  });

  for (const [name, text] of [["d365-listen-01", D365], ["d336-listen-01", D336]] as const) {
    it(`splits ${name} into whole sentences, in order, losing nothing`, () => {
      const chunks = splitForSpeech(text);
      expect(chunks.length).toBeGreaterThan(1);
      expect(words(chunks.join(" "))).toEqual(words(text));
      for (const c of chunks) {
        expect(c).toBe(c.trim());
        expect(endsSentence(c) || /[,;:]$/.test(c)).toBe(true);
      }
      for (const c of chunks) expect(c.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
    });
  }

  it("keeps a quoted question with the words after it (no split before a lower-case word)", () => {
    const chunks = splitForSpeech(D365);
    const quoted = chunks.find((c) => c.includes("How old are you?"));
    expect(quoted).toContain("\"How old are you?\" when I wanted to ask, \"How are you?\"");
  });

  it("splits after a closing quote when a new sentence starts", () => {
    const text = `${"x ".repeat(70)}end. "Someone must have eaten it!" said Tom. "It can't have been Sam," said Ann. ${"y ".repeat(60)}done.`;
    const chunks = splitForSpeech(text);
    expect(words(chunks.join(" "))).toEqual(words(text));
    expect(chunks.some((c) => c.startsWith("\"Someone") || c.includes("end. \"Someone"))).toBe(true);
    for (const c of chunks) expect(c.startsWith("said")).toBe(false);
  });

  it("never splits inside abbreviations, initials, decimals or times", () => {
    const filler = "This is a long sentence that only makes the whole text longer than the limit for one piece.";
    const text = `${filler} Mr. Brown met Dr. Lee and Mrs. Green at 7.30 p.m. on St. John's Road, e.g. near J. K. Smith's shop. ${filler} ${filler}`;
    const chunks = splitForSpeech(text);
    expect(words(chunks.join(" "))).toEqual(words(text));
    const middle = chunks.find((c) => c.includes("Mr."));
    expect(middle).toContain("Mr. Brown met Dr. Lee and Mrs. Green at 7.30 p.m. on St. John's Road, e.g. near J. K. Smith's shop.");
  });

  it("an ellipsis before a lower-case word does not end the sentence", () => {
    const text = `${"z ".repeat(70)}stop. There is a small mark on your desk... and your bag is open. ${"w ".repeat(70)}end.`;
    const chunks = splitForSpeech(text);
    expect(chunks.some((c) => c.includes("desk... and your bag is open."))).toBe(true);
  });

  it("\"No.\" in a dialogue ends a sentence, \"No. 5\" does not", () => {
    const filler = "This is a long sentence that only makes the whole text longer than the limit for one piece.";
    const chunks = splitForSpeech(`${filler} Kate: Did you swim? Tom: No. The sea was too rough. ${filler} We live at No. 5 Park Road.`);
    expect(chunks.some((c) => c.includes("We live at No. 5 Park Road."))).toBe(true);
    expect(chunks.some((c) => c.endsWith("at No."))).toBe(false);
    expect(chunks.some((c) => c.endsWith("Tom: No.") || c.includes("Tom: No. The sea"))).toBe(true);
  });
});
