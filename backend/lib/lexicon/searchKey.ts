import type { AnyColumn, SQL } from 'drizzle-orm';

const { sql }: typeof import('drizzle-orm') = require('drizzle-orm');

/**
 * The key `lexemes.search_key` is stored and looked up by. The load script and the lookup
 * MUST use this same function, or a stored word is never found.
 *
 * Lowercase, Unicode NFC, trimmed. Accents are kept on purpose: removing them would merge
 * different words (Spanish "año" / "ano", German "schön" / "schon"). Accent-insensitive
 * matching belongs to the type-ahead (Slice E) and can get its own column there.
 */
export function searchKey(word: string): string {
    return word.normalize('NFC').trim().toLowerCase();
}

/**
 * The SQL form of `searchKey` for a text column. The expression index on `translation_cases` uses the
 * same text, and Postgres uses that index only for a query with the same expression: change both
 * together, with a new migration (0036 made the index).
 *
 * `searchKey` trims every Unicode space; this trims space, tab, line feed, carriage return and
 * no-break space. A stored form with a rarer space is not found: a missed match, never a wrong one
 * (.context/plans/word-intake-1-duplicates-merge.md, O-1).
 */
export function searchKeySql(column: SQL | AnyColumn): SQL {
    return sql`lower(normalize(btrim(${column}, E' \\t\\n\\r\\u00a0'), NFC))`;
}
