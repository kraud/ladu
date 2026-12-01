// Joining two words of one user (.context/features/word-intake.md, "Merge").
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const path = require('path');
const { eq } = require('drizzle-orm');
const request = require('./request');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { exercisePerformances, followedWordReveals, practiceConfigs, practiceSessions, tags, tagWords, translationCases, translations, words } = require('../src/db/schema');
const { loadLexiconFile } = require('../scripts/lexicon/load');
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

const NOUN_CASES = { English: 'singularEN', German: 'singularNominativDE', Spanish: 'singularES' };
const nounOf = (forms) => ({
    partOfSpeech: 'Noun',
    translations: complete('Noun', Object.entries(forms).map(([language, word]) => (
        { language, cases: [{ caseName: NOUN_CASES[language], word }] }
    ))),
});
const noun = (english, german) => nounOf({ English: english, German: german });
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

describe('POST /api/words/merge', () => {
    const TRANSLATIONS_FIXTURE = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');
    const ANIMAL = { meaningLemma: 'dog', meaningSense: 'animal' };
    const LAKE = { meaningLemma: 'lake', meaningSense: 'body of water' };
    const NO_KEY = { meaningLemma: null, meaningSense: null, meaningStatus: null };

    let owner;
    let other;
    /** The older word: English "dog", German "Hund". It survives each merge. */
    let dog;
    /** The newer word: English "hound", German "Jagdhund", Spanish "perro". */
    let hound;
    beforeEach(async () => {
        await loadLexiconFile(pool, TRANSLATIONS_FIXTURE);
        owner = await registerAndLogin('owner');
        other = await registerAndLogin('other');
        dog = await createWord(owner, noun('dog', 'Hund'));
        hound = await createWord(owner, nounOf({ English: 'hound', German: 'Jagdhund', Spanish: 'perro' }));
        await setCreatedAt(dog.id, '2026-01-01T00:00:00Z');
        await setCreatedAt(hound.id, '2026-02-01T00:00:00Z');
    });

    /** German from the newer word, the rest as the default: English of the older word, Spanish kept. */
    const choices = (overrides = {}) => ({
        a: dog.id, b: hound.id, languages: { English: 'a', German: 'b', Spanish: 'b' }, ...overrides,
    });
    const merge = (body = choices(), token = owner.token) => as(token)('post', '/api/words/merge').send(body);
    const setWord = (word, columns) => db.update(words).set(columns).where(eq(words.id, word.id));
    const rowOf = async (id) => (await db.select().from(words).where(eq(words.id, id)))[0];
    const formsOf = (word) => Object.fromEntries(word.translations.map((t) => [
        t.language, t.cases.find((c) => c.caseName === NOUN_CASES[t.language]).word,
    ]));
    const performanceRows = () => db.select().from(exercisePerformances);
    const everything = () => Promise.all(
        [words, translations, translationCases, tagWords, exercisePerformances, practiceConfigs]
            .map(async (table) => (await db.select().from(table)).map((row) => JSON.stringify(row)).sort()),
    );

    it('keeps the older word with the chosen translations, also when the newer word is sent as `a`', async () => {
        const res = await merge({ a: hound.id, b: dog.id, languages: { English: 'b', German: 'a', Spanish: 'a' } });
        expect(res.statusCode).toBe(200);
        expect(res.body.id).toBe(dog.id);
        expect(formsOf(res.body)).toEqual({ English: 'dog', German: 'Jagdhund', Spanish: 'perro' });
        expect(translationOf(res.body, 'German').id).toBe(translationOf(hound, 'German').id);
        expect(translationOf(res.body, 'German').cases).toHaveLength(translationOf(hound, 'German').cases.length);
        expect(await rowOf(hound.id)).toBeUndefined();
    });

    it("moves the history of a kept translation, and deletes the history of the others, for every user", async () => {
        for (const user of [owner, other]) {
            await addPerformance(user, dog, 'German', { averageTranslationKnowledge: 10 });
            await addPerformance(user, hound, 'German', { averageTranslationKnowledge: 20 });
            await addPerformance(user, hound, 'English', { averageTranslationKnowledge: 30 });
        }
        await merge();
        const rows = await performanceRows();
        expect(rows.map((row) => [row.userId, row.wordId, row.translationId, row.averageTranslationKnowledge]).sort()).toEqual(
            [owner, other].map((user) => [user.id, dog.id, translationOf(hound, 'German').id, 20]).sort(),
        );
    });

    it('deletes both translations of a dropped language', async () => {
        const res = await merge(choices({ languages: { English: 'a', German: 'b', Spanish: 'drop' } }));
        expect(formsOf(res.body)).toEqual({ English: 'dog', German: 'Jagdhund' });
        expect(await db.select().from(translations)).toHaveLength(2);
    });

    it('joins the tags, with no repeated link and with the date of each moved link', async () => {
        const shared = await addTag(owner, 'animals', [dog.id, hound.id]);
        const single = await addTag(owner, 'hunting', [hound.id]);
        const linkedAt = new Date('2026-03-01T00:00:00Z');
        await db.update(tagWords).set({ createdAt: linkedAt }).where(eq(tagWords.tagId, single.id));

        await merge();
        const links = await db.select().from(tagWords);
        expect(links.map((link) => [link.tagId, link.wordId]).sort()).toEqual([[shared.id, dog.id], [single.id, dog.id]].sort());
        expect(links.find((link) => link.tagId === single.id).createdAt).toEqual(linkedAt);
    });

    it("points the saved practice settings of every user to the kept word, one time, in place", async () => {
        const third = '11111111-1111-4111-8111-111111111111';
        const updatedAt = new Date('2026-03-01T00:00:00Z');
        const save = async (user, name, wordIds) => (await db.insert(practiceConfigs)
            .values({ userId: user.id, name, params: {}, wordIds, updatedAt }).returning())[0];
        const replaced = await save(owner, 'replaced', [third, hound.id]);
        const both = await save(other, 'both', [hound.id, third, dog.id]);
        const unrelated = await save(owner, 'unrelated', [third]);

        await merge();
        const byId = new Map((await db.select().from(practiceConfigs)).map((config) => [config.id, config]));
        expect(byId.get(replaced.id).wordIds).toEqual([third, dog.id]);
        expect(byId.get(both.id).wordIds).toEqual([dog.id, third]);
        expect(byId.get(unrelated.id).wordIds).toEqual([third]);
        expect(byId.get(replaced.id).updatedAt).toEqual(updatedAt);
    });

    it('leaves the saved practice sessions alone (DM-5: they handle a missing word)', async () => {
        const session = (await db.insert(practiceSessions).values({
            userId: owner.id, snapshot: { words: [dog.id, hound.id] }, summary: {}, expiresAt: new Date('2026-06-01T00:00:00Z'),
        }).returning())[0];
        await merge();
        const rows = await db.select().from(practiceSessions);
        expect(rows.map((row) => row.id)).toEqual([session.id]);
    });

    it("points another user's clone to the kept word", async () => {
        const clone = await createWord(other, noun('hound', 'Jagdhund'));
        await setWord(clone, { isCloned: true, originalCreatorId: owner.id, sourceWordId: hound.id });
        await merge();
        expect((await rowOf(clone.id)).sourceWordId).toBe(dog.id);
    });

    it('moves the "show anyway" choices of followers to the kept word, one row for each user', async () => {
        const third = await registerAndLogin('third');
        await db.insert(followedWordReveals).values([
            { userId: other.id, wordId: dog.id },
            { userId: other.id, wordId: hound.id },
            { userId: third.id, wordId: hound.id },
        ]);

        await merge().expect(200);

        const rows = await db.select().from(followedWordReveals);
        expect(rows.map((row) => [row.userId, row.wordId]).sort())
            .toEqual([[other.id, dog.id], [third.id, dog.id]].sort());
    });

    describe('the clue', () => {
        beforeEach(async () => {
            await setWord(dog, { clue: 'pet' });
            await setWord(hound, { clue: 'hunter' });
        });

        it.each([['a', 'pet'], ['b', 'hunter'], ['none', null]])('stores the choice "%s" of two different clues', async (clue, stored) => {
            const res = await merge(choices({ clue }));
            expect(res.body.clue).toBe(stored);
        });

        it('keeps the only clue, without a choice', async () => {
            await setWord(dog, { clue: null });
            const res = await merge(choices({ clue: 'none' }));
            expect(res.body.clue).toBe('hunter');
        });

        it('treats a clue of only spaces as no clue, so no choice is needed', async () => {
            await setWord(dog, { clue: '   ' });
            const res = await merge();
            expect(res.statusCode).toBe(200);
            expect(res.body.clue).toBe('hunter');
        });
    });

    describe('the origin', () => {
        const origin = (creator) => ({ isCloned: true, originalCreatorId: creator.id });

        it('keeps the only origin, without a choice', async () => {
            await setWord(hound, origin(other));
            const res = await merge(choices({ origin: 'a' }));
            expect(res.body).toMatchObject({ isCloned: true, originalCreator: other.id });
        });

        it('keeps the chosen origin when both words are clones', async () => {
            const source = await createWord(other, noun('dog', 'Hund'));
            await setWord(dog, origin(owner));
            await setWord(hound, { ...origin(other), sourceWordId: source.id });
            await merge(choices({ origin: 'b' }));
            expect(await rowOf(dog.id)).toMatchObject({ isCloned: true, originalCreatorId: other.id, sourceWordId: source.id });
        });

        it('does not make the kept word its own source', async () => {
            await setWord(hound, { ...origin(other), sourceWordId: dog.id });
            await merge();
            expect(await rowOf(dog.id)).toMatchObject({ isCloned: true, originalCreatorId: other.id, sourceWordId: null });
        });
    });

    describe('the meaning', () => {
        /** "dog / Hund": the dictionary has the sense "animal" for it. */
        const keepDog = () => merge(choices({ languages: { English: 'a', German: 'a', Spanish: 'b' } }));

        it('keeps a chosen key that fits before the inferred key of the older word', async () => {
            await setWord(dog, { ...ANIMAL, meaningSense: 'morally reprehensible person — see also scoundrel', meaningStatus: 'inferred' });
            await setWord(hound, { ...ANIMAL, meaningStatus: 'chosen' });
            await keepDog();
            expect(await rowOf(dog.id)).toMatchObject({ ...ANIMAL, meaningStatus: 'chosen', meaningLocked: false });
        });

        it('replaces a key that does not fit with the new inference', async () => {
            await setWord(dog, { ...LAKE, meaningStatus: 'chosen' });
            await setWord(hound, NO_KEY);
            await keepDog();
            expect(await rowOf(dog.id)).toMatchObject({ meaningLemma: 'dog', meaningLocked: false });
        });

        it('keeps a locked key that does not fit, before a chosen key that fits', async () => {
            await setWord(dog, { ...ANIMAL, meaningStatus: 'chosen' });
            await setWord(hound, { ...LAKE, meaningStatus: 'inferred_tie', meaningLocked: true });
            await keepDog();
            expect(await rowOf(dog.id)).toMatchObject({ ...LAKE, meaningStatus: 'inferred_tie', meaningLocked: true });
        });

        it('keeps the locked key of the older word when both words are locked', async () => {
            await setWord(dog, { ...LAKE, meaningStatus: 'chosen', meaningLocked: true });
            await setWord(hound, { ...ANIMAL, meaningStatus: 'chosen', meaningLocked: true });
            await keepDog();
            expect(await rowOf(dog.id)).toMatchObject({ ...LAKE, meaningLocked: true });
        });

        it('does not keep a lock that has no key', async () => {
            await setWord(dog, { ...NO_KEY, meaningLocked: true });
            await keepDog();
            expect(await rowOf(dog.id)).toMatchObject({ meaningLemma: 'dog', meaningLocked: false });
        });
    });

    it('lets only one of two merges of the same words succeed', async () => {
        const results = await Promise.all([
            merge(),
            merge({ a: hound.id, b: dog.id, languages: { English: 'b', German: 'a', Spanish: 'a' } }),
        ]);
        expect(results.map((res) => res.statusCode).sort()).toEqual([200, 404]);
    });

    describe('a refused request changes nothing', () => {
        const refuses = async (status, message, body, token) => {
            const before = await everything();
            const res = await merge(body, token);
            expect(res.statusCode).toBe(status);
            if (message) expect(res.body.message).toBe(message);
            expect(await everything()).toEqual(before);
        };

        it.each([
            ['no choices', undefined],
            ['a missing language', { English: 'a', German: 'b' }],
            ['an extra language', { English: 'a', German: 'b', Spanish: 'b', French: 'a' }],
            ['another language in the place of one', { English: 'a', German: 'b', French: 'b' }],
            ['a word that does not have the language', { English: 'a', German: 'b', Spanish: 'a' }],
            ['an unknown value', { English: 'a', German: 'b', Spanish: 'c' }],
        ])('%s', (_name, languages) => refuses(400, 'Invalid merge choice', choices({ languages })));

        it('fewer than 2 languages', () => refuses(
            400, 'Please add 2 or more translations', choices({ languages: { English: 'a', German: 'drop', Spanish: 'drop' } }),
        ));

        it('no clue choice for two different clues', async () => {
            await setWord(dog, { clue: 'pet' });
            await setWord(hound, { clue: 'hunter' });
            await refuses(400, 'Invalid merge choice', choices());
        });

        it('no origin choice for two clones', async () => {
            await setWord(dog, { isCloned: true });
            await setWord(hound, { isCloned: true });
            await refuses(400, 'Invalid merge choice', choices({ origin: 'none' }));
        });

        it('an unknown word', () => refuses(404, 'Word not found', choices({ b: UNKNOWN_ID })));
        it("another user's words", () => refuses(403, 'User not authorized', choices(), other.token));
        it('the same word two times', () => refuses(400, 'Invalid merge request', choices({ b: dog.id })));

        it('two different parts of speech', async () => {
            const bark = await createWord(owner, verb());
            await refuses(400, 'Words have different parts of speech', choices({ b: bark.id }));
        });

        it('no token', async () => {
            const res = await request(app).post('/api/words/merge').send(choices());
            expect(res.statusCode).toBe(401);
        });
    });
});
