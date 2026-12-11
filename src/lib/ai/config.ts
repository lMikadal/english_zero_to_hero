// The settings of the Claude-backed features (docs/plans/ai-plan.md), read from the environment. SERVER ONLY: the browser
// never sees this module (src/lib/client-safe.test.ts), and outside it only booleans and reasons are shared, never the key.
// A pure function of an env object: it never throws and never stops the app from starting. A missing or malformed value
// turns the feature off with a reason. The same value rules are checked before production starts by
// scripts/prod/check-env.sh (its model list is tested against AI_MODELS).
import { z } from "zod";

/** The only model ids the app accepts. There is no default: the choice comes from the eval (docs/plans/ai-plan.md). */
export const AI_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"] as const;
export type AiModel = (typeof AI_MODELS)[number];

/**
 * Why a feature is off. In order of precedence: no key, not switched on, no model set, a model id the app does not know,
 * and a malformed shared setting (monthly cap, client) that could otherwise lead to spending the owner did not intend.
 */
export type AiOffReason = "no_key" | "disabled" | "no_model" | "unknown_model" | "invalid_setting";
export type AiFeatureState = { on: true; model: AiModel } | { on: false; reason: AiOffReason };

export type AiConfig = {
  hasKey: boolean;
  writing: AiFeatureState;
  conversation: AiFeatureState;
  /** null = the app sets no cap of its own; the limit of the owner's Claude Console account applies */
  monthlyCapUsd: number | null;
  /** "fake" only outside production (tests and e2e); anything else is the real API */
  client: "real" | "fake";
  /** one line per malformed value, naming the variable (never the key) */
  problems: string[];
};

export type AiEnv = Readonly<Record<string, string | undefined>>;

const flag = z.enum(["true", "false"]);
const model = z.enum(AI_MODELS);
// digits with an optional fraction, more than zero: the same rule as scripts/prod/check-env.sh
const cap = z
  .string()
  .regex(/^[0-9]+(\.[0-9]+)?$/)
  .transform(Number)
  .refine((n) => Number.isFinite(n) && n > 0);
const clientName = z.enum(["real", "fake"]);

const value = (env: AiEnv, name: string): string => (env[name] ?? "").trim();

export function readAiConfig(env: AiEnv): AiConfig {
  const problems: string[] = [];
  const hasKey = value(env, "ANTHROPIC_API_KEY") !== "";

  let monthlyCapUsd: number | null = null;
  let sharedOk = true;
  const capText = value(env, "AI_MONTHLY_CAP_USD");
  if (capText !== "") {
    const parsed = cap.safeParse(capText);
    if (parsed.success) monthlyCapUsd = parsed.data;
    else {
      sharedOk = false;
      problems.push("AI_MONTHLY_CAP_USD must be a number above 0 (e.g. 2 or 2.50), or empty for no app cap");
    }
  }

  let client: AiConfig["client"] = "real";
  const clientText = value(env, "AI_CLIENT");
  if (clientText !== "") {
    const parsed = clientName.safeParse(clientText);
    if (!parsed.success) {
      sharedOk = false;
      problems.push("AI_CLIENT must be empty, real or fake");
    } else if (parsed.data === "fake" && env.NODE_ENV === "production") {
      sharedOk = false;
      problems.push("AI_CLIENT=fake is for tests only and is refused in production");
    } else client = parsed.data;
  }

  const feature = (flagName: string, modelName: string): AiFeatureState => {
    const flagText = value(env, flagName);
    const flagParsed = flag.safeParse(flagText);
    if (flagText !== "" && !flagParsed.success) problems.push(`${flagName} must be true or false`);
    const modelText = value(env, modelName);
    const modelParsed = model.safeParse(modelText);
    if (modelText !== "" && !modelParsed.success) problems.push(`${modelName} must be one of ${AI_MODELS.join(", ")}`);

    if (!hasKey) return { on: false, reason: "no_key" };
    if (!flagParsed.success || flagParsed.data !== "true") return { on: false, reason: "disabled" };
    if (modelText === "") return { on: false, reason: "no_model" };
    if (!modelParsed.success) return { on: false, reason: "unknown_model" };
    if (!sharedOk) return { on: false, reason: "invalid_setting" };
    return { on: true, model: modelParsed.data };
  };

  return {
    hasKey,
    writing: feature("AI_WRITING_ENABLED", "AI_WRITING_MODEL"),
    conversation: feature("AI_CONVERSATION_ENABLED", "AI_CONVERSATION_MODEL"),
    monthlyCapUsd,
    client,
    problems,
  };
}

/** The key itself, for the Claude client module only (a later PR). Everything else uses readAiConfig().hasKey. */
export function aiApiKey(env: AiEnv): string | undefined {
  return value(env, "ANTHROPIC_API_KEY") || undefined;
}
