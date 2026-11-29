// The list of stored words that fail the rules of a saved word (services/words/validityCheck.ts).
const testDb = require('./db');
const { db, pool } = require('../src/db');
const { users, words, translations, translationCases } = require('../src/db/schema');
const { runValidityCheck } = require('../services/words/validityCheck');

beforeAll(() => testDb.connectDB());
beforeEach(() => testDb.clearDB());
afterAll(async () => {
    await testDb.closeDB();
    await pool.end();
});

let userId;
beforeEach(async () => {
    [{ id: userId }] = await db
        .insert(users)
        .values({ name: 'Ona', email: 'ona@example.com', username: 'ona', password: null, languages: ['English', 'Spanish'] })
        .returning({ id: users.id });
});

/** A stored noun: language → its cases. Direct inserts, so it can be invalid. */
const addNoun = async (byLanguage) => {
    const [{ id }] = await db.insert(words).values({ userId, partOfSpeech: 'Noun' }).returning({ id: words.id });
    for (const [language, cases] of Object.entries(byLanguage)) {
        const [translation] = await db.insert(translations).values({ wordId: id, language }).returning({ id: translations.id });
        await db.insert(translationCases).values(Object.entries(cases).map(([caseName, word]) => ({ translationId: translation.id, caseName, word })));
    }
    return id;
};

describe('runValidityCheck', () => {
    it('lists each invalid word with all its problems, counts them, and changes nothing', async () => {
        await addNoun({ English: { singularEN: 'house' }, Spanish: { genderES: 'la', singularES: 'casa' } });
        const bad = await addNoun({ English: { pluralEN: 'clothes' }, Spanish: { singularES: 'ropa' } });
        const before = await db.select().from(translationCases);

        const report = await runValidityCheck();

        expect(report.total).toBe(2);
        expect(report.invalid).toEqual([expect.objectContaining({ wordId: bad, username: 'ona', isDemo: false, partOfSpeech: 'Noun' })]);
        expect(report.invalid[0].problems.sort()).toEqual([
            'English: the field "singularEN" is required',
            'Spanish: the field "genderES" is required',
        ]);
        expect(report.counts).toEqual([
            ['Noun, English: the field "singularEN" is required', 1],
            ['Noun, Spanish: the field "genderES" is required', 1],
        ]);
        expect(await db.select().from(translationCases)).toEqual(before);
    });
});
