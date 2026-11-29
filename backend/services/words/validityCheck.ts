/**
 * The stored words that fail the rules of a saved word, for the script `scripts/words/check.js`
 * (.context/features/word-forms/validation.md). It only reads.
 */

const { asc, eq, gt }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../../src/db') = require('../../src/db');
const { words, users }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { wordProblems }: typeof import('../../lib/wordRules') = require('../../lib/wordRules');
const { baseFormsOf }: typeof import('../../lib/baseForms') = require('../../lib/baseForms');
const { fetchTranslationsMap }: typeof import('../wordService') = require('../wordService');

/** Words read in one round. */
const CHUNK_SIZE = 500;

export interface InvalidWord {
    wordId: string;
    userId: string;
    username: string | null;
    isDemo: boolean;
    partOfSpeech: string;
    /** The base form per language, to recognise the word. */
    forms: string;
    problems: string[];
}

export interface ValidityReport {
    /** All stored words. */
    total: number;
    invalid: InvalidWord[];
    /** Problem → the number of words that have it, the most frequent first. */
    counts: [string, number][];
}

export async function runValidityCheck(): Promise<ValidityReport> {
    const report: ValidityReport = { total: 0, invalid: [], counts: [] };
    const counts = new Map<string, number>();
    let after: string | undefined;

    for (;;) {
        const rows = await db
            .select({ id: words.id, partOfSpeech: words.partOfSpeech, userId: words.userId, username: users.username, isDemo: users.isDemo })
            .from(words)
            .innerJoin(users, eq(users.id, words.userId))
            .where(after ? gt(words.id, after) : undefined)
            .orderBy(asc(words.id))
            .limit(CHUNK_SIZE);
        if (rows.length === 0) break;
        after = rows[rows.length - 1].id;
        report.total += rows.length;

        const translations = await fetchTranslationsMap(rows.map((row) => row.id));
        for (const { id, partOfSpeech, userId, username, isDemo } of rows) {
            const own = translations.get(id) ?? [];
            const problems = wordProblems(partOfSpeech, own);
            if (problems.length === 0) continue;
            const forms = own
                .map(({ language, cases }) => `${language}: ${baseFormsOf(partOfSpeech, language, cases)[0] ?? '(no base form)'}`)
                .join(', ');
            report.invalid.push({ wordId: id, userId, username, isDemo, partOfSpeech, forms, problems });
            for (const problem of new Set(problems)) {
                const key = `${partOfSpeech}, ${problem}`;
                counts.set(key, (counts.get(key) ?? 0) + 1);
            }
        }
    }

    report.counts = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return report;
}
