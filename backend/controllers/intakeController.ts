/**
 * Word intake: many words at once (contract in ../services/intake/types.ts).
 * Route usage is declared in ../routes/dictionaryRoutes.js.
 */

import type { Batch } from '../services/intake/types';
import type { MeaningExecutor } from '../services/dictionary/meaning';

const asyncHandler = require('express-async-handler');
const { and, eq }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../src/db') = require('../src/db');
const { tags, tagWords }: typeof import('../src/db/schema') = require('../src/db/schema');
const { assertDemoRoom, assertDemoVisibility }: typeof import('../lib/demo') = require('../lib/demo');
const { HttpError }: typeof import('../lib/httpError') = require('../lib/httpError');
const { draftMeanings, meaningOf }: typeof import('../services/dictionary/meaning') = require('../services/dictionary/meaning');
const { findMatches }: typeof import('../services/words/matcher') = require('../services/words/matcher');
const { createWordInTx }: typeof import('../services/words/create') = require('../services/words/create');
const { lockWords, mergeInTransaction }: typeof import('../services/words/merge') = require('../services/words/merge');
const { TAG_VISIBILITIES, labelAlreadyUsedByAuthor, rethrowAsLabelConflict } = require('./tagController.ts');
const { parseIntakeItems, parseLanguages, parseBatch, parseExtractRequest }: typeof import('../services/intake/types') = require('../services/intake/types');
const { extractWords }: typeof import('../services/intake/extract') = require('../services/intake/extract');
const { resolveItems }: typeof import('../services/intake/resolve') = require('../services/intake/resolve');
const { buildDrafts }: typeof import('../services/intake/drafts') = require('../services/intake/drafts');
const { parseDraftItems }: typeof import('../services/intake/types') = require('../services/intake/types');

// @desc    The parts of speech, sense groups and best guess of up to 100 words in one language. Reads only
//          (a POST because of the body).
// @route   POST /api/dictionary/intake/resolve
//          body { language, targetLanguages: [<account language>], items: [{ text, partOfSpeech?, meaning?, context?, baseForm?: true }] }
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

// @desc    The words of a text (1 to 5,000 characters) in one account language: one row for each base form
//          (or each form with 2 or more base forms, or none), with its forms, count, first sentence,
//          candidates and group (common, not-found, owned, new). Reads only (a POST because of the body).
// @route   POST /api/dictionary/intake/extract
//          body { language, text }
// @access  Private
// @returns 200 { rows: [ExtractRow] (text order), tokens: [{ start, end, rowId }] (every word, text order) }   400 "Invalid extract request"
const extractIntake = asyncHandler(async (req: any, res: any) => {
    const parsed = parseExtractRequest(req.body, req.user.languages ?? []);
    if (!parsed) {
        res.status(400);
        throw new Error('Invalid extract request');
    }
    res.status(200).json(await extractWords(req.user.id, parsed.language, parsed.text));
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

const NOT_OWN_TAG = 'User not authorized to apply one or more of these tags';

/** The checks of a new tag that need no write, as POST /api/tags makes them. */
async function assertNewTag(req: any, res: any, { label, visibility }: { label: string; visibility: string }): Promise<void> {
    const fail = (status: number, message: string): never => {
        res.status(status);
        throw new Error(message);
    };
    if (!label) fail(400, 'Please specify label for tag');
    if (!TAG_VISIBILITIES.includes(visibility)) fail(400, 'Invalid visibility status');
    assertDemoVisibility(req.user, visibility, res);
    if (await labelAlreadyUsedByAuthor(label, req.user.id)) fail(409, 'You already have a tag with this label.');
}

/** The tag of the batch inside the transaction: the user's own tag, a new tag, or none. */
async function batchTag(tx: MeaningExecutor, userId: string, tag: Batch['tag']): Promise<{ id: string; label: string } | null> {
    if (!tag) return null;
    const columns = { id: tags.id, label: tags.label };
    if ('id' in tag) {
        const [own] = await tx.select(columns).from(tags).where(and(eq(tags.id, tag.id), eq(tags.authorId, userId)));
        if (!own) throw new HttpError(403, NOT_OWN_TAG);
        return own;
    }
    const [created] = await tx.insert(tags).values({ authorId: userId, label: tag.label, visibility: tag.visibility as 'Private' }).returning(columns);
    return created;
}

/**
 * Adds the tag to the best matching own word of each skipped row (PL-17, as FC-14) and answers how many
 * words got it. Call it before the inserts, so that it never finds a word of this batch.
 */
async function linkMatchedWords(tx: MeaningExecutor, userId: string, tagId: string, skipped: Batch['items']): Promise<number> {
    if (skipped.length === 0) return 0;
    const meanings = await draftMeanings(tx, skipped.map(({ partOfSpeech, translations, meaning }) => ({ partOfSpeech, translations, picked: meaning })));
    const matched = await findMatches(tx, userId, skipped.map(({ partOfSpeech, translations }, i) =>
        ({ partOfSpeech, translations, meaning: meaningOf(meanings[i]) })));
    const wordIds = [...new Set(matched.flatMap(({ matches }) => (matches[0] ? [matches[0].word.id] : [])))];
    if (wordIds.length === 0) return 0;
    const linked = await tx.insert(tagWords).values(wordIds.map((wordId) => ({ tagId, wordId }))).onConflictDoNothing().returning();
    return linked.length;
}

// @desc    Save many words with one tag, in one transaction: all of the request or nothing.
// @route   POST /api/words/batch   (body limit 1 MB, app.js)
//          body { tag?: { id } | { label, visibility }, linkMatches?: boolean,
//                 items: [{ partOfSpeech, translations, meaning?, clue?, decision: 'add' | 'skip' | 'merge',
//                           mergeWith?, merge?: { languages, clue?, origin? } }] }  (1 to 100)
//          `merge`: the new word goes into the own word `mergeWith`, as POST /api/words/merge (a: own, b: new)
// @access  Private
// @returns 200 { saved: [{ index, wordId }] (the added words), skipped, mergedCount, linkedCount, tag: { id, label } | null }
//          400 "Invalid batch request" | "Invalid meaning" | "Item <index>: <problem>" | a tag rule;
//          403 another user's tag or word, or a demo limit; 404 a word to merge into is gone;
//          409 the tag label is used
const saveWordBatch = asyncHandler(async (req: any, res: any) => {
    const batch = parseBatch(req.body);
    if (batch === null || batch === 'meaning') {
        res.status(400);
        throw new Error(batch === null ? 'Invalid batch request' : 'Invalid meaning');
    }
    const { items, tag, linkMatches } = batch;
    if (tag && 'label' in tag) await assertNewTag(req, res, tag);

    const userId: string = req.user.id;
    const adds = items.filter((item) => item.decision === 'add').length;
    try {
        const result = await db.transaction(async (tx) => {
            await assertDemoRoom(tx, req.user, { words: adds, tags: tag && 'label' in tag ? 1 : 0 }, res);
            const saveTag = await batchTag(tx, userId, tag);
            const linkedCount = saveTag && linkMatches
                ? await linkMatchedWords(tx, userId, saveTag.id, items.filter((item) => item.decision === 'skip'))
                : 0;

            // All the words to merge into, in id order: two batches then cannot wait for each other.
            const targets = items.flatMap((item) => (item.mergeWith ? [item.mergeWith] : []));
            if (targets.length > 0) await lockWords(tx, targets);

            const saved: { index: number; wordId: string }[] = [];
            let mergedCount = 0;
            for (const [index, item] of items.entries()) {
                if (item.decision === 'skip') continue;
                try {
                    const wordId = await createWordInTx(tx, userId, { ...item, tagIds: saveTag ? [saveTag.id] : [] });
                    if (item.decision === 'merge') {
                        // The own word is older, so it stays; the new one goes into it, with its tag.
                        await mergeInTransaction(tx, userId, { ...item.merge, a: item.mergeWith, b: wordId });
                        mergedCount += 1;
                    } else saved.push({ index, wordId });
                } catch (error) {
                    if (error instanceof HttpError) throw new HttpError(error.status, `Item ${index}: ${error.message}`);
                    throw error;
                }
            }
            const skipped = items.filter((item) => item.decision === 'skip').length;
            return { saved, skipped, mergedCount, linkedCount, tag: saveTag };
        });
        res.status(200).json(result);
    } catch (error) {
        if (error instanceof HttpError) res.status(error.status);
        // Two requests can create the same label at once: the unique index answers the second one.
        rethrowAsLabelConflict(res, error);
    }
});

module.exports = { resolveIntake, draftIntake, extractIntake, saveWordBatch };
