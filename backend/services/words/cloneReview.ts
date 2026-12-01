/**
 * The clone review: which words of a tag the user already has, and what a clone does with each
 * (.context/plans/word-intake-2-follow-clone.md, FC-13 to FC-15). A tag word is "already there" for one
 * of two reasons:
 *
 * - copy:  the user has a copy of it. The oldest copy is named.
 * - match: an own word matches it with `meaning`, `strong` or `weak` (matcher.ts). The best match is
 *          named.
 *
 * Nothing here writes. The preview and the clone call the same functions; the clone calls them inside
 * its transaction, so an old choice of the client cannot act on a match that is gone. This file loads
 * no controller, so `tagController.ts` can use it.
 */

import type { MeaningExecutor } from '../dictionary/meaning';

const { oldestCopiesOf }: typeof import('./copies') = require('./copies');
const { findOwnMatchesOf }: typeof import('./matcher') = require('./matcher');

export type CloneChoice = 'skip' | 'clone' | 'merge';

export interface CloneMatch {
    wordId: string;
    ownWordId: string;
    reason: 'copy' | 'match';
    /** Null for the reason `copy`. */
    strength: 'meaning' | 'strong' | 'weak' | null;
}

/** What the client sends with a clone. Without it, the clone copies every word. */
export interface CloneReview {
    choices: Record<string, CloneChoice>;
    /** Add the user's matching words of the skipped rows to the new tag. */
    linkMatches: boolean;
}

export interface ClonePlan {
    /** The tag words to copy. */
    copyIds: string[];
    /** The words to copy that then wait for a merge with an own word. */
    merges: { wordId: string; ownWordId: string }[];
    /** The own words that stand for a skipped word, each one time. */
    skippedOwnIds: string[];
    skippedCount: number;
}

const CHOICES: readonly unknown[] = ['skip', 'clone', 'merge'];
const isChoice = (value: unknown): value is CloneChoice => CHOICES.includes(value);

/** An object whose values are all choices. The keys are word ids; a key of no tag word has no effect. */
export const isCloneChoices = (value: unknown): value is Record<string, CloneChoice> =>
    typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(isChoice);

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

/**
 * What the clone does with one tag word. A word with no match is always cloned. Else the sent choice,
 * or the default: skip a duplicate, clone a weak match (a possible duplicate only).
 */
export function choiceFor(match: CloneMatch | undefined, sent: unknown): CloneChoice {
    if (!match) return 'clone';
    if (isChoice(sent)) return sent;
    return match.strength === 'weak' ? 'clone' : 'skip';
}

/** What a reviewed clone of these tag words does. */
export function planClone(tagWordIds: string[], matches: Map<string, CloneMatch>, choices: Record<string, CloneChoice>): ClonePlan {
    const plan: ClonePlan = { copyIds: [], merges: [], skippedOwnIds: [], skippedCount: 0 };
    const skippedOwn = new Set<string>();
    for (const wordId of tagWordIds) {
        const match = matches.get(wordId);
        const choice = choiceFor(match, choices[wordId]);
        if (choice !== 'skip') plan.copyIds.push(wordId);
        if (!match) continue;
        if (choice === 'merge') plan.merges.push({ wordId, ownWordId: match.ownWordId });
        if (choice === 'skip') {
            plan.skippedCount += 1;
            skippedOwn.add(match.ownWordId);
        }
    }
    plan.skippedOwnIds = [...skippedOwn];
    return plan;
}
