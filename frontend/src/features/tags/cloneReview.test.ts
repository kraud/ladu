import { describe, expect, it } from 'vitest';
import { PartOfSpeech } from '@/ts/enums';
import { choiceOf, cloneBody, cloneCounts, setAll } from './cloneReview';
import type { ClonePreview, ClonePreviewMatch } from './types';

const word = (id: string) => ({ id, partOfSpeech: PartOfSpeech.noun, forms: {} });

const match = (id: string, ownId: string, strength: ClonePreviewMatch['strength']): ClonePreviewMatch => ({
    word: word(id),
    ownWord: word(ownId),
    reason: strength === null ? 'copy' : 'match',
    strength,
});

// 6 words: 2 new, and 4 that the user has. Two of them stand on the same own word.
const preview: ClonePreview = {
    wordCount: 6,
    matches: [match('copied', 'own-1', null), match('meaning', 'own-2', 'meaning'), match('strong', 'own-2', 'strong'), match('weak', 'own-3', 'weak')],
};

describe('clone review choices', () => {
    it('skips a copy and a duplicate, and clones a weak match, by default', () => {
        expect(preview.matches.map((m) => choiceOf(m, {}))).toEqual(['skip', 'skip', 'skip', 'clone']);
    });

    it('counts the words to copy, and each own word of a skipped row one time', () => {
        expect(cloneCounts(preview, {})).toEqual({ copyCount: 3, linkCount: 2 });
        expect(cloneCounts(preview, { copied: 'merge' })).toEqual({ copyCount: 4, linkCount: 1 });
        expect(cloneCounts(preview, setAll(preview.matches, 'skip'))).toEqual({ copyCount: 2, linkCount: 3 });
        expect(cloneCounts(preview, setAll(preview.matches, 'clone'))).toEqual({ copyCount: 6, linkCount: 0 });
    });

    it('sends only the choices that differ from the default', () => {
        const form = { keepTag: true, visibility: 'Private', linkMatches: true, choices: {} } as const;
        expect(cloneBody(preview.matches, form)).toEqual({ visibility: 'Private', choices: {}, linkMatches: true });
        expect(cloneBody(preview.matches, { ...form, choices: setAll(preview.matches, 'skip') }).choices).toEqual({ weak: 'skip' });
    });

    it('sends no visibility and no link without a tag', () => {
        const form = { keepTag: false, visibility: 'Public', linkMatches: true, choices: { strong: 'merge' } } as const;
        expect(cloneBody(preview.matches, form)).toEqual({ keepTag: false, choices: { strong: 'merge' } });
    });
});
