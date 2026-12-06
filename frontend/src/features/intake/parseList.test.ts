import { describe, expect, it } from 'vitest';
import { parseList } from './parseList';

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

    it('keeps 100 words and counts the others', () => {
        const result = parseList(Array.from({ length: 105 }, (_, i) => `w${i}`).join(','));

        expect(result.words).toHaveLength(100);
        expect(result.words[99]).toBe('w99');
        expect(result.overLimit).toBe(5);
    });
});
