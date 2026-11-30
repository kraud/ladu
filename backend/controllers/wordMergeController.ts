/**
 * Join two of the user's own words (.context/plans/word-intake-1-duplicates-merge.md, PR 1b).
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
    const toMergeWord = (word: WordResponse) => ({
        ...word,
        origin: origins.get(word.id) ?? null,
        practice: Object.fromEntries(word.translations.flatMap(({ id }) => {
            const entry = practice.get(id);
            return entry ? [[id, entry]] : [];
        })),
    });
    const tags = new Map<string, WordTagSummary>([...a.tags, ...b.tags].map((tag) => [tag.id, tag]));

    res.status(200).json({
        keptId: pickSurvivor(pair.a, pair.b).id,
        words: { a: toMergeWord(a), b: toMergeWord(b) },
        tags: [...tags.values()],
    });
});

// @desc    Join two words into the older one (the choices are in services/words/merge.ts)
// @route   POST /api/words/merge
// @access  Private
const mergeWordsHandler = asyncHandler(async (req: any, res: any) => {
    const keptId = await mergeWords(req.user.id, req.body ?? {}).catch(withStatus(res));
    res.status(200).json(await fetchWordWithRelations(keptId, req.user.id));
});

module.exports = { getMergePreview, mergeWordsHandler };
