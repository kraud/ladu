/**
 * The clone review in progress, kept in the browser (`localStorage`, one entry for each user and tag), so
 * that the merge screen and a reload do not lose the choices. The clone and "Cancel" remove it; after 7
 * days it is ignored.
 */
import { useState } from 'react';
import type { CardMerge, CloneReviewForm } from './cloneReview';

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const EMPTY: CloneReviewForm = { keepTag: true, visibility: 'Private', linkMatches: true, choices: {}, merges: {} };

export const storageKey = (userId: string, tagId: string) => `ladu.cloneReview.${userId}.${tagId}`;

export function read(key: string): CloneReviewForm {
    try {
        const stored = JSON.parse(localStorage.getItem(key) ?? 'null') as (CloneReviewForm & { savedAt: number }) | null;
        if (!stored || Date.now() - stored.savedAt > MAX_AGE_MS) return EMPTY;
        const { savedAt: _savedAt, ...form } = stored;
        return { ...EMPTY, ...form };
    } catch {
        return EMPTY;
    }
}

export function write(key: string, form: CloneReviewForm) {
    try {
        localStorage.setItem(key, JSON.stringify({ ...form, savedAt: Date.now() }));
    } catch {
        // A full or blocked storage: the choices then only live while the page is open.
    }
}

export function remove(key: string) {
    try {
        localStorage.removeItem(key);
    } catch {
        // As in `write`.
    }
}

/** The choices of the merge screen go into the stored review. */
export function saveCloneMerge(userId: string, tagId: string, wordId: string, merge: CardMerge) {
    const key = storageKey(userId, tagId);
    const form = read(key);
    write(key, { ...form, choices: { ...form.choices, [wordId]: 'merge' }, merges: { ...form.merges, [wordId]: merge } });
}

export function useCloneForm(userId: string, tagId: string) {
    const key = storageKey(userId, tagId);
    const [form, setForm] = useState(() => read(key));

    const update = (change: (current: CloneReviewForm) => Partial<CloneReviewForm>) =>
        setForm((current) => {
            const next = { ...current, ...change(current) };
            write(key, next);
            return next;
        });

    return { form, update, discard: () => remove(key) };
}
