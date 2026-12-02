// The merge queue of a tag clone: the list, the bulk merge (all or nothing) and "Not a duplicate"
// (.context/plans/word-intake-2-follow-clone.md, FC-18 to FC-20 and FC-28).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const crypto = require('crypto');
const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { exercisePerformances, mergeQueue, translationCases, translations, words } = require('../src/db/schema');

beforeAll(() => testDb.connectDB());
afterAll(async () => {
    await testDb.closeDB();
    await pool.end();
});

const registerAndLogin = async (username) => {
    const email = `${username}@test.com`;
    await request(app).post('/api/users').send({ name: username, email, username, password: 'pass123', languages: ['English', 'German'] });
    return (await request(app).post('/api/users/login').send({ email, password: 'pass123' })).body;
};

const BASE_CASE = { English: 'singularEN', German: 'singularNominativDE', Spanish: 'singularES' };

/** The translations of a noun: language → singular. */
const forms = (wordsByLanguage) =>
    Object.entries(wordsByLanguage).map(([language, word]) => ({ language, cases: [{ caseName: BASE_CASE[language], word }] }));

const as = (user) => (method, url) => request(app)[method](url).set('Authorization', `Bearer ${user.token}`);

let author;
let learner;
beforeEach(async () => {
    await testDb.clearDB();
    author = await registerAndLogin('author');
    learner = await registerAndLogin('learner');
});

const saveNoun = async (user, wordsByLanguage, clue) => {
    const res = await as(user)('post', '/api/words')
        .send({ partOfSpeech: 'Noun', clue, translations: complete('Noun', forms(wordsByLanguage)) });
    expect(res.statusCode).toBe(200);
    return res.body.id;
};

/** A new Public tag of the author with these words, cloned by the learner with "Clone and merge" for each. */
let tagNumber = 0;
const cloneToMerge = async (wordIds, body = {}) => {
    tagNumber += 1;
    const tag = (await as(author)('post', '/api/tags').send({ label: `tag ${tagNumber}`, visibility: 'Public', wordIds })).body;
    const res = await as(learner)('post', `/api/tags/${tag.id}/clone`)
        .send({ visibility: 'Private', choices: Object.fromEntries(wordIds.map((id) => [id, 'merge'])), ...body });
    expect(res.statusCode).toBe(200);
    return res.body.id;
};

const getQueue = async (query = '', user = learner) => (await as(user)('get', `/api/words/merge-queue${query}`).expect(200)).body.pairs;
const bulk = (ids, prefer, user = learner) =>
    as(user)('post', '/api/words/merge-queue/merge').send({ items: Array.isArray(ids) ? ids.map((id) => ({ id, prefer })) : ids });
const rows = () => db.select().from(mergeQueue);

/** The stored word: its clue, source and the base form of each language. */
const stored = async (wordId) => {
    const [word] = await db.select().from(words).where(eq(words.id, wordId));
    if (!word) return null;
    const cases = await db
        .select({ language: translations.language, caseName: translationCases.caseName, word: translationCases.word })
        .from(translations)
        .innerJoin(translationCases, eq(translationCases.translationId, translations.id))
        .where(eq(translations.wordId, wordId));
    const base = Object.fromEntries(
        cases.filter((c) => c.caseName === BASE_CASE[c.language]).map((c) => [c.language, c.word]),
    );
    return { clue: word.clue, sourceWordId: word.sourceWordId, forms: base };
};

const practise = async (wordId, language) => {
    const [translation] = (await db.select().from(translations).where(eq(translations.wordId, wordId)))
        .filter((t) => t.language === language);
    await db.insert(exercisePerformances).values({
        userId: learner.id, wordId, translationId: translation.id, translationLanguage: language, averageTranslationKnowledge: 50,
    });
};

/** The learner has dog / Hund; the author's word has other spellings and one more language. */
const dogPair = async ({ ownClue, tagClue, body } = {}) => {
    const own = await saveNoun(learner, { English: 'dog', German: 'Hund' }, ownClue);
    const source = await saveNoun(author, { English: 'Dog', German: 'Hund', Spanish: 'perro' }, tagClue);
    const tagId = await cloneToMerge([source], body);
    const [row] = await rows();
    return { own, source, tagId, row, copy: row.wordId };
};

describe('GET /api/words/merge-queue', () => {
    it("lists this user's pairs with both words, the match now and the history that each choice deletes", async () => {
        const { own, copy, row, tagId } = await dogPair();
        await practise(own, 'English');
        await practise(own, 'German');
        await practise(copy, 'German');
        await practise(copy, 'Spanish');

        const pairs = await getQueue();

        expect(pairs).toEqual([{
            id: row.id,
            word: { id: copy, partOfSpeech: 'Noun', forms: { Spanish: 'perro', English: 'Dog', German: 'Hund' } },
            otherWord: { id: own, partOfSpeech: 'Noun', forms: { English: 'dog', German: 'Hund' } },
            creatorName: 'author',
            strength: 'strong',
            // The tag's version replaces the two shared translations of the own word; "my version" only the copy's German.
            historyLost: { tag: 2, mine: 1 },
        }]);
        expect(await getQueue(`?sourceTag=${tagId}`)).toHaveLength(1);
        expect(await getQueue(`?sourceTag=${crypto.randomUUID()}`)).toEqual([]);
        expect(await getQueue('?sourceTag=none')).toEqual([]);
        expect(await getQueue('', author)).toEqual([]);
    });

    it('lists the pairs with no tag, and refuses a bad filter and a request with no token', async () => {
        await dogPair({ body: { keepTag: false } });

        expect(await getQueue('?sourceTag=none')).toHaveLength(1);
        await as(learner)('get', '/api/words/merge-queue?sourceTag=abc').expect(400);
        await request(app).get('/api/words/merge-queue').expect(401);
    });

    it('counts the history in merge order when one own word is in two pairs', async () => {
        const own = await saveNoun(learner, { English: 'dog', German: 'Hund' });
        const first = await saveNoun(author, { English: 'dog', German: 'Hund' });
        const second = await saveNoun(author, { English: 'Dog', German: 'Hund' });
        await cloneToMerge([first]);
        await cloneToMerge([second]);
        const [firstRow] = (await rows()).sort((a, b) => a.createdAt - b.createdAt);
        await practise(own, 'English');
        await practise(firstRow.wordId, 'German');

        const pairs = await getQueue();

        // Tag: step 1 deletes the own English, step 2 the German that step 1 brought. Mine: step 1 deletes it.
        expect(pairs.map((p) => p.historyLost)).toEqual([{ tag: 1, mine: 1 }, { tag: 1, mine: 0 }]);
    });
});

describe('POST /api/words/merge-queue/merge', () => {
    it('"mine" keeps the own translations in shared languages and takes the others from the copy', async () => {
        const { own, copy, source, row } = await dogPair({ ownClue: 'pet', tagClue: 'animal' });

        const res = await bulk([row.id], 'mine');

        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual({ mergedCount: 1 });
        expect(await stored(own)).toEqual({
            clue: 'pet', sourceWordId: source, forms: { English: 'dog', German: 'Hund', Spanish: 'perro' },
        });
        expect(await stored(copy)).toBeNull();
        expect(await rows()).toEqual([]);
    });

    it('"tag" keeps the translations and the clue of the copy in the older own word', async () => {
        const { own, copy, row } = await dogPair({ ownClue: 'pet', tagClue: 'animal' });

        await bulk([row.id], 'tag').expect(200);

        expect(await stored(own)).toMatchObject({ clue: 'animal', forms: { English: 'Dog', German: 'Hund', Spanish: 'perro' } });
        expect(await stored(copy)).toBeNull();
    });

    it('merges each pair with its own preference in one request, and refuses one pair two times', async () => {
        const ownDog = await saveNoun(learner, { English: 'dog', German: 'Hund' });
        const ownCat = await saveNoun(learner, { English: 'cat', German: 'Katze' });
        const dog = await saveNoun(author, { English: 'Dog', German: 'Hund', Spanish: 'perro' });
        const cat = await saveNoun(author, { English: 'Cat', German: 'Katze', Spanish: 'gato' });
        await cloneToMerge([dog, cat]);
        const queue = await rows();
        const idOf = (own) => queue.find((row) => row.otherWordId === own).id;

        const twice = await as(learner)('post', '/api/words/merge-queue/merge')
            .send({ items: [{ id: idOf(ownDog), prefer: 'mine' }, { id: idOf(ownDog), prefer: 'tag' }] });
        expect(twice.statusCode).toBe(400);

        const res = await as(learner)('post', '/api/words/merge-queue/merge')
            .send({ items: [{ id: idOf(ownDog), prefer: 'mine' }, { id: idOf(ownCat), prefer: 'tag' }] });

        expect(res.body).toEqual({ mergedCount: 2 });
        expect((await stored(ownDog)).forms).toEqual({ English: 'dog', German: 'Hund', Spanish: 'perro' });
        expect((await stored(ownCat)).forms).toEqual({ English: 'Cat', German: 'Katze', Spanish: 'gato' });
        expect(await rows()).toEqual([]);
    });

    it('merges a pair with the choices of a manual merge, and takes the words from the pair, not from the request', async () => {
        const { own, copy, row } = await dogPair();

        const bad = await as(learner)('post', '/api/words/merge-queue/merge').send({ items: [{ id: row.id, merge: { languages: 'x' } }] });
        expect(bad.statusCode).toBe(400);
        const both = await as(learner)('post', '/api/words/merge-queue/merge')
            .send({ items: [{ id: row.id, prefer: 'mine', merge: { languages: {} } }] });
        expect(both.statusCode).toBe(400);

        const res = await as(learner)('post', '/api/words/merge-queue/merge').send({
            items: [{ id: row.id, merge: { a: crypto.randomUUID(), languages: { English: 'a', German: 'b', Spanish: 'drop' } } }],
        });

        expect(res.body).toEqual({ mergedCount: 1 });
        expect((await stored(own)).forms).toEqual({ English: 'dog', German: 'Hund' });
        expect(await stored(copy)).toBeNull();
        expect(await rows()).toEqual([]);
    });

    it('"keep" removes the copy ("mine") or only the pair ("both"), with merges of other pairs in the same request', async () => {
        const ownDog = await saveNoun(learner, { English: 'dog', German: 'Hund' });
        const ownCat = await saveNoun(learner, { English: 'cat', German: 'Katze' });
        const ownEgg = await saveNoun(learner, { English: 'egg', German: 'Ei' });
        const dog = await saveNoun(author, { English: 'Dog', German: 'Hund', Spanish: 'perro' });
        const cat = await saveNoun(author, { English: 'Cat', German: 'Katze', Spanish: 'gato' });
        const egg = await saveNoun(author, { English: 'Egg', German: 'Ei', Spanish: 'huevo' });
        await cloneToMerge([dog, cat, egg]);
        const queue = await rows();
        const pairOf = (own) => queue.find((row) => row.otherWordId === own);

        const bad = await as(learner)('post', '/api/words/merge-queue/merge')
            .send({ items: [{ id: pairOf(ownDog).id, keep: 'tag' }] });
        expect(bad.statusCode).toBe(400);
        const mixed = await as(learner)('post', '/api/words/merge-queue/merge')
            .send({ items: [{ id: pairOf(ownDog).id, keep: 'both', prefer: 'mine' }] });
        expect(mixed.statusCode).toBe(400);

        const res = await as(learner)('post', '/api/words/merge-queue/merge').send({
            items: [
                { id: pairOf(ownDog).id, keep: 'mine' },
                { id: pairOf(ownCat).id, keep: 'both' },
                { id: pairOf(ownEgg).id, prefer: 'tag' },
            ],
        });

        // Only the merge counts.
        expect(res.body).toEqual({ mergedCount: 1 });
        expect(await stored(pairOf(ownDog).wordId)).toBeNull();
        expect((await stored(ownDog)).forms).toEqual({ English: 'dog', German: 'Hund' });
        expect(await stored(pairOf(ownCat).wordId)).not.toBeNull();
        expect((await stored(ownCat)).forms).toEqual({ English: 'cat', German: 'Katze' });
        expect((await stored(ownEgg)).forms).toEqual({ English: 'Egg', German: 'Ei', Spanish: 'huevo' });
        expect(await rows()).toEqual([]);
    });

    it('keeps the own clue when the copy has none, and the origin of the preferred copy', async () => {
        const { own, row } = await dogPair({ ownClue: 'pet' });
        const other = await saveNoun(author, { English: 'x', German: 'y' });
        await db.update(words).set({ isCloned: true, sourceWordId: other }).where(eq(words.id, own));

        await bulk([row.id], 'tag').expect(200);

        const merged = await stored(own);
        expect(merged.clue).toBe('pet');
        expect(merged.sourceWordId).not.toBe(other);
    });

    it('merges two copies into one own word', async () => {
        const own = await saveNoun(learner, { English: 'dog', German: 'Hund' });
        const first = await saveNoun(author, { English: 'dog', German: 'Hund', Spanish: 'perro' });
        const second = await saveNoun(author, { English: 'dog', German: 'Hund' });
        await cloneToMerge([first, second]);

        const res = await bulk((await rows()).map((r) => r.id), 'mine');

        expect(res.body).toEqual({ mergedCount: 2 });
        expect((await db.select().from(words).where(eq(words.userId, learner.id))).map((w) => w.id)).toEqual([own]);
    });

    // A later clone can match the copy of an earlier one: its pair names a word that the first merge removes.
    it('moves a pair that waits for a removed word to the kept word, and merges it too', async () => {
        const { own, copy, row } = await dogPair();
        const later = await saveNoun(author, { English: 'doggy', German: 'Wauwau' });
        await cloneToMerge([later], { choices: {} });
        const [laterCopy] = await db.select().from(words).where(eq(words.sourceWordId, later));
        await db.insert(mergeQueue).values({ userId: learner.id, wordId: laterCopy.id, otherWordId: copy });
        const [waiting] = (await rows()).filter((r) => r.id !== row.id);

        // The merge screen moves the pair too.
        const merge = await as(learner)('post', '/api/words/merge')
            .send({ a: own, b: copy, languages: { English: 'a', German: 'a', Spanish: 'b' } });
        expect(merge.statusCode).toBe(200);
        expect(await rows()).toEqual([expect.objectContaining({ id: waiting.id, wordId: laterCopy.id, otherWordId: own })]);

        await bulk([waiting.id], 'mine').expect(200);
        expect(await stored(laterCopy.id)).toBeNull();
    });

    it('changes nothing when one pair cannot be merged', async () => {
        const { own, copy, row } = await dogPair();
        // A pair that the merge refuses: two parts of speech. The API cannot make it.
        const verb = (await as(learner)('post', '/api/words').send({
            partOfSpeech: 'Verb',
            translations: complete('Verb', [
                { language: 'English', cases: [{ caseName: 'simplePresent1sEN', word: 'bark' }] },
                { language: 'German', cases: [{ caseName: 'infinitiveDE', word: 'bellen' }] },
            ]),
        })).body.id;
        const noun = await saveNoun(learner, { English: 'cat', German: 'Katze' });
        const [bad] = await db.insert(mergeQueue)
            .values({ userId: learner.id, wordId: noun, otherWordId: verb, createdAt: new Date(row.createdAt.getTime() + 1000) })
            .returning();

        const res = await bulk([row.id, bad.id], 'mine');

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Words have different parts of speech');
        expect(await stored(own)).not.toBeNull();
        expect(await stored(copy)).not.toBeNull();
        expect(await rows()).toHaveLength(2);
    });

    it.each([
        ['no id', [], 'mine'],
        ['201 ids', Array.from({ length: 201 }, () => crypto.randomUUID()), 'mine'],
        ['an id that is not a UUID', ['abc'], 'mine'],
        ['items that are not a list', 'abc', 'mine'],
        ['an unknown preference', [crypto.randomUUID()], 'theirs'],
    ])('refuses %s', async (_name, ids, prefer) => {
        const res = await bulk(ids, prefer);

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid merge queue request');
    });

    it("refuses another user's pair and a request with no token, and changes nothing", async () => {
        const { copy, row } = await dogPair();

        expect((await bulk([row.id], 'mine', author)).statusCode).toBe(404);
        expect((await bulk([row.id, crypto.randomUUID()], 'mine')).statusCode).toBe(404);
        await request(app).post('/api/words/merge-queue/merge').send({ items: [{ id: row.id, prefer: 'mine' }] }).expect(401);
        expect(await stored(copy)).not.toBeNull();
        expect(await rows()).toHaveLength(1);
    });
});

describe('DELETE /api/words/merge-queue/:id', () => {
    it('removes the pair and keeps both words', async () => {
        const { own, copy, row } = await dogPair();

        await as(learner)('delete', `/api/words/merge-queue/${row.id}`).expect(204);

        expect(await rows()).toEqual([]);
        expect(await stored(own)).not.toBeNull();
        expect(await stored(copy)).not.toBeNull();
    });

    it("refuses another user's pair, an unknown id and a request with no token", async () => {
        const { row } = await dogPair();

        await as(author)('delete', `/api/words/merge-queue/${row.id}`).expect(404);
        await as(learner)('delete', '/api/words/merge-queue/abc').expect(404);
        await request(app).delete(`/api/words/merge-queue/${row.id}`).expect(401);
        expect(await rows()).toHaveLength(1);
    });
});
