/**
 * Join two of the user's own words (.context/features/word-intake.md, "Merge").
 * The rules are in services/words/merge.ts. Route usage is declared in ../routes/wordRoutes.js.
 */

import type { MergeWordRow } from '../services/words/merge';
import type { WordResponse, WordTagSummary } from '../services/wordService';
import type { Modifier } from '../services/exercises/types';

const { and, eq, inArray }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../src/db') = require('../src/db');
const { exercisePerformances, users }: typeof import('../src/db/schema') = require('../src/db/schema');
const { loadMergePair, mergeWords, pickSurvivor }: typeof import('../services/words/merge') = require('../services/words/merge');
const { fetchWordWithRelations, fetchWordsWithRelations }: typeof import('../services/wordService') = require('../services/wordService');
const { assertValidWord }: typeof import('../lib/wordRules') = require('../lib/wordRules');
const { capitalizeGermanNouns }: typeof import('../lib/germanNouns') = require('../lib/germanNouns');
const { isUuid }: typeof import('../services/exercises') = require('../services/exercises');
const { words }: typeof import('../src/db/schema') = require('../src/db/schema');
const { withStatus }: typeof import('../lib/httpError') = require('../lib/httpError');
const asyncHandler = require('express-async-handler');

/** This user's practice of one translation, as stored at the last practice (no new calculation). */
interface MergePractice {
    knowledge: number | null;
    lastPracticed: Date | null;
    /** `Mastered` or `Revise`: Practice scores these, not the knowledge value. */
    modifier: Modifier | null;
}

/** Where a cloned word came from; null for a word that is not a clone. */
const originsOf = async (rows: MergeWordRow[]) => {
    const creatorIds = rows.flatMap((row) => (row.isCloned && row.originalCreatorId ? [row.originalCreatorId] : []));
    const creators = creatorIds.length > 0
        ? await db.select({ id: users.id, username: users.username }).from(users).where(inArray(users.id, creatorIds))
        : [];
    const names = new Map(creators.map((creator) => [creator.id, creator.username]));
    return new Map(rows.map((row) => [row.id, row.isCloned
        ? {
            sourceWordId: row.sourceWordId,
            originalCreatorId: row.originalCreatorId,
            originalCreatorName: names.get(row.originalCreatorId ?? '') ?? null,
        }
        : null]));
};

/** This user's practice, by translation id. A translation that was never practised has no entry. */
const practiceOf = async (userId: string, translationIds: string[]) => {
    const rows = translationIds.length > 0
        ? await db
            .select()
            .from(exercisePerformances)
            .where(and(eq(exercisePerformances.userId, userId), inArray(exercisePerformances.translationId, translationIds)))
        : [];
    return new Map(rows.map((row): [string, MergePractice] => [row.translationId, {
        knowledge: row.averageTranslationKnowledge,
        lastPracticed: row.lastDateModifiedTranslation,
        modifier: row.performanceModifier as Modifier | null,
    }]));
};

/** One saved word of the merge screen. */
const toMergeWord = (word: WordResponse, origins: Awaited<ReturnType<typeof originsOf>>, practice: Awaited<ReturnType<typeof practiceOf>>) => ({
    ...word,
    origin: origins.get(word.id) ?? null,
    practice: Object.fromEntries(word.translations.flatMap(({ id }) => {
        const entry = practice.get(id);
        return entry ? [[id, entry]] : [];
    })),
});

// @desc    Both words of a merge, with what the user needs to choose; changes nothing
// @route   GET /api/words/merge-preview?a=&b=
// @access  Private
const getMergePreview = asyncHandler(async (req: any, res: any) => {
    const pair = await loadMergePair(db, req.user.id, req.query.a, req.query.b).catch(withStatus(res));
    const found: WordResponse[] = await fetchWordsWithRelations([pair.a.id, pair.b.id], req.user.id);
    const a = found.find((word) => word.id === pair.a.id);
    const b = found.find((word) => word.id === pair.b.id);
    // A word that was deleted after the check.
    if (!a || !b) {
        res.status(404);
        throw new Error('Word not found');
    }

    const [origins, practice] = await Promise.all([
        originsOf([pair.a, pair.b]),
        practiceOf(req.user.id, [...a.translations, ...b.translations].map((translation) => translation.id)),
    ]);
    const tags = new Map<string, WordTagSummary>([...a.tags, ...b.tags].map((tag) => [tag.id, tag]));

    res.status(200).json({
        keptId: pickSurvivor(pair.a, pair.b).id,
        words: { a: toMergeWord(a, origins, practice), b: toMergeWord(b, origins, practice) },
        tags: [...tags.values()],
    });
});

// @desc    The merge screen for a word of the user and a word that is not saved yet; changes nothing
// @route   POST /api/words/merge-preview
//          body { a: <own word id>, draft: { partOfSpeech, translations, clue? } }
// @access  Private
// @returns 200 the shape of GET /api/words/merge-preview; `b` is the draft (translation ids `draft-<language>`,
//          no practice, tags or origin) and `keptId` is `a`.
//          400 "Invalid merge request" | a word rule | "Words have different parts of speech"; 403; 404
const previewDraftMerge = asyncHandler(async (req: any, res: any) => {
    const fail = (status: number, message: string): never => {
        res.status(status);
        throw new Error(message);
    };
    const { a: id, draft } = req.body ?? {};
    const { partOfSpeech, translations, clue } = draft ?? {};
    if (!isUuid(id) || !Array.isArray(translations) || (clue !== undefined && typeof clue !== 'string')) fail(400, 'Invalid merge request');
    try {
        assertValidWord(partOfSpeech, translations);
    } catch (error) {
        withStatus(res)(error);
    }

    const [row]: MergeWordRow[] = await db.select().from(words).where(eq(words.id, id));
    if (!row) fail(404, 'Word not found');
    if (row.userId !== req.user.id) fail(403, 'User not authorized');
    if (row.partOfSpeech !== partOfSpeech) fail(400, 'Words have different parts of speech');
    const [own]: WordResponse[] = await fetchWordsWithRelations([row.id], req.user.id);
    if (!own) fail(404, 'Word not found');

    const [origins, practice] = await Promise.all([
        originsOf([row]),
        practiceOf(req.user.id, own.translations.map((translation) => translation.id)),
    ]);
    res.status(200).json({
        keptId: row.id,
        words: {
            a: toMergeWord(own, origins, practice),
            b: {
                id: 'draft',
                partOfSpeech,
                clue: clue ?? null,
                // As the save writes them.
                translations: capitalizeGermanNouns(partOfSpeech, translations).map(({ language, cases }: any) =>
                    ({ id: `draft-${language}`, language, cases })),
                tags: [],
                origin: null,
                practice: {},
            },
        },
        tags: own.tags,
    });
});

// @desc    Join two words into the older one (the choices are in services/words/merge.ts)
// @route   POST /api/words/merge
// @access  Private
const mergeWordsHandler = asyncHandler(async (req: any, res: any) => {
    const keptId = await mergeWords(req.user.id, req.body ?? {}).catch(withStatus(res));
    res.status(200).json(await fetchWordWithRelations(keptId, req.user.id));
});

module.exports = { getMergePreview, previewDraftMerge, mergeWordsHandler };
