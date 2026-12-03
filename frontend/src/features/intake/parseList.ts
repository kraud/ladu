/**
 * The pasted text of "Add all words from a list" → the words to look up.
 */
export const MAX_LIST_ITEMS = 50;
/** The longest word the server takes (`MAX_TEXT_LENGTH` of backend/services/intake/types.ts). */
export const MAX_WORD_LENGTH = 100;

/** The same key as the backend `searchKey` (lib/lexicon/searchKey.ts): NFC, trim, lower case. Accents stay. */
export const searchKey = (word: string): string => word.normalize('NFC').trim().toLowerCase();

/**
 * Splits on commas and new lines, trims, drops empty parts and keeps the first copy of each word.
 * `words`: at most MAX_LIST_ITEMS; `overLimit`: how many more the text has; `tooLong`: the first of
 * `words` that is longer than MAX_WORD_LENGTH (a sentence with no comma, for example).
 */
export function parseList(text: string): { words: string[]; overLimit: number; tooLong?: string } {
    const words = new Map<string, string>();
    for (const part of text.split(/[,\r\n]+/)) {
        const word = part.trim();
        if (word !== '' && !words.has(searchKey(word))) words.set(searchKey(word), word);
    }
    const used = [...words.values()].slice(0, MAX_LIST_ITEMS);
    return { words: used, overLimit: Math.max(0, words.size - MAX_LIST_ITEMS), tooLong: used.find((word) => word.length > MAX_WORD_LENGTH) };
}
