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

/** The value of a case, trimmed; undefined when it is empty or missing. */
function valueOf(cases: { caseName: string; word: string }[], caseName: string): string | undefined {
    // The words of a request body are not checked before this: a value that is not text is no form.
    const word: unknown = cases.find((c) => c.caseName === caseName)?.word;
    return typeof word === 'string' ? word.trim() || undefined : undefined;
}

/** The text of the first filled base case. For a paired conjunction it is the first part only ("weder"). */
export function plainBaseFormOf(partOfSpeech: string, language: string, cases: { caseName: string; word: string }[]): string | undefined {
    return BASE_FORM_CASES[partOfSpeech]?.[language]?.map((caseName) => valueOf(cases, caseName)).find((value) => value !== undefined);
}

/** The base forms of a word as text to show: language → the first spelling. A language with no base form is absent. */
export function displayFormsOf(
    partOfSpeech: string,
    translations: { language: string; cases: { caseName: string; word: string }[] }[],
): Record<string, string> {
    return Object.fromEntries(translations.flatMap(({ language, cases }) => {
        const [form] = baseFormsOf(partOfSpeech, language, cases);
        return form ? [[language, form]] : [];
    }));
}

/**
 * The base form of one translation, as the dictionary may write it: no entry when the word has no
 * base form, one for a normal word, and one per spelling for a paired conjunction.
 */
export function baseFormsOf(partOfSpeech: string, language: string, cases: { caseName: string; word: string }[]): string[] {
    const base = plainBaseFormOf(partOfSpeech, language, cases);

    if (!base) return [];

    if (partOfSpeech === 'Conjunction') {
        const suffix = LANGUAGE_SUFFIX[language];
        const first = base;
        const second = valueOf(cases, `secondPart${suffix}`);
        if (valueOf(cases, `correlative${suffix}`) === 'true' && second) {
            return PAIR_SEPARATORS.map((separator) => `${first}${separator}${second}`);
        }
    }
    return [base];
}
