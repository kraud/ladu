/**
 * What the user decided for one pair of the merge queue. Nothing is merged before "Finish merge": a
 * decision is only stored in the browser (`mergeQueueProgress.ts`). Pure; no React.
 *
 * Sides: `a` is the user's own word (the first row of the card), `b` is the copy of the tag.
 */
import type { Lang } from '@/ts/enums';
import type { ManualMergeChoices, MergeQueuePair, QueueMergeItem } from '../types';

export type QueueDecision =
    | { kind: 'mine' }
    | { kind: 'tag' }
    /** The choices of the merge screen, and how many translations with practice history they delete. */
    | { kind: 'manual'; merge: ManualMergeChoices; historyLost: number }
    /** No merge: the copy is removed, and the user keeps only their own word ("Skip"). */
    | { kind: 'keepMine' }
    /** No merge: the two words are not the same word, and both stay ("Not a duplicate"). */
    | { kind: 'keepBoth' };

/** The decisions that merge the two words. */
export const isMerge = (decision: QueueDecision | undefined): decision is Exclude<QueueDecision, { kind: 'keepMine' | 'keepBoth' }> =>
    decision !== undefined && decision.kind !== 'keepMine' && decision.kind !== 'keepBoth';

export type LanguageSide = 'a' | 'b' | 'drop';

/** For each language of either word, the side of "use mine" or "use tag's": the preferred word when it has the language. */
export function sidesOfPreference(
    prefer: 'mine' | 'tag',
    aLanguages: Iterable<string>,
    bLanguages: Iterable<string>,
): Record<string, 'a' | 'b'> {
    const [a, b] = [new Set(aLanguages), new Set(bLanguages)];
    const preferred = prefer === 'mine' ? 'a' : 'b';
    const [first, other] = preferred === 'a' ? [a, 'b' as const] : [b, 'a' as const];
    return Object.fromEntries([...new Set([...a, ...b])].map((language) => [language, first.has(language) ? preferred : other]));
}

/** The side of each language in the result of the decision, for the result row of a card. */
export function resultSides(pair: MergeQueuePair, decision: Exclude<QueueDecision, { kind: 'keepMine' | 'keepBoth' }>): Partial<Record<Lang, LanguageSide>> {
    if (decision.kind === 'manual') return decision.merge.languages;
    return sidesOfPreference(decision.kind, Object.keys(pair.otherWord.forms), Object.keys(pair.word.forms)) as Partial<
        Record<Lang, LanguageSide>
    >;
}

/** The practice history that the decision deletes: for a preference, as the server counted it. */
export function historyLostBy(pair: MergeQueuePair, decision: QueueDecision): number {
    if (!isMerge(decision)) return 0;
    return decision.kind === 'manual' ? decision.historyLost : pair.historyLost[decision.kind];
}

export function toMergeItem(id: string, decision: QueueDecision): QueueMergeItem {
    if (decision.kind === 'keepMine') return { id, keep: 'mine' };
    if (decision.kind === 'keepBoth') return { id, keep: 'both' };
    return decision.kind === 'manual' ? { id, merge: decision.merge } : { id, prefer: decision.kind };
}
