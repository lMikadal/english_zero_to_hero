CREATE TABLE "jigsaw_solved" (
	"user_id" text NOT NULL,
	"picture" smallint NOT NULL,
	"id" uuid NOT NULL,
	"pieces_open" smallint NOT NULL,
	"solved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "jigsaw_solved_user_id_picture_pk" PRIMARY KEY("user_id","picture"),
	CONSTRAINT "jigsaw_solved_id_unique" UNIQUE("id"),
	CONSTRAINT "jigsaw_solved_picture_range" CHECK ("jigsaw_solved"."picture" BETWEEN 1 AND 999),
	CONSTRAINT "jigsaw_solved_pieces_open_range" CHECK ("jigsaw_solved"."pieces_open" BETWEEN 0 AND 9)
);
--> statement-breakpoint
ALTER TABLE "jigsaw_solved" ADD CONSTRAINT "jigsaw_solved_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;