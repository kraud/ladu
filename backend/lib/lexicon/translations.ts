/**
 * English Wiktionary `translations[]` → `lexeme_translations` rows (autocomplete-data-source-strategy.md
 * Slice F, decision D22). Pure functions: the ingest script (scripts/lexicon/ingest-translations.ts)
 * runs them on every English entry, and the unit tests run them on small made-up entries.
 *
 * A kaikki translation item: { lang: 'de', word: 'See', tags: ['masculine'], sense: 'body of water' }.
 */

import { TARGET_BY_WIKTIONARY_CODE } from '../languages';

/** Target languages: the kaikki code → the app's value (the table in lib/languages.ts). English is the hub, never a target. */
export const TRANSLATION_LANGUAGES: Record<string, string> = TARGET_BY_WIKTIONARY_CODE;

/**
 * kaikki part of speech → the app's value. Nouns, verbs, adjectives and adverbs (D22); conjunctions
 * and prepositions since the conjunctions-and-prepositions plan (slice 3c). A postposition is a
 * "Preposition" too, as in the lexicon (`POS_MAP` in scripts/lexicon/common.ts).
 */
export const TRANSLATION_POS: Record<string, string> = {
    noun: 'Noun', verb: 'Verb', adj: 'Adjective', adv: 'Adverb', conj: 'Conjunction', prep: 'Preposition', postp: 'Preposition',
};

/**
 * The register tags of an English sense that the translation file keeps (word intake sense labels,
 * SL-5). Other Wiktionary tags ("countable", "US") are dropped.
 */
export const REGISTER_TAGS = [
    'slang', 'vulgar', 'derogatory', 'offensive', 'slur', 'informal', 'colloquial', 'figuratively',
    'humorous', 'euphemistic', 'pejorative', 'dated', 'archaic', 'obsolete', 'rare',
] as const;

/** The register tags that put a sense after the other senses (SL-1). A subset of `REGISTER_TAGS`. */
export const MARKED_SENSE_TAGS: readonly string[] = ['slang', 'vulgar', 'derogatory', 'offensive', 'slur'];

/** Words that say nothing about which sense a label means. */
const STOP_WORDS = new Set(
    'a an the of or and to in on for with by as at from be is that which who any some one something someone its it this especially etc person thing used'.split(' '),
);

/** The meaningful words of a label or a gloss: lower case, no stop words, a plural "s" removed. */
function contentWords(text: unknown): Set<string> {
    const words = typeof text === 'string' ? text.toLowerCase().match(/\p{L}+/gu) ?? [] : [];
    return new Set(
        words.filter((w) => w.length > 1 && !STOP_WORDS.has(w)).map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)),
    );
}

const registerTags = (tags: string[]): string[] => REGISTER_TAGS.filter((tag) => tags.includes(tag));

/**
 * The tags a label names itself, before a colon or in leading brackets: "slang: cadaver",
 * "(slang, vulgar) …". Only that prefix: "basketball: offensive tactic" is not offensive.
 */
function tagsInLabel(label: string): string[] {
    const prefix = /^\(([^)]*)\)/.exec(label)?.[1] ?? (label.includes(':') ? label.slice(0, label.indexOf(':')) : '');
    // "non-offensive" is one word here, so it does not count.
    return registerTags(prefix.toLowerCase().split(/[^\p{L}-]+/u));
}

/**
 * The register tags of the sense behind each translation table label of an entry. Wiktionary does
 * not link a table to a sense, so the label is linked to the gloss that shares the most words with
 * it (the earlier sense on a tie). A label that shares no word with any gloss gets the tags that
 * it names itself.
 */
export function senseTagsByLabel(entry: any): Map<string, string[]> {
    const senses: { words: Set<string>; tags: string[] }[] = (entry.senses ?? []).map((s: any) => ({
        words: contentWords(s.gloss),
        tags: Array.isArray(s.tags) ? s.tags : [],
    }));
    const result = new Map<string, string[]>();
    for (const item of entry.translations ?? []) {
        const label = typeof item.sense === 'string' ? item.sense.trim() : '';
        if (result.has(label)) continue;
        const words = [...contentWords(label)];
        let best: { tags: string[] } | undefined;
        let bestShared = 0;
        for (const sense of senses) {
            const shared = words.filter((w) => sense.words.has(w)).length;
            if (shared > bestShared) {
                best = sense;
                bestShared = shared;
            }
        }
        result.set(label, best ? registerTags(best.tags) : tagsInLabel(label));
    }
    return result;
}

const MAX_WORD_LENGTH = 100; // the dictionary routes refuse longer queries

const GENDERS: Record<string, Record<string, string>> = {
    German: { masculine: 'der', feminine: 'die', neuter: 'das' },
    Spanish: { masculine: 'el', feminine: 'la' },
    French: { masculine: 'le', feminine: 'la' },
};

/**
 * The noun gender as the form stores it, or null.
 * - German: one of masculine / feminine / neuter → der / die / das. Two genders → null: the
 *   German form has no "der/das" option.
 * - Spanish: masculine → el, feminine → la, both → "el/la" (the form's GenderES.N).
 * - French: masculine → le, feminine → la, both → "le/la" (the form's GenderFR.N).
 * - Estonian has no gender.
 */
export function translationGender(language: string, tags: string[] = []): string | null {
    const genders = GENDERS[language];
    if (!genders) return null;
    const found = Object.keys(genders).filter((tag) => tags.includes(tag));
    if (found.length === 1) return genders[found[0]];
    if (language === 'Spanish' && found.length === 2) return 'el/la';
    if (language === 'French' && found.length === 2) return 'le/la';
    return null;
}

export interface TranslationFileRow {
    englishLemma: string;
    partOfSpeech: string;
    entryOrder: number;
    sense: string;
    senseOrder: number;
    language: string;
    word: string;
    wordOrder: number;
    gender: string | null;
    tags: string[];
    /** The register tags of the English sense (`senseTagsByLabel`); `tags` are the target word's. */
    senseTags: string[];
}

/**
 * The rows of one English entry. `senseOrder` numbers the sense labels in their order of first
 * appearance (Wiktionary lists the main sense's table first); `wordOrder` numbers the written
 * words per sense and language in source order (the first listed is usually the common one).
 * A target item with no word, an unknown language or a too-long word is skipped; the same
 * (sense, language, word) is written once.
 */
export function translationRows(entry: any, entryOrder: number): TranslationFileRow[] {
    const partOfSpeech = TRANSLATION_POS[entry.pos];
    if (!partOfSpeech || typeof entry.word !== 'string' || entry.word.length > MAX_WORD_LENGTH) return [];

    const senseTags = senseTagsByLabel(entry);
    const senseOrders = new Map<string, number>();
    const seen = new Set<string>();
    const wordsPerSenseLanguage = new Map<string, number>();
    const rows: TranslationFileRow[] = [];
    for (const item of entry.translations ?? []) {
        const sense = typeof item.sense === 'string' ? item.sense.trim() : '';
        if (!senseOrders.has(sense)) senseOrders.set(sense, senseOrders.size);
        const language = TRANSLATION_LANGUAGES[item.lang];
        const word = typeof item.word === 'string' ? item.word.trim() : '';
        if (!language || word === '' || word.length > MAX_WORD_LENGTH) continue;

        const key = `${sense}\u0000${language}\u0000${word}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const senseLanguage = `${sense}\u0000${language}`;
        const wordOrder = wordsPerSenseLanguage.get(senseLanguage) ?? 0;
        wordsPerSenseLanguage.set(senseLanguage, wordOrder + 1);
        const tags: string[] = Array.isArray(item.tags) ? item.tags.filter((tag: unknown) => typeof tag === 'string') : [];
        rows.push({
            englishLemma: entry.word,
            partOfSpeech,
            entryOrder,
            sense,
            senseOrder: senseOrders.get(sense)!,
            language,
            word,
            wordOrder,
            gender: partOfSpeech === 'Noun' ? translationGender(language, tags) : null,
            tags,
            senseTags: senseTags.get(sense) ?? [],
        });
    }
    return rows;
}
