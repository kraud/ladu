import type { LanguageName } from '../languages';

const { searchKey }: typeof import('./searchKey') = require('./searchKey');
const { abbreviationPattern }: typeof import('./abbreviations') = require('./abbreviations');
const { MAX_CONTEXT_LENGTH }: typeof import('../../services/intake/types') = require('../../services/intake/types');

/** One word of a text. `form` is the spelling in the text; `key` is its search key; `index` is its character offset. */
export interface TextToken {
    form: string;
    key: string;
    index: number;
    sentence: number;
}

/** `sentences` hold the character range of each sentence (`end` is not included). `TextToken.sentence` is an index into it. */
export interface SplitText {
    tokens: TextToken[];
    sentences: { start: number; end: number }[];
}

/** A run of letters and marks, with an inner hyphen or apostrophe ("E-Mail", "don't", "l'homme"). */
const WORD = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu;
/** A number with the letters that are joined to it ("10th", "10º", "1er", "3.5"). Not a word. */
const NUMBER = /\p{N}+(?:[.,]\p{N}+)*[\p{L}\p{M}]*/gu;
/** A web or mail address. A final dot or comma is not part of it. */
const ADDRESS = /(?:https?:\/\/|www\.)\S*[^\s.,;:!?)]|[\p{L}\p{N}._+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/** A single letter before a dot: "e.g.", "z. B.", "J. Smith". */
const INITIAL = /(?<![\p{L}\p{M}'’-])\p{L}\./gu;
/** A character that ends a sentence. A line break ends it too. */
const SENTENCE_END = /[.!?…]/;
/** French elision: l', d', j', qu', n', s', c', m', t' before a word. */
const FRENCH_ELISION = /^(?:l|d|j|qu|n|s|c|m|t)['’]/i;
/** English possessive and contracted "is": "teacher's" -> "teacher". */
const ENGLISH_POSSESSIVE = /['’]s$/i;

function sentenceRanges(text: string): { start: number; end: number }[] {
    const ranges: { start: number; end: number }[] = [];
    let start = 0;
    const push = (end: number) => {
        if (text.slice(start, end).trim() !== '') ranges.push({ start, end });
    };
    let i = 0;
    while (i < text.length) {
        const char = text[i];
        if (char === '\n' || char === '\r') {
            push(i);
            i += 1;
            start = i;
        } else if (SENTENCE_END.test(char)) {
            while (i < text.length && SENTENCE_END.test(text[i])) i += 1;
            push(i);
            start = i;
        } else {
            i += 1;
        }
    }
    push(text.length);
    return ranges;
}

/**
 * The words of the text: runs of letters and marks (`\p{L}\p{M}`), with an inner hyphen or apostrophe.
 * The curly apostrophe counts as `'`. Punctuation and symbols are dropped, and so are: a number with the
 * letters joined to it ("10th"; "10th-century" gives "century"), web and mail addresses, abbreviations
 * (`./abbreviations`) and single letters before a dot. Their dots end no sentence.
 * French: an elided l', d', j', qu', n', s', c', m', t' is cut off ("l'homme" gives "homme").
 * English: a final "'s" is cut off ("teacher's" gives "teacher").
 * `key` is `searchKey(form)`.
 */
export function splitText(language: LanguageName, text: string): SplitText {
    // What is not a word becomes spaces of the same length, so that the places of the words stay.
    const cleaned = [ADDRESS, abbreviationPattern(language), INITIAL, NUMBER].reduce(
        (left, pattern) => left.replace(pattern, (found) => ' '.repeat(found.length)),
        text,
    );
    const sentences = sentenceRanges(cleaned);
    const tokens: TextToken[] = [];
    let sentence = 0;
    for (const match of cleaned.matchAll(WORD)) {
        let form = match[0].replace(/’/g, "'");
        let index = match.index ?? 0;
        if (language === 'French') {
            const elision = FRENCH_ELISION.exec(form);
            if (elision) {
                form = form.slice(elision[0].length);
                index += elision[0].length;
            }
        } else if (language === 'English' && ENGLISH_POSSESSIVE.test(form) && form.length > 2) {
            form = form.replace(ENGLISH_POSSESSIVE, '');
        }
        while (sentence < sentences.length - 1 && index >= sentences[sentence].end) sentence += 1;
        tokens.push({ form, key: searchKey(form), index, sentence });
    }
    return { tokens, sentences };
}

/**
 * The sentence of a token, trimmed. A sentence that is longer than `max` characters is cut to `max`
 * characters around the token.
 */
export function contextOf(text: string, split: SplitText, token: TextToken, max: number = MAX_CONTEXT_LENGTH): string {
    const range = split.sentences[token.sentence];
    if (!range) return '';
    const sentence = text.slice(range.start, range.end);
    if (sentence.length <= max) return sentence.trim();
    const middle = token.index - range.start + token.form.length / 2;
    let from = Math.round(middle - max / 2);
    from = Math.max(0, Math.min(from, sentence.length - max));
    let to = from + max;
    // Never cut a surrogate pair in half.
    if (/[\uDC00-\uDFFF]/.test(sentence[from] ?? '')) from += 1;
    if (/[\uD800-\uDBFF]/.test(sentence[to - 1] ?? '')) to -= 1;
    return sentence.slice(from, to).trim();
}
