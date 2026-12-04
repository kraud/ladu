/**
 * The clone review: which words of a tag the user already has, and what a clone does with each
 * (.context/features/word-intake.md, FC-13 to FC-15). A tag word is "already there" for one
 * of two reasons:
 *
 * - copy:  the user has a copy of it. The oldest copy is named.
 * - match: an own word matches it with `meaning`, `strong` or `weak` (matcher.ts). The best match is
 *          named.
 *
 * A "merge" choice is either the word `'merge'` (the pair goes to the merge queue) or a resolved merge
 * (the clone merges the copy into the own word at once).
 *
 * Nothing here writes. The preview and the clone call the same functions; the clone calls them inside
 * its transaction, so an old choice of the client cannot act on a match that is gone. This file loads
 * no controller, so `tagController.ts` can use it.
 */

import type { MeaningExecutor } from '../dictionary/meaning';

const { and, eq, inArray }: typeof import('drizzle-orm') = require('drizzle-orm');
const { exercisePerformances, translations }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { HttpError }: typeof import('../../lib/httpError') = require('../../lib/httpError');
const { isUuid }: typeof import('../exercises') = require('../exercises');
const { oldestCopiesOf }: typeof import('./copies') = require('./copies');
const { findOwnMatchesOf }: typeof import('./matcher') = require('./matcher');

export type CloneChoice = 'skip' | 'clone' | 'merge';

/**
 * A merge that the user resolved before the clone, with the own word that the card showed. `prefer`:
 * that word wins every language that it has, and the clue. `merge`: the choices of the merge screen,
 * where `'a'` is the own word and `'b'` the tag word.
 */
export type ResolvedMerge = { ownWordId: string } & (
    | { prefer: 'tag' | 'mine' }
    | { merge: { languages: Record<string, unknown>; clue?: unknown; origin?: unknown } }
);

export type SentChoice = CloneChoice | ResolvedMerge;

export interface CloneMatch {
    wordId: string;
    ownWordId: string;
    reason: 'copy' | 'match';
    /** Null for the reason `copy`. */
    strength: 'meaning' | 'strong' | 'weak' | null;
}

/** What the client sends with a clone. Without it, the clone copies every word. */
export interface CloneReview {
    choices: Record<string, SentChoice>;
    /** Add the user's matching words of the skipped rows to the new tag. */
    linkMatches: boolean;
}

export interface ClonePlan {
    /** The tag words to copy. */
    copyIds: string[];
    /** The words to copy that then wait for a merge with an own word. */
    merges: { wordId: string; ownWordId: string }[];
    /** The words to copy that the clone merges into an own word at once. */
    resolved: { wordId: string; resolution: ResolvedMerge }[];
    /** The own words that stand for a skipped word, each one time. */
    skippedOwnIds: string[];
    skippedCount: number;
}

const CHOICES: readonly unknown[] = ['skip', 'clone', 'merge'];
const isChoice = (value: unknown): value is CloneChoice => CHOICES.includes(value);

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** One kind for each resolved merge: a preference, or the choices of the merge screen. */
const isResolved = (value: unknown): value is ResolvedMerge => {
    if (!isObject(value) || !isUuid(value.ownWordId)) return false;
    if (value.prefer === 'tag' || value.prefer === 'mine') return value.merge === undefined;
    return value.prefer === undefined && isObject(value.merge) && isObject(value.merge.languages);
};

/**
 * An object whose values are all choices. The keys are word ids. A word `'skip'`, `'clone'` or
 * `'merge'` for a key of no tag word has no effect; a resolved merge for such a key is refused.
 */
export const isCloneChoices = (value: unknown): value is Record<string, SentChoice> =>
    isObject(value) && Object.values(value).every((choice) => isChoice(choice) || isResolved(choice));

/** The practice history that each preference of a merge deletes: translations that the user practised. */
export async function mergeHistoryLost(
    executor: MeaningExecutor,
    userId: string,
    matches: CloneMatch[],
): Promise<Map<string, { tag: number; mine: number }>> {
    const ids = [...new Set(matches.flatMap(({ wordId, ownWordId }) => [wordId, ownWordId]))];
    if (ids.length === 0) return new Map();
    const rows = await executor
        .select({ wordId: translations.wordId, language: translations.language, historyId: exercisePerformances.id })
        .from(translations)
        .leftJoin(exercisePerformances, and(
            eq(exercisePerformances.translationId, translations.id),
            eq(exercisePerformances.userId, userId),
        ))
        .where(inArray(translations.wordId, ids));
    // Per word, its languages, each with "the user has practice history of the translation".
    const histories = new Map<string, Map<string, boolean>>(ids.map((id) => [id, new Map()]));
    for (const { wordId, language, historyId } of rows) histories.get(wordId)?.set(language, historyId !== null);

    // In a language of both words, the translation of the other word is deleted.
    const lost = (preferred: string, other: string) =>
        [...histories.get(other)!].filter(([language, practised]) => practised && histories.get(preferred)!.has(language)).length;
    return new Map(matches.map(({ wordId, ownWordId }) =>
        [wordId, { tag: lost(wordId, ownWordId), mine: lost(ownWordId, wordId) }]));
}

/** The tag words that the user already has, by tag word id. Other words are not in the map. */
export async function cloneMatches(executor: MeaningExecutor, userId: string, tagWordIds: string[]): Promise<Map<string, CloneMatch>> {
    const found = new Map<string, CloneMatch>();
    if (tagWordIds.length === 0) return found;

    const copies = await oldestCopiesOf(executor, userId, tagWordIds);
    for (const [wordId, ownWordId] of copies) found.set(wordId, { wordId, ownWordId, reason: 'copy', strength: null });

    const matches = await findOwnMatchesOf(executor, userId, tagWordIds.filter((id) => !copies.has(id)));
    for (const [wordId, { matches: [best] }] of matches) {
        // `findOwnMatchesOf` gives no `conflict` and no `none`.
        found.set(wordId, { wordId, ownWordId: best.word.id, reason: 'match', strength: best.strength as CloneMatch['strength'] });
    }
    return found;
}

/** The error of one resolved merge: the message names the tag word, so the page can find the card. */
export const mergeError = (status: number, wordId: string, problem: string) =>
    new HttpError(status, `Clone merge of word ${wordId}: ${problem}`);

/**
 * What the clone does with one tag word. A word with no match is always cloned. Else the sent choice,
 * or the default: skip a duplicate, clone a weak match (a possible duplicate only).
 */
export function choiceFor(match: CloneMatch | undefined, sent: unknown): CloneChoice {
    if (!match) return 'clone';
    if (isResolved(sent)) return 'merge';
    if (isChoice(sent)) return sent;
    return match.strength === 'weak' ? 'clone' : 'skip';
}

/** What a reviewed clone of these tag words does. */
export function planClone(tagWordIds: string[], matches: Map<string, CloneMatch>, choices: Record<string, SentChoice>): ClonePlan {
    const plan: ClonePlan = { copyIds: [], merges: [], resolved: [], skippedOwnIds: [], skippedCount: 0 };
    const skippedOwn = new Set<string>();
    const mergedOwn = new Set<string>();

    // The user decided about a pair. A pair that is gone refuses the clone: nothing is guessed.
    for (const [wordId, sent] of Object.entries(choices)) {
        if (!isResolved(sent)) continue;
        const ownWordId = sent.ownWordId.toLowerCase();
        if (!tagWordIds.includes(wordId) || matches.get(wordId)?.ownWordId !== ownWordId) {
            throw mergeError(409, wordId, 'Merge choice is out of date');
        }
        // One tag word for each own word: each result row then shows what the merge makes.
        if (mergedOwn.has(ownWordId)) throw mergeError(400, wordId, 'Another word merges into the same word');
        mergedOwn.add(ownWordId);
    }

    for (const wordId of tagWordIds) {
        const match = matches.get(wordId);
        const choice = choiceFor(match, choices[wordId]);
        if (choice !== 'skip') plan.copyIds.push(wordId);
        if (!match) continue;
        if (choice === 'merge') {
            const sent = choices[wordId];
            if (isResolved(sent)) plan.resolved.push({ wordId, resolution: sent });
            else plan.merges.push({ wordId, ownWordId: match.ownWordId });
        }
        if (choice === 'skip') {
            plan.skippedCount += 1;
            skippedOwn.add(match.ownWordId);
        }
    }
    plan.skippedOwnIds = [...skippedOwn];
    return plan;
}
