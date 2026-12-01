/**
 * The follower's side of follow hiding: "show anyway" and "hide again" for a followed word, and the
 * hidden words of a followed tag (.context/plans/word-intake-2-follow-clone.md, FC-8 to FC-10). The rule
 * is in services/words/hiding.ts. Routes: ../routes/wordRoutes.js and ../routes/tagRoutes.js.
 */

const { db }: typeof import('../src/db') = require('../src/db');
const { tags, userFollowingTags, words }: typeof import('../src/db/schema') = require('../src/db/schema');
const { and, eq } = require('drizzle-orm');
const { isUuid }: typeof import('../services/exercises') = require('../services/exercises');
const { hidingOfTag }: typeof import('../services/words/hiding') = require('../services/words/hiding');
const { loadBaseForms }: typeof import('../services/words/matcher') = require('../services/words/matcher');
const { addReveal, removeReveal }: typeof import('../services/words/reveals') = require('../services/words/reveals');
const { displayFormsOf }: typeof import('../lib/baseForms') = require('../lib/baseForms');
const { canViewTag, getWordsIdFromFollowedTagsByUserId } = require('./tagController.ts');
const asyncHandler = require('express-async-handler');

/** Refuses the request unless `:id` is a word of another user on a tag that the user follows and can view. */
const assertFollowedWord = async (req: any, res: any): Promise<string> => {
    const { id } = req.params;
    const [word] = isUuid(id) ? await db.select({ userId: words.userId }).from(words).where(eq(words.id, id)).limit(1) : [];
    if (word?.userId === req.user.id) {
        res.status(400);
        throw new Error('You already own this word');
    }
    // A word that the user cannot reach answers like a word that does not exist.
    if (!word || !(await getWordsIdFromFollowedTagsByUserId(req.user.id)).includes(id)) {
        res.status(404);
        throw new Error('Word not found');
    }
    return id;
};

// @desc    Show a followed word although an own word matches it. Idempotent.
// @route   POST /api/words/:id/reveal
// @access  Private
const revealWord = asyncHandler(async (req: any, res: any) => {
    await addReveal(db, req.user.id, await assertFollowedWord(req, res));
    res.status(204).end();
});

// @desc    Hide a revealed word again. Idempotent.
// @route   DELETE /api/words/:id/reveal
// @access  Private
const hideWordAgain = asyncHandler(async (req: any, res: any) => {
    await removeReveal(db, req.user.id, await assertFollowedWord(req, res));
    res.status(204).end();
});

// @desc    The words of a followed tag that are hidden for the user, and those shown anyway.
// @route   GET /api/tags/:id/hidden-words
// @access  Private (a follower of the tag)
const getHiddenWords = asyncHandler(async (req: any, res: any) => {
    const { id } = req.params;
    const [tag] = isUuid(id) ? await db.select().from(tags).where(eq(tags.id, id)).limit(1) : [];
    const [follow] = tag
        ? await db.select({ tagId: userFollowingTags.tagId }).from(userFollowingTags)
            .where(and(eq(userFollowingTags.tagId, tag.id), eq(userFollowingTags.followerUserId, req.user.id)))
            .limit(1)
        : [];
    // The rule of `getTagById`: without a follow, a tag that the user cannot view does not exist.
    if (!tag || (!follow && !(await canViewTag(tag, req.user.id)))) {
        res.status(404);
        throw new Error('Tag not found');
    }
    if (!follow) {
        res.status(403);
        throw new Error('You do not follow this tag');
    }

    // A followed tag that turned Private gives two empty lists (decision O-6).
    const { hidden, shownAnyway } = await hidingOfTag(db, req.user.id, tag.id);
    const ids = [...hidden, ...shownAnyway].flatMap(({ wordId, ownWordId }) => (ownWordId ? [wordId, ownWordId] : [wordId]));
    const loaded = ids.length > 0 ? await loadBaseForms(db, [...new Set(ids)]) : new Map();
    const toWord = (wordId: string) => {
        const word = loaded.get(wordId);
        return word ? { id: word.id, partOfSpeech: word.partOfSpeech, forms: displayFormsOf(word.partOfSpeech, word.translations) } : null;
    };
    // The older word first, so a reload keeps the order.
    const byAge = <T extends { wordId: string }>(rows: T[]): T[] => [...rows].sort((a, b) =>
        (loaded.get(a.wordId)?.createdAt.getTime() ?? 0) - (loaded.get(b.wordId)?.createdAt.getTime() ?? 0)
        || a.wordId.localeCompare(b.wordId));

    res.status(200).json({
        hidden: byAge(hidden).map(({ wordId, ownWordId, reason, strength }) =>
            ({ word: toWord(wordId), reason, ownWord: toWord(ownWordId), strength })),
        shownAnyway: byAge(shownAnyway).map(({ wordId, ownWordId }) =>
            ({ word: toWord(wordId), ownWord: ownWordId ? toWord(ownWordId) : null })),
    });
});

module.exports = { revealWord, hideWordAgain, getHiddenWords };
