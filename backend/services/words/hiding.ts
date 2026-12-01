/**
 * Follow hiding: which followed words the user already has, so the lists do not show them
 * (.context/plans/word-intake-2-follow-clone.md, FC-3). A followed word is hidden for one of two reasons:
 *
 * - copy:  the user has a copy of it (`words.source_word_id`). The oldest copy is named.
 * - match: an own word matches it with `meaning` or `strong` (services/words/matcher.ts). The best
 *          match is named. A `weak` or `conflict` result never hides a word.
 *
 * A word with a copy reports `copy` only. Own words are never hidden. Nothing is stored except the
 * reveals ("Show anyway"), which turn off the match rule only: all else is computed on each call. A
 * tag that the user cannot view now gives no words (.context/features/tags.md, D9).
 *
 * The word list, the Practice pool and the dashboard coverage use `notHiddenByOwnCopy` (the copy rule,
 * in SQL) together with `matchHiddenIds` and `notHiddenByMatch`. Where a list shows the hidden words
 * anyway (a Tags filter, `owner=others`, the tag page), the caller decides that.
 */

import type { SQL } from 'drizzle-orm';
import type { MeaningExecutor } from '../dictionary/meaning';

const { and, asc, eq, inArray, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { tags, tagWords, words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { findOwnMatchesOf }: typeof import('./matcher') = require('./matcher');
const { canViewTag, getWordsIdFromFollowedTagsByUserId } = require('../../controllers/tagController.ts');

export interface HiddenWord {
    wordId: string;
    reason: 'copy' | 'match';
    ownWordId: string;
    /** Only for the reason `match`. */
    strength?: 'meaning' | 'strong';
}

export interface HiddenOptions {
    /** Only the followed words that are on these tags. */
    tagIds?: string[];
    /** The words of the followed tags, when the caller has already read them. */
    followedIds?: string[];
}

/** The followed words that are on one of the tags, for the tags that the user can view. */
async function followedWordsOnTags(
    executor: MeaningExecutor,
    userId: string,
    tagIds: string[],
    followedIds: string[],
): Promise<string[]> {
    if (tagIds.length === 0) return [];
    // A followed word can be on two tags, so the words of a tag that turned Private must be left out here.
    const viewable: string[] = [];
    for (const tag of await executor.select().from(tags).where(inArray(tags.id, tagIds))) {
        if (await canViewTag(tag, userId)) viewable.push(tag.id);
    }
    if (viewable.length === 0) return [];

    const rows = await executor.select({ wordId: tagWords.wordId }).from(tagWords).where(inArray(tagWords.tagId, viewable));
    const onTags = new Set(rows.map((row) => row.wordId));
    return followedIds.filter((id) => onTags.has(id));
}

/** The oldest own copy of each of the words, as a map `source word id -> copy id`. */
async function copiesOf(executor: MeaningExecutor, userId: string, sourceIds: string[]): Promise<Map<string, string>> {
    const rows = await executor
        .select({ sourceId: words.sourceWordId, copyId: words.id })
        .from(words)
        .where(and(eq(words.userId, userId), sql`${words.sourceWordId} = ANY(${sql.param(sourceIds)}::uuid[])`))
        .orderBy(asc(words.createdAt), asc(words.id));
    const copies = new Map<string, string>();
    for (const { sourceId, copyId } of rows) {
        if (sourceId && !copies.has(sourceId)) copies.set(sourceId, copyId);
    }
    return copies;
}

/** The words that the user chose to see again. Empty until reveals are stored (slice 2a-4 of the plan). */
async function revealedIds(_executor: MeaningExecutor, _userId: string): Promise<Set<string>> {
    return new Set();
}

/** The followed words that are hidden for the user, each with the reason and the user's own word. */
export async function hiddenFollowedWords(
    executor: MeaningExecutor,
    userId: string,
    options: HiddenOptions = {},
): Promise<HiddenWord[]> {
    let followed: string[] = options.followedIds ?? await getWordsIdFromFollowedTagsByUserId(userId);
    if (options.tagIds && followed.length > 0) followed = await followedWordsOnTags(executor, userId, options.tagIds, followed);
    // Most users follow no tag: no query for them.
    if (followed.length === 0) return [];

    const copies = await copiesOf(executor, userId, followed);
    const matches = await findOwnMatchesOf(executor, userId, followed.filter((id) => !copies.has(id)));
    const revealed = matches.size > 0 ? await revealedIds(executor, userId) : new Set<string>();

    return followed.flatMap((wordId): HiddenWord[] => {
        const copyId = copies.get(wordId);
        if (copyId) return [{ wordId, reason: 'copy', ownWordId: copyId }];
        const best = matches.get(wordId)?.matches[0];
        if (!best || revealed.has(wordId)) return [];
        if (best.strength !== 'meaning' && best.strength !== 'strong') return [];
        return [{ wordId, reason: 'match', ownWordId: best.word.id, strength: best.strength }];
    });
}

/** Only the ids hidden by the match rule: the copy rule stays in SQL (`notHiddenByOwnCopy`). */
export async function matchHiddenIds(executor: MeaningExecutor, userId: string, followedIds?: string[]): Promise<string[]> {
    const hidden = await hiddenFollowedWords(executor, userId, { followedIds });
    return hidden.filter(({ reason }) => reason === 'match').map(({ wordId }) => wordId);
}

/**
 * SQL condition on `words`: leaves out the words of `matchHiddenIds`. The ids go as one array
 * parameter: a parameter per id could pass the Postgres limit of one query (65,535).
 */
export function notHiddenByMatch(ids: string[]): SQL {
    return ids.length === 0 ? sql`true` : sql`${words.id} <> ALL(${sql.param(ids)}::uuid[])`;
}
