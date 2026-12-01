const express = require('express')
const router = express.Router()
const {
    getWords, setWord, updateWord, deleteWord, getWordsSimplified, getWordById, filterWordByAnyTranslation,
    deleteManyWords, getWordsByFollowedTag, cloneWord, setWordMeaning
} = require('../controllers/wordController.ts')
const {findWordMatches} = require('../controllers/wordMatchController.ts')
const {getMergePreview, mergeWordsHandler} = require('../controllers/wordMergeController.ts')
const {revealWord, hideWordAgain} = require('../controllers/followHidingController.ts')
const {protect} = require('../middleware/authMiddleware.ts')

router.get('/', protect, getWords)

router.get('/getWordsRelatedToFollowedTag', protect, getWordsByFollowedTag)

router.get('/simple', protect, getWordsSimplified)

router.get('/searchWord', protect, filterWordByAnyTranslation)

// Before '/:id': else Express reads "merge-preview" as a word id.
router.get('/merge-preview', protect, getMergePreview)

router.get('/:id', protect, getWordById)

router.post('/', protect, setWord)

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