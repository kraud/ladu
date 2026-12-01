/**
 * Server-state hooks for the tags feature — the ONLY place tag data is read
 * or written (frontend invariant 1: no server state outside TanStack Query).
 *
 * Invalidation graph (`app/query-client.ts`), Phase 4 edge: every tag
 * mutation invalidates `tagKeys.all` (the list + every detail this session
 * has looked at) AND `wordKeys.all` — broad on purpose, matching
 * `features/words/hooks.ts`'s own precedent of invalidating both the
 * feature's own keys and the cross-feature ones a mutation can affect
 * (there: `wordKeys.all` + `metricsKeys.all`). Every one of these mutations
 * changes something `word.tags` or Review's followed-word list depends on:
 *   - create (with `wordIds`) / link / unlink -> a word's own tags changed.
 *   - update -> a label/visibility change changes what followers can see
 *     (D9) and what a word's tag chips show.
 *   - delete -> tag_words cascades, so affected words lose a tag.
 *   - follow / unfollow -> Review's word list gains/loses that tag's words.
 *   - clone -> new words exist for the cloner.
 * A more surgical invalidation (e.g. only the specific word ids touched) is
 * possible later if this proves too broad in practice; it isn't yet.
 *
 * No toasts and no navigation here: those vary per call site and are passed
 * as `onSuccess`/`onError` options to `mutate()` by the components in
 * Slices 5–8.
 */
import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Query, QueryClient } from '@tanstack/react-query';
import * as tagApi from './api';
import * as wordApi from '@/features/words/api';
import { practiceKeys } from '@/features/practice/keys';
import { tagKeys } from './keys';
import { wordKeys } from '@/features/words/keys';
import { metricsKeys } from '@/features/metrics/keys';
import type {
    CloneTagBody,
    CreateTagBody,
    LinkTagsToWordsBody,
    TagListFilters,
    TagSummary,
    UpdateTagBody,
} from './types';

const LIST_PAGE_SIZE = 24;

/**
 * Invalidates both this feature's own keys and the words feature's — see the module note above —
 * and the user metrics: they count the user's tags (`totalTags`, the demo's "tags left") and words
 * (a tag copy adds words).
 */
function invalidateTagsAndWords(
    queryClient: QueryClient,
    { keepClonePreviews = false }: { keepClonePreviews?: boolean } = {},
): void {
    const [, previewKey] = tagKeys.clonePreview('');
    void queryClient.invalidateQueries({
        queryKey: tagKeys.all,
        ...(keepClonePreviews && { predicate: (query: Query) => query.queryKey[1] !== previewKey }),
    });
    void queryClient.invalidateQueries({ queryKey: wordKeys.all });
    void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
}

/**
 * `/tags`' scoped, searched, sorted list — `useInfiniteQuery` over the
 * keyset-paginated `GET /api/tags`, mirroring `useWordsInfinite`'s shape
 * exactly. `getNextPageParam` returning the backend's own `nextCursor`
 * (`null` at the end) is exactly what TanStack Query's `hasNextPage` needs.
 */
export function useTags(filters: TagListFilters = {}) {
    return useInfiniteQuery({
        queryKey: tagKeys.list(filters),
        queryFn: ({ pageParam, signal }) =>
            tagApi.listTags({ ...filters, cursor: pageParam ?? undefined, limit: LIST_PAGE_SIZE }, signal),
        initialPageParam: null as string | null,
        getNextPageParam: (lastPage) => lastPage.nextCursor,
    });
}

/** One tag by id. Disabled for an empty id so a not-yet-known route param doesn't fire. */
export function useTag(id: string) {
    return useQuery({
        queryKey: tagKeys.detail(id),
        queryFn: () => tagApi.getTagById(id),
        enabled: id !== '',
    });
}

/**
 * Resolves a set of tag ids to full `TagSummary`s — one parallel `GET
 * /api/tags/:id` per id, sharing the same detail-cache key `useTag` does.
 * Review's Tags filter needs this: `ReviewSearch.tag` is ids-only (URL
 * state), but `TagCombobox`'s pill row needs each pick's label/visibility to
 * render, including for a filter loaded straight from a bookmarked URL where
 * nothing was ever interactively picked this session. A handful of ids at
 * once is the expected case, so N small requests beats adding a batch
 * `GET /api/tags?ids=` endpoint for this alone.
 */
export function useTagsByIds(ids: readonly string[]) {
    const results = useQueries({
        queries: ids.map((id) => ({
            queryKey: tagKeys.detail(id),
            queryFn: () => tagApi.getTagById(id),
        })),
    });
    const data = results.map((r) => r.data).filter((tag): tag is TagSummary => tag !== undefined);
    const isPending = results.some((r) => r.isPending);
    return { data, isPending };
}

/** The words of a followed tag that Ladu hides, and those that the user shows anyway. */
export function useHiddenWords(tagId: string, { enabled }: { enabled: boolean }) {
    return useQuery({
        queryKey: tagKeys.hiddenWords(tagId),
        queryFn: () => tagApi.getHiddenWords(tagId),
        enabled: enabled && tagId !== '',
    });
}

/**
 * "Show anyway" and "Hide again" change which followed words the word list, saved practice lists and
 * the dashboard show. The tag's own word table shows every word, so it does not change.
 */
function useRevealMutation(mutationFn: (wordId: string) => Promise<void>) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn,
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: tagKeys.hiddenWordsAll });
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
            void queryClient.invalidateQueries({ queryKey: practiceKeys.configs });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
    });
}

export const useRevealWord = () => useRevealMutation(wordApi.revealWord);
export const useHideWordAgain = () => useRevealMutation(wordApi.hideWordAgain);

export function useCreateTag() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (body: CreateTagBody) => tagApi.createTag(body),
        onSuccess: () => invalidateTagsAndWords(queryClient),
    });
}

export function useUpdateTag() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ id, body }: { id: string; body: UpdateTagBody }) => tagApi.updateTag(id, body),
        onSuccess: (tag) => {
            // Seed the detail cache with the fresh tag so a page reading it
            // re-renders immediately, then let the list refetch in the background.
            queryClient.setQueryData(tagKeys.detail(tag.id), tag);
            invalidateTagsAndWords(queryClient);
        },
    });
}

export function useDeleteTag() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => tagApi.deleteTag(id),
        onSuccess: (_result, id) => {
            queryClient.removeQueries({ queryKey: tagKeys.detail(id) });
            invalidateTagsAndWords(queryClient);
        },
    });
}

export function useFollowTag() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => tagApi.followTag(id),
        onSuccess: (tag) => {
            queryClient.setQueryData(tagKeys.detail(tag.id), tag);
            invalidateTagsAndWords(queryClient);
        },
    });
}

export function useUnfollowTag() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => tagApi.unfollowTag(id),
        onSuccess: (tag) => {
            queryClient.setQueryData(tagKeys.detail(tag.id), tag);
            invalidateTagsAndWords(queryClient);
        },
    });
}

const clonePreviewQuery = (tagId: string) => ({
    queryKey: tagKeys.clonePreview(tagId),
    queryFn: () => tagApi.getClonePreview(tagId),
});

/** The tag's words that the user already has (the clone review page). */
export function useClonePreview(tagId: string) {
    return useQuery(clonePreviewQuery(tagId));
}

/**
 * The first step of "Clone": asks the server what the user already has. With no match the clone dialog
 * is enough; else the user reviews the matches on `/tag/$tagId/clone`. The answer is always new, and it
 * stays in the cache for that page.
 */
export function useStartClone() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (tagId: string): Promise<'dialog' | 'review'> => {
            const preview = await queryClient.fetchQuery({ ...clonePreviewQuery(tagId), staleTime: 0 });
            return preview.matches.length === 0 ? 'dialog' : 'review';
        },
    });
}

export function useCloneTag() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ id, body }: { id: string; body: CloneTagBody }) => tagApi.cloneTag(id, body),
        onSuccess: ({ tag }) => {
            if (tag) queryClient.setQueryData(tagKeys.detail(tag.id), tag);
            // Not the preview: the review page can still be open, and it would show its own copies.
            invalidateTagsAndWords(queryClient, { keepClonePreviews: true });
        },
    });
}

export function useLinkTagsToWords() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (body: LinkTagsToWordsBody) => tagApi.linkTagsToWords(body),
        onSuccess: () => invalidateTagsAndWords(queryClient),
    });
}

export function useUnlinkTagsFromWords() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (body: LinkTagsToWordsBody) => tagApi.unlinkTagsFromWords(body),
        onSuccess: () => invalidateTagsAndWords(queryClient),
    });
}
