/**
 * "Does the user already have this word?" (.context/plans/word-intake-1-duplicates-merge.md, DM-10).
 * The comparison is in services/words/matcher.ts. Route usage is declared in ../routes/wordRoutes.js.
 */

import type { MeaningTranslation } from '../services/dictionary/meaning';
import type { WordMatch } from '../services/words/matcher';

const { db }: typeof import('../src/db') = require('../src/db');
const { draftMeaning, isPickedMeaning, meaningOf }: typeof import('../services/dictionary/meaning') = require('../services/dictionary/meaning');
const { findMatches }: typeof import('../services/words/matcher') = require('../services/words/matcher');
const { BASE_FORM_CASES, baseFormsOf }: typeof import('../lib/baseForms') = require('../lib/baseForms');
const { LANGUAGE_NAMES }: typeof import('../lib/languages') = require('../lib/languages');
const { isUuid }: typeof import('../services/exercises') = require('../services/exercises');
const asyncHandler = require('express-async-handler');

/** The most duplicates one answer lists. */
const MAX_MATCHES = 5;

const isCase = (value: any): boolean => typeof value?.caseName === 'string' && typeof value.word === 'string';

const isTranslation = (value: any): value is MeaningTranslation =>
    (LANGUAGE_NAMES as string[]).includes(value?.language) && Array.isArray(value.cases) && value.cases.every(isCase);

const isDraftTranslations = (value: unknown): value is MeaningTranslation[] =>
    Array.isArray(value) && value.length <= LANGUAGE_NAMES.length && value.every(isTranslation);

/** A match as the API sends it. `forms` is text to show: the first spelling of each base form. */
const toResponse = ({ word, strength, matchedLanguages }: WordMatch) => ({
    word: {
        id: word.id,
        partOfSpeech: word.partOfSpeech,
        forms: Object.fromEntries(word.translations.flatMap(({ language, cases }) => {
            const [form] = baseFormsOf(word.partOfSpeech, language, cases);
            return form ? [[language, form]] : [];
        })),
        meaning: word.meaning,
    },
    strength,
    matchedLanguages,
});

// @desc    The user's own words that a draft duplicates. The draft can be incomplete.
// @route   POST /api/words/matches
// @access  Private
const findWordMatches = asyncHandler(async (req: any, res: any) => {
    const { partOfSpeech, translations, excludeWordId } = req.body ?? {};
    if (
        typeof partOfSpeech !== 'string' || !Object.hasOwn(BASE_FORM_CASES, partOfSpeech)
        || !isDraftTranslations(translations)
        || (excludeWordId !== undefined && !isUuid(excludeWordId))
    ) {
        res.status(400);
        throw new Error('Invalid draft');
    }
    // The sense picked in "Start from a word"; optional.
    const picked = req.body.meaning ?? undefined;
    if (picked !== undefined && !isPickedMeaning(picked)) {
        res.status(400);
        throw new Error('Invalid meaning');
    }

    const meaning = meaningOf(await draftMeaning(db, partOfSpeech, translations, picked));
    const [{ matches }] = await findMatches(
        db,
        req.user.id,
        [{ partOfSpeech, translations, meaning }],
        { excludeWordIds: excludeWordId ? [excludeWordId] : [] },
    );
    res.status(200).json({ matches: matches.slice(0, MAX_MATCHES).map(toResponse) });
});

module.exports = { findWordMatches };
