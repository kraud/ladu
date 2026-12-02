/**
 * Query-key factory for the words feature. One export object, imported by
 * `hooks.ts` and by any cross-feature invalidation edge.
 *
 * Phase 2 needs only the single-word detail key (`detail`). The list keys are
 * declared now so Phase 3's Review table (`list(filters)` + `useInfiniteQuery`)
 * slots in without renaming: `all` is the invalidation root every word mutation
 * targets, and `'detail'` / `'list'` namespace the two leaf shapes so a word
 * UUID can never collide with a filters object.
 */
import type { Id } from '@/api/types';

export const wordKeys = {
    /** Invalidation root — every create/update/delete targets this. */
    all: ['words'] as const,
    /** The (future, Phase 3) filtered list. */
    list: (filters?: unknown) =>
        filters === undefined
            ? (['words', 'list'] as const)
            : (['words', 'list', filters] as const),
    /** One word by id. */
    detail: (id: Id) => ['words', 'detail', id] as const,
    /** Both words of a merge, with what the user needs to choose. */
    mergePreview: (a: Id, b: Id) => ['words', 'merge-preview', a, b] as const,
    /** The pairs that wait for a merge: all of them, those of one tag, or those with no tag (`'none'`). */
    mergeQueueAll: ['words', 'merge-queue'] as const,
    mergeQueue: (sourceTag?: string) => ['words', 'merge-queue', sourceTag ?? 'all'] as const,
    /** Where a merged word went. Not under `all`: nothing refetches it. */
    mergedInto: (id: Id) => ['merged-word', id] as const,
    /** The duplicates of a draft. Under `all`, so a word create, edit or delete refreshes it. */
    matches: (draft: unknown) => ['words', 'matches', draft] as const,
};
