/**
 * The word matcher: how strongly two words of one dictionary are the same concept. It is the one
 * matcher of word intake: steps 2 to 4 (follow and clone, pasted lists and text) call this file;
 * no other matcher (.context/plans/word-intake-roadmap.md, "Match strengths").
 *
 * - meaning:  both words have the same trusted meaning key.
 * - strong:   2 or more languages have the same base form, and no language conflicts.
 * - weak:     1 language has the same base form, and no language conflicts.
 * - conflict: a language that both words have has a different base form (walk / caminar against
 *             stroll / caminar). Two concepts that share a translation: not a duplicate.
 * - none:     no match.
 *
 * A key is trusted when its status is `chosen` or `inferred`. `inferred_tie` counts as no key,
 * because a tie can store the wrong sense (.context/plans/word-intake-1-duplicates-merge.md, DM-2).
 */

import type { MeaningStatus, MeaningTranslation } from '../dictionary/meaning';

const { searchKeysOf }: typeof import('../dictionary/meaning') = require('../dictionary/meaning');

export type MatchStrength = 'meaning' | 'strong' | 'weak' | 'conflict' | 'none';

/** What the matcher reads of a word. */
export interface MatchShape {
    partOfSpeech: string;
    meaning: { lemma: string; sense: string; status: MeaningStatus } | null;
    /** Language → the search keys of its base form; a language with no base form is absent. */
    forms: Map<string, string[]>;
}

export interface MatchResult {
    strength: MatchStrength;
    matchedLanguages: string[];
    conflictLanguages: string[];
}

export function matchShape(partOfSpeech: string, translations: MeaningTranslation[], meaning: MatchShape['meaning']): MatchShape {
    return { partOfSpeech, meaning, forms: new Map(searchKeysOf({ partOfSpeech, translations })) };
}

const trustedKey = ({ meaning }: MatchShape) => (meaning && meaning.status !== 'inferred_tie' ? meaning : null);

/** The strength of the match between two words. The language lists are in the order of `a`. */
export function classifyMatch(a: MatchShape, b: MatchShape): MatchResult {
    const matchedLanguages: string[] = [];
    const conflictLanguages: string[] = [];
    const result = (strength: MatchStrength): MatchResult => ({ strength, matchedLanguages, conflictLanguages });

    if (a.partOfSpeech !== b.partOfSpeech) return result('none');

    // A paired conjunction has several spellings: one in common is enough.
    for (const [language, keys] of a.forms) {
        const others = b.forms.get(language);
        if (!others) continue;
        const overlap = keys.some((key) => others.includes(key));
        (overlap ? matchedLanguages : conflictLanguages).push(language);
    }

    // Two trusted keys decide alone: the same text with two senses is a homograph.
    const first = trustedKey(a);
    const second = trustedKey(b);
    if (first && second) return result(first.lemma === second.lemma && first.sense === second.sense ? 'meaning' : 'none');

    if (conflictLanguages.length > 0) return result('conflict');
    if (matchedLanguages.length >= 2) return result('strong');
    return result(matchedLanguages.length === 1 ? 'weak' : 'none');
}
