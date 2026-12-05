const express = require('express')
const router = express.Router()
const {
    listTags, getTagById,
    createTag, updateTag, deleteTag,
    followTag, unfollowTag,
    linkTagsToWords, unlinkTagsFromWords,
    getClonePreview, getCloneMergePreview, cloneTag, shareTag,
} = require('../controllers/tagController.ts')
const {getHiddenWords} = require('../controllers/followHidingController.ts')
const {protect} = require('../middleware/authMiddleware.ts')

// Literal-segment routes before the `/:id` family, so `/links` etc. can
// never be swallowed by a param route.
router.get('/', protect, listTags)
router.post('/', protect, createTag)
router.post('/links', protect, linkTagsToWords)
router.post('/links/remove', protect, unlinkTagsFromWords)

router.get('/:id', protect, getTagById)
router.patch('/:id', protect, updateTag)
router.delete('/:id', protect, deleteTag)
router.get('/:id/hidden-words', protect, getHiddenWords)
router.post('/:id/follow', protect, followTag)
router.delete('/:id/follow', protect, unfollowTag)
router.get('/:id/clone-preview', protect, getClonePreview)
router.get('/:id/clone-merge-preview', protect, getCloneMergePreview)
router.post('/:id/clone', protect, cloneTag)
router.post('/:id/share', protect, shareTag)

module.exports = router
