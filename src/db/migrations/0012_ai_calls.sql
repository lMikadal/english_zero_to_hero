-- AI usage ledger (docs/plans/ai-plan.md 3.7): one row per Claude call, counts/cost/outcome only, no text. New table: no
-- existing row is touched.
CREATE TABLE "ai_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"feature" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cache_read_tokens" integer NOT NULL,
	"cache_write_tokens" integer NOT NULL,
	"cost_micro_usd" bigint NOT NULL,
	"outcome" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_calls_feature_valid" CHECK ("ai_calls"."feature" IN ('writing', 'conversation', 'eval')),
	CONSTRAINT "ai_calls_outcome_valid" CHECK ("ai_calls"."outcome" IN ('ok', 'ai_refused', 'ai_truncated', 'ai_not_configured', 'ai_busy', 'ai_billing', 'ai_timeout', 'ai_unavailable', 'ai_cap_reached')),
	CONSTRAINT "ai_calls_model_not_empty" CHECK ("ai_calls"."model" <> ''),
	CONSTRAINT "ai_calls_tokens_nonneg" CHECK ("ai_calls"."input_tokens" >= 0 AND "ai_calls"."output_tokens" >= 0 AND "ai_calls"."cache_read_tokens" >= 0 AND "ai_calls"."cache_write_tokens" >= 0),
	CONSTRAINT "ai_calls_cost_nonneg" CHECK ("ai_calls"."cost_micro_usd" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_calls_user_id_created_at_idx" ON "ai_calls" USING btree ("user_id","created_at");