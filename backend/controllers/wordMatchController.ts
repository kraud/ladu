/**
 * "Does the user already have this word?" (.context/features/word-intake.md, DM-10).
 * The comparison is in services/words/matcher.ts. Route usage is declared in ../routes/wordRoutes.js.
 */


const { db }: typeof import('../src/db') = require('../src/db');
const { draftMeaning, isPickedMeaning, meaningOf }: typeof import('../services/dictionary/meaning') = require('../services/dictionary/meaning');
const { findMatches, isMatchTranslations, toMatchResponse, MAX_MATCHES }: typeof import('../services/words/matcher') = require('../services/words/matcher');
const { BASE_FORM_CASES }: typeof import('../lib/baseForms') = require('../lib/baseForms');
const { isUuid }: typeof import('../services/exercises') = require('../services/exercises');
const { oldestCopiesOf }: typeof import('../services/words/copies') = require('../services/words/copies');
const { getWordsIdFromFollowedTagsByUserId } = require('./tagController.ts');
const asyncHandler = require('express-async-handler');

/** The words of the followed tags that the user has no copy of: a copy is already an own word. */
async function followedWordIdsWithoutCopy(userId: string): Promise<string[]> {
    const followed: string[] = await getWordsIdFromFollowedTagsByUserId(userId);
    if (followed.length === 0) return [];
    const copies = await oldestCopiesOf(db, userId, followed);
    return followed.filter((id) => !copies.has(id));
}

// @desc    The words that a draft duplicates: the user's own, and with `includeFollowed` those of followed
//          tags too. Each match says its `source`. The draft can be incomplete.
// @route   POST /api/words/matches
// @access  Private
const findWordMatches = asyncHandler(async (req: any, res: any) => {
    const { partOfSpeech, translations, excludeWordId, includeFollowed } = req.body ?? {};
    if (
        typeof partOfSpeech !== 'string' || !Object.hasOwn(BASE_FORM_CASES, partOfSpeech)
        || !isMatchTranslations(translations)
        || (excludeWordId !== undefined && !isUuid(excludeWordId))
        || (includeFollowed !== undefined && typeof includeFollowed !== 'boolean')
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
    const followedWordIds = includeFollowed ? await followedWordIdsWithoutCopy(req.user.id) : [];
    const [{ matches }] = await findMatches(
        db,
        req.user.id,
        [{ partOfSpeech, translations, meaning }],
        { excludeWordIds: excludeWordId ? [excludeWordId] : [], followedWordIds },
    );
    const followed = new Set(followedWordIds);
    const answer = matches.map((match) => ({
        ...toMatchResponse(match),
        source: followed.has(match.word.id) ? 'followed' : 'own',
    }));
    // Own words first ("you have it" says more than "a tag that you follow has it"); else the matcher's order.
    answer.sort((a, b) => Number(a.source === 'followed') - Number(b.source === 'followed'));
    res.status(200).json({ matches: answer.slice(0, MAX_MATCHES) });
});

module.exports = { findWordMatches };
