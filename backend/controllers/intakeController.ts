/**
 * Word intake: many words at once (contract in ../services/intake/types.ts).
 * Route usage is declared in ../routes/dictionaryRoutes.js.
 */

const asyncHandler = require('express-async-handler');
const { parseIntakeItems, parseLanguages }: typeof import('../services/intake/types') = require('../services/intake/types');
const { resolveItems }: typeof import('../services/intake/resolve') = require('../services/intake/resolve');
const { buildDrafts }: typeof import('../services/intake/drafts') = require('../services/intake/drafts');
const { parseDraftItems }: typeof import('../services/intake/types') = require('../services/intake/types');

// @desc    The parts of speech, sense groups and best guess of up to 50 words in one language. Reads only
//          (a POST because of the body).
// @route   POST /api/dictionary/intake/resolve
//          body { language, targetLanguages: [<account language>], items: [{ text, partOfSpeech?, meaning?, context? }] }
// @access  Private
// @returns 200 { items: [ResolvedItem] } (same order)   400 "Invalid intake request"
const resolveIntake = asyncHandler(async (req: any, res: any) => {
    const { language, targetLanguages, items } = req.body ?? {};
    const languages = parseLanguages(language, targetLanguages, req.user.languages ?? []);
    const parsed = parseIntakeItems(items);
    if (!languages || !parsed) {
        res.status(400);
        throw new Error('Invalid intake request');
    }
    res.status(200).json({ items: await resolveItems(languages.language, languages.targetLanguages, parsed) });
});

// @desc    For the chosen meaning of each row: the forms per language, what stops a save, and the user's own
//          words that it duplicates. Reads only (a POST because of the body).
// @route   POST /api/dictionary/intake/drafts
//          body { items: [{ partOfSpeech, meaning?: { lemma, sense }, picks: [{ language, word, gender? }], ekilexFor?: 'Estonian' }] }
// @access  Private
// @returns 200 { items: [{ translations, problems: { <language | _word>: [string] }, complete, matches }] } (same order)
//          400 "Invalid intake request"
const draftIntake = asyncHandler(async (req: any, res: any) => {
    const items = parseDraftItems(req.body?.items);
    if (!items) {
        res.status(400);
        throw new Error('Invalid intake request');
    }
    res.status(200).json({ items: await buildDrafts(req.user.id, items) });
});

module.exports = { resolveIntake, draftIntake };
