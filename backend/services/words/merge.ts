/**
 * The merge of two words of one user: which word stays, and which pairs can be merged
 * (.context/plans/word-intake-1-duplicates-merge.md, DM-3 and DM-10). The preview uses it now;
 * the merge itself uses the same rules.
 */

import type { MeaningExecutor } from '../dictionary/meaning';

const { inArray }: typeof import('drizzle-orm') = require('drizzle-orm');
const { words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { HttpError }: typeof import('../../lib/httpError') = require('../../lib/httpError');
const { isUuid }: typeof import('../exercises') = require('../exercises');

export type MergeWordRow = typeof words.$inferSelect;

/** The survivor of a merge: the older word, then the smaller id (DM-3). The order of the arguments has no effect. */
export function pickSurvivor<T extends { id: string; createdAt: Date }>(a: T, b: T): T {
    const age = a.createdAt.getTime() - b.createdAt.getTime();
    if (age !== 0) return age < 0 ? a : b;
    return a.id < b.id ? a : b;
}

/**
 * The two word rows of a merge, in the order of the request. Throws an `HttpError` unless they are
 * two different words of one part of speech that `userId` owns.
 */
export async function loadMergePair(
    executor: MeaningExecutor,
    userId: string,
    aId: unknown,
    bId: unknown,
): Promise<{ a: MergeWordRow; b: MergeWordRow }> {
    // The database writes a UUID in lower case, and "ABC…" and "abc…" are the same word.
    if (!isUuid(aId) || !isUuid(bId) || aId.toLowerCase() === bId.toLowerCase()) {
        throw new HttpError(400, 'Invalid merge request');
    }
    const rows: MergeWordRow[] = await executor.select().from(words).where(inArray(words.id, [aId, bId]));
    const find = (id: string) => rows.find((row) => row.id === id.toLowerCase());
    const a = find(aId);
    const b = find(bId);
    if (!a || !b) throw new HttpError(404, 'Word not found');
    if (a.userId !== userId || b.userId !== userId) throw new HttpError(403, 'User not authorized');
    if (a.partOfSpeech !== b.partOfSpeech) throw new HttpError(400, 'Words have different parts of speech');
    return { a, b };
}
