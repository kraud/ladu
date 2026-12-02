/**
 * The words that wait for a merge after a tag clone. The rules are in services/words/mergeQueue.ts.
 * Route usage is declared in ../routes/wordRoutes.js.
 */

const { dismissPair, mergeQueued, queuePairs }: typeof import('../services/words/mergeQueue') = require('../services/words/mergeQueue');
const { withStatus }: typeof import('../lib/httpError') = require('../lib/httpError');
const asyncHandler = require('express-async-handler');

// @desc    The pairs that wait for a merge, with the practice history that a bulk merge would delete
// @route   GET /api/words/merge-queue?sourceTag=<tag id>|none
// @access  Private
const getMergeQueue = asyncHandler(async (req: any, res: any) => {
    res.status(200).json({ pairs: await queuePairs(req.user.id, req.query.sourceTag).catch(withStatus(res)) });
});

// @desc    Merge pairs, all or nothing, each keeping the tag's version or the user's version
//          Body: { items: [{ id, prefer: 'tag' | 'mine' } | { id, merge: { languages, clue?, origin? } }] }
// @route   POST /api/words/merge-queue/merge
// @access  Private
const mergeQueuedPairs = asyncHandler(async (req: any, res: any) => {
    res.status(200).json({ mergedCount: await mergeQueued(req.user.id, req.body?.items).catch(withStatus(res)) });
});

// @desc    "Not a duplicate": remove a pair and keep both words
// @route   DELETE /api/words/merge-queue/:id
// @access  Private
const dismissQueuePair = asyncHandler(async (req: any, res: any) => {
    await dismissPair(req.user.id, req.params.id).catch(withStatus(res));
    res.status(204).end();
});

module.exports = { getMergeQueue, mergeQueuedPairs, dismissQueuePair };
