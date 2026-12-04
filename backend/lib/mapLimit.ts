/**
 * Runs `fn` on each item, at most `limit` at the same time. The results keep the order of `items`.
 * A rejection rejects the whole call, and no new item starts after it.
 *
 * Own code, not `p-limit`: its current versions load only with `import`, and the backend uses `require`.
 */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
    const results = new Array<R>(items.length);
    let next = 0;
    let failed = false;
    // Each worker takes the next item until none is left.
    const worker = async () => {
        while (!failed && next < items.length) {
            const index = next++;
            try {
                results[index] = await fn(items[index], index);
            } catch (error) {
                failed = true;
                throw error;
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
}
