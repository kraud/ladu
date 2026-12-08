/**
 * The draft lookup (autocomplete-data-source-strategy.md Slice G, step G3): the forms of one chosen
 * word per language, in one call. The preview (G4) sends the words the user picked; each runs through
 * the normal lookup chain of its (language, part of speech) pair (registry.ts), exactly as if the
 * user had typed it. The noun gender of a translation chooses between homographs ("See": der / die).
 *
 * One language failing must not fail the others: a lookup that throws (Ekilex 502) comes back as
 * `status: 'error'` with no cases, and the other languages still fill. Nothing is saved (an Ekilex answer is cached, ./ekiCache.ts).
 */

import type { LookupCase } from './types';
const { findAdapter }: typeof import('./registry') = require('./registry');
const { LANGUAGE_NAMES }: typeof import('../../lib/languages') = require('../../lib/languages');
const { TRANSLATE_PARTS_OF_SPEECH }: typeof import('./translate') = require('./translate');

export interface DraftPick {
    language: string;
    word: string;
    /** Nouns: der / die / das, el / la, from the translation table. */
    gender?: string;
}

export interface DraftTranslation {
    language: string;
    word: string;
    gender?: string;
    /** found / partial / not-found as the lookup route says; `error` when the lookup itself failed. */
    status: 'found' | 'partial' | 'not-found' | 'error';
    cases: LookupCase[];
}

/** One pick per language: a word can have a translation in each language Ladu supports. */
export const MAX_PICKS = LANGUAGE_NAMES.length;
const MAX_WORD_LENGTH = 100;

/** True when a request has a known part of speech and 1 to MAX_PICKS picks, one per language, each with a word. */
export function isValidPicks(partOfSpeech: unknown, picks: unknown): picks is DraftPick[] {
    return (
        (TRANSLATE_PARTS_OF_SPEECH as readonly unknown[]).includes(partOfSpeech) &&
        Array.isArray(picks) && picks.length >= 1 && picks.length <= MAX_PICKS &&
        new Set(picks.map((pick) => pick?.language)).size === picks.length &&
        picks.every(
            (pick) =>
                (LANGUAGE_NAMES as unknown[]).includes(pick?.language) &&
                typeof pick.word === 'string' && pick.word.trim() !== '' && pick.word.length <= MAX_WORD_LENGTH &&
                (pick.gender === undefined || (typeof pick.gender === 'string' && pick.gender.length <= 8)),
        )
    );
}

/** The picks as `draft` takes them: the word trimmed, an empty gender left out, no other keys. */
export const cleanPicks = (picks: DraftPick[]): DraftPick[] =>
    picks.map(({ language, word, gender }) => ({ language, word: word.trim(), gender: gender || undefined }));

export async function draft(partOfSpeech: string, picks: DraftPick[]): Promise<DraftTranslation[]> {
    return Promise.all(
        picks.map(async ({ language, word, gender }): Promise<DraftTranslation> => {
            const echo = { language, word, ...(gender ? { gender } : {}) };
            const adapter = findAdapter(language, partOfSpeech);
            if (!adapter) return { ...echo, status: 'not-found', cases: [] };
            try {
                const { status, cases } = await adapter(word, { gender });
                return { ...echo, status, cases };
            } catch (error) {
                console.error(`Draft lookup failed for ${language} ${partOfSpeech} "${word}":`, error instanceof Error ? error.message : error);
                return { ...echo, status: 'error', cases: [] };
            }
        }),
    );
}
