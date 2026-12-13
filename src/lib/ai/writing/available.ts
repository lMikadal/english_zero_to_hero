// Whether the "ให้ AI ตรวจ" button should exist (docs/plans/ai-plan.md D5): for server components (PR 6), which pass
// the boolean to the exercise screens as a prop. SERVER ONLY (reads the environment through config.ts). On = a key, the
// writing switch on and a known model, with no malformed shared setting (readAiConfig decides).
import { readAiConfig, type AiEnv } from "../config";

export function writingFeedbackAvailable(env: AiEnv = process.env): boolean {
  return readAiConfig(env).writing.on;
}
