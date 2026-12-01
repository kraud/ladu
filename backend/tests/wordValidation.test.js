/**
 * The server refuses a word that misses a mandatory field or has an unknown value
 * (.context/features/word-forms/validation.md).
 */
const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { db } = require('../src/db');
const { words, translations, translationCases } = require('../src/db/schema');

beforeAll(() => testDb.connectDB());
afterAll(() => testDb.closeDB());

const english = { language: 'English', cases: [{ caseName: 'singularEN', word: 'house' }] };
const spanish = { language: 'Spanish', cases: [{ caseName: 'genderES', word: 'la' }, { caseName: 'singularES', word: 'casa' }] };

let token;
beforeEach(async () => {
    await testDb.clearDB();
    const account = { name: 'User', email: 'user@test.com', username: 'user', password: 'password123', languages: ['English', 'Spanish'] };
    await request(app).post('/api/users').send(account);
    token = (await request(app).post('/api/users/login').send(account)).body.token;
});

const send = (method, url, body) => request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);
const create = (list) => send('post', '/api/words', { partOfSpeech: 'Noun', translations: list });

describe('POST /api/words - validation', () => {
    it.each([
        ['a missing mandatory field', { language: 'Spanish', cases: [{ caseName: 'singularES', word: 'casa' }] }, 'Spanish: the field "genderES" is required'],
        ['an English noun with only a plural', { language: 'English', cases: [{ caseName: 'pluralEN', word: 'clothes' }] }, 'English: the field "singularEN" is required'],
        ['a blank mandatory field', { language: 'English', cases: [{ caseName: 'singularEN', word: '  ' }] }, 'English: the field "singularEN" is required'],
        ['an unknown case name', { language: 'English', cases: [{ caseName: 'singularNominative', word: 'house' }] }, 'English: unknown case name "singularNominative"'],
        ['an unknown language', { language: 'EN', cases: english.cases }, 'Unknown language'],
        ['a repeated case name', { language: 'English', cases: [{ caseName: 'singularEN', word: 'house' }, { caseName: 'singularEN', word: 'home' }] }, 'English: the case "singularEN" is repeated'],
        ['an unknown radio value', { language: 'Spanish', cases: [{ caseName: 'genderES', word: 'Masculino' }, spanish.cases[1]] }, 'Spanish: invalid value for "genderES"'],
    ])('refuses %s and saves nothing', async (_name, translation, message) => {
        const other = translation.language === 'Spanish' ? english : spanish;
        const res = await create([translation, other]);
        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe(message);
        expect(await db.select().from(words)).toHaveLength(0);
    });

    it('refuses a repeated language and saves nothing', async () => {
        const res = await create([english, english]);
        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('English: the language is repeated');
        expect(await db.select().from(words)).toHaveLength(0);
    });
});

describe('POST /api/words - optional forms (relaxed-word-rules plan)', () => {
    it.each([
        ['a Spanish verb with the infinitive only', 'Verb',
            { language: 'English', cases: [{ caseName: 'simplePresent1sEN', word: 'mean' }] },
            { language: 'Spanish', cases: [{ caseName: 'infinitiveNonFiniteSimpleES', word: 'querer decir' }] }],
        ['an Estonian adjective with no comparative', 'Adjective',
            { language: 'English', cases: [{ caseName: 'positiveEN', word: 'foreign' }] },
            { language: 'Estonian', cases: [{ caseName: 'algvorreEE', word: 'välismaine' }] }],
    ])('accepts %s', async (_name, partOfSpeech, first, second) => {
        const res = await send('post', '/api/words', { partOfSpeech, translations: [first, second] });
        expect(res.statusCode).toBe(200);
    });
});

describe('PUT /api/words/:id - validation', () => {
    it('refuses an invalid edit and keeps the word', async () => {
        const created = await create([english, spanish]);
        const res = await send('put', `/api/words/${created.body.id}`, { translations: [english] });
        expect(res.statusCode).toBe(400);
        expect(await db.select().from(translations)).toHaveLength(2);
    });
});

describe('PUT /api/words/:id - the covered languages', () => {
    const german = { language: 'German', cases: [{ caseName: 'genderDE', word: 'das' }, { caseName: 'singularNominativDE', word: 'Haus' }] };
    const estonian = { language: 'Estonian', cases: [{ caseName: 'singularNimetavEE', word: 'maja' }] };
    let id;
    beforeEach(async () => {
        id = (await create([english, spanish, german])).body.id;
    });
    const languagesNow = async () => (await db.select().from(translations)).map((t) => t.language).sort();
    const edit = (body) => send('put', `/api/words/${id}`, body);

    it('keeps a language that the edit does not cover, and removes a covered one that it does not send', async () => {
        const res = await edit({ languages: ['English', 'Spanish', 'Estonian'], translations: [english, estonian] });
        expect(res.statusCode).toBe(200);
        expect(await languagesNow()).toEqual(['English', 'Estonian', 'German']);
    });

    it('covers every language without the field', async () => {
        await edit({ translations: [english, spanish] });
        expect(await languagesNow()).toEqual(['English', 'Spanish']);
    });

    it('refuses a value that is not a list of text and changes nothing', async () => {
        const res = await edit({ languages: 'English', translations: [english, spanish] });
        expect(res.statusCode).toBe(400);
        expect(await languagesNow()).toEqual(['English', 'German', 'Spanish']);
    });
});

describe('POST /api/words/:id/clone - validation', () => {
    it('refuses a stored word that misses a mandatory field', async () => {
        const created = await create([english, spanish]);
        const tag = await send('post', '/api/tags', { label: 'Shared', visibility: 'Public', wordIds: [created.body.id] });
        await db.delete(translationCases).where(eq(translationCases.caseName, 'genderES'));

        const other = { name: 'Other', email: 'other@test.com', username: 'other', password: 'password123', languages: ['English', 'Spanish'] };
        await request(app).post('/api/users').send(other);
        token = (await request(app).post('/api/users/login').send(other)).body.token;

        for (const url of [`/api/words/${created.body.id}/clone`, `/api/tags/${tag.body.id}/clone`]) {
            const res = await send('post', url, { visibility: 'Private' });
            expect(res.statusCode).toBe(400);
        }
        expect(await db.select().from(words)).toHaveLength(1);
    });
});
