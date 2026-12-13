// What one Claude call costs, in micro-USD (1 USD = 1_000_000), from the usage the API reported (docs/plans/ai-plan.md 3.7).
// An estimate from usage x list price, not the invoice. Integer maths only (BigInt), the total rounded UP once: the app
// may over-estimate spend, never under-estimate it.
//
// Rates are nano-USD per token, which is "USD per million tokens x 1000", so every published price is a whole number.
// Sources (the claude-api skill bundled with Claude Code 2.1.341, shared/ folder, read 2026-12-11; check the live pricing
// page when prices change):
// - input / output: the model table given to the project (Haiku 5.5 0.10 / 0.50, Sonnet 5.5 2 / 10, Opus 5.5 4 / 20)
// - Haiku 5.5 above 100K prompt tokens: 0.50 / 2.50 (models.md line 91; model-migration.md line 2257). "Prompt" is taken
//   as input + cache read + cache write, and the long card is applied to the whole call (output included)
// - cache read: 0.05x input on Sonnet 5.5 and Opus 5.5 ($0.10 / $0.20; prompt-caching.md line 144), 0.1x on Haiku 5.5
//   (model-migration.md line 2257)
// - cache write: 1.25x input for the 5-minute TTL, 2x for the 1-hour TTL (prompt-caching.md line 144). The port's usage
//   does not say which TTL was written, so every write is priced at 2x (the higher)
// Not counted: the refused first round of a server-side fallback (`usage.iterations`), which the port does not report.
import type { AiModel } from "./config";
import type { AiUsage } from "./port";

export type PriceCard = { input: number; output: number; cacheRead: number; cacheWrite: number };
export type ModelPrice = { standard: PriceCard; longPrompt?: { aboveTokens: number; card: PriceCard } };

const card = (input: number, output: number, cacheReadPerMille: number): PriceCard => ({
  input,
  output,
  cacheRead: (input * cacheReadPerMille) / 1000,
  cacheWrite: input * 2,
});

/** nano-USD per token. Keyed by every model id the app accepts: a model without a price fails typecheck. */
export const PRICES = {
  "claude-haiku-5-5": { standard: card(100, 500, 100), longPrompt: { aboveTokens: 100_000, card: card(500, 2_500, 100) } },
  "claude-sonnet-5-5": { standard: card(2_000, 10_000, 50) },
  "claude-opus-5-5": { standard: card(4_000, 20_000, 50) },
} as const satisfies Record<AiModel, ModelPrice>;

const ALL_CARDS: PriceCard[] = Object.values(PRICES as Record<string, ModelPrice>).flatMap((p) => [p.standard, ...(p.longPrompt ? [p.longPrompt.card] : [])]);
/** For a model id the table does not know (e.g. a fallback model): the highest known rate of each kind. */
const UNKNOWN_MODEL: PriceCard = {
  input: Math.max(...ALL_CARDS.map((c) => c.input)),
  output: Math.max(...ALL_CARDS.map((c) => c.output)),
  cacheRead: Math.max(...ALL_CARDS.map((c) => c.cacheRead)),
  cacheWrite: Math.max(...ALL_CARDS.map((c) => c.cacheWrite)),
};

/** A token count as a BigInt: negative or not finite -> 0, fractional -> the next whole token. */
const tokens = (n: number): bigint => (Number.isFinite(n) && n > 0 ? BigInt(Math.ceil(n)) : 0n);

const isKnown = (model: string): model is AiModel => Object.hasOwn(PRICES, model);

function cardFor(model: string, promptTokens: bigint): PriceCard {
  if (!isKnown(model)) return UNKNOWN_MODEL;
  const price: ModelPrice = PRICES[model];
  if (price.longPrompt && promptTokens > BigInt(price.longPrompt.aboveTokens)) return price.longPrompt.card;
  return price.standard;
}

/** Cost in whole micro-USD, rounded up. Never throws; an unknown model is never priced at zero. */
export function costMicroUsd(model: string, usage: AiUsage): number {
  const input = tokens(usage.input);
  const output = tokens(usage.output);
  const cacheRead = tokens(usage.cacheRead);
  const cacheWrite = tokens(usage.cacheWrite);
  const c = cardFor(model, input + cacheRead + cacheWrite);
  const nano = input * BigInt(c.input) + output * BigInt(c.output) + cacheRead * BigInt(c.cacheRead) + cacheWrite * BigInt(c.cacheWrite);
  return Number((nano + 999n) / 1000n);
}
