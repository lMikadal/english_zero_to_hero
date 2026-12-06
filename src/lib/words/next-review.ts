// When a word comes back in the review queue, for the word detail page. Pure; the clock and the zone come in.
import { localDate } from "@/lib/progress/dates";

/** The earliest due of the word's cards as a date (YYYY-MM-DD) in `timeZone`; dueNow when that is today or earlier. Null without cards. */
export function nextReview(cards: readonly { due: Date }[], now: Date, timeZone: string): { date: string; dueNow: boolean } | null {
  if (cards.length === 0) return null;
  const first = cards.reduce((a, c) => (c.due.getTime() < a.getTime() ? c.due : a), cards[0].due);
  const date = localDate(first, timeZone);
  return { date, dueNow: date <= localDate(now, timeZone) };
}
