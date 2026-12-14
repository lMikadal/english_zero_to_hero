-- Sign-in (docs/plans/login-plan.md B): two new tables (user_password, sessions), three new columns on "user" (nullable,
-- or with a default), and email may be empty from now on. Additive only: no existing row is rewritten; user `local` keeps
-- every row and gets is_owner = false, login_name/login_key NULL until the owner runs `make prod-user-owner`.
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sessions_id_is_sha256_hex" CHECK ("sessions"."id" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "user_password" (
	"user_id" text PRIMARY KEY NOT NULL,
	"hash" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "user_password_hash_versioned" CHECK ("user_password"."hash" LIKE 'scrypt$%')
);
--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "login_name" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "login_key" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "is_owner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_password" ADD CONSTRAINT "user_password_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_one_owner" ON "user" USING btree ("is_owner") WHERE "user"."is_owner";--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_login_key_unique" UNIQUE("login_key");--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_login_name_and_key" CHECK (("user"."login_name" IS NULL) = ("user"."login_key" IS NULL));