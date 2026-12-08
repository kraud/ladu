/**
 * Thin transport layer for word intake; the hooks are in `hooks.ts`.
 *
 * A run can have up to 250 words, but the server takes at most 100 items in one `resolve` or `drafts`
 * request (`MAX_INTAKE_ITEMS`). So these two calls send their items in groups, one after the other, and
 * give the answers back in the order of the items. A group with Estonian goes to `drafts` in groups of 25:
 * each Estonian row can wait for several Ekilex calls, and one request must end well before the 100 s of
 * the proxy (.context/features/word-intake.md, "The limit of 250 words").
 */
import { apiClient } from '@/api/client';
import type { BatchBody, BatchResult, DraftedItem, DraftRequestItem, ExtractAnswer, ExtractBody, ResolveBody, ResolvedItem } from './types';

/** The most items of one `resolve` or `drafts` request (`MAX_INTAKE_ITEMS` of backend/services/intake/types.ts). */
export const GROUP_SIZE = 100;
/** The most rows of one `drafts` request when a row has Estonian (OP-2). */
export const ESTONIAN_DRAFT_GROUP_SIZE = 25;

/**
 * The answers of the groups that succeeded, by the body of the group. After a failure, the next call with
 * the same group uses them and does not send it again (OP-1: "Try again" sends only what is left). Reads only:
 * the same body gives the same answer.
 */
export type GroupMemo = Map<string, unknown[]>;

/** How far one grouped call is: items done, of how many, and in how many groups. */
export interface GroupProgress {
    done: number;
    total: number;
    groups: number;
}

export interface GroupOptions {
    /** Once before the first group (done 0), then after each group. */
    onGroup?: (progress: GroupProgress) => void;
    memo?: GroupMemo;
}

/** `items` in parts of at most `size`, in order. */
export function inGroups<T>(items: readonly T[], size: number): T[][] {
    const groups: T[][] = [];
    for (let start = 0; start < items.length; start += size) groups.push(items.slice(start, start + size));
    return groups;
}

async function inSequence<T, R>(groups: T[][], send: (group: T[]) => Promise<R[]>, keyOf: (group: T[]) => string, { onGroup, memo }: GroupOptions): Promise<R[]> {
    const answers: R[] = [];
    const total = groups.reduce((sum, group) => sum + group.length, 0);
    onGroup?.({ done: 0, total, groups: groups.length });
    for (const [index, group] of groups.entries()) {
        const key = keyOf(group);
        let answer = memo?.get(key) as R[] | undefined;
        if (!answer) {
            answer = await send(group);
            memo?.set(key, answer);
        }
        answers.push(...answer);
        onGroup?.({ done: Math.min(total, (index + 1) * groups[0].length), total, groups: groups.length });
    }
    return answers;
}

/** For each word: its parts of speech, sense groups and best guess. Reads only; a POST because of the body. In groups of GROUP_SIZE. */
export async function resolveIntake(body: ResolveBody, options: GroupOptions = {}): Promise<ResolvedItem[]> {
    const { items, ...rest } = body;
    return inSequence(
        inGroups(items, GROUP_SIZE),
        async (group) => (await apiClient.post<{ items: ResolvedItem[] }>('/dictionary/intake/resolve', { ...rest, items: group })).data.items,
        (group) => JSON.stringify(['resolve', rest, group]),
        options,
    );
}

/** The words of a pasted text, grouped by base form (common, not found, yours, new). Reads only. */
export async function extractText(body: ExtractBody): Promise<ExtractAnswer> {
    const { data } = await apiClient.post<ExtractAnswer>('/dictionary/intake/extract', body);
    // An older server answers only `rows`: then the text has no places.
    return { rows: data.rows, tokens: data.tokens ?? [] };
}

/** A row that can make the server ask Ekilex: a word in Estonian, or no Estonian word yet. */
const hasEstonian = (item: DraftRequestItem): boolean => item.ekilexFor !== undefined || item.picks.some((pick) => pick.language === 'Estonian');

/** Over this many words with Estonian, the page says that the run can be slow (.context/features/word-intake.md, "The progress and the Estonian warning"). */
export const ESTONIAN_SLOW_WORDS = 50;

/** A build that can be slow: more than ESTONIAN_SLOW_WORDS rows, and a row with Estonian. */
export const isSlowBuild = (items: DraftRequestItem[]): boolean => items.length > ESTONIAN_SLOW_WORDS && items.some(hasEstonian);

/**
 * For the chosen meaning of each row: the forms, what stops a save, and the user's matching words. Reads only.
 * In groups of GROUP_SIZE, or ESTONIAN_DRAFT_GROUP_SIZE when a row has Estonian.
 */
export async function buildDrafts(items: DraftRequestItem[], options: GroupOptions = {}): Promise<DraftedItem[]> {
    const size = items.some(hasEstonian) ? ESTONIAN_DRAFT_GROUP_SIZE : GROUP_SIZE;
    return inSequence(
        inGroups(items, size),
        async (group) => (await apiClient.post<{ items: DraftedItem[] }>('/dictionary/intake/drafts', { items: group })).data.items,
        (group) => JSON.stringify(['drafts', group]),
        options,
    );
}

/** Saves the words with one tag, in one transaction: all of the request or nothing. */
export async function saveBatch(body: BatchBody): Promise<BatchResult> {
    const { data } = await apiClient.post<BatchResult>('/words/batch', body);
    return data;
}
