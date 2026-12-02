CREATE TABLE "merge_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"word_id" uuid NOT NULL,
	"other_word_id" uuid NOT NULL,
	"source_tag_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "merge_queue" ADD CONSTRAINT "merge_queue_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merge_queue" ADD CONSTRAINT "merge_queue_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merge_queue" ADD CONSTRAINT "merge_queue_other_word_id_words_id_fk" FOREIGN KEY ("other_word_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merge_queue" ADD CONSTRAINT "merge_queue_source_tag_id_tags_id_fk" FOREIGN KEY ("source_tag_id") REFERENCES "public"."tags"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "merge_queue_word_id_idx" ON "merge_queue" USING btree ("word_id");--> statement-breakpoint
CREATE INDEX "merge_queue_other_word_id_idx" ON "merge_queue" USING btree ("other_word_id");--> statement-breakpoint
CREATE INDEX "merge_queue_user_id_source_tag_id_idx" ON "merge_queue" USING btree ("user_id","source_tag_id");