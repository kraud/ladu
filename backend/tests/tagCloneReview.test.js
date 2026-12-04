// The clone review of a tag: the preview, the choice for each word that the user already has, the
// links and the merge queue rows (.context/features/word-intake.md, FC-13 to FC-17).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const crypto = require('crypto');
const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { exercisePerformances, mergeQueue, tags, tagWords, translations, userFollowingTags, words } = require('../src/db/schema');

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

        expect(res.body).toEqual({ tag: null, clonedWordCount: 3, skippedCount: 1, linkedCount: 0, mergeCount: 1, mergedCount: 0 });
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

/** A word of the learner or the author, as `{ language: base form }`. */
const formsOf = async (wordId, user = learner) => {
    const res = await as(user)('get', `/api/words/${wordId}`).expect(200);
    return Object.fromEntries(res.body.translations.map((t) => [t.language, t.cases.find((c) => c.caseName === BASE_CASE[t.language]).word]));
};

const practise = async (userId, wordId, language) => {
    const [translation] = (await db.select().from(translations).where(eq(translations.wordId, wordId)))
        .filter((t) => t.language === language);
    await db.insert(exercisePerformances).values({ userId, wordId, translationId: translation.id, translationLanguage: language });
};

/** A tag with one word (English, German) that matches an own word (English "Dog", German, Spanish). */
const mergeTag = async () => {
    const source = await saveNoun(author, { English: 'dog', German: 'Hund' });
    const own = await saveNoun(learner, { English: 'Dog', German: 'hund', Spanish: 'perro' });
    const tagId = await tagWith([source]);
    const [{ userId }] = await db.select().from(words).where(eq(words.id, own));
    return { tagId, source, own, userId };
};

describe('POST /api/tags/:id/clone with a resolved merge', () => {
    it.each([
        ['mine', { English: 'Dog', German: 'Hund', Spanish: 'perro' }],
        ['tag', { English: 'dog', German: 'Hund', Spanish: 'perro' }],
    ])('prefer "%s": merges at once, keeps the own word, gives it the new tag and queues nothing', async (prefer, expected) => {
        const t = await mergeTag();

        const res = await clone(t.tagId, { choices: { [t.source]: { ownWordId: t.own, prefer } } });

        expect(res.statusCode).toBe(200);
        expect(res.body).toMatchObject({ mergedCount: 1, mergeCount: 0, wordCount: 1 });
        expect(await ownIds()).toEqual([t.own]);
        expect(await idsOnTag(res.body.id)).toEqual([t.own]);
        expect(await formsOf(t.own)).toEqual(expected);
        expect(await queue()).toEqual([]);
    });

    it('follows the choices of the merge screen', async () => {
        const t = await mergeTag();

        const res = await clone(t.tagId, {
            choices: { [t.source]: { ownWordId: t.own, merge: { languages: { English: 'b', German: 'a', Spanish: 'drop' } } } },
        });

        expect(res.statusCode).toBe(200);
        expect(Object.keys(await formsOf(t.own)).sort()).toEqual(['English', 'German']);
        expect((await formsOf(t.own)).English).toBe('dog');
    });

    it('refuses the whole clone when the own word of a choice is not the match, and names the tag word', async () => {
        const t = await mergeTag();
        const other = await saveNoun(learner, { English: 'house', German: 'Haus' });
        const tagsBefore = (await db.select().from(tags)).length;

        const res = await clone(t.tagId, { choices: { [t.source]: { ownWordId: other, prefer: 'mine' } } });

        expect(res.statusCode).toBe(409);
        expect(res.body.message).toBe(`Clone merge of word ${t.source}: Merge choice is out of date`);
        expect((await ownIds()).sort()).toEqual([t.own, other].sort());
        expect((await db.select().from(tags)).length).toBe(tagsBefore);
    });

    it('refuses two words that merge into one own word', async () => {
        const first = await saveNoun(author, { English: 'dog', German: 'Hund' });
        const second = await saveNoun(author, { English: 'Dog', German: 'hund' });
        const own = await saveNoun(learner, { English: 'dog', German: 'Hund' });
        const tagId = await tagWith([first, second]);
        const choice = { ownWordId: own, prefer: 'mine' };

        const res = await clone(tagId, { choices: { [first]: choice, [second]: choice } });

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toMatch(/Another word merges into the same word$/);
        expect(await ownIds()).toEqual([own]);
    });

    it('refuses merge choices that no longer fit the languages, and stores nothing', async () => {
        const t = await mergeTag();

        const res = await clone(t.tagId, { choices: { [t.source]: { ownWordId: t.own, merge: { languages: { English: 'a' } } } } });

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe(`Clone merge of word ${t.source}: Invalid merge choice`);
        expect(await ownIds()).toEqual([t.own]);
    });

    it.each([
        ['no own word', { prefer: 'mine' }],
        ['no kind', { ownWordId: crypto.randomUUID() }],
        ['two kinds', { ownWordId: crypto.randomUUID(), prefer: 'mine', merge: { languages: {} } }],
    ])('refuses a resolved merge with %s', async (_name, choice) => {
        const t = await mergeTag();

        const res = await clone(t.tagId, { choices: { [t.source]: choice } });

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid clone choices');
    });

    it('reads a body over 100 kB', async () => {
        const t = await mergeTag();
        const choices = Object.fromEntries(Array.from({ length: 3000 }, () => [crypto.randomUUID(), 'skip']));

        expect((await clone(t.tagId, { choices })).statusCode).toBe(200);
    });
});

describe('the practice history of a resolved merge', () => {
    it('the clone preview counts what each preference deletes', async () => {
        const t = await mergeTag();
        await practise(t.userId, t.own, 'English');
        await practise(t.userId, t.own, 'Spanish');
        await practise(t.userId, t.source, 'German');

        const res = await preview(learner, t.tagId).expect(200);

        // "tag" deletes the own English; "mine" deletes the copied German.
        expect(res.body.matches[0].historyLost).toEqual({ tag: 1, mine: 1 });
    });
});

describe('GET /api/tags/:id/clone-merge-preview', () => {
    const mergePreview = (user, tagId, word, own) =>
        as(user)('get', `/api/tags/${tagId}/clone-merge-preview?word=${word}&own=${own}`);

    it('answers the own word as `a` and the tag word as the copy `b`, and changes nothing', async () => {
        const t = await mergeTag();
        await practise(t.userId, t.source, 'German');

        const res = await mergePreview(learner, t.tagId, t.source, t.own);

        expect(res.statusCode).toBe(200);
        expect(res.body.keptId).toBe(t.own);
        expect(res.body.words.a.id).toBe(t.own);
        expect(res.body.words.b).toMatchObject({ id: t.source, tags: [], origin: { sourceWordId: t.source, originalCreatorName: 'author' } });
        expect(Object.keys(res.body.words.b.practice)).toHaveLength(1);
        expect(await ownIds()).toEqual([t.own]);
    });

    it('refuses a word that is not on the tag, a second word that is not own, and a tag that is not Public', async () => {
        const t = await mergeTag();
        const outside = await saveNoun(author, { English: 'house', German: 'Haus' });
        const hidden = await as(author)('post', '/api/tags').send({ label: 'private', visibility: 'Private', wordIds: [outside] });

        expect((await mergePreview(learner, t.tagId, outside, t.own)).statusCode).toBe(404);
        expect((await mergePreview(learner, t.tagId, t.source, outside)).statusCode).toBe(403);
        expect((await mergePreview(learner, hidden.body.id, outside, t.own)).statusCode).toBe(403);
        expect((await mergePreview(learner, t.tagId, 'x', t.own)).statusCode).toBe(400);
    });
});
