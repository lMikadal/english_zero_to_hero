-- Word pictures (docs/PROGRESS.md "แต้ม เลเวล และจิ๊กซอว์", 2026-12-10): a piece now belongs to word picture N, not to course
-- week N. Rename in place so rows that already exist keep their id, piece, cost and time (RENAME is a catalogue change: no row
-- is rewritten). The range check widens from 1..53 to 1..999; every old value is inside it, so adding the new check passes.
-- The primary key keeps its columns; only its name follows the new column name (what drizzle-kit expects from schema.ts).
ALTER TABLE "jigsaw_pieces" RENAME COLUMN "week" TO "picture";--> statement-breakpoint
ALTER TABLE "jigsaw_pieces" RENAME CONSTRAINT "jigsaw_pieces_user_id_week_piece_pk" TO "jigsaw_pieces_user_id_picture_piece_pk";--> statement-breakpoint
ALTER TABLE "jigsaw_pieces" DROP CONSTRAINT "jigsaw_pieces_week_range";--> statement-breakpoint
ALTER TABLE "jigsaw_pieces" ADD CONSTRAINT "jigsaw_pieces_picture_range" CHECK ("jigsaw_pieces"."picture" BETWEEN 1 AND 999);
