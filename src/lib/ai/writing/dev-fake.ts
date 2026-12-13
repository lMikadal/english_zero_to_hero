// A canned writing checker for AI_CLIENT=fake (refused in production by config.ts): it answers every submission with a
// valid "correct" feedback that echoes the learner's text, at zero usage. For manual runs of POST /api/ai/writing-feedback
// on a dev server without spending anything (docs/FEATURE_MAP.md). Tests script their answers with FakeClaudePort instead.
import type { ClaudePort, CompleteRequest, CompleteResult } from "../port";

const NO_USAGE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

function learnerTextOf(request: CompleteRequest): string | null {
  const content = request.messages[0]?.content;
  if (typeof content !== "string") return null;
  const m = /^<submission>\n([\s\S]*)\n<\/submission>$/.exec(content);
  if (!m) return null;
  try {
    const data = JSON.parse(m[1]) as { learnerText?: unknown };
    return typeof data.learnerText === "string" ? data.learnerText : null;
  } catch {
    return null;
  }
}

export function echoWritingPort(): ClaudePort {
  return {
    async complete(request: CompleteRequest): Promise<CompleteResult> {
      if (request.signal?.aborted) return { kind: "error", code: "ai_timeout" };
      const text = learnerTextOf(request);
      if (text === null) return { kind: "error", code: "ai_unavailable" };
      const parsed = { inputIssue: "none", errors: [], corrected: text, verdict: "correct", praiseTh: "คำตอบจำลอง (AI_CLIENT=fake) ไม่ได้ตรวจจริง" };
      return { kind: "ok", text: JSON.stringify(parsed), parsed, usage: NO_USAGE, model: request.model, stopReason: "end_turn" };
    },
  };
}
