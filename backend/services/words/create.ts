/**
 * The write of one new word: the word, its translations, cases and tag links.
 * Two callers, so a single save and a batch save follow the same rules:
 * `setWord` (controllers/wordController.ts, POST /api/words) and `saveWordBatch`
 * (controllers/intakeController.ts, POST /api/words/batch).
 */

import type { MeaningExecutor, MeaningKey, MeaningTranslation } from '../dictionary/meaning';

const { tagWords, translationCases, translations: translationsTable, words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { capitalizeGermanNouns }: typeof import('../../lib/germanNouns') = require('../../lib/germanNouns');
const { assertValidWord }: typeof import('../../lib/wordRules') = require('../../lib/wordRules');
const { draftMeaning }: typeof import('../dictionary/meaning') = require('../dictionary/meaning');

export interface NewWordInput {
    partOfSpeech: string;
    translations: MeaningTranslation[];
    clue?: string | null;
    /** The picked sense; it is checked against the dictionary (autocomplete.md §6, M-7). */
    meaning?: MeaningKey;
    tagIds?: string[];
}

/**
 * Saves one word inside the caller's transaction and answers its id. Throws `HttpError` 400 for a
 * word-rule problem. The caller checks the tag ownership and the demo cap.
 */
export async function createWordInTx(tx: MeaningExecutor, userId: string, input: NewWordInput): Promise<string> {
    const { partOfSpeech, tagIds = [] } = input;
    assertValidWord(partOfSpeech, input.translations);
    // German noun forms are saved with a capital first letter (a rule of the language).
    const translations = capitalizeGermanNouns(partOfSpeech, input.translations as { language: string; cases: MeaningTranslation['cases'] }[]);
    const meaning = await draftMeaning(tx, partOfSpeech, translations, input.meaning);

    const [word] = await tx.insert(words).values({ userId, partOfSpeech, clue: input.clue ?? null, ...meaning }).returning();
    const rows = await tx
        .insert(translationsTable)
        .values(translations.map(({ language }) => ({ wordId: word.id, language })))
        .returning();
    const cases = rows.flatMap((row, i) =>
        (translations[i].cases ?? []).map(({ caseName, word: text }) => ({ translationId: row.id, caseName, word: text })));
    if (cases.length > 0) await tx.insert(translationCases).values(cases);
    if (tagIds.length > 0) await tx.insert(tagWords).values(tagIds.map((tagId) => ({ tagId, wordId: word.id })));
    return word.id;
}
