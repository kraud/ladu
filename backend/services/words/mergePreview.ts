/**
 * What the merge screen needs for each word (.context/features/word-intake.md, "Merge"). Nothing here
 * writes. The merge previews of two words, of a draft and of a tag word use it.
 */

import type { MergeWordRow } from './merge';
import type { WordResponse } from '../wordService';
import type { Modifier } from '../exercises/types';

const { and, eq, inArray }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../../src/db') = require('../../src/db');
const { exercisePerformances, users, words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { HttpError }: typeof import('../../lib/httpError') = require('../../lib/httpError');
const { isUuid }: typeof import('../exercises') = require('../exercises');
const { fetchWordsWithRelations }: typeof import('../wordService') = require('../wordService');

/** This user's practice of one translation, as stored at the last practice (no new calculation). */
interface MergePractice {
    knowledge: number | null;
    lastPracticed: Date | null;
    /** `Mastered` or `Revise`: Practice scores these, not the knowledge value. */
    modifier: Modifier | null;
}

/** Where a cloned word came from; null for a word that is not a clone. */
export const originsOf = async (rows: MergeWordRow[]) => {
    const creatorIds = rows.flatMap((row) => (row.isCloned && row.originalCreatorId ? [row.originalCreatorId] : []));
    const creators = creatorIds.length > 0
        ? await db.select({ id: users.id, username: users.username }).from(users).where(inArray(users.id, creatorIds))
        : [];
    const names = new Map(creators.map((creator) => [creator.id, creator.username]));
    return new Map(rows.map((row) => [row.id, row.isCloned
        ? {
            sourceWordId: row.sourceWordId,
            originalCreatorId: row.originalCreatorId,
            originalCreatorName: names.get(row.originalCreatorId ?? '') ?? null,
        }
        : null]));
};

/** This user's practice, by translation id. A translation that was never practised has no entry. */
export const practiceOf = async (userId: string, translationIds: string[]) => {
    const rows = translationIds.length > 0
        ? await db
            .select()
            .from(exercisePerformances)
            .where(and(eq(exercisePerformances.userId, userId), inArray(exercisePerformances.translationId, translationIds)))
        : [];
    return new Map(rows.map((row): [string, MergePractice] => [row.translationId, {
        knowledge: row.averageTranslationKnowledge,
        lastPracticed: row.lastDateModifiedTranslation,
        modifier: row.performanceModifier as Modifier | null,
    }]));
};

/** One saved word of the merge screen. */
export const toMergeWord = (word: WordResponse, origins: Awaited<ReturnType<typeof originsOf>>, practice: Awaited<ReturnType<typeof practiceOf>>) => ({
    ...word,
    origin: origins.get(word.id) ?? null,
    practice: Object.fromEntries(word.translations.flatMap(({ id }) => {
        const entry = practice.get(id);
        return entry ? [[id, entry]] : [];
    })),
});

/**
 * The merge screen for an own word (`a`) and a word of a tag (`b`) that is not copied yet. `b` is shown
 * as the copy will be: its origin is the tag word, and the practice is the user's own history of the tag
 * word, which a clone copies. The caller checks that the user may clone the tag, and gives its word ids.
 */
export async function previewTagWordMerge(userId: string, tagWordIds: string[], wordId: unknown, ownId: unknown) {
    if (!isUuid(wordId) || !isUuid(ownId)) throw new HttpError(400, 'Invalid merge request');
    if (!tagWordIds.includes(wordId)) throw new HttpError(404, 'Word not found');
    const rows: MergeWordRow[] = await db.select().from(words).where(inArray(words.id, [wordId, ownId]));
    const source = rows.find((row) => row.id === wordId);
    const own = rows.find((row) => row.id === ownId);
    if (!source || !own) throw new HttpError(404, 'Word not found');
    if (own.userId !== userId) throw new HttpError(403, 'User not authorized');
    if (own.partOfSpeech !== source.partOfSpeech) throw new HttpError(400, 'Words have different parts of speech');

    const [mine] = await fetchWordsWithRelations([own.id], userId);
    const [theirs] = await fetchWordsWithRelations([source.id], source.userId);
    if (!mine || !theirs) throw new HttpError(404, 'Word not found');

    const copy: MergeWordRow = { ...source, isCloned: true, originalCreatorId: source.userId, sourceWordId: source.id };
    const origins = await originsOf([own, copy]);
    const practice = await practiceOf(userId, [...mine.translations, ...theirs.translations].map(({ id }) => id));
    return {
        keptId: own.id,
        words: {
            a: toMergeWord(mine, origins, practice),
            // The tags of the author are not part of a copy.
            b: toMergeWord({ ...theirs, tags: [] }, origins, practice),
        },
        tags: mine.tags,
    };
}
