CREATE TABLE "followed_word_reveals" (
	"user_id" uuid NOT NULL,
	"word_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "followed_word_reveals_user_id_word_id_pk" PRIMARY KEY("user_id","word_id")
);
--> statement-breakpoint
ALTER TABLE "followed_word_reveals" ADD CONSTRAINT "followed_word_reveals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followed_word_reveals" ADD CONSTRAINT "followed_word_reveals_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "followed_word_reveals_word_id_idx" ON "followed_word_reveals" USING btree ("word_id");