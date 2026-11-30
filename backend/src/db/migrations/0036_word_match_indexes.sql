CREATE INDEX "ep_translation_idx" ON "exercise_performances" USING btree ("translation_id");--> statement-breakpoint
CREATE INDEX "translation_cases_translation_id_idx" ON "translation_cases" USING btree ("translation_id");--> statement-breakpoint
CREATE INDEX "translation_cases_search_key_idx" ON "translation_cases" USING btree ("case_name",lower(normalize(btrim("word", E' \t\n\r\u00a0'), NFC)));--> statement-breakpoint
CREATE INDEX "translations_word_id_idx" ON "translations" USING btree ("word_id");--> statement-breakpoint
CREATE INDEX "words_source_word_id_idx" ON "words" USING btree ("source_word_id");