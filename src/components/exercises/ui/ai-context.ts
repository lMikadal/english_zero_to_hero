"use client";
// The optional paid AI features of an exercise screen (docs/plans/ai-plan.md D5, 3.2): "ให้ AI ตรวจ" under the writing
// exercises (AiFeedback, PR 6) and "คุยต่อกับ AI" under a roleplay (AiChat, PR 8). The pages compute each flag on the
// server (writingFeedbackAvailable(), conversationAvailable()) and pass booleans down; the player turns them into this
// value once, at mount. null = that feature is off: its component renders nothing, the screen is what it was without it.
// Never through the offline queue (plan 1 item 4).
import { createContext } from "react";
import { postConversationTurn, type SendConversationTurn } from "@/lib/conversation/client";
import { postWritingFeedback, type SendWritingFeedback } from "@/lib/writing-feedback/client";

export type AiWriting = { send: SendWritingFeedback; online(): boolean };
export type AiConversation = { send: SendConversationTurn; online(): boolean };
export type AiServices = { writing: AiWriting | null; conversation: AiConversation | null };

export const NO_AI: AiServices = { writing: null, conversation: null };

/** The default (no provider) is every feature off. */
export const AiContext = createContext<AiServices>(NO_AI);

const online = () => navigator.onLine;

/** The real thing for the flags that are on: fetch to the routes, and the browser's idea of being online. */
export function liveAi(flags: { writing: boolean; conversation: boolean }): AiServices {
  return {
    writing: flags.writing ? { send: postWritingFeedback(), online } : null,
    conversation: flags.conversation ? { send: postConversationTurn(), online } : null,
  };
}
