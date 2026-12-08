/** `count` different items of `pool` in a random order. */
export function pickRandom<T>(pool: readonly T[], count: number, random: () => number = Math.random): T[] {
    const items = [...pool];
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [items[i], items[j]] = [items[j]!, items[i]!];
    }
    return items.slice(0, count);
}
