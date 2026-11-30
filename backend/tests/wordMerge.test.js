// Joining two words of one user (.context/plans/word-intake-1-duplicates-merge.md, PR 1b).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const { eq } = require('drizzle-orm');
const request = require('./request');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { exercisePerformances, tags, tagWords, words } = require('../src/db/schema');
const { pickSurvivor } = require('../services/words/merge');

beforeAll(() => testDb.connectDB());
beforeEach(() => testDb.clearDB());
afterAll(async () => {
    await testDb.closeDB();
    await pool.end();
});

const registerAndLogin = async (username) => {
    const email = `${username}@test.com`;
    await request(app).post('/api/users').send({ name: username, email, username, password: 'pass123', languages: ['English', 'German'] });
    return (await request(app).post('/api/users/login').send({ email, password: 'pass123' })).body;
};

const as = (token) => (method, url) => request(app)[method](url).set('Authorization', `Bearer ${token}`);

const noun = (english, german) => ({
    partOfSpeech: 'Noun',
    translations: complete('Noun', [
        { language: 'English', cases: [{ caseName: 'singularEN', word: english }] },
        { language: 'German', cases: [{ caseName: 'singularNominativDE', word: german }] },
    ]),
});
const verb = () => ({
    partOfSpeech: 'Verb',
    translations: complete('Verb', [
        { language: 'English', cases: [{ caseName: 'simplePresent1sEN', word: 'bark' }] },
        { language: 'German', cases: [{ caseName: 'infinitiveDE', word: 'bellen' }] },
    ]),
});

const createWord = async (user, body) => (await as(user.token)('post', '/api/words').send(body)).body;
const setCreatedAt = (wordId, date) => db.update(words).set({ createdAt: new Date(date) }).where(eq(words.id, wordId));

const translationOf = (word, language) => word.translations.find((t) => t.language === language);

const addPerformance = (user, word, language, extra) => db.insert(exercisePerformances).values({
    userId: user.id,
    wordId: word.id,
    translationId: translationOf(word, language).id,
    translationLanguage: language,
    ...extra,
});

const addTag = async (user, label, wordIds) => {
    const [tag] = await db.insert(tags).values({ authorId: user.id, label, visibility: 'Private' }).returning();
    await db.insert(tagWords).values(wordIds.map((wordId) => ({ tagId: tag.id, wordId })));
    return tag;
};

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('pickSurvivor', () => {
    const older = { id: 'b', createdAt: new Date('2026-01-01') };
    const newer = { id: 'a', createdAt: new Date('2026-02-01') };

    it('keeps the older word, in either order', () => {
        expect(pickSurvivor(older, newer)).toBe(older);
        expect(pickSurvivor(newer, older)).toBe(older);
    });

    it('keeps the smaller id when both have the same age', () => {
        const twin = { ...older, id: 'a' };
        expect(pickSurvivor(older, twin)).toBe(twin);
        expect(pickSurvivor(twin, older)).toBe(twin);
    });
});

describe('GET /api/words/merge-preview', () => {
    let owner;
    let dog;
    let hound;
    beforeEach(async () => {
        owner = await registerAndLogin('owner');
        dog = await createWord(owner, noun('dog', 'Hund'));
        hound = await createWord(owner, noun('hound', 'Jagdhund'));
        await setCreatedAt(dog.id, '2026-01-01T00:00:00Z');
        await setCreatedAt(hound.id, '2026-02-01T00:00:00Z');
    });

    const preview = (a, b, token = owner.token) => as(token)('get', `/api/words/merge-preview?a=${a}&b=${b}`);

    it('answers both words in the order of the request and names the older one as kept', async () => {
        const res = await preview(hound.id, dog.id);
        expect(res.statusCode).toBe(200);
        expect(res.body.keptId).toBe(dog.id);
        expect(res.body.words.a.id).toBe(hound.id);
        expect(res.body.words.b.id).toBe(dog.id);
        expect(translationOf(res.body.words.b, 'German').cases).toEqual(
            expect.arrayContaining([{ caseName: 'singularNominativDE', word: 'Hund' }]),
        );
        expect(res.body.words.a.origin).toBeNull();
    });

    it('joins the tags of both words, each tag one time', async () => {
        const shared = await addTag(owner, 'animals', [dog.id, hound.id]);
        const single = await addTag(owner, 'hunting', [hound.id]);
        const res = await preview(dog.id, hound.id);
        expect(res.body.tags.map((tag) => tag.id).sort()).toEqual([shared.id, single.id].sort());
    });

    it("shows only this user's practice, per translation", async () => {
        const other = await registerAndLogin('other');
        const lastPracticed = new Date('2026-03-01T10:00:00Z');
        await addPerformance(owner, dog, 'German', {
            averageTranslationKnowledge: 40, lastDateModifiedTranslation: lastPracticed, performanceModifier: 'Mastered',
        });
        await addPerformance(other, hound, 'German', { averageTranslationKnowledge: 90, lastDateModifiedTranslation: lastPracticed });

        const res = await preview(dog.id, hound.id);
        expect(res.body.words.a.practice).toEqual({
            [translationOf(dog, 'German').id]: { knowledge: 40, lastPracticed: lastPracticed.toISOString(), modifier: 'Mastered' },
        });
        expect(res.body.words.b.practice).toEqual({});
    });

    it('shows the origin of a cloned word, with the name of its creator', async () => {
        const author = await registerAndLogin('author');
        const source = await createWord(author, noun('dog', 'Hund'));
        await db.update(words).set({ isCloned: true, originalCreatorId: author.id, sourceWordId: source.id }).where(eq(words.id, hound.id));

        const res = await preview(dog.id, hound.id);
        expect(res.body.words.b.origin).toEqual({ sourceWordId: source.id, originalCreatorId: author.id, originalCreatorName: 'author' });
    });

    it('answers 404 when one word does not exist', async () => {
        const res = await preview(dog.id, UNKNOWN_ID);
        expect(res.statusCode).toBe(404);
        expect(res.body.message).toBe('Word not found');
    });

    it("answers 403 when one word is another user's", async () => {
        const other = await registerAndLogin('other');
        const theirs = await createWord(other, noun('dog', 'Hund'));
        const res = await preview(dog.id, theirs.id);
        expect(res.statusCode).toBe(403);
        expect(res.body.message).toBe('User not authorized');
    });

    it.each([
        ['the same word two times', () => [dog.id, dog.id]],
        ['the same word in capitals', () => [dog.id, dog.id.toUpperCase()]],
        ['an id that is not a UUID', () => [dog.id, 'not-an-id']],
        ['a missing id', () => [dog.id, '']],
    ])('answers 400 for %s', async (_name, ids) => {
        const res = await preview(...ids());
        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid merge request');
    });

    it('answers 400 for two different parts of speech', async () => {
        const bark = await createWord(owner, verb());
        const res = await preview(dog.id, bark.id);
        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Words have different parts of speech');
    });

    it('answers 401 without a token', async () => {
        const res = await request(app).get(`/api/words/merge-preview?a=${dog.id}&b=${hound.id}`);
        expect(res.statusCode).toBe(401);
    });
});
