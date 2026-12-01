/**
 * Speed check of the follow hiding rule (.context/plans/word-intake-2-follow-clone.md, slice 2a-3).
 * Not a test. It makes an account with about 2,000 own words that follows the 200-word Public tag of
 * the pagination seed account, and times the word list and the Practice start over HTTP.
 *
 * It needs the seed tag (scripts/seed-pagination-words.ts) and a running API. It writes to the dev
 * database and refuses to run unless DATABASE_URL and the API are on this machine.
 *
 *   cd backend
 *   npx tsx scripts/bench-follow-hiding.ts --setup
 *   npx tsx scripts/bench-follow-hiding.ts --run --api=http://localhost:5001 --label=after
 *   npx tsx scripts/bench-follow-hiding.ts --explain
 *   npx tsx scripts/bench-follow-hiding.ts --cleanup
 *
 * For "before", run a backend of `main` (a git worktree) on another port, against the same database.
 * Start both backends new and in the same way (`node api/index.js`, with LADU_KEEP_PROCESS_ENV=1 and
 * PORT): a long-running `npm run dev` server gave times about 3 times higher for the same code.
 */

import type { SQL } from 'drizzle-orm';
import type { MeaningExecutor } from '../services/dictionary/meaning';

const { eq, inArray, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db, pool }: typeof import('../src/db') = require('../src/db');
const { tags, tagWords, tokens, translationCases, translations, users, words }: typeof import('../src/db/schema') =
    require('../src/db/schema');
const { findOwnMatchesOf }: typeof import('../services/words/matcher') = require('../services/words/matcher');

const ACCOUNT = {
    name: 'Follow Bench',
    username: 'follow_bench',
    email: 'follow-bench@ladu.test',
    // A throwaway password for a local database only.
    password: 'LocalDev-Bench-2026',
    languages: ['English', 'Spanish', 'German', 'Estonian'],
};
const SEED_TAG_LABEL = 'Pagination test (200 words)';

/** Own words that match nothing. */
const OTHER_WORDS = 1940;
/** Own words with every form of a tag word: these hide it. */
const SAME_WORDS = 40;
/** Own words with one language of a tag word: a weak match. */
const WEAK_WORDS = 20;
const CHUNK = 500;
const WARM_UP = 5;
const REPEATS = 50;

/** Cases that hold a property, not a written form: their value stays the same. */
const PROPERTY_CASE = /^(gender|regularity|aux|prefix|reflexiv|verbCase|caseType|searchType|isPluralOnly|gradab|correlative|pronominal)/i;

const argument = (name: string): string | undefined =>
    process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);

const API = argument('api') ?? 'http://localhost:5001';

function isLocal(value: string): boolean {
    try {
        return ['localhost', '127.0.0.1', '::1'].includes(new URL(value).hostname);
    } catch {
        return false;
    }
}

const chunks = <T>(rows: T[]): T[][] =>
    Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, index) => rows.slice(index * CHUNK, (index + 1) * CHUNK));

async function call<T>(method: string, route: string, token?: string, body?: unknown): Promise<T> {
    const response = await fetch(`${API}/api${route}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${route} → ${response.status} ${text.slice(0, 200)}`);
    return (text ? JSON.parse(text) : {}) as T;
}

const signIn = async (): Promise<string> =>
    (await call<{ token: string }>('POST', '/users/login', undefined, { email: ACCOUNT.email, password: ACCOUNT.password })).token;

const accountRow = async () => (await db.select().from(users).where(eq(users.email, ACCOUNT.email)))[0];

async function seedTag() {
    const [tag] = await db.select().from(tags).where(eq(tags.label, SEED_TAG_LABEL));
    if (!tag) throw new Error(`No tag "${SEED_TAG_LABEL}": run scripts/seed-pagination-words.ts first.`);
    const rows = await db.select({ wordId: tagWords.wordId }).from(tagWords).where(eq(tagWords.tagId, tag.id));
    return { tag, wordIds: rows.map((row) => row.wordId) };
}

interface Draft {
    row: typeof words.$inferInsert;
    translations: { language: string; cases: { caseName: string; word: string }[] }[];
}

/** The own words: shaped like the tag words, so that a word has as many cases as a real one. */
async function ownWords(userId: string, tagWordIds: string[]): Promise<Draft[]> {
    const wordRows = await db.select().from(words).where(inArray(words.id, tagWordIds));
    const caseRows = await db
        .select({
            wordId: translations.wordId, language: translations.language,
            caseName: translationCases.caseName, word: translationCases.word,
        })
        .from(translations)
        .innerJoin(translationCases, eq(translationCases.translationId, translations.id))
        .where(inArray(translations.wordId, tagWordIds));
    const templates = wordRows.map((word) => {
        const byLanguage = new Map<string, { caseName: string; word: string }[]>();
        for (const { wordId, language, caseName, word: text } of caseRows) {
            if (wordId !== word.id) continue;
            byLanguage.set(language, [...(byLanguage.get(language) ?? []), { caseName, word: text }]);
        }
        return { word, translations: [...byLanguage].map(([language, cases]) => ({ language, cases })) };
    });
    if (templates.length < SAME_WORDS + WEAK_WORDS) throw new Error('The seed tag has too few words.');

    const same = templates.slice(0, SAME_WORDS).map(({ word, translations: list }): Draft => ({
        row: {
            userId, partOfSpeech: word.partOfSpeech, meaningLemma: word.meaningLemma, meaningSense: word.meaningSense,
            meaningStatus: word.meaningStatus,
        },
        translations: list,
    }));
    const weak = templates.slice(SAME_WORDS, SAME_WORDS + WEAK_WORDS).map(({ word, translations: list }): Draft => ({
        row: { userId, partOfSpeech: word.partOfSpeech },
        translations: list.slice(0, 1),
    }));
    // Nouns and verbs. The suffix makes each form unlike every other form.
    const shapes = templates.filter(({ word }) => word.partOfSpeech === 'Noun' || word.partOfSpeech === 'Verb');
    const others = Array.from({ length: OTHER_WORDS }, (_, index): Draft => {
        const { word, translations: list } = shapes[index % shapes.length];
        return {
            row: {
                userId, partOfSpeech: word.partOfSpeech,
                meaningLemma: `bench-${index}`, meaningSense: '', meaningStatus: 'inferred',
            },
            translations: list.map(({ language, cases }) => ({
                language,
                cases: cases.map((c) => (PROPERTY_CASE.test(c.caseName) ? c : { ...c, word: `${c.word}q${index}` })),
            })),
        };
    });
    return [...same, ...weak, ...others];
}

async function setup(): Promise<void> {
    const { tag, wordIds } = await seedTag();
    if (!(await accountRow())) {
        await call('POST', '/users', undefined, { ...ACCOUNT, uiLanguage: 'English' });
        // No inbox locally: read the verification token from the database, like the e2e suite does.
        const user = await accountRow();
        const [row] = await db.select().from(tokens).where(eq(tokens.userId, user.id));
        await call('GET', `/users/${user.id}/verify/${row.token}`);
    }
    const user = await accountRow();
    const token = await signIn();

    await db.delete(words).where(eq(words.userId, user.id));
    const drafts = await ownWords(user.id, wordIds);
    for (const part of chunks(drafts)) {
        const saved = await db.insert(words).values(part.map((draft) => draft.row)).returning({ id: words.id });
        const wanted = part.flatMap((draft, index) => draft.translations.map((t) => ({ wordId: saved[index].id, ...t })));
        for (const group of chunks(wanted)) {
            const rows = await db.insert(translations)
                .values(group.map(({ wordId, language }) => ({ wordId, language })))
                .returning({ id: translations.id });
            const cases = group.flatMap((t, index) => t.cases.map((c) => ({ translationId: rows[index].id, ...c })));
            for (const caseGroup of chunks(cases)) await db.insert(translationCases).values(caseGroup);
        }
    }
    // The planner needs statistics of the new rows now, not when autovacuum comes.
    await db.execute(sql`ANALYZE words, translations, translation_cases`);
    await call('POST', `/tags/${tag.id}/follow`, token);
    console.log(`Account ${ACCOUNT.email}: ${drafts.length} own words, follows "${tag.label}" (${wordIds.length} words).`);
}

const percentile = (sorted: number[], share: number): number => sorted[Math.ceil(share * sorted.length) - 1];

async function time(label: string, request: () => Promise<unknown>): Promise<void> {
    for (let i = 0; i < WARM_UP; i += 1) await request();
    const samples: number[] = [];
    for (let i = 0; i < REPEATS; i += 1) {
        const start = performance.now();
        await request();
        samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    const ms = (value: number) => `${value.toFixed(1).padStart(7)} ms`;
    console.log(`${label.padEnd(44)} p50 ${ms(percentile(samples, 0.5))}  p95 ${ms(percentile(samples, 0.95))}  max ${ms(samples[samples.length - 1])}`);
}

/** The default settings of the Practice page (frontend/src/features/practice/params.ts, `defaultParams`). */
const PRACTICE_BODY = {
    languages: ACCOUNT.languages,
    partsOfSpeech: ['Noun', 'Verb'],
    amount: 10,
    type: 'Text-Input',
    multiLang: 'Random',
    difficultyMC: 1,
    wordSelection: 'Exercise-Performance',
    excludeNative: false,
    excludeMasteredPairs: true,
};

async function run(): Promise<void> {
    const label = argument('label') ?? API;
    const token = await signIn();
    const list = () => call<{ total: number }>('GET', '/words/simple?page=1&limit=50', token);
    // The total shows whether the rule is on: hidden words are not counted.
    console.log(`${label}: ${API}, word list total ${(await list()).total}`);
    await time(`${label}  GET /words/simple?page=1&limit=50`, list);
    await time(`${label}  POST /exercises/generate`, () => call('POST', '/exercises/generate', token, PRACTICE_BODY));
}

async function explain(): Promise<void> {
    const user = await accountRow();
    if (!user) throw new Error('Run --setup first.');
    const { wordIds } = await seedTag();
    const { rows: [size] } = await db.execute(sql`
        SELECT (SELECT count(*) FROM words) AS words, (SELECT count(*) FROM translation_cases) AS cases,
               (SELECT count(*) FROM words WHERE user_id = ${user.id}) AS own`);
    console.log('Database:', size);

    // The first query of `findOwnMatchesOf` is the pair query. The second is not needed here.
    const executor = {
        execute: async (query: SQL) => {
            const plan = await db.execute<{ 'QUERY PLAN': string }>(sql`EXPLAIN (ANALYZE, BUFFERS) ${query}`);
            console.log(plan.rows.map((row) => row['QUERY PLAN'].replace(/'\{[^}]*\}'/g, "'{ids}'")).join('\n'));
            return { rows: [] };
        },
    } as unknown as MeaningExecutor;
    await findOwnMatchesOf(executor, user.id, wordIds);
}

async function cleanup(): Promise<void> {
    const deleted = await db.delete(users).where(eq(users.email, ACCOUNT.email)).returning({ id: users.id });
    console.log(deleted.length > 0 ? `Deleted ${ACCOUNT.email} and its words.` : 'No bench account to delete.');
}

async function main(): Promise<void> {
    const databaseUrl = process.env.DATABASE_URL ?? '';
    if (!isLocal(databaseUrl.replace(/^postgres(ql)?:/, 'http:')) || !isLocal(API)) {
        throw new Error('Refusing to run: DATABASE_URL and the API must both be on this machine (localhost).');
    }
    const commands: Record<string, () => Promise<void>> = { '--setup': setup, '--run': run, '--explain': explain, '--cleanup': cleanup };
    const command = process.argv.find((value) => value in commands);
    if (!command) throw new Error(`Give one of: ${Object.keys(commands).join(', ')}`);
    await commands[command]();
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
