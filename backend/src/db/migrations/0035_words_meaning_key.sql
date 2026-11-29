ALTER TABLE "words" ADD COLUMN "meaning_lemma" text;--> statement-breakpoint
ALTER TABLE "words" ADD COLUMN "meaning_sense" text;--> statement-breakpoint
ALTER TABLE "words" ADD COLUMN "meaning_entry_order" integer;--> statement-breakpoint
ALTER TABLE "words" ADD COLUMN "meaning_sense_order" integer;--> statement-breakpoint
ALTER TABLE "words" ADD COLUMN "meaning_status" varchar(16);--> statement-breakpoint
ALTER TABLE "words" ADD COLUMN "meaning_locked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "words_meaning_idx" ON "words" USING btree ("user_id","part_of_speech","meaning_lemma","meaning_sense");--> statement-breakpoint
ALTER TABLE "words" ADD CONSTRAINT "words_meaning_status_check" CHECK (meaning_status IN ('chosen', 'inferred', 'inferred_tie'));--> statement-breakpoint
ALTER TABLE "words" ADD CONSTRAINT "words_meaning_key_check" CHECK ((meaning_lemma IS NULL) = (meaning_status IS NULL) AND (meaning_lemma IS NULL) = (meaning_sense IS NULL));