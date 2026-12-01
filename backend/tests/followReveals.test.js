// "Show anyway" for a hidden followed word, and the hidden words of a followed tag
// (.context/plans/word-intake-2-follow-clone.md, FC-8 to FC-10 and FC-24).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { followedWordReveals, tags } = require('../src/db/schema');

const NO_ID = '00000000-0000-4000-8000-000000000000';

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

const as = (user) => (method, url) => request(app)[method](url).set('Authorization', `Bearer ${user.token}`);

const saveNoun = async (user, english, german) => {
    const res = await as(user)('post', '/api/words').send({
        partOfSpeech: 'Noun',
        translations: complete('Noun', [
            { language: 'English', cases: [{ caseName: 'singularEN', word: english }] },
            { language: 'German', cases: [{ caseName: 'singularNominativDE', word: german }] },
        ]),
    });
    expect(res.statusCode).toBe(200);
    return res.body.id;
};

/** A Public tag of the author with these words. */
const createTag = async (label, wordIds) => {
    const tag = (await as(author)('post', '/api/tags').send({ label, visibility: 'Public' })).body;
    await as(author)('post', '/api/tags/links').send({ tagIds: [tag.id], wordIds }).expect(200);
    return tag.id;
};
const follow = (tagId) => as(follower)('post', `/api/tags/${tagId}/follow`).expect(200);

let author;
let follower;
let followed; // the author's "dog / Hund": the follower has a strong match
let own;
let tagId;
beforeEach(async () => {
    await testDb.clearDB();
    author = await registerAndLogin('author');
    follower = await registerAndLogin('follower');
    followed = await saveNoun(author, 'dog', 'Hund');
    own = await saveNoun(follower, 'dog', 'Hund');
    tagId = await createTag('animals', [followed]);
    await follow(tagId);
});

const reveal = (wordId, user = follower) => as(user)('post', `/api/words/${wordId}/reveal`);
const hideAgain = (wordId) => as(follower)('delete', `/api/words/${wordId}/reveal`);
const hiddenWords = (id = tagId, user = follower) => as(user)('get', `/api/tags/${id}/hidden-words`);
const reveals = () => db.select().from(followedWordReveals);
const listed = async () => (await as(follower)('get', '/api/words/simple').expect(200)).body.items.map(({ id }) => id).sort();
const practised = async () => {
    const res = await as(follower)('post', '/api/exercises/generate').send({
        languages: ['English', 'German'], partsOfSpeech: ['Noun'], amount: 10, type: 'Text-Input',
        multiLang: 'Multi-Language', wordSelection: 'Random',
    }).expect(200);
    return [...new Set(res.body.exercises.map(({ wordId }) => wordId))].sort();
};

const word = (id, english = 'dog', german = 'Hund') => ({ id, partOfSpeech: 'Noun', forms: { English: english, German: german } });

describe('show anyway', () => {
    it('shows a hidden word again, until the user hides it again', async () => {
        expect((await hiddenWords().expect(200)).body).toEqual({
            hidden: [{ word: word(followed), reason: 'match', ownWord: word(own), strength: 'strong' }],
            shownAnyway: [],
        });

        await reveal(followed).expect(204);

        expect(await listed()).toEqual([followed, own].sort());
        expect(await practised()).toEqual([followed, own].sort());
        expect((await hiddenWords()).body).toEqual({ hidden: [], shownAnyway: [{ word: word(followed), ownWord: word(own) }] });

        await hideAgain(followed).expect(204);

        expect(await listed()).toEqual([own]);
        expect((await hiddenWords()).body.shownAnyway).toEqual([]);
    });

    it('gives the same result when a request is sent two times', async () => {
        await reveal(followed).expect(204);
        await reveal(followed).expect(204);
        expect(await reveals()).toHaveLength(1);

        await hideAgain(followed).expect(204);
        await hideAgain(followed).expect(204);
        expect(await reveals()).toHaveLength(0);
    });

    it('does not show a word that the user has a copy of', async () => {
        await reveal(followed).expect(204);
        const copy = (await as(follower)('post', `/api/words/${followed}/clone`).expect(201)).body;

        expect(await listed()).not.toContain(followed);
        const { body } = await hiddenWords();
        expect(body.hidden.map(({ reason, ownWord }) => [reason, ownWord.id])).toEqual([['copy', copy.id]]);
        expect(body.shownAnyway).toEqual([]);
    });

    it('keeps listing a revealed word that no longer matches', async () => {
        await reveal(followed).expect(204);
        await as(follower)('delete', `/api/words/${own}`).expect(200);

        expect((await hiddenWords()).body).toEqual({ hidden: [], shownAnyway: [{ word: word(followed), ownWord: null }] });
    });

    it('forgets the choice when the word is deleted', async () => {
        await reveal(followed).expect(204);

        await as(author)('delete', `/api/words/${followed}`).expect(200);

        expect(await reveals()).toHaveLength(0);
    });
});

describe('the end of a follow', () => {
    it('removes the choices for the words of the tag, so they are hidden again after a new follow', async () => {
        await reveal(followed).expect(204);

        await as(follower)('delete', `/api/tags/${tagId}/follow`).expect(200);
        await follow(tagId);

        expect(await reveals()).toHaveLength(0);
        expect(await listed()).toEqual([own]);
    });

    it('keeps the choice for a word that is on another followed tag', async () => {
        await follow(await createTag('pets', [followed]));
        await reveal(followed).expect(204);

        await as(follower)('delete', `/api/tags/${tagId}/follow`).expect(200);

        expect(await listed()).toEqual([followed, own].sort());
    });

    it('also removes the choices when a clone of the tag ends the follow', async () => {
        await reveal(followed).expect(204);

        await as(follower)('post', `/api/tags/${tagId}/clone`).send({ visibility: 'Private' }).expect(200);

        expect(await reveals()).toHaveLength(0);
    });

    it('changes no choice for an unfollow of a tag that the user does not follow', async () => {
        const other = await createTag('pets', [followed]);
        await reveal(followed).expect(204);

        await as(follower)('delete', `/api/tags/${other}/follow`).expect(200);

        expect(await reveals()).toHaveLength(1);
    });
});

describe('refusals', () => {
    it('refuses a reveal of an own word', async () => {
        const res = await reveal(own).expect(400);
        expect(res.body.message).toBe('You already own this word');
    });

    it.each([
        ['a word that is on no followed tag', () => saveNoun(author, 'house', 'Haus')],
        ['an unknown word', () => NO_ID],
        ['an id that is no UUID', () => 'abc'],
    ])('answers 404 for a reveal of %s', async (_name, idOf) => {
        const id = await idOf();

        await reveal(id).expect(404);
        await hideAgain(id).expect(404);
    });

    it('refuses the hidden words of a tag that the user does not follow', async () => {
        const discover = await createTag('pets', [followed]);

        await hiddenWords(discover).expect(403);
        await hiddenWords(tagId, author).expect(403); // the owner
    });

    it('answers 404 for the hidden words of an unknown tag, or of a Private tag with no follow', async () => {
        const closed = await createTag('closed', [followed]);
        await db.update(tags).set({ visibility: 'Private' }).where(eq(tags.id, closed));

        for (const id of [closed, NO_ID, 'abc']) await hiddenWords(id).expect(404);
    });

    it('answers two empty lists for a followed tag that turned Private', async () => {
        await db.update(tags).set({ visibility: 'Private' }).where(eq(tags.id, tagId));

        expect((await hiddenWords().expect(200)).body).toEqual({ hidden: [], shownAnyway: [] });
        await reveal(followed).expect(404);
    });

    it('needs a token', async () => {
        await request(app).post(`/api/words/${followed}/reveal`).expect(401);
        await request(app).delete(`/api/words/${followed}/reveal`).expect(401);
        await request(app).get(`/api/tags/${tagId}/hidden-words`).expect(401);
    });
});
