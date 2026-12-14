// A canned conversation partner for AI_CLIENT=fake (refused in production by config.ts): deterministic replies that
// depend on the turn only, a closing line and a Thai tip on the last turn, zero usage. For manual runs of
// POST /api/ai/conversation on a dev server without spending anything (docs/FEATURE_MAP.md). Tests script their answers
// with FakeClaudePort instead.
import type { ClaudePort, CompleteRequest, CompleteResult } from "../port";

const NO_USAGE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** One line per turn (1 to 7); the 8th closes. All of them are valid answers for any learner message. */
const LINES: Array<{ reply: string; replyTh: string }> = [
  { reply: "Hello! Nice to meet you. How are you today?", replyTh: "สวัสดี ยินดีที่ได้รู้จัก วันนี้คุณเป็นอย่างไรบ้าง" },
  { reply: "I see. Can you tell me a little more?", replyTh: "อย่างนี้นี่เอง เล่าให้ฟังอีกหน่อยได้ไหม" },
  { reply: "That is interesting. Why do you like it?", replyTh: "น่าสนใจนะ ทำไมคุณถึงชอบ" },
  { reply: "Good idea. What do you want to do next?", replyTh: "ความคิดดี คุณอยากทำอะไรต่อ" },
  { reply: "OK. Who do you usually go with?", replyTh: "โอเค ปกติคุณไปกับใคร" },
  { reply: "Nice. When do you want to do it again?", replyTh: "ดีจัง คุณอยากทำอีกเมื่อไร" },
  { reply: "Sounds great. Is there anything else?", replyTh: "ฟังดูดีมาก มีอะไรอีกไหม" },
];
const CLOSING = { reply: "Thank you for the chat. Goodbye!", replyTh: "ขอบคุณที่คุยกันนะ ลาก่อน" };
const TIP = "คำตอบจำลอง (AI_CLIENT=fake) ไม่ได้ตรวจภาษาอังกฤษจริง";

function turnOf(request: CompleteRequest): { turn: number; lastTurn: boolean } | null {
  const content = request.messages[0]?.content;
  if (typeof content !== "string") return null;
  const m = /^<conversation>\n([\s\S]*)\n<\/conversation>$/.exec(content);
  if (!m) return null;
  try {
    const data = JSON.parse(m[1]) as { turn?: unknown; lastTurn?: unknown };
    return typeof data.turn === "number" && typeof data.lastTurn === "boolean" ? { turn: data.turn, lastTurn: data.lastTurn } : null;
  } catch {
    return null;
  }
}

export function cannedPartnerPort(): ClaudePort {
  return {
    async complete(request: CompleteRequest): Promise<CompleteResult> {
      if (request.signal?.aborted) return { kind: "error", code: "ai_timeout" };
      const t = turnOf(request);
      if (t === null) return { kind: "error", code: "ai_unavailable" };
      const line = t.lastTurn ? CLOSING : LINES[(Math.max(1, t.turn) - 1) % LINES.length];
      const parsed = { correction: null, ...line, tipsTh: t.lastTurn ? [TIP] : [] };
      return { kind: "ok", text: JSON.stringify(parsed), parsed, usage: NO_USAGE, model: request.model, stopReason: "end_turn" };
    },
  };
}
