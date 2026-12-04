/**
 * The merge of two words of one user (.context/features/word-intake.md, "Merge"): which word stays,
 * which pairs can be merged, and the merge itself. The preview and the merge use the same rules.
 */

import type { MeaningExecutor, MeaningTranslation } from '../dictionary/meaning';

const { and, eq, inArray, ne, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../../src/db') = require('../../src/db');
const { exercisePerformances, mergeQueue, translationCases, translations, words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { HttpError }: typeof import('../../lib/httpError') = require('../../lib/httpError');
const { isUuid }: typeof import('../exercises') = require('../exercises');
const { fitsMeaning, inferMeaning, meaningColumns, meaningOf }: typeof import('../dictionary/meaning') = require('../dictionary/meaning');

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

// ---------------------------------------------------------------------------
// The merge
// ---------------------------------------------------------------------------

type Side = 'a' | 'b';
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type StoredTranslation = MeaningTranslation & { id: string; wordId: string };

/** The choices of a request. `'a'` means "from the word that the request sent as `a`". */
export interface MergeBody {
    a?: unknown;
    b?: unknown;
    /** Language → `'a'`, `'b'` or `'drop'`. */
    languages?: unknown;
    /** `'a'`, `'b'` or `'none'`: read only when both words have a clue and the clues differ. */
    clue?: unknown;
    /** `'a'` or `'b'`: read only when both words are clones. */
    origin?: unknown;
}

const invalidChoice = () => new HttpError(400, 'Invalid merge choice');
const isSide = (value: unknown): value is Side => value === 'a' || value === 'b';

/**
 * The translations that stay. Every language of either word needs exactly one choice, for a word that
 * has the language, and 2 or more languages must stay.
 */
function keptTranslations(choices: unknown, bySide: Record<Side, StoredTranslation[]>): StoredTranslation[] {
    if (typeof choices !== 'object' || choices === null || Array.isArray(choices)) throw invalidChoice();
    const languages = new Set([...bySide.a, ...bySide.b].map((t) => t.language));
    const entries = Object.entries(choices);
    if (entries.length !== languages.size) throw invalidChoice();

    let staying = 0;
    const kept = entries.flatMap(([language, choice]) => {
        if (!languages.has(language)) throw invalidChoice();
        if (choice === 'drop') return [];
        if (!isSide(choice)) throw invalidChoice();
        const chosen = bySide[choice].filter((t) => t.language === language);
        if (chosen.length === 0) throw invalidChoice();
        staying += 1;
        return chosen;
    });
    if (staying < 2) throw new HttpError(400, 'Please add 2 or more translations');
    return kept;
}

/** One clue stays. The choice decides only when the two words have different clues (DM-14). */
function mergedClue(choice: unknown, pair: Record<Side, MergeWordRow>, survivor: MergeWordRow, removed: MergeWordRow): string | null {
    const text = (word: MergeWordRow) => word.clue?.trim() ?? '';
    if (text(survivor) && text(removed) && text(survivor) !== text(removed)) {
        if (choice === 'none') return null;
        if (!isSide(choice)) throw invalidChoice();
        return pair[choice].clue;
    }
    if (text(survivor)) return survivor.clue;
    return text(removed) ? removed.clue : null;
}

/** One origin stays, as one set. The choice decides only when both words are clones (DM-14). */
function mergedOrigin(choice: unknown, pair: Record<Side, MergeWordRow>, survivor: MergeWordRow, removed: MergeWordRow) {
    let from = removed.isCloned ? removed : survivor;
    if (survivor.isCloned && removed.isCloned) {
        if (!isSide(choice)) throw invalidChoice();
        from = pair[choice];
    }
    return {
        isCloned: from.isCloned,
        originalCreatorId: from.originalCreatorId,
        // A word is not the source of itself.
        sourceWordId: from.sourceWordId === survivor.id ? null : from.sourceWordId,
    };
}

const meaningColumnsOf = (word: MergeWordRow) => ({
    meaningLemma: word.meaningLemma,
    meaningSense: word.meaningSense,
    meaningEntryOrder: word.meaningEntryOrder,
    meaningSenseOrder: word.meaningSenseOrder,
    meaningStatus: word.meaningStatus,
});

/**
 * The meaning of the merged word (DM-13). A locked key is the user's own choice: it
 * stays as it is, also when it does not fit. Else the first trusted key that fits the merged
 * translations stays (a `chosen` key before an `inferred` one, the survivor first); else the new
 * inference. A lock with no key is not kept.
 */
async function mergedMeaning(tx: Transaction, survivor: MergeWordRow, removed: MergeWordRow, kept: StoredTranslation[]) {
    const pair = [survivor, removed];
    const locked = pair.find((word) => word.meaningLocked && meaningOf(word));
    if (locked) return { ...meaningColumnsOf(locked), meaningLocked: true };

    const inferred = await inferMeaning(tx, survivor.partOfSpeech, kept);
    const fitting = ['chosen', 'inferred']
        .flatMap((status) => pair.filter((word) => word.meaningStatus === status))
        .find((word) => {
            const key = meaningOf(word);
            return key !== null && fitsMeaning(inferred, key);
        });
    const columns = fitting ? meaningColumnsOf(fitting) : meaningColumns(inferred);
    return { ...columns, meaningLocked: false };
}

/** The translations of both words with their forms, read inside the merge transaction. */
async function translationsOf(tx: Transaction, wordIds: string[]): Promise<StoredTranslation[]> {
    const rows = await tx
        .select({ id: translations.id, wordId: translations.wordId, language: translations.language })
        .from(translations)
        .where(inArray(translations.wordId, wordIds));
    if (rows.length === 0) return [];
    const cases = await tx
        .select()
        .from(translationCases)
        .where(inArray(translationCases.translationId, rows.map((row) => row.id)));
    return rows.map((row) => ({
        ...row,
        cases: cases.filter((c) => c.translationId === row.id).map(({ caseName, word }) => ({ caseName, word })),
    }));
}

/**
 * Join two words of `userId` into the older one, in one transaction (DM-11, DM-12). Answers the id of
 * the word that stays. Throws an `HttpError`, and then nothing has changed.
 */
/** The side of each language of two words: the preferred one when it has the language. */
export function languageSides(a: Iterable<string>, b: Iterable<string>, preferred: 'a' | 'b'): Record<string, 'a' | 'b'> {
    const bySide = { a: new Set(a), b: new Set(b) };
    const other = preferred === 'a' ? 'b' : 'a';
    return Object.fromEntries(
        [...new Set([...bySide.a, ...bySide.b])].map((language) => [language, bySide[preferred].has(language) ? preferred : other]),
    );
}

export async function mergeWords(userId: string, body: MergeBody): Promise<string> {
    // Refuses a bad request before any row is locked.
    await loadMergePair(db, userId, body.a, body.b);

    return db.transaction((tx) => mergeInTransaction(tx, userId, body));
}

/** Locks the word rows until the end of the transaction, in id order. */
export async function lockWords(tx: Transaction, wordIds: string[]): Promise<void> {
    await tx.select({ id: words.id }).from(words).where(inArray(words.id, wordIds)).orderBy(words.id).for('update');
}

/** `mergeWords` inside the caller's transaction, so that several merges can succeed or fail together. */
export async function mergeInTransaction(tx: Transaction, userId: string, body: MergeBody): Promise<string> {
    const request = await loadMergePair(tx, userId, body.a, body.b);
    // A second merge of these words waits here. The id order prevents a deadlock between
    // merge(a, b) and merge(b, a).
    await lockWords(tx, [request.a.id, request.b.id]);
    // Read again: another request can have changed the words before the lock.
    const pair = await loadMergePair(tx, userId, request.a.id, request.b.id);
    const survivor = pickSurvivor(pair.a, pair.b);
    const removed = survivor === pair.a ? pair.b : pair.a;

    const stored = await translationsOf(tx, [pair.a.id, pair.b.id]);
    const kept = keptTranslations(body.languages, {
        a: stored.filter((t) => t.wordId === pair.a.id),
        b: stored.filter((t) => t.wordId === pair.b.id),
    });
    const clue = mergedClue(body.clue, pair, survivor, removed);
    const origin = mergedOrigin(body.origin, pair, survivor, removed);

    // 1. Translations. A deleted one takes the practice history of every user with it (DM-4).
    const keptIds = new Set(kept.map((t) => t.id));
    const deletedIds = stored.filter((t) => !keptIds.has(t.id)).map((t) => t.id);
    if (deletedIds.length > 0) await tx.delete(translations).where(inArray(translations.id, deletedIds));
    const movedIds = kept.filter((t) => t.wordId === removed.id).map((t) => t.id);
    if (movedIds.length > 0) {
        await tx.update(translations).set({ wordId: survivor.id, updatedAt: new Date() }).where(inArray(translations.id, movedIds));
        // Before the delete of the removed word, which would delete these rows (WI-12).
        await tx.update(exercisePerformances).set({ wordId: survivor.id }).where(inArray(exercisePerformances.translationId, movedIds));
    }

    // 2. Tags (WI-11). A moved link keeps its date: the word list shows the newest link first.
    await tx.execute(sql`
        INSERT INTO tag_words (tag_id, word_id, created_at)
        SELECT tag_id, ${survivor.id}::uuid, created_at FROM tag_words WHERE word_id = ${removed.id}
        ON CONFLICT DO NOTHING`);

    // 3. Saved practice settings of every user (WI-13): the survivor takes the place of the removed
    // word, one time only. `updated_at` stays: the owner of the settings did not edit them.
    await tx.execute(sql`
        UPDATE practice_configs SET word_ids = (
            SELECT array_agg(id ORDER BY pos) FROM (
                SELECT CASE WHEN w = ${removed.id}::uuid THEN ${survivor.id}::uuid ELSE w END AS id, min(ord) AS pos
                FROM unnest(word_ids) WITH ORDINALITY AS u(w, ord)
                GROUP BY 1
            ) AS replaced
        )
        WHERE ${removed.id}::uuid = ANY(word_ids)`);

    // 4. Clones of other users (DM-5).
    await tx
        .update(words)
        .set({ sourceWordId: survivor.id })
        .where(and(eq(words.sourceWordId, removed.id), ne(words.id, survivor.id)));

    // 5. "Show anyway" choices of followers: the kept word takes the place of the other, one row for
    // each user (.context/features/word-intake.md, FC-25). The delete of the removed word takes its old rows.
    await tx.execute(sql`
        INSERT INTO followed_word_reveals (user_id, word_id, created_at)
        SELECT user_id, ${survivor.id}::uuid, created_at FROM followed_word_reveals WHERE word_id = ${removed.id}
        ON CONFLICT DO NOTHING`);

    // 6. Pairs that wait for a merge with the removed word now wait for the kept word
    // (.context/features/word-intake.md, FC-28). A pair of these two words, and the
    // pair of the removed word as a new copy, go with the delete of that word.
    await tx
        .update(mergeQueue)
        .set({ otherWordId: survivor.id })
        .where(and(eq(mergeQueue.otherWordId, removed.id), ne(mergeQueue.wordId, survivor.id)));

    // 7. The word itself: clue, origin and meaning.
    const meaning = await mergedMeaning(tx, survivor, removed, kept);
    await tx.delete(words).where(eq(words.id, removed.id));
    await tx
        .update(words)
        .set({ clue, ...origin, ...meaning, updatedAt: new Date() })
        .where(eq(words.id, survivor.id));
    return survivor.id;
}
