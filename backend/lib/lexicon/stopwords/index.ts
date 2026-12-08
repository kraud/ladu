import type { LanguageName } from '../../languages';

const { LANGUAGE_INFO }: typeof import('../../languages') = require('../../languages');
const { searchKey }: typeof import('../searchKey') = require('../searchKey');
const { isNumberWord }: typeof import('./numbers') = require('./numbers');

/**
 * The stop words: the most common function words of a language (articles, pronouns, auxiliary
 * verbs, common prepositions and conjunctions) and the words for yes and no. The lists are written by us, one JSON file for
 * each language (named by its `wiktionary` code). They are not reviewed by a native speaker yet.
 * A learner rarely wants to save these words, so `extract` puts them in the "Common" group.
 */
const LISTS: Record<LanguageName, string[]> = {
    English: require('./en.json'),
    Spanish: require('./es.json'),
    German: require('./de.json'),
    Estonian: require('./et.json'),
    French: require('./fr.json'),
};

const SETS = Object.fromEntries(
    (Object.keys(LISTS) as LanguageName[]).map((language) => [language, new Set(LISTS[language].map(searchKey))]),
) as Record<LanguageName, Set<string>>;

/** True when `key` (a search key) is a stop word or a number word (`./numbers`) of the language. */
export function isStopWord(language: LanguageName, key: string): boolean {
    return SETS[language].has(key) || isNumberWord(language, key);
}

/** The file name of a language, for the tests. */
export const STOP_WORD_FILES: Record<LanguageName, string> = Object.fromEntries(
    (Object.keys(LANGUAGE_INFO) as LanguageName[]).map((language) => [language, `${LANGUAGE_INFO[language].wiktionary}.json`]),
) as Record<LanguageName, string>;
