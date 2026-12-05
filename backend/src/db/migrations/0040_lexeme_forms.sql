CREATE TABLE "lexeme_forms" (
	"language" varchar(16) NOT NULL,
	"form_key" text NOT NULL,
	"lemma" text NOT NULL,
	"lemma_key" text NOT NULL,
	"part_of_speech" varchar(16) NOT NULL,
	"frequency_rank" integer
);
--> statement-breakpoint
CREATE INDEX "lexeme_forms_lookup_idx" ON "lexeme_forms" USING btree ("language","form_key");--> statement-breakpoint
-- Fills the form index from the lexemes that this database has now (all languages), so that no
-- database waits for the next lexicon load. The SELECT is that of lib/lexicon/lexemeForms.ts.
-- The list of cases is frozen here; lib/lexicon/formKeys.ts is the live list.
INSERT INTO lexeme_forms (language, form_key, lemma, lemma_key, part_of_speech, frequency_rank)
WITH source AS (
    SELECT language, lemma, search_key, part_of_speech, frequency_rank, forms
    FROM lexemes
    WHERE NOT EXISTS (
          SELECT 1 FROM jsonb_each_text(lexemes.forms) AS pair
          WHERE pair.key LIKE 'correlative%' AND pair.value = 'true'
      )
), form_rows AS (
    SELECT language, search_key AS form_key, lemma, search_key AS lemma_key, part_of_speech, frequency_rank
    FROM source
    WHERE lemma !~ '\s'
    UNION ALL
    SELECT language, lower(normalize(btrim(entry.value, E' \t\n\r\u00a0'), NFC)), lemma, search_key, part_of_speech, frequency_rank
    FROM source, jsonb_each_text(source.forms) AS entry
    WHERE entry.key = ANY(ARRAY[
        'adverbDE', 'adverbEN', 'adverbES', 'adverbFR',
        'comparativeDE', 'comparativeEN', 'comparativeES', 'comparativeFR',
        'conjunctionDE', 'conjunctionEN', 'conjunctionES', 'conjunctionFR',
        'femalePluralES', 'femalePluralFR', 'femaleSingularES', 'femaleSingularFR',
        'gerundNonFiniteSimpleES', 'imperative1plES', 'imperative2plES', 'imperative2sES',
        'imperative3plES', 'imperative3sES', 'indicativeConditional1plES', 'indicativeConditional1sES',
        'indicativeConditional2plES', 'indicativeConditional2sES', 'indicativeConditional3plES', 'indicativeConditional3sES',
        'indicativeFuture1plES', 'indicativeFuture1sES', 'indicativeFuture2plES', 'indicativeFuture2sES',
        'indicativeFuture3plES', 'indicativeFuture3sES', 'indicativeImperfect1plFR', 'indicativeImperfect1sFR',
        'indicativeImperfect2plFR', 'indicativeImperfect2sFR', 'indicativeImperfect3plFR', 'indicativeImperfect3sFR',
        'indicativeImperfectPast1plES', 'indicativeImperfectPast1sES', 'indicativeImperfectPast2plES', 'indicativeImperfectPast2sES',
        'indicativeImperfectPast3plES', 'indicativeImperfectPast3sES', 'indicativePerfect1plDE', 'indicativePerfect1plFR',
        'indicativePerfect1sDE', 'indicativePerfect1sFR', 'indicativePerfect2plDE', 'indicativePerfect2plFR',
        'indicativePerfect2sDE', 'indicativePerfect2sFR', 'indicativePerfect3plDE', 'indicativePerfect3plFR',
        'indicativePerfect3sDE', 'indicativePerfect3sFR', 'indicativePerfectSimplePast1plES', 'indicativePerfectSimplePast1sES',
        'indicativePerfectSimplePast2plES', 'indicativePerfectSimplePast2sES', 'indicativePerfectSimplePast3plES', 'indicativePerfectSimplePast3sES',
        'indicativePresent1plDE', 'indicativePresent1plES', 'indicativePresent1plFR', 'indicativePresent1sDE',
        'indicativePresent1sES', 'indicativePresent1sFR', 'indicativePresent2plDE', 'indicativePresent2plES',
        'indicativePresent2plFR', 'indicativePresent2sDE', 'indicativePresent2sES', 'indicativePresent2sFR',
        'indicativePresent3plDE', 'indicativePresent3plES', 'indicativePresent3plFR', 'indicativePresent3sDE',
        'indicativePresent3sES', 'indicativePresent3sFR', 'indicativeSimpleFuture1plDE', 'indicativeSimpleFuture1plFR',
        'indicativeSimpleFuture1sDE', 'indicativeSimpleFuture1sFR', 'indicativeSimpleFuture2plDE', 'indicativeSimpleFuture2plFR',
        'indicativeSimpleFuture2sDE', 'indicativeSimpleFuture2sFR', 'indicativeSimpleFuture3plDE', 'indicativeSimpleFuture3plFR',
        'indicativeSimpleFuture3sDE', 'indicativeSimpleFuture3sFR', 'indicativeSimplePast1plDE', 'indicativeSimplePast1sDE',
        'indicativeSimplePast2plDE', 'indicativeSimplePast2sDE', 'indicativeSimplePast3plDE', 'indicativeSimplePast3sDE',
        'infinitiveDE', 'infinitiveDaEE', 'infinitiveFR', 'infinitiveMaEE',
        'infinitiveNonFiniteSimpleES', 'kindelPastPerfect1plEE', 'kindelPastPerfect1sEE', 'kindelPastPerfect2plEE',
        'kindelPastPerfect2sEE', 'kindelPastPerfect3plEE', 'kindelPastPerfect3sEE', 'kindelPresent1plEE',
        'kindelPresent1sEE', 'kindelPresent2plEE', 'kindelPresent2sEE', 'kindelPresent3plEE',
        'kindelPresent3sEE', 'kindelSimplePast1plEE', 'kindelSimplePast1sEE', 'kindelSimplePast2plEE',
        'kindelSimplePast2sEE', 'kindelSimplePast3plEE', 'kindelSimplePast3sEE', 'komparativDE',
        'malePluralES', 'malePluralFR', 'maleSingularES', 'maleSingularFR',
        'neutralPluralES', 'neutralSingularES', 'participleNonFiniteSimpleES', 'pastParticipleFR',
        'pluralAkkusativDE', 'pluralDativDE', 'pluralEN', 'pluralES',
        'pluralFR', 'pluralGenitivDE', 'pluralNimetavEE', 'pluralNominativDE',
        'pluralOmastavEE', 'pluralOsastavEE', 'positiveDE', 'positiveEN',
        'prepositionDE', 'prepositionEN', 'prepositionES', 'prepositionFR',
        'presentParticipleFR', 'shortFormEE', 'simpleConditional1plEN', 'simpleConditional1sEN',
        'simpleConditional2sEN', 'simpleConditional3plEN', 'simpleConditional3sEN', 'simpleFuture1plEN',
        'simpleFuture1sEN', 'simpleFuture2sEN', 'simpleFuture3plEN', 'simpleFuture3sEN',
        'simplePast1plEN', 'simplePast1sEN', 'simplePast2sEN', 'simplePast3plEN',
        'simplePast3sEN', 'simplePresent1plEN', 'simplePresent1sEN', 'simplePresent2sEN',
        'simplePresent3plEN', 'simplePresent3sEN', 'singularAkkusativDE', 'singularDativDE',
        'singularEN', 'singularES', 'singularFR', 'singularGenitivDE',
        'singularNimetavEE', 'singularNominativDE', 'singularOmastavEE', 'singularOsastavEE',
        'superlativDE', 'superlativeDE', 'superlativeEN', 'superlativeES',
        'vowelFormFR'
    ]) AND entry.value <> '' AND entry.value !~ '\s'
)
SELECT language, form_key, lemma, lemma_key, part_of_speech, min(frequency_rank)
FROM form_rows
GROUP BY language, form_key, lemma, lemma_key, part_of_speech;
