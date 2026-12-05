import { describe, expect, it } from 'vitest';
import { PartOfSpeech } from '@/ts/enums';
import {
    choiceOf,
    cloneBody,
    cloneCounts,
    hasOpenMerge,
    historyLost,
    mergeDisabled,
    mergeOf,
    preferAll,
    setAll,
    type CloneMerges,
} from './cloneReview';
import type { ClonePreview, ClonePreviewMatch } from './types';

const word = (id: string) => ({ id, partOfSpeech: PartOfSpeech.noun, forms: {} });

const match = (id: string, ownId: string, strength: ClonePreviewMatch['strength']): ClonePreviewMatch => ({
    word: word(id),
    ownWord: word(ownId),
    reason: strength === null ? 'copy' : 'match',
    strength,
    historyLost: { tag: 2, mine: 1 },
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
        const form = { keepTag: true, visibility: 'Private', linkMatches: true, choices: {}, merges: {} } as const;
        expect(cloneBody(preview.matches, form)).toEqual({ visibility: 'Private', choices: {}, linkMatches: true });
        expect(cloneBody(preview.matches, { ...form, choices: setAll(preview.matches, 'skip') }).choices).toEqual({ weak: 'skip' });
    });

    it('sends no visibility and no link without a tag', () => {
        const form = { keepTag: false, visibility: 'Public', linkMatches: true, choices: { strong: 'merge' }, merges: { strong: { ownWordId: 'own-2', kind: 'tag' } } } as const;
        expect(cloneBody(preview.matches, form)).toEqual({ keepTag: false, choices: { strong: { ownWordId: 'own-2', prefer: 'tag' } } });
    });
});

describe('clone review merges', () => {
    const [copied, meaning, strong, weak] = preview.matches;

    it('"Set all to Merge" takes one row for each own word, and keeps the row that merges already', () => {
        expect(setAll(preview.matches, 'merge')).toEqual({ copied: 'merge', meaning: 'merge', weak: 'merge' });
        expect(setAll(preview.matches, 'merge', { strong: 'merge' })).toEqual({ copied: 'merge', strong: 'merge', weak: 'merge' });
        expect(mergeDisabled(preview.matches, { strong: 'merge' }, meaning)).toBe(true);
        expect(mergeDisabled(preview.matches, { strong: 'merge' }, strong)).toBe(false);
    });

    it('cannot merge two words of different parts of speech', () => {
        const other = { ...copied, ownWord: { ...copied.ownWord, partOfSpeech: PartOfSpeech.verb } };
        expect(mergeDisabled([other], {}, other)).toBe(true);
        expect(setAll([other], 'merge')).toEqual({});
    });

    it('a preference for all keeps a manual merge', () => {
        const manual: CloneMerges = { weak: { ownWordId: 'own-3', kind: 'manual', merge: { languages: {} }, historyLost: 3 } };
        const { choices, merges } = preferAll(preview.matches, {}, manual, 'mine');

        expect(merges).toEqual({
            copied: { ownWordId: 'own-1', kind: 'mine' },
            meaning: { ownWordId: 'own-2', kind: 'mine' },
            weak: manual.weak,
        });
        expect(hasOpenMerge(preview.matches, choices, merges)).toBe(false);
        // "mine" deletes 1 for each of the two rows; the manual merge counted 3.
        expect(historyLost(preview.matches, choices, merges)).toBe(5);
    });

    it('a merge made for another own word does not count, and keeps the merge open', () => {
        const merges: CloneMerges = { weak: { ownWordId: 'gone', kind: 'mine' } };
        expect(mergeOf(weak, merges)).toBeUndefined();
        expect(hasOpenMerge(preview.matches, { weak: 'merge' }, merges)).toBe(true);
    });
});
