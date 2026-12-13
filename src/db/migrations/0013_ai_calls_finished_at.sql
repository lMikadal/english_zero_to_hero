-- The in-flight marker of the AI feature routes (docs/plans/ai-plan.md 3.7, src/lib/ai/rate-limit.ts): NULL = the call is
-- still running. Additive: a nullable column, no existing row is rewritten. Rows from before this migration stay NULL,
-- which is harmless: a NULL row only blocks for 60 s after its created_at.
ALTER TABLE "ai_calls" ADD COLUMN "finished_at" timestamp with time zone;
