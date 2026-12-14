// The answer of one AI conversation turn (docs/plans/ai-plan.md 3.5, 3.10). SERVER ONLY. Used by the conversation
// handler, the canned partner of AI_CLIENT=fake and the worst-case cost.
// Two forms of the same contract (as src/lib/ai/writing/schema.ts):
// - CONVERSATION_REPLY_FORMAT: the JSON schema sent as `output_config.format`. No length or count constraints
//   (structured outputs reject them), additionalProperties false everywhere, every property required. Property order is
//   the order the model writes: first it looks at the learner's message (the correction), then it answers.
// - parseConversationReply: zod plus the rules the schema cannot say: the reply is short English, replyTh is Thai, the
//   correction points at words the learner wrote and changes them, tips are Thai and only kept on the last turn.
// There is no `done` field: whether the conversation is over is decided by the server from the turn count alone.
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { CONVERSATION_MAX_AI_CHARS } from "@/lib/conversation/contract";
import { hasThai } from "../writing/schema";

export const REPLY_TH_MAX_CHARS = 400;
export const EXPLAIN_TH_MAX_CHARS = 300;
export const MAX_TIPS = 3;
export const TIP_MAX_CHARS = 200;

const trimmed = (max: number) => z.string().trim().min(1).max(max);

const correctionSchema = z.strictObject({ original: trimmed(300), fix: trimmed(300), explainTh: trimmed(EXPLAIN_TH_MAX_CHARS) });

export const conversationReplySchema = z.strictObject({
  correction: correctionSchema.nullable(),
  reply: trimmed(CONVERSATION_MAX_AI_CHARS),
  replyTh: trimmed(REPLY_TH_MAX_CHARS),
  // any length here: before the last turn tips are dropped unchecked; on the last turn they are checked below
  tipsTh: z.array(z.string()),
});
export type ConversationReply = z.infer<typeof conversationReplySchema>;

const str = (description: string) => ({ type: "string", description });

export const CONVERSATION_REPLY_FORMAT: Anthropic.JSONOutputFormat = {
  type: "json_schema",
  schema: {
    type: "object",
    properties: {
      correction: {
        description: "null, or one gentle correction of a real error in learnerMessage",
        anyOf: [
          { type: "null" },
          {
            type: "object",
            properties: {
              original: str("the wrong words, copied exactly from learnerMessage"),
              fix: str("the corrected words that replace original"),
              explainTh: str("one short sentence in simple Thai"),
            },
            required: ["original", "fix", "explainTh"],
            additionalProperties: false,
          },
        ],
      },
      reply: str("your answer in the role: one or two short, simple English sentences"),
      replyTh: str("the meaning of reply in simple, natural Thai"),
      tipsTh: { type: "array", items: { type: "string" }, description: "on the last turn: 1 to 3 short tips in Thai; otherwise empty" },
    },
    required: ["correction", "reply", "replyTh", "tipsTh"],
    additionalProperties: false,
  },
};

/** whitespace collapsed, case folded: for "does this original occur in the learner's message" */
const loose = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const LATIN = /[A-Za-z]/;

export type ParsedReply = { ok: true; reply: ConversationReply } | { ok: false; issues: string[] };

/** zod, then the rules. Any failure means the answer is not shown (ai_invalid_output). */
export function parseConversationReply(raw: unknown, ctx: { learnerMessage: string; lastTurn: boolean }): ParsedReply {
  const parsed = conversationReplySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  const r = parsed.data;
  const issues: string[] = [];
  if (hasThai(r.reply)) issues.push("reply must be English (no Thai)");
  if (!LATIN.test(r.reply)) issues.push("reply must contain English words");
  if (!hasThai(r.replyTh)) issues.push("replyTh must be Thai");
  const c = r.correction;
  if (c) {
    if (!loose(ctx.learnerMessage).includes(loose(c.original))) issues.push("correction.original is not in the learner's message");
    if (loose(c.original) === loose(c.fix)) issues.push("correction.fix is the same as original");
    if (!hasThai(c.explainTh)) issues.push("correction.explainTh must be Thai");
  }
  let tipsTh: string[] = [];
  if (ctx.lastTurn) {
    tipsTh = r.tipsTh.map((t) => t.trim()).filter((t) => t !== "");
    if (tipsTh.length > MAX_TIPS) issues.push(`at most ${MAX_TIPS} tips`);
    tipsTh.forEach((t, n) => {
      if (!hasThai(t)) issues.push(`tipsTh.${n} must be Thai`);
      if (t.length > TIP_MAX_CHARS) issues.push(`tipsTh.${n} is longer than ${TIP_MAX_CHARS} characters`);
    });
  }
  return issues.length ? { ok: false, issues } : { ok: true, reply: { ...r, tipsTh } };
}
