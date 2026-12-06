/** Thin transport layer for word intake; the hooks are in `hooks.ts`. */
import { apiClient } from '@/api/client';
import type { BatchBody, BatchResult, DraftedItem, DraftRequestItem, ExtractBody, ExtractRow, ResolveBody, ResolvedItem } from './types';

/** For each word: its parts of speech, sense groups and best guess. Reads only; a POST because of the body. */
export async function resolveIntake(body: ResolveBody): Promise<ResolvedItem[]> {
    const { data } = await apiClient.post<{ items: ResolvedItem[] }>('/dictionary/intake/resolve', body);
    return data.items;
}

/** The words of a pasted text, grouped by base form (common, not found, yours, new). Reads only. */
export async function extractText(body: ExtractBody): Promise<ExtractRow[]> {
    const { data } = await apiClient.post<{ rows: ExtractRow[] }>('/dictionary/intake/extract', body);
    return data.rows;
}

/** For the chosen meaning of each row: the forms, what stops a save, and the user's matching words. Reads only. */
export async function buildDrafts(items: DraftRequestItem[]): Promise<DraftedItem[]> {
    const { data } = await apiClient.post<{ items: DraftedItem[] }>('/dictionary/intake/drafts', { items });
    return data.items;
}

/** Saves the words with one tag, in one transaction: all of the request or nothing. */
export async function saveBatch(body: BatchBody): Promise<BatchResult> {
    const { data } = await apiClient.post<BatchResult>('/words/batch', body);
    return data;
}
