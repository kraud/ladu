/**
 * Builds the reverse index `lexeme_forms` (form -> base form) from `lexemes`, for one language
 * (.context/plans/word-intake-4-paste-text.md, PT-11 and PT-12). Migration `0040` holds a frozen
 * copy of this SELECT for all languages; tests/lexiconLoad.test.js compares the two.
 */
const { FORM_CASES, LAST_CHOICE_CASES }: typeof import('./formKeys') = require('./formKeys');

/**
 * INSERT … SELECT of the form rows of one language. $1: language, $2: FORM_CASES, $3: LAST_CHOICE_CASES (text[]).
 *
 * - A paired conjunction ("sowohl ... als auch", a `correlative…` case with "true") gives no rows.
 * - The base form is a row of itself, only when it is one word.
 * - A value that is empty or has white space is not indexed.
 * - `last_choice` is true when only LAST_CHOICE_CASES give the form for this base form.
 * - The form key is the expression of `searchKeySql` (lib/lexicon/searchKey.ts).
 */
export const FORM_ROWS_SQL = `
INSERT INTO lexeme_forms (language, form_key, lemma, lemma_key, part_of_speech, frequency_rank, last_choice)
WITH source AS (
    SELECT language, lemma, search_key, part_of_speech, frequency_rank, forms
    FROM lexemes
    WHERE language = $1
      AND NOT EXISTS (
          SELECT 1 FROM jsonb_each_text(lexemes.forms) AS pair
          WHERE pair.key LIKE 'correlative%' AND pair.value = 'true'
      )
), form_rows AS (
    SELECT language, search_key AS form_key, lemma, search_key AS lemma_key, part_of_speech, frequency_rank, false AS last_choice
    FROM source
    WHERE lemma !~ '\\s'
    UNION ALL
    SELECT language, lower(normalize(btrim(entry.value, E' \\t\\n\\r\\u00a0'), NFC)), lemma, search_key, part_of_speech, frequency_rank, entry.key = ANY($3::text[])
    FROM source, jsonb_each_text(source.forms) AS entry
    WHERE entry.key = ANY($2::text[]) AND entry.value <> '' AND entry.value !~ '\\s'
)
SELECT language, form_key, lemma, lemma_key, part_of_speech, min(frequency_rank), bool_and(last_choice)
FROM form_rows
GROUP BY language, form_key, lemma, lemma_key, part_of_speech
`;

/** Replaces the form rows of one language. Runs on the caller's client, inside its transaction. */
export async function refillLexemeForms(
    client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
    language: string
): Promise<void> {
    await client.query('DELETE FROM lexeme_forms WHERE language = $1', [language]);
    await client.query(FORM_ROWS_SQL, [language, FORM_CASES, LAST_CHOICE_CASES]);
}
