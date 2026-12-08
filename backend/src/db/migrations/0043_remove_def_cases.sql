-- "#DEF#" is the Eesthetic mark for "this form does not exist". Add word could fill a field with it
-- (a plural form of "sealiha"), and a user could save it. The ingest drops the mark now.
-- The practice stats of those cases go first: they are found through the case rows.
DELETE FROM "exercise_performance_cases" AS epc
USING "exercise_performances" AS ep, "translation_cases" AS tc
WHERE epc."exercise_performance_id" = ep."id"
    AND tc."translation_id" = ep."translation_id"
    AND tc."case_name" = epc."case_name"
    AND tc."word" = '#DEF#';
--> statement-breakpoint
DELETE FROM "translation_cases" WHERE "word" = '#DEF#';
