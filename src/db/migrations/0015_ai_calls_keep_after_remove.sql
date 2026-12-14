-- ai_calls outlives a removed learner (docs/plans/login-plan.md G): user_id becomes nullable and the foreign key is
-- re-made ON DELETE SET NULL (was CASCADE), so the household's month total and the AI_MONTHLY_CAP_USD check stay the same
-- after `user-remove`. No row is written: existing rows keep their user_id; dropping a constraint and NOT NULL loses no
-- data (migration-safety.ts lets both through), and the new constraint is checked against every existing row. The
-- migrator runs the file in one transaction, so there is no moment without the foreign key. The created_at index serves
-- the household sum (every learner's rows of the month).
ALTER TABLE "ai_calls" DROP CONSTRAINT "ai_calls_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "ai_calls" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_calls_created_at_idx" ON "ai_calls" USING btree ("created_at");