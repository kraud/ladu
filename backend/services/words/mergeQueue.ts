/**
 * The merge queue: the pairs (a new copy, an own word) that "Clone and merge" stored
 * (.context/plans/word-intake-2-follow-clone.md, FC-17 to FC-20), and the bulk merge of them.
 *
 * Each pair of a bulk merge has its own preference, or the choices of a manual merge. "The tag's version" is the copy, "my version" is the other word. In
 * a language that both words have, the translation of the preferred side stays; a language of one word
 * stays. All pairs run in one transaction, oldest first. A merge can change a later pair: the pair
 * then names the kept word, or it is gone (`merge.ts`).
 */

import type { SQL } from 'drizzle-orm';
import type { MergeBody } from './merge';
import type { MatchStrength, WordSummary } from './matcher';

const { and, asc, eq, inArray, isNull }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../../src/db') = require('../../src/db');
const { exercisePerformances, mergeQueue, tagWords, translations, users, words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { HttpError }: typeof import('../../lib/httpError') = require('../../lib/httpError');
const { isUuid }: typeof import('../exercises') = require('../exercises');
const { classifyMatch, loadBaseForms, matchShape }: typeof import('./matcher') = require('./matcher');
const { lockWords, mergeInTransaction, pickSurvivor }: typeof import('./merge') = require('./merge');
const { displayFormsOf }: typeof import('../../lib/baseForms') = require('../../lib/baseForms');

/** The most pairs of one bulk merge. */
const MAX_PAIRS = 200;

export type Preference = 'tag' | 'mine';

type QueueRow = typeof mergeQueue.$inferSelect;

const invalidRequest = () => new HttpError(400, 'Invalid merge queue request');
const pairNotFound = () => new HttpError(404, 'Merge pair not found');

/** The side of each language of two words: the preferred one when it has the language. */
function languageSides(a: Iterable<string>, b: Iterable<string>, preferred: 'a' | 'b'): Record<string, 'a' | 'b'> {
    const bySide = { a: new Set(a), b: new Set(b) };
    const other = preferred === 'a' ? 'b' : 'a';
    return Object.fromEntries(
        [...new Set([...bySide.a, ...bySide.b])].map((language) => [language, bySide[preferred].has(language) ? preferred : other]),
    );
}

/** The choices that the user made by hand on the merge screen: the same fields as the request of `POST /api/words/merge`. */
export interface ManualChoices {
    languages: Record<string, unknown>;
    clue?: unknown;
    origin?: unknown;
}

/** `keep: 'mine'` removes the copy (the user keeps only their own word); `keep: 'both'` removes the pair (not a duplicate). */
export type QueueItem = { id: string } & ({ prefer: Preference } | { merge: ManualChoices } | { keep: 'mine' | 'both' });

/** The request of one merge of a bulk merge: `a` is the own word, `b` the copy (FC-19). */
function bulkBody(row: QueueRow, languagesOf: (wordId: string) => string[], item: Exclude<QueueItem, { keep: unknown }>): MergeBody {
    // The words come from the row, never from the item.
    if ('merge' in item) {
        return { a: row.otherWordId, b: row.wordId, languages: item.merge.languages, clue: item.merge.clue, origin: item.merge.origin };
    }
    const side = item.prefer === 'mine' ? 'a' : 'b';
    return {
        a: row.otherWordId,
        b: row.wordId,
        languages: languageSides(languagesOf(row.otherWordId), languagesOf(row.wordId), side),
        // The merge reads these two only when both words have one (and the clues differ).
        clue: side,
        origin: side,
    };
}

const isManual = (merge: unknown): merge is ManualChoices =>
    typeof merge === 'object' && merge !== null && typeof (merge as ManualChoices).languages === 'object'
    && (merge as ManualChoices).languages !== null && !Array.isArray((merge as ManualChoices).languages);

/** Per word, its languages, each with "this user has practice history of the translation". */
type Histories = Map<string, Map<string, boolean>>;

/**
 * Per pair, the number of translations with practice history that the bulk merge deletes at that step.
 * It follows the merges in order, because one merge changes the words of a later pair.
 */
function historyLostBy(
    rows: QueueRow[],
    words: Map<string, { id: string; createdAt: Date }>,
    stored: Histories,
    prefer: Preference,
): number[] {
    const histories: Histories = new Map([...stored].map(([id, languages]) => [id, new Map(languages)]));
    const mergedInto = new Map<string, string>();
    const current = (id: string): string => {
        const next = mergedInto.get(id);
        return next ? current(next) : id;
    };

    return rows.map((row) => {
        // The merge of an earlier pair removed this copy, or joined the two words: the pair is gone.
        if (mergedInto.has(row.wordId)) return 0;
        const copy = words.get(row.wordId);
        const own = words.get(current(row.otherWordId));
        if (!copy || !own || copy.id === own.id) return 0;

        const [preferred, other] = prefer === 'tag' ? [copy, own] : [own, copy];
        const staying = new Map(histories.get(other.id));
        let lost = 0;
        for (const [language, hasHistory] of histories.get(preferred.id) ?? []) {
            if (staying.get(language)) lost += 1;
            staying.set(language, hasHistory);
        }
        const survivor = pickSurvivor(copy, own);
        histories.set(survivor.id, staying);
        mergedInto.set(survivor === copy ? own.id : copy.id, survivor.id);
        return lost;
    });
}

export interface QueuePair {
    id: string;
    /** The new copy. */
    word: WordSummary;
    /** The user's word that the copy matched. */
    otherWord: WordSummary;
    /** The name of the user who made the copied word first; null when that user is gone. */
    creatorName: string | null;
    /** The match of the two words now: an edit can have changed them. */
    strength: MatchStrength;
    historyLost: Record<Preference, number>;
}

/**
 * The pairs of the user, oldest first. `sourceTag`: only the pairs of this new tag, or with `'none'`
 * only those with no tag. `historyLost` is for a bulk merge of exactly these pairs.
 */
export async function queuePairs(userId: string, sourceTag?: unknown): Promise<QueuePair[]> {
    let tagCondition: SQL | undefined;
    if (sourceTag === 'none') tagCondition = isNull(mergeQueue.sourceTagId);
    else if (sourceTag !== undefined) {
        if (!isUuid(sourceTag)) throw invalidRequest();
        tagCondition = eq(mergeQueue.sourceTagId, sourceTag);
    }
    const rows = await db
        .select()
        .from(mergeQueue)
        .where(and(eq(mergeQueue.userId, userId), tagCondition))
        .orderBy(asc(mergeQueue.createdAt), asc(mergeQueue.id));
    if (rows.length === 0) return [];

    const wordIds = [...new Set(rows.flatMap((row) => [row.wordId, row.otherWordId]))];
    const loaded = await loadBaseForms(db, wordIds);
    const stored = await db
        .select({ wordId: translations.wordId, language: translations.language, historyId: exercisePerformances.id })
        .from(translations)
        .leftJoin(exercisePerformances, and(
            eq(exercisePerformances.translationId, translations.id),
            eq(exercisePerformances.userId, userId),
        ))
        .where(inArray(translations.wordId, wordIds));
    const histories: Histories = new Map(wordIds.map((id) => [id, new Map()]));
    for (const { wordId, language, historyId } of stored) histories.get(wordId)?.set(language, historyId !== null);

    const creators = await db
        .select({ id: words.id, name: users.name })
        .from(words)
        .leftJoin(users, eq(users.id, words.originalCreatorId))
        .where(inArray(words.id, rows.map((row) => row.wordId)));
    const creatorOf = new Map(creators.map(({ id, name }) => [id, name]));

    const lostWithTag = historyLostBy(rows, loaded, histories, 'tag');
    const lostWithMine = historyLostBy(rows, loaded, histories, 'mine');

    return rows.flatMap((row, i) => {
        const word = loaded.get(row.wordId);
        const otherWord = loaded.get(row.otherWordId);
        // A word that was deleted after the first query.
        if (!word || !otherWord) return [];
        const [summary, otherSummary] = [word, otherWord].map(({ id, partOfSpeech, translations: forms }) =>
            ({ id, partOfSpeech, forms: displayFormsOf(partOfSpeech, forms) }));
        const [shape, otherShape] = [word, otherWord].map((w) => matchShape(w.partOfSpeech, w.translations, w.meaning));
        return [{
            id: row.id,
            word: summary,
            otherWord: otherSummary,
            creatorName: creatorOf.get(row.wordId) ?? null,
            strength: classifyMatch(shape, otherShape).strength,
            historyLost: { tag: lostWithTag[i], mine: lostWithMine[i] },
        }];
    });
}

/**
 * Applies one decision to each pair, oldest first, all or nothing: a merge (with a preference or manual choices), or "keep" (remove the copy, or remove the pair). Answers the number of merges: a pair that an earlier
 * merge made unnecessary, and a "keep", is not counted. Throws an `HttpError`, and then nothing has changed.
 */
export async function mergeQueued(userId: string, items: unknown): Promise<number> {
    // One kind of decision for each item: a preference, the choices of a manual merge, or "keep".
    const valid = (item: any) =>
        item && isUuid(item.id) && (
            item.prefer === 'tag' || item.prefer === 'mine' ? item.merge === undefined && item.keep === undefined
            : item.keep === 'mine' || item.keep === 'both' ? item.merge === undefined && item.prefer === undefined
            : item.prefer === undefined && item.keep === undefined && isManual(item.merge)
        );
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_PAIRS || !items.every(valid)) throw invalidRequest();
    // Each pair has its own choice. One pair two times is a bad request.
    const itemOf = new Map<string, QueueItem>((items as QueueItem[]).map((item) => [item.id.toLowerCase(), item]));
    if (itemOf.size !== items.length) throw invalidRequest();
    const wanted = [...itemOf.keys()];

    return db.transaction(async (tx) => {
        const rows = await tx
            .select()
            .from(mergeQueue)
            .where(and(eq(mergeQueue.userId, userId), inArray(mergeQueue.id, wanted)))
            .orderBy(asc(mergeQueue.createdAt), asc(mergeQueue.id));
        if (rows.length !== wanted.length) throw pairNotFound();
        // All words first, in one order: two bulk merges cannot wait for each other.
        await lockWords(tx, rows.flatMap((row) => [row.wordId, row.otherWordId]));

        let merged = 0;
        for (const { id } of rows) {
            // Read again: an earlier merge can have changed the pair, or removed it.
            const [row] = await tx.select().from(mergeQueue).where(eq(mergeQueue.id, id));
            if (!row) continue;
            const stored = await tx
                .select({ wordId: translations.wordId, language: translations.language })
                .from(translations)
                .where(inArray(translations.wordId, [row.wordId, row.otherWordId]));
            const languagesOf = (wordId: string) => stored.filter((t) => t.wordId === wordId).map((t) => t.language);
            const item = itemOf.get(id)!;
            if ('keep' in item) {
                // The user keeps only their own word: the copy goes, and its pair with it. Else the pair goes and both words stay.
                if (item.keep === 'mine') {
                    await tx.delete(tagWords).where(eq(tagWords.wordId, row.wordId));
                    await tx.delete(words).where(and(eq(words.id, row.wordId), eq(words.userId, userId)));
                } else {
                    await tx.delete(mergeQueue).where(eq(mergeQueue.id, id));
                }
                continue;
            }
            await mergeInTransaction(tx, userId, bulkBody(row, languagesOf, item));
            merged += 1;
        }
        return merged;
    });
}

/** "Not a duplicate": removes the pair and keeps both words. */
export async function dismissPair(userId: string, id: unknown): Promise<void> {
    const removed = isUuid(id)
        ? await db.delete(mergeQueue).where(and(eq(mergeQueue.id, id), eq(mergeQueue.userId, userId))).returning({ id: mergeQueue.id })
        : [];
    if (removed.length === 0) throw pairNotFound();
}
