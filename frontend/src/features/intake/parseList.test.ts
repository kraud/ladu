import { describe, expect, it } from 'vitest';
import { MAX_LIST_ITEMS, parseList } from './parseList';

describe('parseList', () => {
    it('splits on commas and new lines, trims, and drops empty parts', () => {
        expect(parseList(' Haus ,Bank,\n\n laufen \r\nzum Beispiel,, ')).toEqual({
            words: ['Haus', 'Bank', 'laufen', 'zum Beispiel'],
            overLimit: 0,
        });
    });

    it('keeps the first copy of a word that differs only in capitals', () => {
        expect(parseList('Haus, haus, HAUS, schön, schon').words).toEqual(['Haus', 'schön', 'schon']);
    });

    it('keeps 250 words and counts the others', () => {
        const result = parseList(Array.from({ length: MAX_LIST_ITEMS + 5 }, (_, i) => `w${i}`).join(','));

        expect(result.words).toHaveLength(250);
        expect(result.words[249]).toBe('w249');
        expect(result.overLimit).toBe(5);
    });
});
