// The clone review of a tag: the preview, the choice for each word that the user already has, the
// links and the merge queue rows (.context/plans/word-intake-2-follow-clone.md, FC-13 to FC-17).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const crypto = require('crypto');
const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { mergeQueue, tags, tagWords, userFollowingTags, words } = require('../src/db/schema');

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

const saveNoun = async (user, wordsByLanguage) => {
    const res = await as(user)('post', '/api/words').send({ partOfSpeech: 'Noun', translations: complete('Noun', forms(wordsByLanguage)) });
    expect(res.statusCode).toBe(200);
    return res.body.id;
};

const tagWith = async (wordIds, visibility = 'Public') => {
    const res = await as(author)('post', '/api/tags').send({ label: 'animals', visibility, wordIds });
    expect(res.statusCode).toBe(200);
    return res.body.id;
};

/**
 * A Public tag of four words: the learner has a copy of the first (with other forms), a strong match of
 * the second, a weak match of the third, and nothing like the fourth.
 */
const reviewTag = async () => {
    const copied = await saveNoun(author, { English: 'knife', German: 'Messer' });
    const strong = await saveNoun(author, { English: 'dog', German: 'Hund' });
    const weak = await saveNoun(author, { German: 'Baum', English: 'tree' });
    const fresh = await saveNoun(author, { English: 'house', German: 'Haus' });
    const copy = await saveNoun(learner, { English: 'blade', German: 'Klinge' });
    await db.update(words).set({ sourceWordId: copied, isCloned: true }).where(eq(words.id, copy));
    const ownStrong = await saveNoun(learner, { English: 'Dog', German: 'hund' });
    const ownWeak = await saveNoun(learner, { German: 'Baum', Spanish: 'árbol' });
    const tagId = await tagWith([copied, strong, weak, fresh]);
    return { tagId, copied, strong, weak, fresh, copy, ownStrong, ownWeak };
};

const preview = (user, tagId) => as(user)('get', `/api/tags/${tagId}/clone-preview`);
const clone = (tagId, body) => as(learner)('post', `/api/tags/${tagId}/clone`).send({ visibility: 'Private', ...body });

/** The source words of the learner's copies that a clone made. */
const copiedSources = async (before) =>
    (await db.select().from(words).where(eq(words.userId, learner.id)))
        .filter((word) => !before.includes(word.id))
        .map((word) => word.sourceWordId)
        .sort();
const ownIds = async () => (await db.select().from(words).where(eq(words.userId, learner.id))).map((word) => word.id);
const idsOnTag = async (tagId) => (await db.select().from(tagWords).where(eq(tagWords.tagId, tagId))).map((row) => row.wordId);
const queue = () => db.select().from(mergeQueue);

describe('GET /api/tags/:id/clone-preview', () => {
    it('lists the words that the user already has, with the reason, and changes nothing', async () => {
        const t = await reviewTag();
        const before = await ownIds();

        const res = await preview(learner, t.tagId);

        expect(res.statusCode).toBe(200);
        expect(res.body.wordCount).toBe(4);
        expect(res.body.matches.map((m) => [m.word.id, m.ownWord.id, m.reason, m.strength])).toEqual([
            [t.copied, t.copy, 'copy', null],
            [t.strong, t.ownStrong, 'match', 'strong'],
            [t.weak, t.ownWeak, 'match', 'weak'],
        ]);
        expect(res.body.matches[1].word).toEqual({ id: t.strong, partOfSpeech: 'Noun', forms: expect.anything() });
        expect(await ownIds()).toEqual(before);
        expect(await queue()).toEqual([]);
    });

    it('refuses an unknown tag, an own tag, a tag that is not Public, and a request with no token', async () => {
        const tagId = await tagWith([await saveNoun(author, { English: 'dog', German: 'Hund' })], 'Private');

        expect((await preview(learner, crypto.randomUUID())).statusCode).toBe(404);
        expect((await preview(learner, 'not-an-id')).statusCode).toBe(404);
        expect((await preview(author, tagId)).statusCode).toBe(400);
        expect((await preview(learner, tagId)).statusCode).toBe(403);
        expect((await request(app).get(`/api/tags/${tagId}/clone-preview`)).statusCode).toBe(401);
    });
});

describe('POST /api/tags/:id/clone with a review', () => {
    it('by default skips a copy and a strong match, and clones a weak match and a new word', async () => {
        const t = await reviewTag();
        const before = await ownIds();

        const res = await clone(t.tagId, { choices: {} });

        expect(res.statusCode).toBe(200);
        expect(res.body).toMatchObject({ wordCount: 2, skippedCount: 2, linkedCount: 0, mergeCount: 0 });
        expect(await copiedSources(before)).toEqual([t.weak, t.fresh].sort());
        expect(await queue()).toEqual([]);
    });

    it('follows the choices, and ignores a choice for a word that does not match', async () => {
        const t = await reviewTag();
        const before = await ownIds();

        const res = await clone(t.tagId, { choices: { [t.strong]: 'clone', [t.weak]: 'skip', [t.fresh]: 'skip' } });

        expect(res.body).toMatchObject({ skippedCount: 2 });
        expect(await copiedSources(before)).toEqual([t.strong, t.fresh].sort());
    });

    it('finds the matches again: a word whose match is gone is cloned', async () => {
        const t = await reviewTag();
        await as(learner)('delete', `/api/words/${t.ownStrong}`).expect(200);
        const before = await ownIds();

        const res = await clone(t.tagId, { choices: { [t.strong]: 'skip' }, linkMatches: true });

        expect(res.body).toMatchObject({ skippedCount: 1, linkedCount: 1 });
        expect(await copiedSources(before)).toContain(t.strong);
    });

    it('adds the own words of the skipped rows to the new tag', async () => {
        const t = await reviewTag();

        const res = await clone(t.tagId, { choices: {}, linkMatches: true });

        expect(res.body.linkedCount).toBe(2);
        expect(res.body.wordCount).toBe(4);
        expect(await idsOnTag(res.body.id)).toEqual(expect.arrayContaining([t.copy, t.ownStrong]));
        expect(await idsOnTag(res.body.id)).not.toContain(t.ownWeak);
    });

    it('links an own word one time when it stands for two skipped words', async () => {
        const first = await saveNoun(author, { English: 'dog', German: 'Hund' });
        const second = await saveNoun(author, { English: 'Dog', German: 'hund' });
        const own = await saveNoun(learner, { English: 'dog', German: 'Hund' });
        const tagId = await tagWith([first, second]);

        const res = await clone(tagId, { choices: {}, linkMatches: true });

        expect(res.body).toMatchObject({ skippedCount: 2, linkedCount: 1, wordCount: 1 });
        expect(await idsOnTag(res.body.id)).toEqual([own]);
    });

    it('queues each "merge" choice as a pair of the new copy and the own word', async () => {
        const t = await reviewTag();

        const res = await clone(t.tagId, { choices: { [t.copied]: 'merge', [t.strong]: 'merge' } });

        expect(res.body.mergeCount).toBe(2);
        const rows = await queue();
        const sources = new Map((await db.select().from(words)).map((word) => [word.id, word.sourceWordId]));
        expect(rows.map((row) => [sources.get(row.wordId), row.otherWordId, row.sourceTagId]).sort()).toEqual([
            [t.copied, t.copy, res.body.id],
            [t.strong, t.ownStrong, res.body.id],
        ].sort());

        // A tag delete keeps the pairs; a delete of either word removes its pair.
        await as(learner)('delete', `/api/tags/${res.body.id}`).expect(200);
        expect((await queue()).map((row) => row.sourceTagId)).toEqual([null, null]);
        await as(learner)('delete', `/api/words/${rows[0].wordId}`).expect(200);
        await as(learner)('delete', `/api/words/${rows[1].otherWordId}`).expect(200);
        expect(await queue()).toEqual([]);
    });

    it('without a tag: queues the pair with no tag, links nothing, and ends the follow', async () => {
        const t = await reviewTag();
        await as(learner)('post', `/api/tags/${t.tagId}/follow`).expect(200);
        const tagsBefore = (await db.select().from(tags)).length;

        const res = await as(learner)('post', `/api/tags/${t.tagId}/clone`)
            .send({ keepTag: false, choices: { [t.strong]: 'merge' }, linkMatches: true });

        expect(res.body).toEqual({ tag: null, clonedWordCount: 3, skippedCount: 1, linkedCount: 0, mergeCount: 1 });
        expect((await queue()).map((row) => row.sourceTagId)).toEqual([null]);
        expect((await db.select().from(tags)).length).toBe(tagsBefore);
        expect(await db.select().from(userFollowingTags)).toEqual([]);
    });

    it('without `choices` copies every word, links nothing and queues nothing', async () => {
        const t = await reviewTag();
        const before = await ownIds();

        const res = await clone(t.tagId, { linkMatches: true });

        expect(res.body).toMatchObject({ wordCount: 4, skippedCount: 0, linkedCount: 0, mergeCount: 0 });
        expect(await copiedSources(before)).toHaveLength(4);
        expect(await queue()).toEqual([]);
    });

    it.each([
        ['an unknown choice', { choices: { any: 'keep' } }, 'Invalid clone choices'],
        ['a list of choices', { choices: ['skip'] }, 'Invalid clone choices'],
        ['null choices', { choices: null }, 'Invalid clone choices'],
        ['a linkMatches that is not a boolean', { choices: {}, linkMatches: 'yes' }, 'Invalid linkMatches value'],
    ])('refuses %s and copies nothing', async (_name, body, message) => {
        const t = await reviewTag();
        const before = await ownIds();

        const res = await clone(t.tagId, body);

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe(message);
        expect(await ownIds()).toEqual(before);
    });
});
