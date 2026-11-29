// The meaning key after an edit, and PUT /api/words/:id/meaning
// (.context/features/autocomplete.md §6; decisions M-8, M-9).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const path = require('path');
const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { words } = require('../src/db/schema');
const { loadLexiconFile } = require('../scripts/lexicon/load');
const { seedDemoTemplate } = require('../lib/demoTemplate');
const { resetDemoStartLimiter } = require('../lib/demo');

const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');
const MAIN = { lemma: 'run', sense: 'to move quickly on two feet' };
const FLOW = { lemma: 'run', sense: 'to flow' };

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

const verb = (english, german, spanish) => complete('Verb', [
    { language: 'English', cases: [{ caseName: 'simplePresent1sEN', word: english }] },
    { language: 'German', cases: [{ caseName: 'infinitiveDE', word: german }] },
    { language: 'Spanish', cases: [{ caseName: 'infinitiveNonFiniteSimpleES', word: spanish }] },
]);
const RUN = verb('run', 'rennen', 'correr');
const FLOWING = verb('run', 'fließen', 'correr');
const UNKNOWN = verb('blorf', 'blorfen', 'blorfar');

const as = (token) => (method, url) => request(app)[method](url).set('Authorization', `Bearer ${token}`);
const rowOf = async (id) => (await db.select().from(words).where(eq(words.id, id)))[0];

let owner;
/** The owner's word "run", with the picked main sense (status `chosen`). */
let wordId;
beforeEach(async () => {
    owner = await registerAndLogin('owner');
    const res = await as(owner.token)('post', '/api/words').send({ partOfSpeech: 'Verb', translations: RUN, meaning: MAIN });
    wordId = res.body.id;
});

const edit = (body) => as(owner.token)('put', `/api/words/${wordId}`).send(body);
const answer = (action, lock = false, token = owner.token) => as(token)('put', `/api/words/${wordId}/meaning`).send({ action, lock });

describe('PUT /api/words/:id - the meaning key', () => {
    it('leaves a locked word as it is, with no proposal', async () => {
        await answer('keep', true);
        const res = await edit({ translations: FLOWING });
        expect(res.statusCode).toBe(200);
        expect(res.body.meaning).toEqual({ ...MAIN, status: 'chosen' });
        expect(res.body).not.toHaveProperty('meaningProposal');
    });

    it('keeps a key that still fits the changed words', async () => {
        const res = await edit({ translations: verb('run', 'laufen', 'correr') });
        expect(res.body.meaning).toEqual({ ...MAIN, status: 'chosen' });
        expect(res.body).not.toHaveProperty('meaningProposal');
    });

    it('asks nothing when no base form changed, also for a key that does not fit', async () => {
        await db.update(words).set({ meaningSense: FLOW.sense }).where(eq(words.id, wordId));
        const res = await edit({ clue: 'with the legs', translations: RUN });
        expect(res.body.clue).toBe('with the legs');
        expect(res.body.meaning).toEqual({ ...FLOW, status: 'chosen' });
        expect(res.body).not.toHaveProperty('meaningProposal');
    });

    it('asks nothing when only the capitalisation of a base form changed (M-8)', async () => {
        await db.update(words).set({ meaningSense: FLOW.sense }).where(eq(words.id, wordId));
        const res = await edit({ translations: verb('run', 'Rennen', 'correr') });
        expect(res.body.meaning).toEqual({ ...FLOW, status: 'chosen' });
        expect(res.body).not.toHaveProperty('meaningProposal');
    });

    it('stores the inferred key of a word that has none, without asking', async () => {
        await db.update(words).set({ meaningLemma: null, meaningSense: null, meaningStatus: null }).where(eq(words.id, wordId));
        const res = await edit({ clue: 'with the legs' });
        expect(res.body.meaning).toEqual({ ...MAIN, status: 'inferred' });
        expect(res.body).not.toHaveProperty('meaningProposal');
        expect(await rowOf(wordId)).toMatchObject({ meaningLemma: 'run', meaningSense: MAIN.sense, meaningStatus: 'inferred' });
    });

    it('keeps a key that no longer fits and proposes the new one', async () => {
        const res = await edit({ translations: FLOWING });
        expect(res.body.meaning).toEqual({ ...MAIN, status: 'chosen' });
        expect(res.body.meaningProposal).toEqual({
            current: { ...MAIN, status: 'chosen' },
            proposed: { ...FLOW, status: 'inferred' },
        });
        expect(await rowOf(wordId)).toMatchObject({ meaningSense: MAIN.sense });
    });

    it('proposes no meaning when no sense fits the new words', async () => {
        const res = await edit({ translations: UNKNOWN });
        expect(res.body.meaningProposal).toEqual({ current: { ...MAIN, status: 'chosen' }, proposed: null });
    });
});

describe('PUT /api/words/:id/meaning', () => {
    it('keep changes no key; with lock it sets the lock', async () => {
        await edit({ translations: FLOWING });

        const kept = await answer('keep');
        expect(kept.statusCode).toBe(200);
        expect(kept.body.meaning).toEqual({ ...MAIN, status: 'chosen' });
        expect((await rowOf(wordId)).meaningLocked).toBe(false);

        await answer('keep', true);
        expect(await rowOf(wordId)).toMatchObject({ meaningSense: MAIN.sense, meaningLocked: true });
    });

    it('accept stores the inferred sense as chosen, with its position', async () => {
        await edit({ translations: FLOWING });
        const res = await answer('accept', true);
        expect(res.body.meaning).toEqual({ ...FLOW, status: 'chosen' });
        expect(await rowOf(wordId)).toMatchObject({ meaningEntryOrder: 0, meaningSenseOrder: 5, meaningLocked: true });
    });

    it('accept clears the key when no sense fits', async () => {
        await edit({ translations: UNKNOWN });
        const res = await answer('accept');
        expect(res.body.meaning).toBeNull();
        expect(await rowOf(wordId)).toMatchObject({
            meaningLemma: null, meaningSense: null, meaningEntryOrder: null, meaningSenseOrder: null, meaningStatus: null,
        });
    });

    it('accept leaves a stored key that fits', async () => {
        await db.update(words).set({ meaningStatus: 'inferred' }).where(eq(words.id, wordId));
        const res = await answer('accept', true);
        expect(res.body.meaning).toEqual({ ...MAIN, status: 'inferred' });
        expect((await rowOf(wordId)).meaningLocked).toBe(true);
    });

    it('refuses another user, an unknown word and a request with no token, and changes nothing', async () => {
        const other = await registerAndLogin('other');
        const refused = await answer('keep', true, other.token);
        expect(refused.statusCode).toBe(403);
        expect(refused.body.message).toBe('User not authorized');

        const unknown = await as(owner.token)('put', '/api/words/00000000-0000-4000-8000-000000000000/meaning').send({ action: 'keep', lock: true });
        expect(unknown.statusCode).toBe(404);
        expect(unknown.body.message).toBe('Word not found');

        expect((await request(app).put(`/api/words/${wordId}/meaning`).send({ action: 'keep', lock: true })).statusCode).toBe(401);
        expect((await rowOf(wordId)).meaningLocked).toBe(false);
    });

    it.each([
        ['an unknown action', { action: 'replace', lock: false }],
        ['no lock', { action: 'keep' }],
    ])('refuses %s', async (_case, body) => {
        const res = await as(owner.token)('put', `/api/words/${wordId}/meaning`).send(body);
        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid meaning action');
    });

    it('lets a demo account answer for its own word', async () => {
        resetDemoStartLimiter();
        await seedDemoTemplate();
        await pool.query('UPDATE access_settings SET demo_enabled = true');
        const demo = (await request(app).post('/api/demo').send({})).body;
        const [own] = await db.select().from(words).where(eq(words.userId, demo.id)).limit(1);

        const res = await as(demo.token)('put', `/api/words/${own.id}/meaning`).send({ action: 'keep', lock: true });

        expect(res.statusCode).toBe(200);
        expect((await rowOf(own.id)).meaningLocked).toBe(true);
    });
});
