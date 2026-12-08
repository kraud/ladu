/**
 * Between the list of `/add-words` and Add word in list mode (`/addWord?intake=<row id>`): what the
 * form starts with, and the write of the completed word into the stored list. Nothing goes to the server.
 */
import type { WordDraft } from '@/features/autocomplete/types';
import { chosenGroup, isNotFound, read, storageKey, write } from './intakeState';
import type { CompletedWord, IntakeMode } from './types';

export interface Handoff {
    rowId: string;
    /** The page of the row: its list or its text. */
    mode: IntakeMode;
    partOfSpeech: string;
    /** A first completion: the form fills itself from the looked-up words. */
    draft?: WordDraft;
    /** "Edit": the form starts with the completed word. */
    completed?: CompletedWord;
}

/**
 * undefined: no such row, or a row that the user cannot complete (dropped, no part of speech, or complete by
 * its draft). A complete draft with a word from Ekilex can open, so that the user can correct that word.
 */
export function handoffOf(userId: string, rowId: string, mode: IntakeMode = 'list'): Handoff | undefined {
    const state = read(storageKey(userId, mode));
    const row = state?.rows.find((candidate) => candidate.id === rowId);
    if (!state || !row?.partOfSpeech || row.dropped) return undefined;
    const { partOfSpeech, completed, drafted } = row;
    if (completed) return { rowId, mode, partOfSpeech, completed };

    if (isNotFound(row, state.listPartOfSpeech)) {
        // Only the pasted word: the dictionary has nothing for it.
        const translations = [{ language: state.language, word: row.text, status: 'not-found' as const, cases: [] }];
        return { rowId, mode, partOfSpeech, draft: { partOfSpeech, translations } };
    }
    const group = chosenGroup(row);
    if (!group || !drafted || (drafted.complete && !group.ekilexNeeded)) return undefined;
    const meaning = { lemma: group.lemma, sense: group.sense };
    return { rowId, mode, partOfSpeech, draft: { partOfSpeech, translations: drafted.translations, meaning } };
}

export function completeRow(userId: string, rowId: string, completed: CompletedWord, mode: IntakeMode = 'list'): void {
    const key = storageKey(userId, mode);
    const state = read(key);
    if (!state) return;
    write(key, { ...state, rows: state.rows.map((row) => (row.id === rowId ? { ...row, completed, merge: undefined, movedSeen: undefined } : row)) });
}
