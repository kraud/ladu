/**
 * The progress of one merge queue session, kept in the browser (`localStorage`, one entry for each user and
 * source tag): the decision for each pair, and every pair that the page has seen. A pair that is in `known` but no
 * longer in the queue is "done" (merged elsewhere). The data is only for the screen. It ends with
 * "Finish merge", and after 7 days it is ignored.
 */
import { useCallback, useEffect, useState } from 'react';
import type { QueueDecision } from './merge/queueDecision';
import type { MergeQueuePair } from './types';

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface QueueProgress {
    /** What the user decided for each pair, by pair id. Nothing is merged before "Finish merge". */
    decisions: Record<string, QueueDecision>;
    known: Record<string, MergeQueuePair>;
}

const EMPTY: QueueProgress = { decisions: {}, known: {} };

export const storageKey = (userId: string, sourceTag: string | undefined) => `ladu.mergeQueue.${userId}.${sourceTag ?? 'all'}`;

export function read(key: string): QueueProgress {
    try {
        const stored = JSON.parse(localStorage.getItem(key) ?? 'null') as (QueueProgress & { savedAt: number }) | null;
        if (!stored || Date.now() - stored.savedAt > MAX_AGE_MS) return EMPTY;
        return { decisions: stored.decisions ?? {}, known: stored.known ?? {} };
    } catch {
        return EMPTY;
    }
}

export function write(key: string, progress: QueueProgress) {
    try {
        if (Object.keys(progress.known).length === 0 && Object.keys(progress.decisions).length === 0) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify({ ...progress, savedAt: Date.now() }));
    } catch {
        // A full or blocked storage: the progress then only lives while the page is open.
    }
}

/** The pair that has these two words, in the stored progress. */
export function findPairId(progress: QueueProgress, ownWordId: string | undefined, copyId: string | undefined): string | undefined {
    return Object.values(progress.known).find((pair) => pair.otherWord.id === ownWordId && pair.word.id === copyId)?.id;
}

export function useQueueProgress(userId: string, sourceTag: string | undefined) {
    const key = storageKey(userId, sourceTag);
    const [held, setHeld] = useState(() => ({ key, progress: read(key) }));
    // Another tag in the address: read its progress.
    if (held.key !== key) setHeld({ key, progress: read(key) });
    const progress = held.key === key ? held.progress : EMPTY;

    const update = useCallback(
        (change: (current: QueueProgress) => QueueProgress) =>
            setHeld((current) => ({ key: current.key, progress: change(current.progress) })),
        [],
    );

    useEffect(() => write(held.key, held.progress), [held]);

    return {
        progress,
        /** The pairs that the queue has now: the page remembers them, to show them in "Done" later. */
        remember: (pairs: MergeQueuePair[]) =>
            update((current) => ({ ...current, known: { ...current.known, ...Object.fromEntries(pairs.map((p) => [p.id, p])) } })),
        setDecision: (id: string, decision: QueueDecision) =>
            update((current) => ({ ...current, decisions: { ...current.decisions, [id]: decision } })),
        /** A second press of the same decision clears it. Any other decision is replaced. */
        toggleDecision: (id: string, kind: 'mine' | 'tag') =>
            update((current) => {
                const { [id]: previous, ...rest } = current.decisions;
                return { ...current, decisions: previous?.kind === kind ? rest : { ...rest, [id]: { kind } } };
            }),
        setDecisions: (decisions: Record<string, QueueDecision>) => update((current) => ({ ...current, decisions })),
        clear: () => update(() => EMPTY),
    };
}
