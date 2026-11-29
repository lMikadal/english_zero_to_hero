// Rule "domestic-flight" (WARNING): the family flies inside Thailand (Bangkok to Chiang Mai), where a Thai resident shows an ID card, not a passport, and needs no visa
// (week 19 review: Nan "forgot her passport" for Chiang Mai). In a text that names a flight / plane / airport AND a Thai place (Bangkok, Chiang Mai), a passport that is
// needed, forgotten, lost or shown, or a visa, warns. Narrow on purpose: the text passes when it also says England or abroad (Dan's trip) or "in Thailand" (the reason).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";

export const DOMESTIC_FLIGHT_RULE = "domestic-flight";
const THAI_PLACE = /\b(?:Chiang Mai|Bangkok|Phuket)\b/;
const FLIGHT = /\b(?:flight|plane|airport|fly|flies|flew)\b/i;
const PASSPORT = /\bpassport\b[^.?!]*|[^.?!]*\bpassport\b/i;
const PASSPORT_USE = /\b(?:need|needs|forgot|forget|lose|lost|show|shows|must|have)\b/i;
const FOREIGN = /\b(?:England|abroad|in Thailand)\b/i;

export function checkDomesticFlight(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (!THAI_PLACE.test(f.text) || !FLIGHT.test(f.text) || FOREIGN.test(f.text)) continue;
          const passport = f.text.split(/(?<=[.!?])\s+/).some((s) => /\bpassport\b/i.test(s) && PASSPORT_USE.test(s));
          const visa = /\bvisa\b/i.test(f.text);
          if (!passport && !visa) continue;
          problems.push({ rule: DOMESTIC_FLIGHT_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${f.text.slice(0, 80)}": a flight inside Thailand needs no ${passport ? "passport" : "visa"} (an ID card is enough). Use another thing (a phone, a ticket, the boarding pass) or make the trip abroad (England).` });
        }
      }
    }
  }
  return problems;
}
