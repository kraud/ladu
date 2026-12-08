/**
 * The Estonian coverage of the lexicon in the DATABASE_URL database (Estonian data plan, slice B0).
 * Read only. Prints a Markdown table, so that the numbers before and after the work use one method.
 *
 * - "has an Estonian word": of the English words with frequency rank 1 to N that have a
 *   translation table (any language), the share with at least one Estonian word, per part of speech.
 *   One word counts once per part of speech. A word with no translation table is left out: no
 *   lookup can translate it into any language.
 * - "has local forms": of the different Estonian words in the translation tables, the share that
 *   is a lexeme of the same part of speech.
 *
 *   cd backend && npx tsx scripts/lexicon/measure-estonian-coverage.ts [topN=5000]
 */

const path: typeof import('path') = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env'), override: !process.env.LADU_KEEP_PROCESS_ENV, quiet: true });
const { pool }: typeof import('../../src/db') = require('../../src/db');

const TOP_N = Number(process.argv[2]) || 5000;
const PARTS_OF_SPEECH = ['Noun', 'Verb', 'Adjective', 'Adverb'];

const TRANSLATED = `
    with frequent as (
        select distinct part_of_speech, search_key from lexemes
        where language = 'English' and frequency_rank <= $1 and part_of_speech = any($2)
    ),
    translated as (
        select part_of_speech, english_search_key as search_key, bool_or(language = 'Estonian') as estonian
        from lexeme_translations group by 1, 2
    )
    select part_of_speech, count(*)::int as total, count(*) filter (where estonian)::int as has
    from frequent join translated using (part_of_speech, search_key)
    group by 1`;

const WITH_FORMS = `
    with words as (
        select distinct part_of_speech, search_key from lexeme_translations
        where language = 'Estonian' and part_of_speech = any($1)
    )
    select part_of_speech, count(*)::int as total, count(*) filter (where exists (
        select 1 from lexemes l
        where l.language = 'Estonian' and l.part_of_speech = words.part_of_speech and l.search_key = words.search_key
    ))::int as has
    from words group by 1`;

interface Row { part_of_speech: string; total: number; has: number }

function cells(rows: Row[]): string {
    return PARTS_OF_SPEECH.map((partOfSpeech) => {
        const row = rows.find((r) => r.part_of_speech === partOfSpeech);
        return row && row.total > 0 ? `${Math.round((100 * row.has) / row.total)}% (${row.has} / ${row.total})` : '–';
    }).join(' | ');
}

async function main(): Promise<void> {
    const translated = await pool.query(TRANSLATED, [TOP_N, PARTS_OF_SPEECH]);
    const withForms = await pool.query(WITH_FORMS, [PARTS_OF_SPEECH]);
    const sizes = await pool.query(`
        select (select count(*)::int from lexemes where language = 'Estonian') as lexemes,
               (select count(*)::int from lexeme_forms where language = 'Estonian') as forms`);

    console.log(`| Measure | ${PARTS_OF_SPEECH.map((p) => `${p}s`).join(' | ')} |`);
    console.log('|---|---|---|---|---|');
    console.log(`| English words of rank ≤ ${TOP_N} with a translation table: has an Estonian word | ${cells(translated.rows)} |`);
    console.log(`| Estonian words in the translations: has local forms | ${cells(withForms.rows)} |`);
    console.log(`\nEstonian lexemes: ${sizes.rows[0].lexemes}. Estonian rows in lexeme_forms: ${sizes.rows[0].forms}.`);
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
