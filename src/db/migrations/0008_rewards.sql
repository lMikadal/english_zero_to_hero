CREATE TABLE "check_ins" (
	"user_id" text NOT NULL,
	"local_date" date NOT NULL,
	"id" uuid NOT NULL,
	"checked_in_at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "check_ins_user_id_local_date_pk" PRIMARY KEY("user_id","local_date"),
	CONSTRAINT "check_ins_id_unique" UNIQUE("id"),
	CONSTRAINT "check_ins_source_valid" CHECK ("check_ins"."source" IN ('button', 'backfill'))
);
--> statement-breakpoint
CREATE TABLE "jigsaw_pieces" (
	"user_id" text NOT NULL,
	"week" smallint NOT NULL,
	"piece" smallint NOT NULL,
	"id" uuid NOT NULL,
	"cost" smallint NOT NULL,
	"bought_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jigsaw_pieces_user_id_week_piece_pk" PRIMARY KEY("user_id","week","piece"),
	CONSTRAINT "jigsaw_pieces_id_unique" UNIQUE("id"),
	CONSTRAINT "jigsaw_pieces_week_range" CHECK ("jigsaw_pieces"."week" BETWEEN 1 AND 53),
	CONSTRAINT "jigsaw_pieces_piece_range" CHECK ("jigsaw_pieces"."piece" BETWEEN 0 AND 8),
	CONSTRAINT "jigsaw_pieces_cost_positive" CHECK ("jigsaw_pieces"."cost" > 0)
);
--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jigsaw_pieces" ADD CONSTRAINT "jigsaw_pieces_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;