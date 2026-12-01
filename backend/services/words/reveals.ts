/**
 * "Show anyway": the followed words that a user chose to see although an own word matches them
 * (table `followed_word_reveals`; .context/plans/word-intake-2-follow-clone.md, FC-9 and FC-24).
 * A choice lasts until the user takes it back, or ends the follow. The hiding rule that reads it is in
 * `hiding.ts`. This file loads no controller, so `tagController.ts` can use it.
 */

import type { MeaningExecutor } from '../dictionary/meaning';

const { and, eq, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { followedWordReveals, tagWords, userFollowingTags }: typeof import('../../src/db/schema') = require('../../src/db/schema');

/** The words that the user chose to see again. */
export async function revealedIds(executor: MeaningExecutor, userId: string): Promise<Set<string>> {
    const rows = await executor
        .select({ wordId: followedWordReveals.wordId })
        .from(followedWordReveals)
        .where(eq(followedWordReveals.userId, userId));
    return new Set(rows.map((row) => row.wordId));
}

/** Stores the choice. A second call changes nothing. */
export async function addReveal(executor: MeaningExecutor, userId: string, wordId: string): Promise<void> {
    await executor.insert(followedWordReveals).values({ userId, wordId }).onConflictDoNothing();
}

/** Takes the choice back. With no choice it changes nothing. */
export async function removeReveal(executor: MeaningExecutor, userId: string, wordId: string): Promise<void> {
    await executor
        .delete(followedWordReveals)
        .where(and(eq(followedWordReveals.userId, userId), eq(followedWordReveals.wordId, wordId)));
}

/**
 * Ends the user's follow of a tag and removes the user's choices for the words of that tag. A word that
 * is also on another tag that the user follows keeps its choice. Without a follow nothing changes.
 * Give a transaction: the two deletes belong together.
 */
export async function endFollow(executor: MeaningExecutor, userId: string, tagId: string): Promise<void> {
    const ended = await executor
        .delete(userFollowingTags)
        .where(and(eq(userFollowingTags.tagId, tagId), eq(userFollowingTags.followerUserId, userId)))
        .returning({ tagId: userFollowingTags.tagId });
    if (ended.length === 0) return;

    // The follow of this tag is gone, so "another followed tag" is any follow that is left.
    await executor.delete(followedWordReveals).where(and(
        eq(followedWordReveals.userId, userId),
        sql`${followedWordReveals.wordId} IN (SELECT ${tagWords.wordId} FROM ${tagWords} WHERE ${tagWords.tagId} = ${tagId})`,
        sql`NOT EXISTS (
            SELECT 1 FROM ${tagWords}
              JOIN ${userFollowingTags} ON ${userFollowingTags.tagId} = ${tagWords.tagId}
             WHERE ${userFollowingTags.followerUserId} = ${userId} AND ${tagWords.wordId} = ${followedWordReveals.wordId})`,
    ));
}
