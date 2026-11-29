/**
 * The cases that hold the base (dictionary) form of a translation (.context/features/autocomplete.md §6,
 * M-5). The meaning inference (services/dictionary/meaning.ts) searches the dictionary for it.
 * Case names are the ones of the frontend enums (`frontend/src/ts/enums.ts`). The cases that a saved
 * translation must have are in `lib/wordRules.ts`.
 */

const { LANGUAGE_SUFFIX: SUFFIX_BY_LANGUAGE }: typeof import('./languages') = require('./languages');
const LANGUAGE_SUFFIX: Record<string, string> = SUFFIX_BY_LANGUAGE;

/** Part of speech → language → the cases that can hold the base form, the preferred one first. */
export const BASE_FORM_CASES: Record<string, Record<string, string[]>> = {
    Noun: {
        English: ['singularEN'], Spanish: ['singularES'], German: ['singularNominativDE'],
        Estonian: ['singularNimetavEE'], French: ['singularFR'],
    },
    Verb: {
        // English has no infinitive case: the first person ("run") stands for it.
        English: ['simplePresent1sEN'], Spanish: ['infinitiveNonFiniteSimpleES'], German: ['infinitiveDE'],
        Estonian: ['infinitiveMaEE'], French: ['infinitiveFR'],
    },
    Adjective: {
        English: ['positiveEN'], Spanish: ['maleSingularES', 'neutralSingularES'], German: ['positiveDE'],
        Estonian: ['algvorreEE'], French: ['maleSingularFR'],
    },
    Adverb: {
        English: ['adverbEN'], Spanish: ['adverbES'], German: ['adverbDE'], Estonian: ['adverbEE'], French: ['adverbFR'],
    },
    Conjunction: {
        English: ['conjunctionEN'], Spanish: ['conjunctionES'], German: ['conjunctionDE'],
        Estonian: ['conjunctionEE'], French: ['conjunctionFR'],
    },
    Preposition: {
        English: ['prepositionEN'], Spanish: ['prepositionES'], German: ['prepositionDE'],
        Estonian: ['prepositionEE'], French: ['prepositionFR'],
    },
};

/**
 * The ways the translation table writes a pair ("weder … noch", "sowohl ... als auch",
 * "bien... bien", "ne...que"). A saved word holds the two parts apart, so every spelling is tried.
 */
const PAIR_SEPARATORS = [' … ', ' ... ', '... ', '...', '…'];

/**
 * The base form of one translation, as the dictionary may write it: no entry when the word has no
 * base form, one for a normal word, and one per spelling for a paired conjunction.
 */
export function baseFormsOf(partOfSpeech: string, language: string, cases: { caseName: string; word: string }[]): string[] {
    // The words of a request body are not checked before this: a value that is not text is no form.
    const valueOf = (caseName: string): string | undefined => {
        const word: unknown = cases.find((c) => c.caseName === caseName)?.word;
        return typeof word === 'string' ? word.trim() || undefined : undefined;
    };
    const base = BASE_FORM_CASES[partOfSpeech]?.[language]?.map(valueOf).find((value) => value !== undefined);

    if (!base) return [];

    if (partOfSpeech === 'Conjunction') {
        const suffix = LANGUAGE_SUFFIX[language];
        const first = base;
        const second = valueOf(`secondPart${suffix}`);
        if (valueOf(`correlative${suffix}`) === 'true' && second) {
            return PAIR_SEPARATORS.map((separator) => `${first}${separator}${second}`);
        }
    }
    return [base];
}
