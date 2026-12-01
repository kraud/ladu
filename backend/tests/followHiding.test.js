// Which followed words are hidden from a user who already has them
// (services/words/hiding.ts; .context/plans/word-intake-2-follow-clone.md, FC-3).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const path = require('path');
const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { tags, words } = require('../src/db/schema');
const { loadLexiconFile } = require('../scripts/lexicon/load');
const { hiddenFollowedWords } = require('../services/words/hiding');

const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');
const ANIMAL = { meaningLemma: 'dog', meaningSense: 'animal', meaningStatus: 'chosen' };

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
let follower;
beforeEach(async () => {
    await testDb.clearDB();
    await loadLexiconFile(pool, TRANSLATIONS);
    author = await registerAndLogin('author');
    follower = await registerAndLogin('follower');
});

const save = async (user, partOfSpeech, translations) => {
    const res = await as(user)('post', '/api/words').send({ partOfSpeech, translations: complete(partOfSpeech, translations) });
    expect(res.statusCode).toBe(200);
    return res.body.id;
};
const saveNoun = (user, wordsByLanguage) => save(user, 'Noun', forms(wordsByLanguage));

/** A Public tag of the author with these words, that the follower follows. */
const followTagWith = async (wordIds, label = 'animals') => {
    const tag = (await as(author)('post', '/api/tags').send({ label, visibility: 'Public' })).body;
    for (const wordId of wordIds) {
        await as(author)('post', '/api/tags/links').send({ tagIds: [tag.id], wordIds: [wordId] }).expect(200);
    }
    await as(follower)('post', `/api/tags/${tag.id}/follow`).expect(200);
    return tag.id;
};

const hidden = (options) => hiddenFollowedWords(db, follower.id, options);

describe('hiddenFollowedWords', () => {
    it('hides a followed word with the same meaning key as an own word', async () => {
        const followed = await saveNoun(author, { English: 'dog', German: 'Hund' });
        const own = await saveNoun(follower, { English: 'doggy', German: 'Wauwau' });
        await db.update(words).set(ANIMAL).where(eq(words.id, followed));
        await db.update(words).set(ANIMAL).where(eq(words.id, own));
        await followTagWith([followed]);

        expect(await hidden()).toEqual([{ wordId: followed, reason: 'match', ownWordId: own, strength: 'meaning' }]);
    });

    // "dog / Hund" is a tie in the fixture, so the text decides.
    it('hides a followed word with a strong text match', async () => {
        const followed = await saveNoun(author, { English: 'dog', German: 'Hund' });
        const own = await saveNoun(follower, { English: 'Dog', German: 'hund' });
        await followTagWith([followed]);

        expect(await hidden()).toEqual([{ wordId: followed, reason: 'match', ownWordId: own, strength: 'strong' }]);
    });

    it.each([
        ['weak', { German: 'Hund', English: 'dog' }, { German: 'Hund', Spanish: 'perro' }],
        ['conflicting', { English: 'house', Spanish: 'casa' }, { English: 'home', Spanish: 'casa' }],
    ])('does not hide a %s match', async (_name, ownForms, followedForms) => {
        const followed = await saveNoun(author, followedForms);
        await saveNoun(follower, ownForms);
        await followTagWith([followed]);

        expect(await hidden()).toEqual([]);
    });

    it('reports a copy as a copy only', async () => {
        const followed = await saveNoun(author, { English: 'dog', German: 'Hund' });
        await followTagWith([followed]);
        const copy = (await as(follower)('post', `/api/words/${followed}/clone`).expect(201)).body;

        expect(await hidden()).toEqual([{ wordId: followed, reason: 'copy', ownWordId: copy.id }]);
    });

    it('names the best of several own words', async () => {
        const followed = await saveNoun(author, { English: 'dog', German: 'Hund' });
        await saveNoun(follower, { English: 'dog', German: 'Hund' }); // strong, and the older word
        const sameMeaning = await saveNoun(follower, { English: 'doggy', German: 'Wauwau' });
        await db.update(words).set(ANIMAL).where(eq(words.id, followed));
        await db.update(words).set(ANIMAL).where(eq(words.id, sameMeaning));
        await followTagWith([followed]);

        expect(await hidden()).toEqual([{ wordId: followed, reason: 'match', ownWordId: sameMeaning, strength: 'meaning' }]);
    });

    it('hides nothing of a tag that turned Private', async () => {
        const followed = await saveNoun(author, { English: 'dog', German: 'Hund' });
        await saveNoun(follower, { English: 'dog', German: 'Hund' });
        const tagId = await followTagWith([followed]);
        await db.update(tags).set({ visibility: 'Private' }).where(eq(tags.id, tagId));

        expect(await hidden()).toEqual([]);
    });

    // An invented pair: it has no meaning key, so only the stored forms can find it.
    it('hides a paired conjunction for the same pair, and not for its first part alone', async () => {
        const pair = (language, suffix, first, second) => ({ language, cases: [
            { caseName: `conjunction${suffix}`, word: first },
            { caseName: `correlative${suffix}`, word: 'true' },
            { caseName: `secondPart${suffix}`, word: second },
        ] });
        const both = [pair('German', 'DE', 'blorf', 'blarf'), pair('English', 'EN', 'blurf', 'blirf')];
        const samePair = await save(author, 'Conjunction', both);
        const otherPair = await save(author, 'Conjunction', [pair('German', 'DE', 'blorf', 'zonk'), pair('English', 'EN', 'blurf', 'zink')]);
        const own = await save(follower, 'Conjunction', both);
        await followTagWith([samePair, otherPair]);

        expect(await hidden()).toEqual([{ wordId: samePair, reason: 'match', ownWordId: own, strength: 'strong' }]);
    });

    // Spanish adjectives have two base cases: the two words fill a different one.
    it('matches across the two base cases of a Spanish adjective', async () => {
        const adjective = (caseName) => [
            { language: 'Spanish', cases: [{ caseName, word: 'blorfo' }] },
            { language: 'German', cases: [{ caseName: 'positiveDE', word: 'blorfig' }] },
        ];
        const followed = await save(author, 'Adjective', adjective('neutralSingularES'));
        const own = await save(follower, 'Adjective', adjective('maleSingularES'));
        await followTagWith([followed]);

        expect(await hidden()).toEqual([{ wordId: followed, reason: 'match', ownWordId: own, strength: 'strong' }]);
    });

    it('answers only the words of the asked tags', async () => {
        const dog = await saveNoun(author, { English: 'dog', German: 'Hund' });
        const house = await saveNoun(author, { English: 'house', German: 'Haus' });
        await saveNoun(follower, { English: 'dog', German: 'Hund' });
        await saveNoun(follower, { English: 'house', German: 'Haus' });
        await followTagWith([dog]);
        const houses = await followTagWith([house], 'houses');

        expect((await hidden({ tagIds: [houses] })).map(({ wordId }) => wordId)).toEqual([house]);
    });

    it('answers nothing for an asked tag that turned Private, though its word is on another followed tag', async () => {
        const followed = await saveNoun(author, { English: 'dog', German: 'Hund' });
        await saveNoun(follower, { English: 'dog', German: 'Hund' });
        await followTagWith([followed]);
        const closed = await followTagWith([followed], 'closed');
        await db.update(tags).set({ visibility: 'Private' }).where(eq(tags.id, closed));

        expect(await hidden({ tagIds: [closed] })).toEqual([]);
        expect(await hidden()).toHaveLength(1);
    });
});
