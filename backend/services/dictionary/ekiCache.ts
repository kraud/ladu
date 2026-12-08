/**
 * The cache of the Ekilex answers (table `ekilex_cache`; Estonian data plan, slice B3a).
 *
 * - A stored answer is used for `MAX_AGE_DAYS`. After that the app asks Ekilex again.
 * - A failed call is not stored. When a call fails and an older answer is there, the older one is used.
 * - Only the fields that the app reads are stored (the `pick` of the caller): one `word/details`
 *   answer can be 900 KB. A new field needs a new `SHAPE_VERSION`, so old rows are not used.
 * - The cache never breaks a lookup: when the table cannot be read or written, the app asks Ekilex.
 */
const { eq, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../../src/db') = require('../../src/db');
const { ekilexCache }: typeof import('../../src/db/schema') = require('../../src/db/schema');

export const MAX_AGE_DAYS = 90;
const SHAPE_VERSION = 1;

async function read<T>(key: string): Promise<{ answer: T; fresh: boolean } | undefined> {
    try {
        const [row] = await db
            .select({
                answer: ekilexCache.answer,
                fresh: sql<boolean>`${ekilexCache.fetchedAt} > now() - make_interval(days => ${MAX_AGE_DAYS})`,
            })
            .from(ekilexCache)
            .where(eq(ekilexCache.key, key));
        return row as { answer: T; fresh: boolean } | undefined;
    } catch (error) {
        console.error('Ekilex cache read failed:', error);
        return undefined;
    }
}

async function write(key: string, answer: unknown): Promise<void> {
    try {
        await db
            .insert(ekilexCache)
            .values({ key, answer })
            .onConflictDoUpdate({ target: ekilexCache.key, set: { answer, fetchedAt: sql`now()` } });
    } catch (error) {
        console.error('Ekilex cache write failed:', error);
    }
}

/** The stored answer of `path`, or the picked fields of a new call (`fetchAnswer` throws when the call fails). */
export async function cached<T>(path: string, fetchAnswer: () => Promise<unknown>, pick: (answer: unknown) => T): Promise<T> {
    const key = `${SHAPE_VERSION}:${path}`;
    const stored = await read<T>(key);
    if (stored?.fresh) return stored.answer;
    try {
        const answer = pick(await fetchAnswer());
        await write(key, answer);
        return answer;
    } catch (error) {
        if (stored) return stored.answer;
        throw error;
    }
}
