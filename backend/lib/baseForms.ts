/**
 * Which cases of a saved translation hold what (.context/plans/word-intake-0-meaning-key.md, M-5).
 * Case names are the ones of the frontend enums (`frontend/src/ts/enums.ts`).
 *
 * - `KEY_CASES`: the cases a translation must have to be saved. It includes gender fields, so it is
 *   not a list of base forms.
 * - `BASE_FORM_CASES`: the cases that hold the base (dictionary) form. The meaning inference
 *   (services/dictionary/meaning.ts) searches the dictionary for it.
 */

const { LANGUAGE_SUFFIX: SUFFIX_BY_LANGUAGE }: typeof import('./languages') = require('./languages');
const LANGUAGE_SUFFIX: Record<string, string> = SUFFIX_BY_LANGUAGE;

/**
 * The cases a translation must have to be saved: the ones the word list shows for that language and
 * part of speech (wordController `getRequiredFieldsData`). A Spanish adjective needs one of its two.
 */
export const KEY_CASES: Record<string, Record<string, string[][]>> = {
    Noun: {
        English: [['singularEN']], Spanish: [['genderES'], ['singularES']],
        German: [['genderDE'], ['singularNominativDE']], Estonian: [['singularNimetavEE']],
        French: [['genderFR'], ['singularFR']],
    },
    Verb: {
        English: [['simplePresent1sEN']], Spanish: [['infinitiveNonFiniteSimpleES']],
        German: [['infinitiveDE']], Estonian: [['infinitiveMaEE']], French: [['infinitiveFR']],
    },
    Adjective: {
        English: [['positiveEN']], Spanish: [['maleSingularES', 'neutralSingularES']],
        German: [['positiveDE']], Estonian: [['algvorreEE']], French: [['maleSingularFR']],
    },
    Adverb: {
        English: [['adverbEN']], Spanish: [['adverbES']], German: [['adverbDE']], Estonian: [['adverbEE']], French: [['adverbFR']],
    },
};

/**
 * English nouns that exist only as a plural (Q25 of the 2026-10 refresh). The English lexicon has no
 * noun entry for them, so the lookup finds nothing; their word is the plural form itself.
 */
export const PLURAL_ONLY_NOUNS_EN: readonly string[] = ['clothes', 'pants', 'news', 'data', 'stairs'];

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
 * A plural-only English noun uses its plural when it has no singular.
 */
export function baseFormsOf(partOfSpeech: string, language: string, cases: { caseName: string; word: string }[]): string[] {
    // The words of a request body are not checked before this: a value that is not text is no form.
    const valueOf = (caseName: string): string | undefined => {
        const word: unknown = cases.find((c) => c.caseName === caseName)?.word;
        return typeof word === 'string' ? word.trim() || undefined : undefined;
    };
    let base = BASE_FORM_CASES[partOfSpeech]?.[language]?.map(valueOf).find((value) => value !== undefined);

    if (!base && partOfSpeech === 'Noun' && language === 'English') {
        const plural = valueOf('pluralEN');
        if (plural && PLURAL_ONLY_NOUNS_EN.includes(plural.toLowerCase())) base = plural;
    }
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
