// POST /api/words/matches, the candidate query behind it, and the SQL form of the search key
// (.context/features/word-intake.md; strengths: services/words/matcher.ts).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const path = require('path');
const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { words, translations, translationCases } = require('../src/db/schema');
const { loadLexiconFile } = require('../scripts/lexicon/load');
const { findMatches } = require('../services/words/matcher');
const { searchKey, searchKeySql } = require('../lib/lexicon/searchKey');

const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');
const ANIMAL = { lemma: 'dog', sense: 'animal' };

beforeAll(() => testDb.connectDB());
beforeEach(async () => {
    await testDb.clearDB();
    await loadLexiconFile(pool, TRANSLATIONS);
});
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

const as = (token) => (method, url) => request(app)[method](url).set('Authorization', `Bearer ${token}`);

let owner;
beforeEach(async () => {
    owner = await registerAndLogin('owner');
});

const save = async (partOfSpeech, wordTranslations, extra = {}, token = owner.token) => {
    const res = await as(token)('post', '/api/words')
        .send({ partOfSpeech, translations: complete(partOfSpeech, wordTranslations), ...extra });
    expect(res.statusCode).toBe(200);
    return res.body.id;
};
const saveNoun = (wordsByLanguage, extra, token) => save('Noun', forms(wordsByLanguage), extra, token);

const check = (body, token = owner.token) => as(token)('post', '/api/words/matches').send(body);
/** A draft sends only what the user has typed. */
const checkNoun = (wordsByLanguage, extra = {}) => check({ partOfSpeech: 'Noun', translations: forms(wordsByLanguage), ...extra });

const summary = (res) => res.body.matches.map(({ word, strength }) => [word.id, strength]);

describe('POST /api/words/matches', () => {
    it('answers with the own word that has the same forms in two languages', async () => {
        const id = await saveNoun({ English: 'dog', German: 'Hund', Spanish: 'perro' });

        const res = await checkNoun({ English: 'dog', German: 'Hund' });

        expect(res.statusCode).toBe(200);
        expect(res.body.matches).toEqual([{
            word: {
                id,
                partOfSpeech: 'Noun',
                forms: { English: 'dog', German: 'Hund', Spanish: 'perro' },
                meaning: expect.objectContaining({ lemma: 'dog' }),
            },
            strength: 'strong',
            matchedLanguages: ['English', 'German'],
            source: 'own',
        }]);
    });

    it('answers weak when one language matches and no shared language differs', async () => {
        const id = await saveNoun({ German: 'Hund', English: 'dog' });

        const res = await checkNoun({ German: 'Hund', Spanish: 'perro' });

        expect(summary(res)).toEqual([[id, 'weak']]);
        expect(res.body.matches[0].matchedLanguages).toEqual(['German']);
    });

    it('does not answer with a word whose shared language differs', async () => {
        await saveNoun({ English: 'house', Spanish: 'casa' });

        const res = await checkNoun({ English: 'home', Spanish: 'casa' });

        expect(res.body).toEqual({ matches: [] });
    });

    it('matches a different text through the picked meaning, and not without it', async () => {
        const id = await saveNoun({ English: 'dog', German: 'Hund' }, { meaning: ANIMAL });
        const draft = { English: 'doggy', Spanish: 'perro' };

        expect(summary(await checkNoun(draft, { meaning: ANIMAL }))).toEqual([[id, 'meaning']]);
        expect(summary(await checkNoun(draft))).toEqual([]);
    });

    it('answers with at most 5 words: meaning first, then strong from the oldest, then weak', async () => {
        const dog = { English: 'dog', German: 'Hund' };
        await saveNoun({ German: 'Hund', Spanish: 'perro' }); // weak, and the oldest word
        const strong = [];
        for (let i = 0; i < 5; i += 1) strong.push(await saveNoun(dog));
        const meaning = await saveNoun(dog, { meaning: ANIMAL });

        const res = await checkNoun(dog, { meaning: ANIMAL });

        expect(summary(res)).toEqual([[meaning, 'meaning'], ...strong.slice(0, 4).map((id) => [id, 'strong'])]);
    });

    // An invented pair: it has no meaning key, so only the stored forms can find it.
    it('finds a paired conjunction by its two parts', async () => {
        const pair = [
            { language: 'German', cases: [
                { caseName: 'conjunctionDE', word: 'blorf' }, { caseName: 'correlativeDE', word: 'true' }, { caseName: 'secondPartDE', word: 'blarf' },
            ] },
            { language: 'English', cases: [{ caseName: 'conjunctionEN', word: 'blurf' }] },
        ];
        const id = await save('Conjunction', pair);

        const res = await check({ partOfSpeech: 'Conjunction', translations: [pair[0]] });

        expect(summary(res)).toEqual([[id, 'weak']]);
        expect(res.body.matches[0].word.forms.German).toBe('blorf … blarf');
    });

    it('never answers with the word of another user', async () => {
        const other = await registerAndLogin('other');
        await saveNoun({ English: 'dog', German: 'Hund' }, { meaning: ANIMAL }, other.token);

        const res = await checkNoun({ English: 'dog', German: 'Hund' }, { meaning: ANIMAL });

        expect(res.body).toEqual({ matches: [] });
    });

    it('leaves out the excluded word', async () => {
        const id = await saveNoun({ English: 'dog', German: 'Hund' }, { meaning: ANIMAL });

        const res = await checkNoun({ English: 'dog', German: 'Hund' }, { meaning: ANIMAL, excludeWordId: id });

        expect(res.body).toEqual({ matches: [] });
    });

    it('answers with no match for a draft with no base form yet', async () => {
        await saveNoun({ English: 'dog', German: 'Hund' });

        const res = await check({ partOfSpeech: 'Noun', translations: [{ language: 'German', cases: [] }] });

        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual({ matches: [] });
    });

    it.each([
        ['no translations', { partOfSpeech: 'Noun' }],
        ['an unknown part of speech', { partOfSpeech: 'toString', translations: [] }],
        ['an unknown language', { partOfSpeech: 'Noun', translations: [{ language: 'Latin', cases: [] }] }],
        ['a case with no text', { partOfSpeech: 'Noun', translations: [{ language: 'German', cases: [{ caseName: 'singularNominativDE' }] }] }],
        ['more translations than languages', { partOfSpeech: 'Noun', translations: Array(6).fill({ language: 'German', cases: [] }) }],
        ['a bad excludeWordId', { partOfSpeech: 'Noun', translations: [], excludeWordId: '1' }],
    ])('refuses %s with 400', async (_name, body) => {
        const res = await check(body);

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid draft');
    });

    it('refuses a picked meaning of the wrong shape with 400', async () => {
        const res = await checkNoun({ German: 'Hund' }, { meaning: { lemma: 'dog' } });

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid meaning');
    });

    it('needs a token', async () => {
        const res = await request(app).post('/api/words/matches').send({ partOfSpeech: 'Noun', translations: [] });

        expect(res.statusCode).toBe(401);
    });
});

describe('POST /api/words/matches with includeFollowed', () => {
    const dog = { English: 'dog', German: 'Hund' };
    let author;
    beforeEach(async () => {
        author = await registerAndLogin('author');
    });

    /** A Public tag of the author with these words, that the owner follows. */
    const followTagWith = async (wordIds) => {
        const tag = (await as(author.token)('post', '/api/tags')
            .send({ label: 'animals', visibility: 'Public', wordIds })).body;
        await as(owner.token)('post', `/api/tags/${tag.id}/follow`).expect(200);
        return tag;
    };
    const sources = (res) => res.body.matches.map(({ word, source }) => [word.id, source]);

    it('also answers with a word of a followed tag, after the own words', async () => {
        const followed = await saveNoun(dog, {}, author.token);
        await followTagWith([followed]);
        const own = await saveNoun({ German: 'Hund', Spanish: 'perro' }); // weak: still first

        const res = await checkNoun(dog, { includeFollowed: true });

        expect(sources(res)).toEqual([[own, 'own'], [followed, 'followed']]);
    });

    it('answers with a followed word of the same meaning', async () => {
        const followed = await saveNoun(dog, { meaning: ANIMAL }, author.token);
        await followTagWith([followed]);

        const res = await checkNoun({ English: 'doggy', Spanish: 'perro' }, { meaning: ANIMAL, includeFollowed: true });

        expect(summary(res)).toEqual([[followed, 'meaning']]);
        expect(sources(res)).toEqual([[followed, 'followed']]);
    });

    it('does not answer with followed words without the flag', async () => {
        await followTagWith([await saveNoun(dog, {}, author.token)]);

        expect((await checkNoun(dog)).body).toEqual({ matches: [] });
    });

    it('answers with the copy, not with the followed word that it comes from', async () => {
        const followed = await saveNoun(dog, {}, author.token);
        await followTagWith([followed]);
        const copy = (await as(owner.token)('post', `/api/words/${followed}/clone`).expect(201)).body;

        expect(sources(await checkNoun(dog, { includeFollowed: true }))).toEqual([[copy.id, 'own']]);
    });

    it('does not answer with a word of a tag that turned Private', async () => {
        const tag = await followTagWith([await saveNoun(dog, {}, author.token)]);
        await as(author.token)('patch', `/api/tags/${tag.id}`).send({ visibility: 'Private' }).expect(200);

        expect((await checkNoun(dog, { includeFollowed: true })).body).toEqual({ matches: [] });
    });

    it('refuses a flag that is not a boolean', async () => {
        expect((await checkNoun(dog, { includeFollowed: 'yes' })).statusCode).toBe(400);
    });
});

describe('findMatches', () => {
    it('answers each draft of a batch with its own words, and reports a conflict apart', async () => {
        const dog = await saveNoun({ English: 'dog', German: 'Hund' });
        const house = await saveNoun({ English: 'house', Spanish: 'casa' });
        const draft = (wordsByLanguage) => ({ partOfSpeech: 'Noun', translations: forms(wordsByLanguage), meaning: null });

        const result = await findMatches(db, owner.id, [
            draft({ English: 'home', Spanish: 'casa' }),
            draft({ English: 'blorf' }),
            draft({ German: 'Hund' }),
        ]);

        const ids = (list) => list.map(({ word }) => word.id);
        expect(result.map(({ matches, conflicts }) => [ids(matches), ids(conflicts)])).toEqual([
            [[], [house]],
            [[], []],
            [[dog], []],
        ]);
    });
});

describe('searchKeySql', () => {
    // The index and the candidate query use the SQL form. When it differs from `searchKey`, a stored
    // word is silently not found.
    it('gives the same key as searchKey', async () => {
        const stored = ['Hund', 'HUND', ' hund ', 'Hund\t', '\r\nHund', 'Hund ', 'Café'.normalize('NFD'), 'Straße', 'ÕÜ ÄÖ'];
        const [word] = await db.insert(words).values({ userId: owner.id, partOfSpeech: 'Noun' }).returning();
        const [translation] = await db.insert(translations).values({ wordId: word.id, language: 'German' }).returning();
        await db.insert(translationCases).values(stored.map((text) => ({
            translationId: translation.id, caseName: 'singularNominativDE', word: text,
        })));

        const rows = await db
            .select({ word: translationCases.word, key: searchKeySql(translationCases.word) })
            .from(translationCases)
            .where(eq(translationCases.translationId, translation.id));

        expect(rows).toHaveLength(stored.length);
        for (const row of rows) expect([row.word, row.key]).toEqual([row.word, searchKey(row.word)]);
    });
});
