// The meaning keys of stored words (services/dictionary/meaningBackfill.ts; plan
// word-intake-0-meaning-key.md, slice 6, M-15), with the committed translation fixture.
const path = require('path');
const { eq } = require('drizzle-orm');
const testDb = require('./db');
const { db, pool } = require('../src/db');
const { users, words, translations, translationCases } = require('../src/db/schema');
const { loadLexiconFile } = require('../scripts/lexicon/load');
const { runBackfill, runCheck, runRepair } = require('../services/dictionary/meaningBackfill');

const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');
const MAIN_RUN = { meaningLemma: 'run', meaningSense: 'to move quickly on two feet' };
const DEAD = { meaningLemma: 'run', meaningSense: 'an old label', meaningStatus: 'chosen' };

beforeAll(() => testDb.connectDB());
beforeEach(async () => {
    await testDb.clearDB();
    await loadLexiconFile(pool, TRANSLATIONS);
});
afterAll(async () => {
    await testDb.closeDB();
    await pool.end();
});

let userId;
beforeEach(async () => {
    [{ id: userId }] = await db
        .insert(users)
        .values({ name: 'Ona', email: 'ona@example.com', username: 'ona', password: null, languages: ['English', 'German'] })
        .returning({ id: users.id });
});

/** A stored verb with an English and a German form; `meaning` are its meaning columns. */
const addVerb = async (english, german, meaning = {}) => {
    const [{ id }] = await db.insert(words).values({ userId, partOfSpeech: 'Verb', ...meaning }).returning({ id: words.id });
    for (const [language, caseName, word] of [['English', 'simplePresent1sEN', english], ['German', 'infinitiveDE', german]]) {
        const [translation] = await db.insert(translations).values({ wordId: id, language }).returning({ id: translations.id });
        await db.insert(translationCases).values({ translationId: translation.id, caseName, word });
    }
    return id;
};
const rowOf = async (id) => (await db.select().from(words).where(eq(words.id, id)))[0];
const allRows = () => db.select().from(words).orderBy(words.id);

describe('runBackfill', () => {
    let dance;
    let run;
    let unknown;
    let locked;
    beforeEach(async () => {
        dance = await addVerb('dance', 'tanzen');
        run = await addVerb('run', 'laufen');
        unknown = await addVerb('blorf', 'blorfen');
        locked = await addVerb('dance', 'tanzen', { meaningLocked: true });
    });

    it('a dry run reports the counts and the words with no match, and changes nothing', async () => {
        const before = await allRows();

        const report = await runBackfill({ dryRun: true });

        expect(report).toMatchObject({ total: 3, inferred: 1, inferredTie: 1 });
        expect(report.unmatched).toEqual([{ wordId: unknown, partOfSpeech: 'Verb', forms: expect.stringContaining('German: blorfen') }]);
        expect(await allRows()).toEqual(before);
    });

    it('a run gives the words with no key their key, leaves a locked word, and a second run changes nothing', async () => {
        expect(await runBackfill({ dryRun: false })).toMatchObject({ total: 3, inferred: 1, inferredTie: 1 });

        expect(await rowOf(dance)).toMatchObject({ meaningLemma: 'dance', meaningStatus: 'inferred', meaningEntryOrder: 0 });
        expect(await rowOf(run)).toMatchObject({ ...MAIN_RUN, meaningStatus: 'inferred_tie' });
        expect((await rowOf(unknown)).meaningLemma).toBeNull();
        expect((await rowOf(locked)).meaningLemma).toBeNull();

        const after = await allRows();
        expect(await runBackfill({ dryRun: false })).toMatchObject({ total: 1, inferred: 0, inferredTie: 0 });
        expect(await allRows()).toEqual(after);
    });
});

describe('runCheck and runRepair', () => {
    it('check lists only the keys that the dictionary does not have, and changes nothing', async () => {
        await addVerb('run', 'laufen', { ...MAIN_RUN, meaningStatus: 'chosen' });
        const dead = await addVerb('run', 'rennen', DEAD);

        expect(await runCheck()).toEqual([{ wordId: dead, partOfSpeech: 'Verb', lemma: 'run', sense: 'an old label', locked: false }]);
        expect(await rowOf(dead)).toMatchObject(DEAD);
    });

    it('repair infers a dead key again or clears it, and only lists a locked word', async () => {
        const dead = await addVerb('run', 'rennen', DEAD);
        const gone = await addVerb('blorf', 'blorfen', DEAD);
        const locked = await addVerb('run', 'rennen', { ...DEAD, meaningLocked: true });

        const report = await runRepair();

        expect(await rowOf(dead)).toMatchObject({ ...MAIN_RUN, meaningStatus: 'inferred' });
        expect(await rowOf(gone)).toMatchObject({ meaningLemma: null, meaningSense: null, meaningStatus: null });
        expect(await rowOf(locked)).toMatchObject(DEAD);
        expect(report.changed.map((change) => change.wordId).sort()).toEqual([dead, gone].sort());
        expect(report.locked.map((key) => key.wordId)).toEqual([locked]);
    });
});

describe('an empty dictionary', () => {
    it.each([
        ['the backfill', () => runBackfill({ dryRun: false })],
        ['the check', runCheck],
        ['the repair', runRepair],
    ])('%s stops and changes nothing', async (_mode, call) => {
        const id = await addVerb('run', 'rennen', DEAD);
        await pool.query('TRUNCATE lexeme_translations');

        await expect(call()).rejects.toThrow('lexeme_translations is empty');
        expect(await rowOf(id)).toMatchObject(DEAD);
    });
});
