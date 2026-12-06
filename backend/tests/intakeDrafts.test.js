// POST /api/dictionary/intake/drafts (word intake step 3, services/intake/drafts.ts).
// The forms come from the committed lexicon fixtures; Ekilex is faked through global.fetch.
// mockModule comes before require('../app'): see auth.test.js.
const { mockModule, mockModuleFactory } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());
// One dictionary adapter fails for one word, as an Ekilex or library failure does.
mockModuleFactory('../services/dictionary/registry', () => {
    const real = require('../services/dictionary/registry');
    return {
        ...real,
        findAdapter: (language, partOfSpeech) => {
            const adapter = real.findAdapter(language, partOfSpeech);
            return adapter && ((word, options) => (word === 'kaboom' ? Promise.reject(new Error('upstream down')) : adapter(word, options)));
        },
    };
});

const path = require('path');
const request = require('./request');
const app = require('../app');
const db = require('./db');
const { pool } = require('../src/db');
const { loadLexiconFile } = require('../scripts/lexicon/load');

const fixture = (name) => path.join(__dirname, '../scripts/lexicon/fixtures', name);
const originalFetch = global.fetch;
const saved = {};

beforeAll(async () => {
    await db.connectDB();
    for (const key of ['EKILEX_API_URL', 'EKILEX_API_KEY']) saved[key] = process.env[key];
    process.env.EKILEX_API_URL = 'https://ekilex.test';
    process.env.EKILEX_API_KEY = 'test-key';
});
afterAll(async () => {
    for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
    await pool.end();
    await db.closeDB();
});

let token;
beforeEach(async () => {
    await db.clearDB();
    for (const name of ['translations-en-fixture', 'lexicon-de-fixture', 'lexicon-es-fixture', 'lexicon-en-fixture', 'lexicon-et-fixture']) {
        await loadLexiconFile(pool, fixture(`${name}.jsonl`));
    }
    global.fetch = vi.fn(async () => { throw new Error('Ekilex must not be asked'); });
    await request(app).post('/api/users').send({
        name: 'Draft User', email: 'drafts@test.com', username: 'draftuser', password: 'pass123',
        languages: ['English', 'German', 'Spanish', 'Estonian'],
    });
    token = (await request(app).post('/api/users/login').send({ email: 'drafts@test.com', password: 'pass123' })).body.token;
});
afterEach(() => { global.fetch = originalFetch; });

const send = (items) => request(app).post('/api/dictionary/intake/drafts').set('Authorization', `Bearer ${token}`).send({ items });

async function drafts(...items) {
    const res = await send(items);
    expect(res.statusCode).toBe(200);
    return res.body.items;
}

const HOUSE = { lemma: 'house', sense: 'human abode' };
const house = {
    partOfSpeech: 'Noun',
    meaning: HOUSE,
    picks: [{ language: 'German', word: 'Haus', gender: 'das' }, { language: 'English', word: 'house' }, { language: 'Spanish', word: 'casa', gender: 'la' }],
};
const casesOf = (translation) => Object.fromEntries(translation.cases.map(({ caseName, word }) => [caseName, word]));

/** Ekilex has one meaning of "house" with these Estonian words; `ok: false` is an Ekilex failure. */
function fakeEkilex(words, { ok = true } = {}) {
    global.fetch = vi.fn(async () => ({
        ok, status: ok ? 200 : 503,
        json: async () => ({
            results: [{ meaningWords: [{ lang: 'eng', wordValue: 'house' }, ...words.map((wordValue) => ({ lang: 'est', wordValue }))] }],
        }),
    }));
}

describe('forms and completeness', () => {
    it('gives the forms of every pick and marks a row with all required fields complete', async () => {
        const [row] = await drafts(house);

        expect(row.complete).toBe(true);
        expect(row.problems).toEqual({});
        expect(row.matches).toEqual([]);
        expect(row.translations.map((t) => [t.language, t.status])).toEqual([['German', 'found'], ['English', 'found'], ['Spanish', 'found']]);
        expect(casesOf(row.translations[0])).toMatchObject({ genderDE: 'das', singularNominativDE: 'Haus' });
    });

    it('marks a row incomplete when a pick has no entry, or when one translation is left', async () => {
        const [unknown, alone] = await drafts(
            { partOfSpeech: 'Noun', picks: [{ language: 'Spanish', word: 'casa', gender: 'la' }, { language: 'English', word: 'zorplate' }] },
            { partOfSpeech: 'Noun', picks: [{ language: 'English', word: 'house' }] },
        );

        expect(unknown.complete).toBe(false);
        expect(unknown.problems).toEqual({ English: ['not found'] });
        expect(alone).toMatchObject({ complete: false, problems: { _word: ['Please add 2 or more translations'] } });
    });

    it('keeps the other rows when one lookup fails', async () => {
        const [broken, fine] = await drafts(
            { partOfSpeech: 'Noun', picks: [{ language: 'English', word: 'house' }, { language: 'German', word: 'kaboom' }] },
            house,
        );

        expect(broken.translations.map((t) => t.status)).toEqual(['found', 'error']);
        expect(broken).toMatchObject({ complete: false, problems: { German: ['lookup failed'] } });
        expect(fine.complete).toBe(true);
    });
});

describe('the Estonian word from Ekilex', () => {
    const row = { ...house, ekilexFor: 'Estonian' };

    it('adds the first Estonian word of the meaning and looks up its forms', async () => {
        fakeEkilex(['maja', 'hoone']);

        const [item] = await drafts(row);

        expect(item.translations.map((t) => [t.language, t.word])).toEqual([
            ['German', 'Haus'], ['English', 'house'], ['Spanish', 'casa'], ['Estonian', 'maja'],
        ]);
        expect(casesOf(item.translations[3])).toMatchObject({ singularNimetavEE: 'maja' });
        expect(item.complete).toBe(true);
    });

    it('marks the row incomplete when Ekilex is down', async () => {
        fakeEkilex([], { ok: false });

        const [item] = await drafts(row);

        expect(item.translations[3]).toEqual({ language: 'Estonian', word: '', status: 'error', cases: [] });
        expect(item).toMatchObject({ complete: false, problems: { Estonian: ['lookup failed'] } });
    });

    it('saves the row without Estonian when Ekilex has no word (PL-16)', async () => {
        fakeEkilex([]);

        const [item] = await drafts(row);

        expect(item.translations).toHaveLength(3);
        expect(item.complete).toBe(true);
    });
});

describe('words that the user already has', () => {
    it('gives each row of the batch its matches, in the shape of POST /api/words/matches', async () => {
        const save = async (english, german) => (await request(app).post('/api/words').set('Authorization', `Bearer ${token}`).send({
            partOfSpeech: 'Noun',
            translations: [
                { language: 'English', cases: [{ caseName: 'singularEN', word: english }] },
                { language: 'German', cases: [{ caseName: 'genderDE', word: 'das' }, { caseName: 'singularNominativDE', word: german }] },
            ],
        })).body.id;
        const ownHouse = await save('house', 'Haus');
        const ownBook = await save('book', 'Buch');

        const [first, second] = await drafts(house, {
            partOfSpeech: 'Noun', picks: [{ language: 'German', word: 'Buch' }, { language: 'English', word: 'book' }],
        });

        expect(first.matches).toHaveLength(1);
        expect(first.matches[0]).toMatchObject({
            word: { id: ownHouse, partOfSpeech: 'Noun', forms: { German: 'Haus', English: 'house' } },
            matchedLanguages: ['German', 'English'],
        });
        expect(['meaning', 'strong']).toContain(first.matches[0].strength);
        expect(second.matches.map((match) => match.word.id)).toEqual([ownBook]);
    });
});

describe('validation', () => {
    it.each([
        ['no items', []],
        ['101 items', Array(101).fill(house)],
        ['no picks', [{ partOfSpeech: 'Noun', picks: [] }]],
        ['a repeated pick language', [{ partOfSpeech: 'Noun', picks: [house.picks[0], house.picks[0]] }]],
        ['an unknown part of speech', [{ ...house, partOfSpeech: 'Pronoun' }]],
        ['a meaning of the wrong shape', [{ ...house, meaning: { lemma: 'house' } }]],
        ['ekilexFor with no meaning', [{ partOfSpeech: 'Noun', picks: house.picks, ekilexFor: 'Estonian' }]],
        ['ekilexFor for another language', [{ ...house, ekilexFor: 'French' }]],
        ['ekilexFor with an Estonian pick', [{ ...house, picks: [{ language: 'Estonian', word: 'maja' }], ekilexFor: 'Estonian' }]],
    ])('refuses %s with 400', async (_name, items) => {
        const res = await send(items);

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid intake request');
    });

    it('needs a token', async () => {
        const res = await request(app).post('/api/dictionary/intake/drafts').send({ items: [house] });

        expect(res.statusCode).toBe(401);
    });
});
