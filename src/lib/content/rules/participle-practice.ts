// Rule "participle-practice" (WARNING): a participle unlocked by PARTICIPLE_DAYS is learnt by use, like an irregular past: 3 uses in its
// week and one production item. A participle whose day has no lesson yet (a placeholder in a later week) is not checked. Do not unlock a
// participle that no day practises: move its day to the week that will teach it.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { PARTICIPLE_DAYS } from "./grammar-not-yet";
import { checkFormPractice } from "./irregular-form-practice";

export const PARTICIPLE_PRACTICE_RULE = "participle-practice";

export function checkParticiplePractice(ctx: RuleContext): Problem[] {
  return checkFormPractice(ctx, PARTICIPLE_DAYS, PARTICIPLE_PRACTICE_RULE, "the participle");
}
