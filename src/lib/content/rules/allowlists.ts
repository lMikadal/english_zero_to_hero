// The ONLY place where words are allowed in learner-facing English without being taught (rule "taught-words").
// Every list here must SHRINK over time; tests (allowlists.stale.test.ts) fail when an entry makes an item redundant.
// Adding a word here is a decision, not a fix: prefer teaching the word earlier or rewriting the sentence.
//
// Everything is lower case except PROPER_NAMES (which also drives the arrange_words rule, see arrange-words.ts).

/**
 * Closed-class words with no entry (and none planned): they are not "new vocabulary", the course introduces them
 * through patterns (My name is..., This is a...). A test fails if one of these gets a vocab entry.
 */
export const FUNCTION_WORDS: readonly string[] = [
  "a", "an", "the", // articles
  "and", "or", // conjunctions ("but" has an entry: v-but, day 40)
  "of", "to", "at", // prepositions
  "baht", // the currency of the learner's country, used in the number lessons (a loanword, not an Oxford word)
];

/**
 * Oxford A1 words that are used from day 1 but have no vocab entry yet. Known gap: give each an entry, then delete it
 * here. A test fails as soon as an entry exists, so this list cannot rot.
 */
export const A1_WORDS_WITHOUT_ENTRY_YET: readonly string[] = [
  "i", "you", "it", "my", "your", // pronouns and determiners of the day-1 patterns
  "what", "who", // question words
];

/**
 * Words that HAVE an entry, but the reviewed lessons use them before the entry's day. word -> the LATEST lesson day
 * on which it may still be used untaught (always before the entry's day). Fix for the content writer: teach the entry
 * earlier, then delete the word here. A test fails when the entry is missing, the word is no longer used untaught,
 * or the limit is not before the teaching day.
 */
export const USED_BEFORE_TAUGHT: Readonly<Record<string, number>> = {
  // forms of "be" are used as chunks from day 1 (My name IS Sam, I AM Ann); v-be is taught on day 8
  am: 7, is: 7, are: 7,
  in: 11, // v-in is taught on day 12; "Ann is in my school" (day 9), "I work in a school" (day 11)
  yes: 9, no: 9, // Yes / No answer choices in the day-3 and day-4 reading questions; v-yes, v-no are taught on day 10
  // day-1 patterns ("This is a pen", "I have a cat"); the entries arrive with the week-3 grammar (days 15-17)
  this: 14, have: 15,
  too: 159, // "Nice to meet you, too" (day 1) and "too much / too many" (days 113-118); v-too is taught on day 164 (too + adjective)
  // 11-19 are first heard as the -teen pattern in the pronunciation sections of days 10-11; cards come in week 3
  eleven: 10, twelve: 14, thirteen: 13, fourteen: 14, fifteen: 11, sixteen: 10, seventeen: 10, eighteen: 10, nineteen: 10,
  // thirty ... ninety: the -ty pattern of days 11-14 (ages, "She is thirty"); the cards come in week 4 (days 22-26)
  thirty: 14, forty: 14, fifty: 14, sixty: 11, seventy: 11, eighty: 11, ninety: 11,
};

/**
 * Number words with no entry of their own. Empty since week 4: thirty ... ninety have entries (days 22-26).
 * Kept (empty) so a future number word without an entry has a place to go.
 */
export const NUMBER_WORDS_WITHOUT_ENTRY: readonly string[] = [];

/**
 * Names of people, places and brands used in the lessons. Written as they are spelled (capital first letter).
 * arrange_words checks that a capitalised mid-sentence word is in this list (UI and content must agree).
 */
export const PROPER_NAMES: readonly string[] = [
  "Sam", "Ann", "Ben", "Mai", "Tom", "Nok", "Max", "Jen", "Jim", "Lek", "Jack", "Pim", "Kate", "Lisa", "Fon", "Rose", "Dan", "Leo", "Mali", "Ray", "Nan", "Emma", "Thailand", "Bangkok", "England", "Japan", "Chiang",
  // Emma (line above, week 49): a teacher from England at Rose's school in Bangkok (docs/CAST.md)
  "Thai", "Songkran", "Loy", "Krathong", // week 48: the Thai festivals (Songkran, Loy Krathong; a krathong is the small float) and the word Thai, not Oxford words
];

/**
 * One Thai spelling per character name (rule "thai-names"). Add the Thai spelling of every new person in PROPER_NAMES here
 * the day the name is first used; every lesson must then write the name exactly this way. Places are not listed.
 */
export const THAI_NAMES: Readonly<Record<string, string>> = {
  Sam: "แซม", Ann: "แอน", Ben: "เบน", Mai: "ไหม", Tom: "ทอม", Nok: "นก", Max: "แม็กซ์", Jen: "เจน", Jim: "จิม", Lek: "เล็ก", Jack: "แจ็ค", Pim: "พิม",
  Kate: "เคท", Lisa: "ลิซ่า", Fon: "ฝน", Rose: "โรส", Dan: "แดน", Leo: "ลีโอ", Mali: "มาลี", Ray: "เรย์", Nan: "แนน", Emma: "เอ็มม่า",
};

/**
 * The days of the week and the months. English writes them with a capital letter, so an arrange_words answer that holds one in the
 * middle of a sentence keeps the capital on its tile (tile-label.ts). They are ordinary vocabulary (taught on days 51-53), so this
 * list does NOT make them allowed words: it only lets the arrange-words rule treat them like names, without a Thai spelling.
 */
export const CALENDAR_WORDS: readonly string[] = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
];

/** Names that are not people (no Thai spelling is required). */
export const PLACE_NAMES: readonly string[] = ["Thailand", "Bangkok", "England", "Japan", "Chiang", "Thai", "Songkran", "Loy", "Krathong"];

/**
 * People whose Thai spelling is also an everyday Thai word (ไหม = the question particle, นก = bird, เล็ก = small, ฝน = rain):
 * a near-variant of them cannot be told from another word, so only the other names are checked for misspellings.
 */
export const THAI_NAME_IS_A_WORD: readonly string[] = ["Mai", "Nok", "Lek", "Fon"];

/**
 * Everyday Thai words (and particles) that stand where a name can stand and are one edit from a name (แดง "red" ~ แดน, เจ็ด "seven" ~ เจน,
 * จริง "true" ~ จิม ...). Rule "thai-names" never reports one of these as a misspelled name; it also never reports a word that
 * occurs in the Thai of the vocab bank. Add a word here when the rule reports a real word, never to hide a misspelled name.
 */
export const COMMON_THAI_WORDS: readonly string[] = [
  "แดง", "แดด", "ดิน", "แปด", "เจ็ด", "เป็น", "จริง", "เคย", "เทา", "แม่", "ทอง", "เรียน", "แอบ", "แซง", "โรง", "มาลัย", "เบาะ", "จิ้ม",
  "เบา", "เน้น", "เช่น", "เติม", "แทน", "แหวน", "เล่น", "เห็น", "เย็น", "เว้น", "เดิน", "เด็ก", "เจอ", "เพิ่ม", "เกิน", "เกม", "แจก", "แจ้ง", "แถม", "แก่", "แต่ง",
  "ทอด", "นอน", "นัก", "นั่ง", "พิมพ์", "พิเศษ", "ลีลา", "ลิง", "ลิ้น", "โรค", "มาก", "มาด", "มารยาท", "จิตใจ",
];

/** Every single letter is allowed: the alphabet and spelling exercises (B, U, S). */
export const LETTERS: readonly string[] = "abcdefghijklmnopqrstuvwxyz".split("");

/** Lower-case set used by the taught-words rule. */
export const ALWAYS_ALLOWED: ReadonlySet<string> = new Set([
  ...FUNCTION_WORDS, ...A1_WORDS_WITHOUT_ENTRY_YET, ...NUMBER_WORDS_WITHOUT_ENTRY, ...PROPER_NAMES.map((n) => n.toLowerCase()), ...LETTERS,
]);

/**
 * Words that must not appear anywhere a learner reads or hears English (rule "word-blocklist", an error): not suitable for a
 * beginner course, including sound-drill words and minimal pairs, where such a word is easy to pick because it is a short
 * word that differs by one sound ("help-hell"). Keep it short: the obvious mild swear words, profanities and slurs. Whole words,
 * lower case. Add a word here when a review finds one; there is no per-item exception, choose another word instead.
 */
export const BLOCKED_WORDS: readonly string[] = [
  "hell", "damn", "shit", "fuck", "bitch", "bastard", "whore", "slut", "cunt", "nigger", "faggot",
];

/**
 * Words that may appear in an EXTRA accepted answer (accept[1..]) although no lesson has taught them yet: rule "extra-accept-words"
 * (warning). A learner who knows more may type them. The list is per exercise and word (key "<exercise id>:<word>", value = the reason),
 * so the same word in another exercise still warns. Every entry was checked on 2026-11-29 (weeks 1-22 and checkpoints 030-150): each is
 * a natural alternative a learner who knows more would type, none changes the meaning.
 */
export const EXTRA_ACCEPT_ALLOWED: Record<string, string> = {
  "d327-write-04:sooner": "soon is taught; sooner is its comparative (wished he had stopped sooner), review of PR 123",
  "d329-write-03:nearer": "near is taught; nearer is its comparative (lived nearer to you), review of PR 123",
  "d240-write-04:whom": "formal object relative (The man whom we met); correct English a learner may know, review of PR 103",
  "d001-write-02:pleased": "natural greeting alternative (day 1)",
  "d001-write-02:glad": "natural greeting alternative (day 1)",
  "d003-write-02:come": "I come from = I am from",
  "d004-listen-03:goodnight": "one-word greeting alternative",
  "d004-write-03:goodnight": "one-word greeting alternative",
  "d005-write-03:can": "polite alternative (Can / Could you spell ...)",
  "d005-write-03:could": "polite alternative",
  "d009-write-03:years": "ten years old = ten (the age phrase)",
  "d010-write-03:that": "That is = This is",
  "c030-write-07:years": "ten years old = ten (the age phrase)",
  "c030-write-08:costs": "costs = is, in a price sentence",
  "d058-write-03:raining": "It is raining = the road is wet because of rain",
  "c060-write-07:pm": "the time written with pm",
  "d061-write-03:lot": "a lot of fun = fun",
  "d088-write-04:toothache": "toothache = a sore tooth",
  "c090-write-07:television": "television = TV",
  "c090-write-08:would": "polite request alternative",
  "c090-write-08:will": "polite request alternative",
  "d124-write-05:area": "area = neighbourhood",
  "d149-write-05:word": "the word tall = tall",
  "c150-write-08:away": "far away = far",
  "d195-write-05:out": "go out = leave (the Thai is ออกไป); asked for by the PR #95 review",
  "d216-write-05:afraid": "กลัว = afraid, the most common answer of a Thai learner (PR #98 review); the word has no entry yet",
  "d216-write-05:scared": "กลัว = scared (PR #98 review); the word has no entry yet",
  "d211-write-04:as": "as a child / as a kid = when she was a child (PR #98 review)",
  "d216-write-03:as": "as a child = when I was a child (PR #98 review)",
};

/**
 * Exercises where "I am boring / interesting ..." really means the person causes the feeling (rule "ed-ing-feeling", a warning).
 * exercise id -> the reason. Empty: no lesson needs it so far.
 */
export const ED_ING_FEELING_ALLOWED: Readonly<Record<string, string>> = {};

