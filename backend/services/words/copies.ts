/**
 * The user's own copies of words of other users (`words.source_word_id`). This file loads no
 * controller, so both follow hiding (`hiding.ts`) and the clone review (`cloneReview.ts`) use it.
 */

import type { MeaningExecutor } from '../dictionary/meaning';

const { and, asc, eq, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { words }: typeof import('../../src/db/schema') = require('../../src/db/schema');

/** The oldest own copy of each of the words, as a map `source word id -> copy id`. */
export async function oldestCopiesOf(executor: MeaningExecutor, userId: string, sourceIds: string[]): Promise<Map<string, string>> {
    // One array parameter: a parameter per id could pass the Postgres limit of one query.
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
