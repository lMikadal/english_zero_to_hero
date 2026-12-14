// Whether the "คุยต่อกับ AI" step should exist at the end of a roleplay (docs/plans/ai-plan.md D5): for server
// components (PR 8), which pass the boolean to the exercise screen as a prop. SERVER ONLY (reads the environment through
// config.ts). On = a key, the conversation switch on and a known model, with no malformed shared setting.
import { readAiConfig, type AiEnv } from "../config";

export function conversationAvailable(env: AiEnv = process.env): boolean {
  return readAiConfig(env).conversation.on;
}
