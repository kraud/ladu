/**
 * Thin transport layer over `apiClient` (baseURL `/api`). No React, no toasts,
 * no store or query-cache access — those live in `hooks.ts`. Each function maps
 * 1:1 to a `wordController` endpoint.
 *
 * Phase 2 scope: the five single-word CRUD endpoints. `GET /api/words/simple`
 * and `deleteMany` landed with the Review table in Phase 3 Slice 6.
 * `searchWord` is unused — the Review toolbar's search goes through `/simple`'s
 * own `q` param instead (Slice 7).
 */
import { apiClient } from '@/api/client';
import type {
    CreateWordBody,
    DeleteManyResponse,
    DeleteWordResponse,
    MergeQueuePair,
    QueueMergeItem,
    UpdateWordBody,
    WordBE,
    WordListFilters,
    WordSimpleBE,
    SetWordMeaningBody,
    WordMatchesBody,
    WordMatchesResponse,
    MergePreview,
    DraftMergeBody,
    MergeWordsBody,
} from './types';
import type { CursorPage, OffsetPage } from '@/api/types';

/** `GET /api/words` — every word authored by the caller (no pagination in Phase 2). */
export async function getWords(): Promise<WordBE[]> {
    const { data } = await apiClient.get<WordBE[]>('/words');
    return data;
}

/** `GET /api/words/:id` — 400 "Word not found", 403 "User not authorized" if not the author. */
export async function getWordById(id: string): Promise<WordBE> {
    const { data } = await apiClient.get<WordBE>(`/words/${encodeURIComponent(id)}`);
    return data;
}

/** `POST /api/words` — 400 unless `partOfSpeech` and >= 2 translations are present. */
export async function createWord(body: CreateWordBody): Promise<WordBE> {
    const { data } = await apiClient.post<WordBE>('/words', body);
    return data;
}

/**
 * `POST /api/words/:id/clone` — copies one word of someone else (reached through a followed tag) into the
 * caller's account: private, no tags. 400 own word, 403 not readable, 409 already copied. Returns the copy.
 */
export async function cloneWord(id: string): Promise<WordBE> {
    const { data } = await apiClient.post<WordBE>(`/words/${encodeURIComponent(id)}/clone`);
    return data;
}

/** `POST /api/words/:id/reveal` — "show anyway": the user sees a hidden followed word again. Idempotent. */
export async function revealWord(id: string): Promise<void> {
    await apiClient.post(`/words/${encodeURIComponent(id)}/reveal`);
}

/** `DELETE /api/words/:id/reveal` — hides a revealed word again. Idempotent. */
export async function hideWordAgain(id: string): Promise<void> {
    await apiClient.delete(`/words/${encodeURIComponent(id)}/reveal`);
}

/** `PUT /api/words/:id` — 401 if not the author; diff-syncs translations + cases. */
export async function updateWord(body: UpdateWordBody): Promise<WordBE> {
    const { data } = await apiClient.put<WordBE>(
        `/words/${encodeURIComponent(body.id)}`,
        body,
    );
    return data;
}

/** `PUT /api/words/:id/meaning` — 404 unknown word, 403 not the author. Returns the word. */
export async function setWordMeaning(id: string, body: SetWordMeaningBody): Promise<WordBE> {
    const { data } = await apiClient.put<WordBE>(`/words/${encodeURIComponent(id)}/meaning`, body);
    return data;
}

/** `POST /api/words/matches` — the caller's own words that a draft duplicates. 400 "Invalid draft". */
export async function findWordMatches(body: WordMatchesBody, signal?: AbortSignal): Promise<WordMatchesResponse> {
    const { data } = await apiClient.post<WordMatchesResponse>('/words/matches', body, { signal });
    return data;
}

/** `GET /api/words/merge-preview` — 400 "Invalid merge request", 404, 403, 400 for two parts of speech. */
export async function getMergePreview(a: string, b: string, signal?: AbortSignal): Promise<MergePreview> {
    const { data } = await apiClient.get<MergePreview>('/words/merge-preview', { params: { a, b }, signal });
    return data;
}

/** `POST /api/words/merge-preview` — the merge of an own word with a draft; changes nothing. */
export async function previewDraftMerge(body: DraftMergeBody, signal?: AbortSignal): Promise<MergePreview> {
    const { data } = await apiClient.post<MergePreview>('/words/merge-preview', body, { signal });
    return data;
}

/** `POST /api/words/merge` — joins two words into the older one and returns it. 400 "Invalid merge choice". */
export async function mergeWords(body: MergeWordsBody): Promise<WordBE> {
    const { data } = await apiClient.post<WordBE>('/words/merge', body);
    return data;
}

/**
 * `GET /api/words/merge-queue` — the pairs that wait for a merge. `sourceTag`: a tag id, `'none'` for the
 * pairs with no tag, or nothing for all of them.
 */
export async function getMergeQueue(sourceTag?: string, signal?: AbortSignal): Promise<MergeQueuePair[]> {
    const { data } = await apiClient.get<{ pairs: MergeQueuePair[] }>('/words/merge-queue', { params: { sourceTag }, signal });
    return data.pairs;
}

/** `POST /api/words/merge-queue/merge` — at most 200 pairs, each with its own preference, all or nothing. 404 "Merge pair not found". */
export async function mergeQueuedPairs(items: QueueMergeItem[]): Promise<{ mergedCount: number }> {
    const { data } = await apiClient.post<{ mergedCount: number }>('/words/merge-queue/merge', { items });
    return data;
}

/** `DELETE /api/words/:id` — 401 if not the author; cascades translations/cases/tag links. */
export async function deleteWord(id: string): Promise<DeleteWordResponse> {
    const { data } = await apiClient.delete<DeleteWordResponse>(
        `/words/${encodeURIComponent(id)}`,
    );
    return data;
}

/** Params for `getWordsSimplified` — the filters plus the two pagination knobs. */
export interface GetWordsSimplifiedParams extends WordListFilters {
    cursor?: string;
    limit?: number;
}

/**
 * Params for `getWordsPage` (offset mode). `limit: 'all'` asks for the whole
 * list. `owner` (from `WordListFilters`) keeps only the caller's own words (`me`) or only the others' (`others`).
 */
export interface GetWordsPageParams extends WordListFilters {
    page: number;
    limit: number | 'all';
}

/**
 * `pos` / `gender` / `tag` are REPEATABLE query keys (`?pos=Noun&pos=Verb`) —
 * `wordController.ts`'s `parseArrayParam` only recognises that form. Axios's
 * default array serializer instead emits `pos[]=Noun&pos[]=Verb`; passing a
 * `URLSearchParams` bypasses the serializer entirely (axios special-cases it
 * in `buildURL`), so this is built by hand rather than via `params: {...}`.
 */
function buildListQuery(params: GetWordsSimplifiedParams | GetWordsPageParams): URLSearchParams {
    const search = new URLSearchParams();
    for (const value of params.pos ?? []) search.append('pos', value);
    for (const value of params.gender ?? []) search.append('gender', value);
    for (const value of params.tag ?? []) search.append('tag', value);
    if (params.q) search.set('q', params.q);
    if (params.sort) {
        search.set('sort', params.sort);
        search.set('dir', params.dir ?? 'asc');
    }
    if ('cursor' in params && params.cursor) search.set('cursor', params.cursor);
    if (params.owner) search.set('owner', params.owner);
    if ('page' in params) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    return search;
}

/**
 * `GET /api/words/simple` — own words plus words from followed tags,
 * keyset-paginated. 400 "Invalid cursor" on a malformed `cursor`. `signal` is
 * threaded through so `useWordsInfinite` can abort an in-flight page when the
 * filters change mid-request.
 */
export async function getWordsSimplified(
    params: GetWordsSimplifiedParams,
    signal?: AbortSignal,
): Promise<CursorPage<WordSimpleBE>> {
    const { data } = await apiClient.get<CursorPage<WordSimpleBE>>('/words/simple', {
        params: buildListQuery(params),
        signal,
    });
    return data;
}

/**
 * `GET /api/words/simple?page=N&limit=…` — the same list as `getWordsSimplified`,
 * in numbered pages (offset mode). 400 on a bad `page` or `limit`. A page past
 * the last one returns no items, with the right `total`.
 */
export async function getWordsPage(
    params: GetWordsPageParams,
    signal?: AbortSignal,
): Promise<OffsetPage<WordSimpleBE>> {
    const { data } = await apiClient.get<OffsetPage<WordSimpleBE>>('/words/simple', {
        params: buildListQuery(params),
        signal,
    });
    return data;
}

/**
 * `DELETE /api/words/deleteMany` — 400 "No word IDs provided", 400 "Some
 * words are missing", 401 "User not authorized to delete at least one of the
 * words". Axios has no dedicated DELETE-body argument; the payload rides
 * under `config.data`.
 */
export async function deleteManyWords(wordsId: string[]): Promise<DeleteManyResponse> {
    const { data } = await apiClient.delete<DeleteManyResponse>('/words/deleteMany', {
        data: { wordsId },
    });
    return data;
}
