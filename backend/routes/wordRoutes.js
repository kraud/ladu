const express = require('express')
const router = express.Router()
const {
    getWords, setWord, updateWord, deleteWord, getWordsSimplified, getWordById, filterWordByAnyTranslation,
    deleteManyWords, getWordsByFollowedTag, cloneWord, setWordMeaning
} = require('../controllers/wordController.ts')
const {saveWordBatch} = require('../controllers/intakeController.ts')
const {findWordMatches} = require('../controllers/wordMatchController.ts')
const {getMergePreview, previewDraftMerge, mergeWordsHandler} = require('../controllers/wordMergeController.ts')
const {getMergeQueue, mergeQueuedPairs, dismissQueuePair} = require('../controllers/mergeQueueController.ts')
const {revealWord, hideWordAgain} = require('../controllers/followHidingController.ts')
const {protect} = require('../middleware/authMiddleware.ts')

router.get('/', protect, getWords)

router.get('/getWordsRelatedToFollowedTag', protect, getWordsByFollowedTag)

router.get('/simple', protect, getWordsSimplified)

router.get('/searchWord', protect, filterWordByAnyTranslation)

// Before '/:id': else Express reads "merge-preview" and "merge-queue" as a word id.
router.get('/merge-preview', protect, getMergePreview)
// A merge with a word that is not saved yet (a word of a pasted list).
router.post('/merge-preview', protect, previewDraftMerge)
router.get('/merge-queue', protect, getMergeQueue)
router.post('/merge-queue/merge', protect, mergeQueuedPairs)
router.delete('/merge-queue/:id', protect, dismissQueuePair)

router.get('/:id', protect, getWordById)

router.post('/', protect, setWord)

// Many words with one tag (word intake).
router.post('/batch', protect, saveWordBatch)

router.post('/matches', protect, findWordMatches)

router.post('/merge', protect, mergeWordsHandler)

router.post('/:id/clone', protect, cloneWord)
router.post('/:id/reveal', protect, revealWord)
router.delete('/:id/reveal', protect, hideWordAgain)

router.put('/:id', protect, updateWord)
router.put('/:id/meaning', protect, setWordMeaning)

// NB! order of delete is important! if reversed, the path always matches for deleteWord, and we can't deleteMany
router.delete('/deleteMany', protect, deleteManyWords)
router.delete('/:id', protect, deleteWord)

module.exports = router