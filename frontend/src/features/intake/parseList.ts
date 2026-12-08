/**
 * The pasted text of "Add all words from a list" → the words to look up.
 */
/** The most words of one list: one save takes them (`MAX_BATCH_ITEMS` of backend/services/intake/types.ts). */
export const MAX_LIST_ITEMS = 250;
/** The longest word the server takes (`MAX_TEXT_LENGTH` of backend/services/intake/types.ts). */
export const MAX_WORD_LENGTH = 100;

/** The same key as the backend `searchKey` (lib/lexicon/searchKey.ts): NFC, trim, lower case. Accents stay. */
export const searchKey = (word: string): string => word.normalize('NFC').trim().toLowerCase();

/** What ends a word: a comma or a new line. A space does not ("zum Beispiel"). */
export const SEPARATOR = /[,\r\n]+/;

/** Why an entry is not looked up as it is. */
export type WordMark = 'repeated' | 'overLimit' | 'tooLong';

/** The mark of each entry, in the order of the list. A repeated entry does not count for the limit. */
export function markWords(entries: string[]): (WordMark | undefined)[] {
    const seen = new Set<string>();
    return entries.map((entry) => {
        const key = searchKey(entry);
        if (seen.has(key)) return 'repeated';
        seen.add(key);
        if (seen.size > MAX_LIST_ITEMS) return 'overLimit';
        return entry.trim().length > MAX_WORD_LENGTH ? 'tooLong' : undefined;
    });
}

/**
 * Splits on commas and new lines, trims, drops empty parts and keeps the first copy of each word.
 * `words`: at most MAX_LIST_ITEMS; `overLimit`: how many more the text has; `tooLong`: the first of
 * `words` that is longer than MAX_WORD_LENGTH (a sentence with no comma, for example).
 */
export function parseList(text: string): { words: string[]; overLimit: number; tooLong?: string } {
    const entries = text.split(SEPARATOR).map((part) => part.trim()).filter(Boolean);
    const marks = markWords(entries);
    const words = entries.filter((_, index) => marks[index] === undefined || marks[index] === 'tooLong');
    return {
        words,
        overLimit: marks.filter((mark) => mark === 'overLimit').length,
        tooLong: words.find((word) => word.length > MAX_WORD_LENGTH),
    };
}
