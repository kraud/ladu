const express = require('express')
const router = express.Router()
const { lookup, suggest, translate, suggestSenses, senseOfKey, draft } = require('../controllers/dictionaryController.ts')
const { resolveIntake, draftIntake, extractIntake } = require('../controllers/intakeController.ts')
const { protect } = require('../middleware/authMiddleware.ts')

router.post('/draft', protect, draft)
router.post('/intake/resolve', protect, resolveIntake)
router.post('/intake/extract', protect, extractIntake)
router.post('/intake/drafts', protect, draftIntake)
// '/translate/:fromLanguage' must come before '/:language/:partOfSpeech' (it would match that path).
router.get('/translate/:fromLanguage', protect, suggestSenses)
// 'translate/sense/Noun' also fits the 3-segment lookup route '/:language/:partOfSpeech/:query': keep it above that one.
router.get('/translate/sense/:partOfSpeech', protect, senseOfKey)
router.get('/translate/:fromLanguage/:partOfSpeech/:query', protect, translate)
router.get('/:language/:partOfSpeech', protect, suggest)
router.get('/:language/:partOfSpeech/:query', protect, lookup)

module.exports = router
