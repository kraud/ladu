/**
 * Server-state hooks for the words feature — the ONLY place word data is read
 * or written (frontend invariant 1: no server state outside TanStack Query).
 *
 * Invalidation graph (`app/query-client.ts`), Phase 2 edges:
 *   createWord / updateWord / deleteWord  ⇒  invalidate `wordKeys.all` (list +
 *   every detail) and `metricsKeys.all` (declared in Phase 2; the Phase 3.5
 *   `useUserMetrics` is its first real consumer).
 *
 * No toasts and no navigation here: those vary per call site (create morphs a
 * "Saving…" toast and links to the new word; update re-locks the form; delete
 * returns to `/`) and are passed as `onSuccess` / `onError` options to
 * `mutate()` by the pages in Slices 4–5. The message→i18n-key mapping that
 * those `onError` handlers use lands with the first page (Slice 4). A component
 * reads only `isPending` / `isError` / `error` / `data`.
 *
 * Phase 3 Slice 6 edge: `useBulkDeleteWords` needs no NEW invalidation edge —
 * `wordKeys.all = ['words']` is already a prefix of `wordKeys.list(filters)`,
 * so the existing `invalidateQueries({ queryKey: wordKeys.all })` already
 * covers every filter combination the Review table might be viewing. (It does
 * mean an infinite query with N pages loaded refetches all N sequentially;
 * `useWordsPage` caches one page per key, so it refetches only that page.)
 */
import { getCloneMergePreview } from '@/features/tags/api';
import { keepPreviousData, skipToken, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PageSize } from '@/lib/pagination';
import * as wordApi from './api';
import { wordKeys } from './keys';
import { metricsKeys } from '@/features/metrics/keys';
import { tagKeys } from '@/features/tags/keys';
import { practiceKeys } from '@/features/practice/keys';
import { useDebouncedCallback } from '@/lib/useDebouncedCallback';
import { comparableDraft, matchesBody } from './matchDraft';
import type {
    CreateWordBody,
    DraftMergeBody,
    QueueMergeItem,
    MergeWordsBody,
    SetWordMeaningBody,
    UpdateWordBody,
    WordBE,
    WordListFilters,
    WordMatch,
    WordMatchesBody,
} from './types';

/** One word by id. Disabled for an empty id so a not-yet-known route param doesn't fire. */
export function useWord(id: string) {
    return useQuery({
        queryKey: wordKeys.detail(id),
        queryFn: () => wordApi.getWordById(id),
        enabled: id !== '',
    });
}

/** How long the user must stop typing before the duplicate check runs. */
const MATCH_DEBOUNCE_MS = 600;

/**
 * The user's own words that the draft duplicates, checked when the user stops typing
 * (.context/features/word-intake.md, DM-1). The list is empty while the answer is not
 * for the text on screen, and also when the check fails: the check never blocks and never reports.
 */
export function useWordMatches(draft: WordMatchesBody | undefined, { enabled = true } = {}): WordMatch[] {
    const body = enabled && draft ? matchesBody(draft) : undefined;
    // Debounced as text: a draft object is new on each render, so its timer would never end.
    const current = body ? JSON.stringify(body) : '';
    const settled = useDebouncedCallback(current, MATCH_DEBOUNCE_MS);
    const settledBody = settled === '' ? undefined : (JSON.parse(settled) as WordMatchesBody);
    const settledKey = settledBody && comparableDraft(settledBody);

    const query = useQuery({
        queryKey: wordKeys.matches(settledKey),
        queryFn: settledBody ? ({ signal }) => wordApi.findWordMatches(settledBody, signal) : skipToken,
        retry: false,
    });

    const answersTheScreen = body !== undefined && comparableDraft(body) === settledKey;
    return answersTheScreen && !query.isError ? (query.data?.matches ?? []) : [];
}

export function useCreateWord() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (body: CreateWordBody) => wordApi.createWord(body),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
    });
}

/** Clone one followed word into the caller's account. Refreshes every word query (the list, and the original's `myCloneId`). */
export function useCloneWord() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => wordApi.cloneWord(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
        // Also after an error: a 409 means a copy exists, and the page must now show "Open your copy".
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
        },
    });
}

export function useUpdateWord() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (body: UpdateWordBody) => wordApi.updateWord(body),
        onSuccess: (word) => {
            // Seed the detail cache with the fresh word so the page re-renders
            // from it immediately, then let the list refetch in the background.
            queryClient.setQueryData(wordKeys.detail(word.id), word);
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
    });
}

/** The answer to a meaning proposal after an edit. */
export function useSetWordMeaning() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ id, ...body }: SetWordMeaningBody & { id: string }) => wordApi.setWordMeaning(id, body),
        onSuccess: (word) => {
            queryClient.setQueryData(wordKeys.detail(word.id), word);
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
        },
    });
}

export function useDeleteWord() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => wordApi.deleteWord(id),
        onSuccess: (_result, id) => {
            queryClient.removeQueries({ queryKey: wordKeys.detail(id) });
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
    });
}

/** Both words of a merge. Not cached after the screen closes: the words can change at any time. */
export function useMergePreview(a: string | undefined, b: string | undefined) {
    return useQuery({
        queryKey: wordKeys.mergePreview(a ?? '', b ?? ''),
        queryFn: a && b ? ({ signal }) => wordApi.getMergePreview(a, b, signal) : skipToken,
        gcTime: 0,
    });
}

/** The merge screen for a word of a pasted list, which is not saved yet. */
export function useDraftMergePreview(body: DraftMergeBody | undefined) {
    return useQuery({
        queryKey: wordKeys.mergePreview(body?.a ?? '', body ? JSON.stringify(body.draft) : ''),
        queryFn: body ? ({ signal }) => wordApi.previewDraftMerge(body, signal) : skipToken,
        gcTime: 0,
    });
}

/** The merge screen for a word of a tag that the clone has not copied yet. */
export function useCloneMergePreview(tag: string | undefined, word: string | undefined, own: string | undefined) {
    return useQuery({
        queryKey: wordKeys.mergePreview(own ?? '', `clone:${tag}:${word}`),
        queryFn: tag && word && own ? ({ signal }) => getCloneMergePreview(tag, word, own, signal) : skipToken,
        gcTime: 0,
    });
}

/** Join two words. Tags too: the word that stays gets the tag links of the other one. */
export function useMergeWords() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (body: MergeWordsBody) => wordApi.mergeWords(body),
        onSuccess: (kept, { a, b }) => {
            const removed = kept.id === a ? b : a;
            // Kept for the whole session: the history can still hold the page of the removed word.
            queryClient.setQueryDefaults(wordKeys.mergedInto(removed), { gcTime: Infinity });
            queryClient.setQueryData(wordKeys.mergedInto(removed), kept.id);
            queryClient.removeQueries({ queryKey: wordKeys.detail(removed) });
            queryClient.setQueryData(wordKeys.detail(kept.id), kept);
            // Not the preview: the merge screen is still open, and one of its words is gone.
            const [, previewKey] = wordKeys.mergePreview(a, b);
            void queryClient.invalidateQueries({
                queryKey: wordKeys.all,
                predicate: (query) => query.queryKey[1] !== previewKey,
            });
            void queryClient.invalidateQueries({ queryKey: tagKeys.all });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
    });
}

/** The pairs that wait for a merge (see `getMergeQueue` for `sourceTag`). */
export function useMergeQueue(sourceTag?: string) {
    return useQuery({
        queryKey: wordKeys.mergeQueue(sourceTag),
        queryFn: ({ signal }) => wordApi.getMergeQueue(sourceTag, signal),
    });
}

/** The server's limit for one bulk merge. */
const MERGE_BATCH_SIZE = 200;

/** A later batch failed: the pairs of the earlier batches stay merged. */
export class BulkMergeError extends Error {
    constructor(
        readonly mergedCount: number,
        readonly cause: unknown,
    ) {
        super('Bulk merge failed');
    }
}

/**
 * Merge pairs of the queue, in the order of the list, in requests of 200 pairs. Each request is all or
 * nothing. Answers the number of merged pairs; fails with a `BulkMergeError`.
 */
async function mergeInBatches(sourceTag: string | undefined, items: QueueMergeItem[]): Promise<number> {
    let waiting = items;
    let merged = 0;
    try {
        while (waiting.length > 0) {
            merged += (await wordApi.mergeQueuedPairs(waiting.slice(0, MERGE_BATCH_SIZE))).mergedCount;
            waiting = waiting.slice(MERGE_BATCH_SIZE);
            if (waiting.length > 0) {
                // A merge can remove a later pair, and the server refuses an id that is gone.
                const left = new Set((await wordApi.getMergeQueue(sourceTag)).map((pair) => pair.id));
                waiting = waiting.filter((item) => left.has(item.id));
            }
        }
    } catch (error) {
        throw new BulkMergeError(merged, error);
    }
    return merged;
}

/** The bulk merge of the merge queue. */
export function useMergeQueued(sourceTag: string | undefined) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (items: QueueMergeItem[]) => mergeInBatches(sourceTag, items),
        // Also after an error: earlier batches can have merged words.
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
            void queryClient.invalidateQueries({ queryKey: tagKeys.all });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
            void queryClient.invalidateQueries({ queryKey: practiceKeys.configs });
        },
    });
}

/** The id of the word that a word was merged into, in this session. */
export function useMergedInto(id: string): string | undefined {
    return useQueryClient().getQueryData<string>(wordKeys.mergedInto(id));
}

/**
 * The user's own words that duplicate a saved word, asked at once (`useWordMatches` waits while the
 * user types). The meaning goes along only when the user chose it: the server would trust a tie that
 * is sent as a choice (.context/features/word-intake.md, DM-2).
 */
export function useWordDuplicates(word: WordBE, { enabled = true }: { enabled?: boolean } = {}) {
    const body: WordMatchesBody = {
        partOfSpeech: word.partOfSpeech,
        translations: word.translations.map(({ language, cases }) => ({ language, cases })),
        ...(word.meaning?.status === 'chosen' && {
            meaning: { lemma: word.meaning.lemma, sense: word.meaning.sense },
        }),
        excludeWordId: word.id,
    };
    return useQuery({
        queryKey: wordKeys.matches(body),
        queryFn: ({ signal }) => wordApi.findWordMatches(body, signal),
        enabled,
    });
}

const LIST_PAGE_SIZE = 50;

function sortedOrUndefined<T extends string>(values: T[] | undefined): T[] | undefined {
    if (!values || values.length === 0) return undefined;
    // Sorted so `{pos:['Verb','Noun']}` and `{pos:['Noun','Verb']}` hash to the
    // SAME query key: TanStack's `hashKey` sorts object keys but preserves
    // array order, and the server's `inArray` filter doesn't care about order,
    // so two equivalent filter states would otherwise be two cache entries and
    // two round trips.
    return [...values].sort();
}

/**
 * Filters -> a canonical shape so equivalent filter states share one cache
 * entry. `lang` (column order) is deliberately NOT part of this — it is a
 * display concern, not a query concern, and must not trigger a refetch when
 * Slice 7's drag-to-reorder changes it.
 */
export function normalizeWordFilters(filters: WordListFilters): WordListFilters {
    const q = filters.q?.trim();
    return {
        q: q ? q : undefined,
        owner: filters.owner,
        pos: sortedOrUndefined(filters.pos),
        gender: sortedOrUndefined(filters.gender),
        tag: sortedOrUndefined(filters.tag),
        sort: filters.sort,
        dir: filters.sort ? (filters.dir ?? 'asc') : undefined,
    };
}

/**
 * The Review table's word list — `useInfiniteQuery` over the keyset-paginated
 * `GET /api/words/simple`. `getNextPageParam` returning the backend's own
 * `nextCursor` (`null` at the end) is exactly what TanStack Query's
 * `hasNextPage` needs, with no translation.
 *
 * `pageSize` defaults to Review's own page size but is overridable — `
 * WordPicker` (.context/features/tags.md) uses a much smaller one for its compact
 * embedded list. It's folded into the query key (not just the request) so a
 * Review-sized and a picker-sized call over the same filters never collide
 * on one cache entry and fight over each other's page size.
 */
export function useWordsInfinite(filters: WordListFilters = {}, pageSize: number = LIST_PAGE_SIZE) {
    const normalized = normalizeWordFilters(filters);

    return useInfiniteQuery({
        queryKey: wordKeys.list({ ...normalized, limit: pageSize }),
        queryFn: ({ pageParam, signal }) =>
            wordApi.getWordsSimplified(
                { ...normalized, cursor: pageParam ?? undefined, limit: pageSize },
                signal,
            ),
        initialPageParam: null as string | null,
        getNextPageParam: (lastPage) => lastPage.nextCursor,
    });
}

/**
 * One numbered page of the word list — `GET /api/words/simple?page=N&limit=…`.
 * `keepPreviousData` keeps the old page on screen while the next one loads, so
 * the table does not flash empty. Only this one page is cached per key, so a
 * word mutation (which invalidates `wordKeys.all`) refetches one page, not every
 * page that was loaded so far. The page size is part of the key, like in
 * `useWordsInfinite`.
 */
export function useWordsPage(filters: WordListFilters, options: { page: number; pageSize: PageSize }) {
    const normalized = normalizeWordFilters(filters);
    const { page, pageSize } = options;

    return useQuery({
        queryKey: wordKeys.list({ ...normalized, page, limit: pageSize }),
        queryFn: ({ signal }) => wordApi.getWordsPage({ ...normalized, page, limit: pageSize }, signal),
        placeholderData: keepPreviousData,
    });
}

/**
 * Every word that matches the filters (including the Owner filter), in one request
 * (`limit=all`) — for "Select all N matching". A mutation, not a query: it runs on a
 * click, and its result goes into the table's selection instead of the cache.
 */
export function useFetchAllMatchingWords() {
    return useMutation({
        mutationFn: (filters: WordListFilters) =>
            wordApi.getWordsPage({ ...normalizeWordFilters(filters), page: 1, limit: 'all' }),
    });
}

/**
 * The ids of every word on one tag, for the "Add words" dialog: it keeps those out of its pool.
 * One `limit=all` request, only while `enabled` (the dialog is open). The key sits under
 * `wordKeys.all`, so adding or removing a word marks it stale.
 */
export function useTagWordIds(tagId: string, enabled: boolean) {
    return useQuery({
        queryKey: [...wordKeys.all, 'tagWordIds', tagId],
        queryFn: ({ signal }) => wordApi.getWordsPage({ tag: [tagId], page: 1, limit: 'all' }, signal),
        select: (data) => new Set(data.items.map((word) => word.id)),
        enabled: enabled && tagId !== '',
    });
}

/**
 * Bulk delete for the Review table's selection. Any row can be selected, so
 * the bulk action bar (`BulkActionBar`) only offers Delete when every selected word
 * is the caller's own. That keeps the backend's 401 "not authorized to delete at
 * least one" branch — which would otherwise trip `apiClient`'s
 * any-401-clears-the-session interceptor — unreachable from this UI.
 */
export function useBulkDeleteWords() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (ids: string[]) => wordApi.deleteManyWords(ids),
        onSuccess: (_result, ids) => {
            for (const id of ids) queryClient.removeQueries({ queryKey: wordKeys.detail(id) });
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
    });
}
