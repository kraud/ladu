/**
 * The meaning keys of the stored words, for the script `scripts/meaning/backfill.js`
 * (.context/plans/word-intake-0-meaning-key.md, M-15):
 *
 * - `runBackfill`: a key for each word that has none, by inference. Idempotent.
 * - `runCheck`: the keys that the dictionary no longer has (a reload can rename a sense label).
 * - `runRepair`: those words are inferred again. A locked word is only listed.
 *
 * A locked word is never changed. Every function refuses an empty `lexeme_translations` table (a
 * restored database before the dictionary reload): each key would then look dead.
 */

const { and, asc, eq, gt, isNotNull, isNull, notExists }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../../src/db') = require('../../src/db');
const { words, lexemeTranslations }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { baseFormsOf }: typeof import('../../lib/baseForms') = require('../../lib/baseForms');
const { inferMeanings, meaningColumns }: typeof import('./meaning') = require('./meaning');
const { fetchTranslationsMap }: typeof import('../wordService') = require('../wordService');

/** Words read, inferred and written in one round. */
const CHUNK_SIZE = 500;

export interface BackfillReport {
    /** Words with no key and no lock. */
    total: number;
    /** Dry run: the words that would get this status. Normal run: the words that got it. */
    inferred: number;
    inferredTie: number;
    unmatched: { wordId: string; partOfSpeech: string; forms: string }[];
}

export interface DeadKey {
    wordId: string;
    partOfSpeech: string;
    lemma: string;
    sense: string;
    locked: boolean;
}

export interface RepairReport {
    changed: { wordId: string; from: { lemma: string; sense: string }; to: { lemma: string; sense: string } | null }[];
    /** Locked words with a dead key: their stored text still shows. */
    locked: DeadKey[];
}

async function assertDictionaryLoaded(): Promise<void> {
    const [row] = await db.select({ id: lexemeTranslations.id }).from(lexemeTranslations).limit(1);
    if (!row) {
        throw new Error('lexeme_translations is empty: load the dictionary first (infrastructure guide 02, "The autocomplete lexicon"). Nothing was changed.');
    }
}

/** The words with their translations, in the order of `rows`, as the inference reads them. */
async function inputsOf(rows: { id: string; partOfSpeech: string }[]) {
    const translations = await fetchTranslationsMap(rows.map((row) => row.id));
    return rows.map((row) => ({ partOfSpeech: row.partOfSpeech, translations: translations.get(row.id) ?? [] }));
}

export async function runBackfill({ dryRun }: { dryRun: boolean }): Promise<BackfillReport> {
    await assertDictionaryLoaded();
    const report: BackfillReport = { total: 0, inferred: 0, inferredTie: 0, unmatched: [] };
    const open = and(isNull(words.meaningLemma), eq(words.meaningLocked, false));
    let after: string | undefined;

    for (;;) {
        // By id, not by offset: a written word leaves the filter, and an unmatched one stays in it.
        const rows = await db
            .select({ id: words.id, partOfSpeech: words.partOfSpeech })
            .from(words)
            .where(and(open, after ? gt(words.id, after) : undefined))
            .orderBy(asc(words.id))
            .limit(CHUNK_SIZE);
        if (rows.length === 0) return report;
        after = rows[rows.length - 1].id;
        report.total += rows.length;

        const inputs = await inputsOf(rows);
        const results = await inferMeanings(db, inputs);
        await db.transaction(async (tx) => {
            for (const [index, result] of results.entries()) {
                const { id, partOfSpeech } = rows[index];
                if (!result) {
                    const forms = inputs[index].translations
                        .map(({ language, cases }) => `${language}: ${baseFormsOf(partOfSpeech, language, cases)[0] ?? '(no base form)'}`)
                        .join(', ');
                    report.unmatched.push({ wordId: id, partOfSpeech, forms });
                    continue;
                }
                if (!dryRun) {
                    // `open` again: a user can have saved the word since it was read.
                    const written = await tx.update(words).set(meaningColumns(result)).where(and(eq(words.id, id), open)).returning({ id: words.id });
                    if (written.length === 0) continue;
                }
                if (result.status === 'inferred') report.inferred += 1;
                else report.inferredTie += 1;
            }
        });
    }
}

export async function runCheck(): Promise<DeadKey[]> {
    await assertDictionaryLoaded();
    const t = lexemeTranslations;
    const rows = await db
        .select({
            wordId: words.id, partOfSpeech: words.partOfSpeech, lemma: words.meaningLemma, sense: words.meaningSense, locked: words.meaningLocked,
        })
        .from(words)
        .where(and(
            isNotNull(words.meaningLemma),
            notExists(db
                .select({ id: t.id })
                .from(t)
                .where(and(eq(t.partOfSpeech, words.partOfSpeech), eq(t.englishLemma, words.meaningLemma), eq(t.sense, words.meaningSense)))),
        ))
        .orderBy(asc(words.id));
    // The filter and the `words_meaning_key_check` constraint make lemma and sense present.
    return rows as DeadKey[];
}

export async function runRepair(): Promise<RepairReport> {
    const dead = await runCheck();
    const report: RepairReport = { changed: [], locked: dead.filter((key) => key.locked) };
    const open = dead.filter((key) => !key.locked);

    for (let start = 0; start < open.length; start += CHUNK_SIZE) {
        const chunk = open.slice(start, start + CHUNK_SIZE);
        const results = await inferMeanings(db, await inputsOf(chunk.map(({ wordId, partOfSpeech }) => ({ id: wordId, partOfSpeech }))));
        await db.transaction(async (tx) => {
            for (const [index, result] of results.entries()) {
                const { wordId, lemma, sense } = chunk[index];
                // Only while the word still has the dead key and no lock.
                const written = await tx
                    .update(words)
                    .set(meaningColumns(result))
                    .where(and(eq(words.id, wordId), eq(words.meaningLemma, lemma), eq(words.meaningSense, sense), eq(words.meaningLocked, false)))
                    .returning({ id: words.id });
                if (written.length === 0) continue;
                report.changed.push({ wordId, from: { lemma, sense }, to: result ? { lemma: result.lemma, sense: result.sense } : null });
            }
        });
    }
    return report;
}
