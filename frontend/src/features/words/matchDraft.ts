/**
 * What the duplicate check sends, and when a change of the form needs a new check
 * (.context/plans/word-intake-1-duplicates-merge.md, O-3): the whole draft is compared, so the
 * frontend needs no copy of the server's list of base-form cases.
 */
import type { WordMatchesBody } from './types';

/** The part of a draft that the check reads. `undefined` while no field of a translation is filled. */
export function matchesBody({ partOfSpeech, translations, meaning }: WordMatchesBody): WordMatchesBody | undefined {
    const filled = translations
        .map(({ language, cases }) => ({
            language,
            cases: cases.filter(({ word }) => word.trim() !== '').map(({ caseName, word }) => ({ caseName, word })),
        }))
        .filter(({ cases }) => cases.length > 0);
    if (filled.length === 0) return undefined;
    return {
        partOfSpeech,
        translations: filled,
        ...(meaning ? { meaning: { lemma: meaning.lemma, sense: meaning.sense } } : {}),
    };
}

/** Equal for two drafts that get the same answer: outer spaces and capital letters do not count. */
export function comparableDraft({ translations, ...rest }: WordMatchesBody): string {
    return JSON.stringify({
        ...rest,
        translations: translations.map(({ language, cases }) => ({
            language,
            cases: cases.map(({ caseName, word }) => ({ caseName, word: word.trim().toLowerCase() })),
        })),
    });
}
