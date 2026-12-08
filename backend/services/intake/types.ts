/**
 * Word intake: the contract of the intake endpoints (.context/features/word-intake.md, "Paste a list").
 *
 * An **intake item** is one word that comes into Ladu from outside. A pasted list gives only `text`.
 * The later intake steps (pasted text, the LLM, photo, speech; roadmap steps 4 to 7) send the same
 * items to the same endpoints, with `context` or hints (WI-30).
 *
 * `partOfSpeech` and `meaning` are **hints**, not orders: Ladu uses a hint only when the dictionary
 * has it, so an outside source can never store a meaning that does not exist.
 */

import type { MatchResponse } from '../words/matcher';
import type { MeaningKey, MeaningTranslation } from '../dictionary/meaning';
import type { TranslationWord } from '../dictionary/translate';
import type { LanguageName } from '../../lib/languages';
import type { DraftRequestItem } from './drafts';

const { isPickedMeaning }: typeof import('../dictionary/meaning') = require('../dictionary/meaning');
const { TRANSLATE_PARTS_OF_SPEECH }: typeof import('../dictionary/translate') = require('../dictionary/translate');
const { isValidPicks, cleanPicks }: typeof import('../dictionary/draft') = require('../dictionary/draft');
const { isMatchTranslations }: typeof import('../words/matcher') = require('../words/matcher');
const { BASE_FORM_CASES }: typeof import('../../lib/baseForms') = require('../../lib/baseForms');
const { isUuid }: typeof import('../exercises') = require('../exercises');
const { LANGUAGE_NAMES }: typeof import('../../lib/languages') = require('../../lib/languages');

/**
 * The most items of one `resolve` or `drafts` request. A run of the browser can have up to MAX_BATCH_ITEMS
 * words: it sends them in groups (.context/features/word-intake.md, LM-4). 100 items keep the body under the
 * default limit of 100 kB and the time of one request well under the 100 s of the proxy.
 */
export const MAX_INTAKE_ITEMS = 100;
/** The most words of one `POST /api/words/batch`: one transaction (about 560 kB of its 1 MB body limit). */
export const MAX_BATCH_ITEMS = 250;
export const MAX_TEXT_LENGTH = 100;
export const MAX_CONTEXT_LENGTH = 500;
/** The longest text that `extract` takes (`text.length`). */
export const MAX_EXTRACT_TEXT_LENGTH = 3000;

export interface IntakeItem {
    text: string;
    partOfSpeech?: string;
    meaning?: MeaningKey;
    /** The sentence that the word came from. Step 3 does not use it. */
    context?: string;
    /** The text is already a base form (text mode chose it): `resolve` does not map it to the base form of another word. */
    baseForm?: true;
}

/** Senses that give the same words in the target languages: the user chooses between groups. */
export interface SenseGroup {
    /** The meaning key of the first (best) sense: `Noun|house|human abode`. */
    id: string;
    partOfSpeech: string;
    lemma: string;
    sense: string;
    /** Senses in the group ("+N similar senses" is `senseCount - 1`). */
    senseCount: number;
    /** The dictionary spelling of the pasted word in the first sense; its base form when it came through a form. */
    source: TranslationWord;
    /** The pasted text, when the group came through a form of its base form ("wrote" for "write"). */
    fromForm?: string;
    /** The words of the first sense; an empty list when it has none in that language. */
    words: Partial<Record<LanguageName, TranslationWord[]>>;
    ekilexNeeded?: true;
}

export type Confidence = 'sure' | 'check';

export interface ResolvedItem {
    text: string;
    status: 'found' | 'not-found';
    /** The parts of speech with a candidate, best first. */
    partsOfSpeech: string[];
    partOfSpeech: string | null;
    /** The groups of every part of speech, in the order of `partsOfSpeech`, best first inside each. */
    groups: SenseGroup[];
    chosen: string | null;
    /** For `partOfSpeech`. */
    confidence: Confidence;
    confidenceByPartOfSpeech: Record<string, Confidence>;
}

export const meaningId = (partOfSpeech: string, lemma: string, sense: string): string => `${partOfSpeech}|${lemma}|${sense}`;

const isPartOfSpeech = (value: unknown): value is string => (TRANSLATE_PARTS_OF_SPEECH as readonly unknown[]).includes(value);

function parseItem(value: unknown): IntakeItem | null {
    if (typeof value !== 'object' || value === null) return null;
    const { text, partOfSpeech, meaning, context, baseForm } = value as Record<string, unknown>;
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (trimmed === '' || trimmed.length > MAX_TEXT_LENGTH) return null;
    if (partOfSpeech !== undefined && !isPartOfSpeech(partOfSpeech)) return null;
    if (meaning !== undefined && !isPickedMeaning(meaning)) return null;
    if (context !== undefined && (typeof context !== 'string' || context.length > MAX_CONTEXT_LENGTH)) return null;
    if (baseForm !== undefined && baseForm !== true) return null;
    return {
        text: trimmed,
        ...(baseForm === true ? { baseForm } : {}),
        ...(partOfSpeech === undefined ? {} : { partOfSpeech }),
        ...(meaning === undefined ? {} : { meaning: { lemma: meaning.lemma, sense: meaning.sense } }),
        ...(context === undefined ? {} : { context }),
    };
}

/** 1 to MAX_INTAKE_ITEMS items, `text` trimmed; null for any problem (the caller answers 400). */
export function parseIntakeItems(value: unknown): IntakeItem[] | null {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_INTAKE_ITEMS) return null;
    const items = value.map(parseItem);
    return items.every((item): item is IntakeItem => item !== null) ? items : null;
}

function parseDraftItem(value: unknown): DraftRequestItem | null {
    if (typeof value !== 'object' || value === null) return null;
    const { partOfSpeech, meaning, picks, ekilexFor } = value as Record<string, unknown>;
    if (!isValidPicks(partOfSpeech, picks)) return null;
    if (meaning !== undefined && !isPickedMeaning(meaning)) return null;
    // Ekilex is asked for the Estonian word of a meaning, only when no pick gives one.
    if (ekilexFor !== undefined && (ekilexFor !== 'Estonian' || !meaning || picks.some((pick) => pick.language === ekilexFor))) return null;
    return {
        partOfSpeech: partOfSpeech as string,
        picks: cleanPicks(picks),
        ...(meaning === undefined ? {} : { meaning: { lemma: meaning.lemma, sense: meaning.sense } }),
        ...(ekilexFor === undefined ? {} : { ekilexFor }),
    };
}

/** The rows of `intake/drafts`, as parseIntakeItems: null for any problem. */
export function parseDraftItems(value: unknown): DraftRequestItem[] | null {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_INTAKE_ITEMS) return null;
    const items = value.map(parseDraftItem);
    return items.every((item): item is DraftRequestItem => item !== null) ? items : null;
}

export interface BatchItem {
    partOfSpeech: string;
    /** For `add`, the word rules check it at the save; for `skip`, it has the shape the matcher reads. */
    translations: MeaningTranslation[];
    meaning?: MeaningKey;
    /** Free text, as in `POST /api/words`. */
    clue?: string;
    decision: 'add' | 'skip' | 'merge';
    /** Only for `merge`: the user's own word that the new word goes into. */
    mergeWith?: string;
    /** Only for `merge`: the choices of `POST /api/words/merge`; `a` is the own word, `b` the new word. */
    merge?: { languages?: unknown; clue?: unknown; origin?: unknown };
}

export interface Batch {
    items: BatchItem[];
    /** An existing tag, a new one, or none. The tag rules are checked at the save. */
    tag: { id: string } | { label: string; visibility: string } | null;
    linkMatches: boolean;
}

function parseBatchTag(value: unknown): Batch['tag'] | undefined {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'object') return undefined;
    const { id, label, visibility } = value as Record<string, unknown>;
    if (id !== undefined) return isUuid(id) && label === undefined ? { id } : undefined;
    return typeof label === 'string' && typeof visibility === 'string' ? { label: label.trim(), visibility } : undefined;
}

/**
 * The body of `POST /api/words/batch`. null for a bad shape (400 "Invalid batch request");
 * 'meaning' for a meaning of the wrong shape (400 "Invalid meaning", as POST /api/words).
 */
export function parseBatch(body: unknown): Batch | 'meaning' | null {
    const { items, tag, linkMatches } = (body ?? {}) as Record<string, unknown>;
    const parsedTag = parseBatchTag(tag);
    if (parsedTag === undefined || (linkMatches !== undefined && typeof linkMatches !== 'boolean')) return null;
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_BATCH_ITEMS) return null;

    const parsed: BatchItem[] = [];
    for (const item of items) {
        const { partOfSpeech, translations, meaning, clue, decision, mergeWith, merge } = (item ?? {}) as Record<string, any>;
        if (decision !== 'add' && decision !== 'skip' && decision !== 'merge') return null;
        // The choices themselves are checked by the merge, against the two words.
        if (decision === 'merge' && !(isUuid(mergeWith) && typeof merge === 'object' && merge !== null)) return null;
        if (clue !== undefined && typeof clue !== 'string') return null;
        if (decision === 'skip' && !(Object.hasOwn(BASE_FORM_CASES, partOfSpeech) && isMatchTranslations(translations))) return null;
        const picked = meaning ?? undefined;
        if (picked !== undefined && !isPickedMeaning(picked)) return 'meaning';
        parsed.push({
            partOfSpeech, translations, meaning: picked, clue, decision,
            ...(decision === 'merge' ? { mergeWith: mergeWith.toLowerCase(), merge } : {}),
        });
    }
    // One merge for each own word: a second one would be chosen against the word before the first.
    const targets = parsed.flatMap((item) => (item.mergeWith ? [item.mergeWith] : []));
    if (new Set(targets).size !== targets.length) return null;
    return { items: parsed, tag: parsedTag, linkMatches: linkMatches === true };
}

/**
 * The list language and the target languages: 1 or more different account languages, not the list
 * language. null for any problem.
 */
export function parseLanguages(
    language: unknown,
    targets: unknown,
    accountLanguages: string[],
): { language: LanguageName; targetLanguages: LanguageName[] } | null {
    const isLanguage = (value: unknown): value is LanguageName => (LANGUAGE_NAMES as unknown[]).includes(value);
    if (!isLanguage(language) || !Array.isArray(targets) || targets.length === 0) return null;
    if (new Set(targets).size !== targets.length) return null;
    if (!targets.every((t): t is LanguageName => isLanguage(t) && t !== language && accountLanguages.includes(t))) return null;
    return { language, targetLanguages: targets };
}

/** One base form that a word of a text can come from. */
export interface ExtractCandidate {
    lemma: string;
    partsOfSpeech: string[];
    /** The parts of speech that every form of the row can be, as this base form ("swollen": only Verb). */
    formPartsOfSpeech: string[];
    /** The best frequency rank of the base form; null when it has none. */
    rank: number | null;
    /** The user has a word with this base form. */
    owned: boolean;
    /** That word (the best match), when `owned`. */
    own?: MatchResponse['word'];
}

export type ExtractGroup = 'common' | 'not-found' | 'owned' | 'new';

/** One base form of a text (`lemma:<key>`), or one form that has 2 or more base forms or none (`form:<key>`). */
export interface ExtractRow {
    id: string;
    /** The spellings from the text, the first spelling of each key, in text order. */
    forms: string[];
    count: number;
    firstIndex: number;
    context: string;
    candidates: ExtractCandidate[];
    group: ExtractGroup;
}

/**
 * One word of the text, with its place: `start` is its character offset in the text sent (UTF-16 units, as a
 * JavaScript string), `end` is after its last character, `rowId` is the row that owns it. A cut-off part (the
 * French "l'" or the English "'s") is not inside the span. In text order.
 */
export interface ExtractToken {
    start: number;
    end: number;
    rowId: string;
}

/** The answer of `intake/extract`: the rows, and the place of every word of the text. */
export interface ExtractAnswer {
    rows: ExtractRow[];
    tokens: ExtractToken[];
}

/** The body of `intake/extract`: an account language and 1 to MAX_EXTRACT_TEXT_LENGTH characters. null for any problem. */
export function parseExtractRequest(body: unknown, accountLanguages: string[]): { language: LanguageName; text: string } | null {
    const { language, text } = (body ?? {}) as Record<string, unknown>;
    if (!(LANGUAGE_NAMES as unknown[]).includes(language) || !accountLanguages.includes(language as string)) return null;
    if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_EXTRACT_TEXT_LENGTH) return null;
    return { language: language as LanguageName, text };
}
