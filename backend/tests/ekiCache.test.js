// The cache of the Ekilex answers (services/dictionary/ekiCache.ts), through the Estonian lookup.
// mockModule comes before require('../app'): see auth.test.js.
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const request = require('./request');
const app = require('../app');
const db = require('./db');
const { pool, db: database } = require('../src/db');
const { ekilexCache } = require('../src/db/schema');
const { sql } = require('drizzle-orm');

const originalFetch = global.fetch;
let token;

/** Ekilex knows one adjective; `up: false` makes every call fail. */
function fakeEkilex({ up = true } = {}) {
    global.fetch = vi.fn(async (url) => {
        const { pathname } = new URL(url);
        const body = pathname.startsWith('/api/word/ids/') ? [7]
            : pathname.startsWith('/api/paradigm/') ? [{ wordClass: 'noomen', other: 'unused', paradigmForms: [{ morphCode: 'SgN', value: 'tore', extra: 1 }] }]
                : { lexemes: [{ pos: [{ code: 'adj' }], usages: ['a long text that the app does not read'] }] };
        return { ok: up, status: up ? 200 : 503, json: async () => body };
    });
    return global.fetch;
}

const lookup = () => request(app).get('/api/dictionary/Estonian/Adjective/tore').set('Authorization', `Bearer ${token}`);
const FOUND = { status: 'found', cases: [{ caseName: 'algvorreEE', word: 'tore' }] };
const stored = () => database.select().from(ekilexCache).orderBy(ekilexCache.key);
const makeOld = () => database.update(ekilexCache).set({ fetchedAt: sql`now() - interval '91 days'` });

beforeAll(async () => {
    await db.connectDB();
    process.env.EKILEX_API_URL = 'https://ekilex.test';
    process.env.EKILEX_API_KEY = 'test-key';
});
beforeEach(async () => {
    await db.clearDB();
    await request(app).post('/api/users').send({ name: 'Cache User', email: 'cache@test.com', username: 'cacheuser', password: 'pass123', languages: ['English', 'Estonian'] });
    token = (await request(app).post('/api/users/login').send({ email: 'cache@test.com', password: 'pass123' })).body.token;
});
afterEach(() => { global.fetch = originalFetch; });
afterAll(async () => {
    await pool.end();
    await db.closeDB();
});

it('makes no call for a second lookup, and stores only the fields that the app reads', async () => {
    fakeEkilex();
    expect((await lookup()).body).toEqual(FOUND);

    const second = fakeEkilex();
    expect((await lookup()).body).toEqual(FOUND);

    expect(second).not.toHaveBeenCalled();
    const rows = await stored();
    expect(rows.map((row) => row.key)).toEqual(['1:api/paradigm/details/7', '1:api/word/details/7', '1:api/word/ids/tore/eki/est']);
    expect(JSON.stringify(rows.map((row) => row.answer))).not.toMatch(/unused|usages|extra/);
});

it('asks again when the stored answer is older than 90 days', async () => {
    fakeEkilex();
    await lookup();
    await makeOld();

    const again = fakeEkilex();
    expect((await lookup()).body).toEqual(FOUND);
    expect(again).toHaveBeenCalledTimes(3);

    const third = fakeEkilex();
    await lookup();
    expect(third).not.toHaveBeenCalled();
});

it('does not store a failure', async () => {
    fakeEkilex({ up: false });

    expect((await lookup()).statusCode).toBe(502);
    expect(await stored()).toEqual([]);
});

it('uses an old answer when Ekilex fails', async () => {
    fakeEkilex();
    await lookup();
    await makeOld();

    const down = fakeEkilex({ up: false });
    expect((await lookup()).body).toEqual(FOUND);
    expect(down).toHaveBeenCalled();
});
