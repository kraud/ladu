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

const { and, asc, eq, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { tags, tagWords, words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { findOwnMatchesOf }: typeof import('./matcher') = require('./matcher');
const { revealedIds }: typeof import('./reveals') = require('./reveals');
const { canViewTag, getWordsIdFromFollowedTagsByUserId } = require('../../controllers/tagController.ts');

export interface HiddenWord {
    wordId: string;
    reason: 'copy' | 'match';
    ownWordId: string;
    /** Only for the reason `match`. */
    strength?: 'meaning' | 'strong';
}

/** A word that the user chose to see again, with the own word that would hide it, if there is one. */
export interface ShownAnyway {
    wordId: string;
    ownWordId: string | null;
}

/** The followed words that are on the tag, when the user can view the tag. */
async function followedWordsOnTag(
    executor: MeaningExecutor,
    userId: string,
    tagId: string,
    followedIds: string[],
): Promise<string[]> {
    // A followed word can be on two tags, so the words of a tag that turned Private must be left out here.
    const [tag] = await executor.select().from(tags).where(eq(tags.id, tagId)).limit(1);
    if (!tag || !(await canViewTag(tag, userId))) return [];

    const rows = await executor.select({ wordId: tagWords.wordId }).from(tagWords).where(eq(tagWords.tagId, tagId));
    const onTag = new Set(rows.map((row) => row.wordId));
    return followedIds.filter((id) => onTag.has(id));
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

interface Comparison {
    copies: Map<string, string>;
    /** Only for the words with no copy. */
    matches: Awaited<ReturnType<typeof findOwnMatchesOf>>;
}

async function compare(executor: MeaningExecutor, userId: string, followed: string[]): Promise<Comparison> {
    const copies = await copiesOf(executor, userId, followed);
    const matches = await findOwnMatchesOf(executor, userId, followed.filter((id) => !copies.has(id)));
    return { copies, matches };
}

/** The own word that hides this word by the match rule: the best match, when it is `meaning` or `strong`. */
function hidingMatch({ matches }: Comparison, wordId: string): { ownWordId: string; strength: 'meaning' | 'strong' } | null {
    const best = matches.get(wordId)?.matches[0];
    if (!best || (best.strength !== 'meaning' && best.strength !== 'strong')) return null;
    return { ownWordId: best.word.id, strength: best.strength };
}

function hiddenAmong(followed: string[], found: Comparison, revealed: Set<string>): HiddenWord[] {
    return followed.flatMap((wordId): HiddenWord[] => {
        const copyId = found.copies.get(wordId);
        if (copyId) return [{ wordId, reason: 'copy', ownWordId: copyId }];
        const match = revealed.has(wordId) ? null : hidingMatch(found, wordId);
        return match ? [{ wordId, reason: 'match', ...match }] : [];
    });
}

/**
 * The followed words that are hidden for the user, each with the reason and the user's own word.
 * `followedIds`: the words of the followed tags, when the caller has already read them (or a part).
 */
export async function hiddenFollowedWords(
    executor: MeaningExecutor,
    userId: string,
    options: { followedIds?: string[] } = {},
): Promise<HiddenWord[]> {
    const followed: string[] = options.followedIds ?? await getWordsIdFromFollowedTagsByUserId(userId);
    // Most users follow no tag: no query for them.
    if (followed.length === 0) return [];

    const found = await compare(executor, userId, followed);
    const revealed = found.matches.size > 0 ? await revealedIds(executor, userId) : new Set<string>();
    return hiddenAmong(followed, found, revealed);
}

/**
 * For the followed words on one tag: those that are hidden, and those that the user chose to see again.
 * A revealed word with a copy is hidden by the copy rule, so it is only in `hidden`. A tag that the user
 * cannot view gives two empty lists. The caller checks that the user follows the tag.
 */
export async function hidingOfTag(
    executor: MeaningExecutor,
    userId: string,
    tagId: string,
): Promise<{ hidden: HiddenWord[]; shownAnyway: ShownAnyway[] }> {
    const all: string[] = await getWordsIdFromFollowedTagsByUserId(userId);
    const followed = all.length > 0 ? await followedWordsOnTag(executor, userId, tagId, all) : [];
    if (followed.length === 0) return { hidden: [], shownAnyway: [] };

    const found = await compare(executor, userId, followed);
    const revealed = await revealedIds(executor, userId);
    return {
        hidden: hiddenAmong(followed, found, revealed),
        shownAnyway: followed
            .filter((wordId) => revealed.has(wordId) && !found.copies.has(wordId))
            .map((wordId) => ({ wordId, ownWordId: hidingMatch(found, wordId)?.ownWordId ?? null })),
    };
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
