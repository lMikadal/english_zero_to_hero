import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const GLOSS_HEADWORD_RULE = "gloss-no-headword";

export function checkGlossHeadword(_ctx: RuleContext): Problem[] {
  return [];
}
