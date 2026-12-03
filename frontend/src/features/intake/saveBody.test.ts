// The cases are real lookup results of the dictionary (the check of slice 3a-2).
import { describe, expect, it } from 'vitest';
import { savedTranslations } from './saveBody';

const casesOf = (partOfSpeech: string, language: string, cases: [string, string][]) => {
    const [translation] = savedTranslations(partOfSpeech, [
        { language: language as 'English', word: 'x', status: 'found', cases: cases.map(([caseName, word]) => ({ caseName, word })) },
    ]);
    return Object.fromEntries(translation!.cases.map(({ caseName, word }) => [caseName, word]));
};

describe('savedTranslations: the cases that Add word would save', () => {
    it('keeps the Spanish conditional, which no field of the form shows', () => {
        const saved = casesOf('Verb', 'Spanish', [['infinitiveNonFiniteSimpleES', 'ser'], ['indicativeConditional1sES', 'sería']]);

        expect(saved).toMatchObject({ infinitiveNonFiniteSimpleES: 'ser', indicativeConditional1sES: 'sería' });
    });

    it('adds the derived degree forms', () => {
        const saved = casesOf('Adverb', 'English', [['adverbEN', 'okay'], ['gradableEN', 'Gradable'], ['periphrasticEN', 'true']]);

        expect(saved).toMatchObject({ adverbEN: 'okay', comparativeEN: 'more okay', superlativeEN: 'most okay' });
    });

    it('writes a word in the letters that the form uses', () => {
        expect(casesOf('Noun', 'English', [['singularEN', 'No'], ['pluralEN', 'Nos']])).toEqual({ singularEN: 'no', pluralEN: 'nos' });
    });
});
