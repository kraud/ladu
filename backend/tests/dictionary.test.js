// GET /api/dictionary/:language/:partOfSpeech/:query (autocomplete-data-source-strategy.md, Slice A).
// EN/ES/DE run the local lexicon (loaded from the committed fixtures) and the real libraries as the fallback.
// mockModule comes before require('../app'): see auth.test.js. userController.ts must capture the
// mock, not the real nodemailer-backed module.
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const path = require('path');
const request = require('./request');
const app = require('../app');
const db = require('./db');
const { pool, db: database } = require('../src/db');
const { loadLexiconFile } = require('../scripts/lexicon/load');
const { lexemes } = require('../src/db/schema');
const { INDEX_ONLY_CASES } = require('../lib/lexicon/formKeys');

const FIXTURE = path.join(__dirname, '../scripts/lexicon/fixtures/lexicon-de-fixture.jsonl');
const ES_FIXTURE = path.join(__dirname, '../scripts/lexicon/fixtures/lexicon-es-fixture.jsonl');
const EN_FIXTURE = path.join(__dirname, '../scripts/lexicon/fixtures/lexicon-en-fixture.jsonl');
const ET_FIXTURE = path.join(__dirname, '../scripts/lexicon/fixtures/lexicon-et-fixture.jsonl');
const FR_FIXTURE = path.join(__dirname, '../scripts/lexicon/fixtures/lexicon-fr-fixture.jsonl');

beforeAll(() => db.connectDB());
beforeEach(() => db.clearDB());
afterAll(async () => {
    await pool.end();
    await db.closeDB();
});

let token;
beforeEach(async () => {
    await request(app).post('/api/users').send({
        name: 'Dict User', email: 'dict@test.com', username: 'dictuser', password: 'pass123', languages: ['English', 'German'],
    });
    token = (await request(app).post('/api/users/login').send({ email: 'dict@test.com', password: 'pass123' })).body.token;
});

const lookup = (path) => request(app).get(`/api/dictionary/${path}`).set('Authorization', `Bearer ${token}`);
const casesOf = (body) => Object.fromEntries(body.cases.map(({ caseName, word }) => [caseName, word]));

describe('English (Slice C2: verbs lexicon-first with the library fallback; nouns lexicon only)', () => {
    describe('with the lexicon loaded (the committed fixture)', () => {
        beforeEach(() => loadLexiconFile(pool, EN_FIXTURE));

        it('a verb is found, with the bare verb in future and conditional and its regularity', async () => {
            const res = await lookup('English/Verb/run');
            expect(res.statusCode).toBe(200);
            expect(res.body.status).toBe('found');
            expect(casesOf(res.body)).toMatchObject({
                regularityEN: 'irregular',
                simplePresent3sEN: 'runs',
                simplePast1sEN: 'ran',
                simpleFuture1sEN: 'run',
                simpleConditional3plEN: 'run',
            });
        });

        it('modal verbs are right (the old library said "caned")', async () => {
            expect(casesOf((await lookup('English/Verb/can')).body).simplePast1sEN).toBe('could');
        });

        it('nouns get their plural for the first time, irregular and unchanged ones too', async () => {
            expect(casesOf((await lookup('English/Noun/child')).body)).toEqual({ singularEN: 'child', pluralEN: 'children' });
            expect(casesOf((await lookup('English/Noun/sheep')).body)).toEqual({ singularEN: 'sheep', pluralEN: 'sheep' });
        });

        it('a noun not in the lexicon is not-found: there is no library for English nouns', async () => {
            expect((await lookup('English/Noun/zorplate')).body).toEqual({ status: 'not-found', cases: [] });
        });
    });

    describe('with an empty lexicon (no is-word gate since C2, decision D17)', () => {
        it('the library answers as partial, also for a made-up verb', async () => {
            expect((await lookup('English/Verb/run')).body.status).toBe('partial');
            const made = await lookup('English/Verb/zorplate');
            expect(made.body.status).toBe('partial');
            expect(casesOf(made.body).simplePresent3sEN).toBe('zorplates');
        });
    });

});

describe('Spanish (Slice C1: the lexicon first, the library as a partial fallback)', () => {
    describe('with the lexicon loaded (the committed fixture)', () => {
        beforeEach(() => loadLexiconFile(pool, ES_FIXTURE));

        it('a verb is found, with gerund, regularity and the ustedes form in 2nd person plural (D10)', async () => {
            const res = await lookup('Spanish/Verb/bailar');
            expect(res.body.status).toBe('found');
            expect(casesOf(res.body)).toMatchObject({
                infinitiveNonFiniteSimpleES: 'bailar',
                gerundNonFiniteSimpleES: 'bailando',
                participleNonFiniteSimpleES: 'bailado',
                regularityES: 'regular',
                indicativePresent2sES: 'bailas',
                indicativePresent2plES: 'bailan',
                indicativeFuture3plES: 'bailarán',
            });
        });

        it('stem-changing and irregular verbs are right (the old library said "sento", "veniré")', async () => {
            expect(casesOf((await lookup('Spanish/Verb/sentir')).body)).toMatchObject({ indicativePresent1sES: 'siento', regularityES: 'irregular' });
            expect(casesOf((await lookup('Spanish/Verb/venir')).body)).toMatchObject({ indicativeFuture1sES: 'vendré' });
        });

        it('a reflexive verb is stored without the pronoun (D8)', async () => {
            expect(casesOf((await lookup('Spanish/Verb/quejarse')).body)).toMatchObject({ indicativePresent1sES: 'quejo' });
        });

        it('nouns get the right gender and a plural (the old library said "el leche")', async () => {
            expect((await lookup('Spanish/Noun/casa')).body).toEqual({
                status: 'found',
                cases: expect.arrayContaining([
                    { caseName: 'genderES', word: 'la' },
                    { caseName: 'singularES', word: 'casa' },
                    { caseName: 'pluralES', word: 'casas' },
                ]),
            });
            expect(casesOf((await lookup('Spanish/Noun/leche')).body).genderES).toBe('la');
            expect(casesOf((await lookup('Spanish/Noun/estudiante')).body).genderES).toBe('el/la');
        });

        it('an unknown noun still gets the guessed gender, as partial', async () => {
            const res = await lookup('Spanish/Noun/zorplata');
            expect(res.body.status).toBe('partial');
            expect(casesOf(res.body).singularES).toBe('zorplata');
        });
    });

    describe('with an empty lexicon', () => {
        it('the library answers as partial, also with the ustedes form (D10)', async () => {
            const res = await lookup('Spanish/Verb/bailar');
            expect(res.body.status).toBe('partial');
            expect(casesOf(res.body)).toMatchObject({ indicativePresent1sES: 'bailo', indicativePresent2plES: 'bailan', indicativeFuture2plES: 'bailarán' });
        });
    });
});

describe('German (Slice B2: the lexicon first, the library as a partial fallback)', () => {
    describe('with the lexicon loaded (the committed fixture)', () => {
        beforeEach(() => loadLexiconFile(pool, FIXTURE));

        it('a noun is found in the lexicon, typed in any case', async () => {
            const res = await lookup('German/Noun/haus');
            expect(res.body.status).toBe('found');
            // Dative singular "Haus" is the lexicon's answer; the library said "Hause".
            expect(casesOf(res.body)).toMatchObject({ genderDE: 'das', singularNominativDE: 'Haus', singularDativDE: 'Haus', pluralDativDE: 'Häusern' });
        });

        it('a noun the library cannot decline is found now (old route: HTTP 500)', async () => {
            const res = await lookup('German/Noun/Polizei');
            expect(res.body.status).toBe('found');
            expect(casesOf(res.body)).toMatchObject({ genderDE: 'die', pluralNominativDE: 'Polizeien' });
        });

        it('a "sein" verb gets its auxiliary, and verbs get regularity and the separable prefix', async () => {
            const gehen = casesOf((await lookup('German/Verb/gehen')).body);
            expect(gehen).toMatchObject({ auxVerbDE: 'sein', regularityDE: 'irregular', indicativePerfect3sDE: 'gegangen' });

            const anrufen = casesOf((await lookup('German/Verb/anrufen')).body);
            expect(anrufen).toMatchObject({ prefixDE: 'an', indicativePresent3sDE: 'anruft', auxVerbDE: 'haben' });
        });

        it('a homograph returns its main sense (der See, not die See — decision D15)', async () => {
            const res = await lookup('German/Noun/See');
            expect(res.body.status).toBe('found');
            expect(casesOf(res.body).genderDE).toBe('der');
        });

        it('a stub entry never wins over a full one ("Tag": the entry with a plural, D15 refined)', async () => {
            expect(casesOf((await lookup('German/Noun/Tag')).body)).toMatchObject({ genderDE: 'der', pluralNominativDE: 'Tage' });
        });

        it('a word not in the lexicon falls back to the library, as partial', async () => {
            const res = await lookup('German/Verb/abkleben');
            expect(res.body.status).toBe('partial');
            expect(casesOf(res.body)).toMatchObject({ infinitiveDE: 'abkleben' });
        });

        it('a word in neither is not-found', async () => {
            expect((await lookup('German/Verb/zorplatieren')).body).toEqual({ status: 'not-found', cases: [] });
        });
    });

    describe('with an empty lexicon (e.g. right after a database restore)', () => {
        it('library answers come back as partial', async () => {
            const res = await lookup('German/Noun/haus');
            expect(res.body.status).toBe('partial');
            expect(casesOf(res.body)).toMatchObject({ genderDE: 'das', pluralDativDE: 'Häusern' });
        });

        it('a word the library cannot decline is not-found, not a server error', async () => {
            // german-words-dict has no entry for "Polizei" and throws.
            const res = await lookup('German/Noun/Polizei');
            expect(res.statusCode).toBe(200);
            expect(res.body).toEqual({ status: 'not-found', cases: [] });
        });
    });
});

describe('a case that is for the form index only (INDEX_ONLY_CASES)', () => {
    // The real list can be empty: the test adds its own cases.
    const fakes = Array.from({ length: 8 }, (_, i) => `testIndexOnly${i}DE`);
    const row = (entryOrder, forms) => ({
        language: 'German', partOfSpeech: 'Noun', lemma: 'Zorp', searchKey: 'zorp', forms, entryOrder,
        source: 'test', licence: 'CC BY-SA 4.0', sourceVersion: '2026-01-01',
    });
    const mainSense = { genderDE: 'der', singularNominativDE: 'Zorp', pluralNominativDE: 'Zorpe' };
    // A stub: one field. If its index-only cases counted, the main sense would look like the stub.
    const stub = { genderDE: 'die', ...Object.fromEntries(fakes.map((name) => [name, 'Zorps'])) };

    beforeAll(() => INDEX_ONLY_CASES.push(...fakes));
    afterAll(() => INDEX_ONLY_CASES.splice(-fakes.length));
    beforeEach(() => database.insert(lexemes).values([row(0, { ...mainSense, [fakes[0]]: 'Zorpen' }), row(1, stub)]));

    it('the autofill does not return it', async () => {
        expect(casesOf((await lookup('German/Noun/Zorp')).body)).toEqual(mainSense);
    });

    it('the stub filter does not count it, so the type-ahead does not list the stub', async () => {
        const res = await request(app).get('/api/dictionary/German/Noun?prefix=zor').set('Authorization', `Bearer ${token}`);
        expect(res.body.suggestions.map((s) => s.hint)).toEqual(['der']);
    });
});

describe('Estonian (the Ekilex API, fetch replaced by a fake Ekilex)', () => {
    // Set a fake global.fetch and restore it (as in accessGateLogin.test.js).
    const originalFetch = global.fetch;
    const forms = (pairs) => pairs.map(([morphCode, value]) => ({ morphCode, value }));
    /** word → [word id, paradigm]; ids 1x are nouns/adjectives, 2x verbs. */
    const WORDS = {
        õun: [11, { wordClass: 'noomen', paradigmForms: forms([['SgN', 'õun'], ['PlN', 'õunad']]) }],
        hea: [12, { wordClass: 'noomen', paradigmForms: forms([['SgN', 'hea'], ['PlP', 'häid'], ['PlP', 'heasid']]) }],
        // An adjective with no one-word superlative (the real Ekilex has few; this one is made up for the test).
        tore: [13, { wordClass: 'noomen', paradigmForms: forms([['SgN', 'tore']]) }],
        // Adverbs (Slice H4): "muutumatu", one form `ID`. "ja" is a conjunction (also "muutumatu").
        kiiresti: [31, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'kiiresti']]) }],
        ja: [32, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'ja']]) }],
        // An adverb with no comparison relations.
        täna: [34, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'täna']]) }],
        // Conjunctions and adpositions (conjunctions-prepositions plan, slice 3a): all "muutumatu", one form `ID`.
        kuigi: [33, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'kuigi']]) }],
        pärast: [41, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'pärast']]) }],
        enne: [42, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'enne']]) }],
        sees: [43, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'sees']]) }],
        peale: [44, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'peale']]) }],
        kohta: [45, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'kohta']]) }],
        koos: [46, { wordClass: 'muutumatu', paradigmForms: forms([['ID', 'koos']]) }],
        jooksma: [21, { wordClass: 'verb', paradigmForms: forms([['Sup', 'jooksma'], ['Inf', 'joosta']]) }],
    };
    /** word id → `api/word/details` (part of speech + comparison relations, D20). */
    const group = (groupTypeCode, words) => ({ groupTypeCode, members: words.map((wordValue) => ({ wordValue })) });
    const DETAILS = {
        11: { lexemes: [{ pos: [{ code: 's' }] }] },
        12: { lexemes: [{ pos: [{ code: 'adj' }] }], wordRelationDetails: { level1WordRelationGroups: [group('komp', ['parem']), group('superl', ['kõige parem', 'parim'])] } },
        13: { lexemes: [{ pos: [{ code: 'adj' }] }], wordRelationDetails: { level1WordRelationGroups: [group('komp', ['toredam']), group('superl', ['kõige toredam'])] } },
        31: { lexemes: [{ pos: [{ code: 'adv' }] }], wordRelationDetails: { level1WordRelationGroups: [group('komp', ['kiiremini']), group('superl', ['kõige kiiremini', 'kiireimini'])] } },
        32: { lexemes: [{ pos: [{ code: 'konj' }] }] },
        33: { lexemes: [{ pos: [{ code: 'adv' }] }, { pos: [{ code: 'konj' }] }] },
        34: { lexemes: [{ pos: [{ code: 'adv' }] }] },
        // Real Ekilex shape: a government is a question word ("mille" = genitive, "mida" = partitive, "kelle/mille" = either spelling).
        41: { lexemes: [{ pos: [{ code: 'postp' }], governments: [{ value: 'mille' }] }, { pos: [{ code: 'prep' }], governments: [{ value: 'keda/mida' }] }, { pos: [{ code: 'adv' }] }, { pos: [{ code: 'postp' }], governments: [{ value: 'kelle/mille' }] }] },
        42: { lexemes: [{ pos: [{ code: 'prep' }, { code: 'adv' }], governments: [{ value: 'keda/mida' }] }] },
        43: { lexemes: [{ pos: [{ code: 'postp' }], governments: [{ value: 'kelle/mille' }] }] },
        // One lexeme with both codes: the position is "before or after", and its case counts for both.
        44: { lexemes: [{ pos: [{ code: 'postp' }, { code: 'prep' }], governments: [{ value: 'mille' }] }] },
        // A question word the form has no case for ("mis ajast"): the position is filled, the cases are not.
        45: { lexemes: [{ pos: [{ code: 'postp' }], governments: [{ value: 'mis ajast' }] }] },
        // An adposition with no government at all.
        46: { lexemes: [{ pos: [{ code: 'postp' }, { code: 'prep' }] }] },
    };
    /** A fake Ekilex: answers by path, like e2e/fixtures/eki-stub/server.ts. */
    function fakeEkilex({ ok = true } = {}) {
        global.fetch = vi.fn(async (url) => {
            const path = decodeURIComponent(new URL(url).pathname);
            const json = (body) => ({ ok, status: ok ? 200 : 503, json: async () => body });
            let match;
            if ((match = /^\/api\/word\/ids\/(.+)\/eki\/est$/.exec(path))) return json(WORDS[match[1]] ? [WORDS[match[1]][0]] : []);
            if ((match = /^\/api\/paradigm\/details\/(\d+)$/.exec(path))) {
                const entry = Object.values(WORDS).find(([id]) => id === Number(match[1]));
                return json(entry ? [entry[1]] : []);
            }
            if ((match = /^\/api\/word\/details\/(\d+)$/.exec(path))) return json(DETAILS[match[1]] ?? {});
            return json({});
        });
        return global.fetch;
    }

    beforeAll(() => {
        process.env.EKILEX_API_URL = 'https://ekilex.test';
        process.env.EKILEX_API_KEY = 'test-key';
    });
    afterEach(() => { global.fetch = originalFetch; });

    it('looks the word up (ids, then paradigm), sends the key, and encodes the word', async () => {
        const fetchMock = fakeEkilex();
        const res = await lookup(`Estonian/Noun/${encodeURIComponent('õun')}`);
        expect(res.body).toEqual({ status: 'found', cases: [{ caseName: 'singularNimetavEE', word: 'õun' }, { caseName: 'pluralNimetavEE', word: 'õunad' }] });
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
            'https://ekilex.test/api/word/ids/%C3%B5un/eki/est',
            'https://ekilex.test/api/paradigm/details/11',
        ]);
        expect(fetchMock.mock.calls[0][1].headers).toEqual({ 'ekilex-api-key': 'test-key' });
    });

    it('an adjective declines like a noun, takes the first listed variant, and gets its comparison (D19, D20)', async () => {
        const fetchMock = fakeEkilex();
        const res = await lookup('Estonian/Adjective/hea');
        expect(casesOf(res.body)).toEqual({
            algvorreEE: 'hea',
            pluralOsastavEE: 'häid',
            keskvorreEE: 'parem',
            ulivorreEE: 'parim',
            periphrasticSuperlativeEE: 'false',
        });
        expect(fetchMock.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
            '/api/word/ids/hea/eki/est',
            '/api/paradigm/details/12',
            '/api/word/details/12',
        ]);
    });

    it('an adjective with only "kõige …" checks the box and sends no superlative (D20)', async () => {
        fakeEkilex();
        expect(casesOf((await lookup('Estonian/Adjective/tore')).body)).toEqual({
            algvorreEE: 'tore',
            keskvorreEE: 'toredam',
            periphrasticSuperlativeEE: 'true',
        });
    });

    it('an adverb: the word itself, its comparative, and the "kõige …" box checked (3 calls, D27)', async () => {
        const fetchMock = fakeEkilex();
        const res = await lookup(`Estonian/Adverb/kiiresti`);
        expect(res.statusCode).toBe(200);
        expect(res.body.status).toBe('found');
        expect(casesOf(res.body)).toEqual({ gradableEE: 'Gradable', adverbEE: 'kiiresti', comparativeEE: 'kiiremini', periphrasticSuperlativeEE: 'true' });
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
            'https://ekilex.test/api/word/ids/kiiresti/eki/est',
            'https://ekilex.test/api/paradigm/details/31',
            'https://ekilex.test/api/word/details/31',
        ]);
    });

    it('an adverb with no degree data gets the "Non-gradable" default (relaxed word rules, RW-1)', async () => {
        fakeEkilex();
        expect((await lookup(`Estonian/Adverb/${encodeURIComponent('täna')}`)).body).toEqual({
            status: 'found',
            cases: [{ caseName: 'gradableEE', word: 'Non-gradable' }, { caseName: 'adverbEE', word: 'täna' }],
        });
    });

    it('a conjunction ("ja") typed into the adverb form is not-found (the part-of-speech check), and so is a noun', async () => {
        fakeEkilex();
        expect((await lookup('Estonian/Adverb/ja')).body).toEqual({ status: 'not-found', cases: [] });
        expect((await lookup(`Estonian/Adverb/${encodeURIComponent('õun')}`)).body).toEqual({ status: 'not-found', cases: [] });
    });

    describe('conjunctions and adpositions (slice 3a, 3 calls: ids, paradigm, details)', () => {
        it('a conjunction: the word itself, found through the part-of-speech code "konj"', async () => {
            const fetchMock = fakeEkilex();
            const res = await lookup('Estonian/Conjunction/kuigi');
            expect(res.body).toEqual({ status: 'found', cases: [{ caseName: 'conjunctionEE', word: 'kuigi' }] });
            expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
                'https://ekilex.test/api/word/ids/kuigi/eki/est',
                'https://ekilex.test/api/paradigm/details/33',
                'https://ekilex.test/api/word/details/33',
            ]);
        });

        it('an adverb, a noun and an unknown word typed into the conjunction form are not-found', async () => {
            fakeEkilex();
            for (const word of ['kiiresti', encodeURIComponent('õun'), 'zorplate']) {
                expect((await lookup(`Estonian/Conjunction/${word}`)).body).toEqual({ status: 'not-found', cases: [] });
            }
        });

        it('"pärast": a preposition with the partitive and a postposition with the genitive fill the position and both cases', async () => {
            fakeEkilex();
            const res = await lookup(`Estonian/Preposition/${encodeURIComponent('pärast')}`);
            expect(res.body.status).toBe('found');
            expect(casesOf(res.body)).toEqual({
                prepositionEE: 'pärast',
                positionEE: 'Before or after the noun',
                governedCasePreEE: 'Partitive',
                governedCasePostEE: 'Genitive',
            });
        });

        it('a preposition only: position "Before the noun" and the case of the noun before it', async () => {
            fakeEkilex();
            expect(casesOf((await lookup('Estonian/Preposition/enne')).body)).toEqual({
                prepositionEE: 'enne',
                positionEE: 'Before the noun',
                governedCasePreEE: 'Partitive',
            });
        });

        it('a postposition only: position "After the noun" and the case of the noun before it', async () => {
            fakeEkilex();
            expect(casesOf((await lookup('Estonian/Preposition/sees')).body)).toEqual({
                prepositionEE: 'sees',
                positionEE: 'After the noun',
                governedCasePostEE: 'Genitive',
            });
        });

        it('one lexeme with both codes: "Before or after", and its case for both positions', async () => {
            fakeEkilex();
            expect(casesOf((await lookup('Estonian/Preposition/peale')).body)).toEqual({
                prepositionEE: 'peale',
                positionEE: 'Before or after the noun',
                governedCasePreEE: 'Genitive',
                governedCasePostEE: 'Genitive',
            });
        });

        it('a question word with no case in the form, or no government at all, fills the position and no case', async () => {
            fakeEkilex();
            expect(casesOf((await lookup('Estonian/Preposition/kohta')).body)).toEqual({ prepositionEE: 'kohta', positionEE: 'After the noun' });
            expect(casesOf((await lookup('Estonian/Preposition/koos')).body)).toEqual({ prepositionEE: 'koos', positionEE: 'Before or after the noun' });
        });

        it('a conjunction, an adverb and a noun typed into the preposition form are not-found', async () => {
            fakeEkilex();
            for (const word of ['ja', 'kiiresti', encodeURIComponent('õun')]) {
                expect((await lookup(`Estonian/Preposition/${word}`)).body).toEqual({ status: 'not-found', cases: [] });
            }
        });

        it('a failing Ekilex is a 502, not "not-found"', async () => {
            fakeEkilex({ ok: false });
            expect((await lookup('Estonian/Preposition/enne')).statusCode).toBe(502);
        });
    });

    it('a noun typed into the adjective form is not-found (the part-of-speech check, D20)', async () => {
        fakeEkilex();
        expect((await lookup(`Estonian/Adjective/${encodeURIComponent('õun')}`)).body).toEqual({ status: 'not-found', cases: [] });
    });

    it('a word with the wrong word class, or no entry, is not-found', async () => {
        fakeEkilex();
        expect((await lookup('Estonian/Verb/hea')).body).toEqual({ status: 'not-found', cases: [] });
        expect((await lookup('Estonian/Noun/zorplata')).body).toEqual({ status: 'not-found', cases: [] });
    });

    it('uses https://ekilex.ee when EKILEX_API_URL is not set', async () => {
        const configured = process.env.EKILEX_API_URL;
        delete process.env.EKILEX_API_URL;
        try {
            const fetchMock = fakeEkilex();
            await lookup('Estonian/Noun/maja');
            expect(fetchMock.mock.calls[0][0]).toBe('https://ekilex.ee/api/word/ids/maja/eki/est');
        } finally {
            process.env.EKILEX_API_URL = configured;
        }
    });

    describe('with the Estonian lexicon loaded (Eesthetic fixture, Slice D2)', () => {
        beforeEach(() => loadLexiconFile(pool, ET_FIXTURE));

        it('a noun in the lexicon is answered locally: found, and Ekilex is not called', async () => {
            const fetchMock = fakeEkilex();
            const res = await lookup('Estonian/Noun/maja');
            expect(res.body.status).toBe('found');
            expect(casesOf(res.body)).toMatchObject({ pluralNimetavEE: 'majad', pluralOsastavEE: 'maju', shortFormEE: 'majja' });
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('a verb in the lexicon fills all persons and the past participle', async () => {
            fakeEkilex();
            const cases = casesOf((await lookup('Estonian/Verb/tantsima')).body);
            expect(cases).toMatchObject({ infinitiveDaEE: 'tantsida', kindelPresent1sEE: 'tantsin', kindelSimplePast3plEE: 'tantsisid', kindelPastPerfect2plEE: 'tantsinud' });
        });

        it('a word not in the lexicon goes to Ekilex, and its answer stays found (a dictionary, not a guess)', async () => {
            const fetchMock = fakeEkilex();
            const res = await lookup(`Estonian/Noun/${encodeURIComponent('õun')}`);
            expect(res.body.status).toBe('found');
            expect(fetchMock).toHaveBeenCalled();
        });
    });

    it('answers 502 when the service is unreachable, answers an error, or no key is set', async () => {
        global.fetch = vi.fn().mockRejectedValue(new Error('upstream unreachable'));
        expect((await lookup('Estonian/Adjective/hea')).statusCode).toBe(502);

        fakeEkilex({ ok: false });
        expect((await lookup('Estonian/Noun/maja')).statusCode).toBe(502);

        const key = process.env.EKILEX_API_KEY;
        delete process.env.EKILEX_API_KEY;
        try {
            fakeEkilex();
            expect((await lookup('Estonian/Noun/õun')).statusCode).toBe(502);
        } finally {
            process.env.EKILEX_API_KEY = key;
        }
    });
});

describe('adjectives and adverbs (Slice H2: the lexicon alone, a miss is not-found)', () => {
    const suggest = (path) => request(app).get(`/api/dictionary/${path}`).set('Authorization', `Bearer ${token}`);
    const lemmas = (body) => body.suggestions.map(({ lemma }) => lemma);

    beforeEach(async () => {
        await loadLexiconFile(pool, FIXTURE);
        await loadLexiconFile(pool, ES_FIXTURE);
        await loadLexiconFile(pool, EN_FIXTURE);
    });

    it('English: an adjective takes -er/-est or more/most, an adverb the same', async () => {
        expect(casesOf((await lookup('English/Adjective/big')).body)).toEqual({ positiveEN: 'big', comparativeEN: 'bigger', superlativeEN: 'biggest' });
        expect(casesOf((await lookup('English/Adjective/beautiful')).body).comparativeEN).toBe('more beautiful');
        expect(casesOf((await lookup('English/Adverb/quickly')).body)).toEqual({ gradableEN: 'Gradable', adverbEN: 'quickly', periphrasticEN: 'true' });
    });

    it('English: a homograph stub does not hide the main sense ("good")', async () => {
        const res = await lookup('English/Adjective/good');
        expect(res.body.status).toBe('found');
        expect(casesOf(res.body).comparativeEN).toBe('better');
    });

    it('Spanish: a gendered adjective fills the M/F cells, a Neutral one the Neutral cells', async () => {
        expect(casesOf((await lookup('Spanish/Adjective/rojo')).body)).toEqual({
            maleSingularES: 'rojo', malePluralES: 'rojos', femaleSingularES: 'roja', femalePluralES: 'rojas',
        });
        expect(casesOf((await lookup('Spanish/Adjective/feliz')).body)).toEqual({ neutralSingularES: 'feliz', neutralPluralES: 'felices' });
    });

    it('Spanish: an adverb with no forms is found with its base word (D24) and the "Non-gradable" default', async () => {
        const res = await lookup('Spanish/Adverb/rápidamente');
        expect(res.body.status).toBe('found');
        expect(casesOf(res.body)).toEqual({ gradableES: 'Non-gradable', adverbES: 'rápidamente' });
    });

    describe('conjunctions and prepositions (slice 3b)', () => {
        it('German: a pair headword fills the first part, the box and the second part; the type only when Wiktionary marks it', async () => {
            expect(casesOf((await lookup(`German/Conjunction/${encodeURIComponent('sowohl ... als auch')}`)).body)).toEqual({
                conjunctionDE: 'sowohl', conjunctionTypeDE: 'Coordinating', correlativeDE: 'true', secondPartDE: 'als auch',
            });
            expect(casesOf((await lookup('German/Conjunction/und')).body)).toEqual({ conjunctionDE: 'und', conjunctionTypeDE: 'Coordinating' });
            // "weil" is marked both coordinating and subordinating (an obsolete sense): no type. "weder" has no marker.
            expect(casesOf((await lookup('German/Conjunction/weil')).body)).toEqual({ conjunctionDE: 'weil' });
            expect(casesOf((await lookup('German/Conjunction/weder')).body)).toEqual({ conjunctionDE: 'weder' });
        });

        it('German: "nach" is one row, before or after the noun; "wegen" governs the dative and the genitive; "in" has no case', async () => {
            expect(casesOf((await lookup('German/Preposition/nach')).body)).toEqual({ prepositionDE: 'nach', positionDE: 'Before or after the noun', governedCaseDE: 'D' });
            expect(casesOf((await lookup('German/Preposition/wegen')).body)).toEqual({ prepositionDE: 'wegen', positionDE: 'Before the noun', governedCaseDE: 'DG' });
            expect(casesOf((await lookup('German/Preposition/in')).body)).toEqual({ prepositionDE: 'in', positionDE: 'Before the noun' });
        });

        it('English: a marked conjunction gets its type, a pair is split, and "ago" is a postposition', async () => {
            expect(casesOf((await lookup('English/Conjunction/because')).body)).toEqual({ conjunctionEN: 'because', conjunctionTypeEN: 'Subordinating' });
            expect(casesOf((await lookup(`English/Conjunction/${encodeURIComponent('neither … nor')}`)).body)).toEqual({
                conjunctionEN: 'neither', correlativeEN: 'true', secondPartEN: 'nor',
            });
            expect(casesOf((await lookup('English/Preposition/ago')).body)).toEqual({ prepositionEN: 'ago', positionEN: 'After the noun' });
        });

        it('Spanish: "para que" is marked subordinating, "porque" is not marked, and a preposition gets its position', async () => {
            expect(casesOf((await lookup('Spanish/Conjunction/para%20que')).body)).toEqual({ conjunctionES: 'para que', conjunctionTypeES: 'Subordinating' });
            expect(casesOf((await lookup('Spanish/Conjunction/porque')).body)).toEqual({ conjunctionES: 'porque' });
            expect(casesOf((await lookup('Spanish/Preposition/de')).body)).toEqual({ prepositionES: 'de', positionES: 'Before the noun' });
        });

        it('a word of the other part of speech is not-found, and so is an unknown word', async () => {
            expect((await lookup('German/Conjunction/wegen')).body).toEqual({ status: 'not-found', cases: [] });
            expect((await lookup('German/Preposition/und')).body).toEqual({ status: 'not-found', cases: [] });
            expect((await lookup('English/Conjunction/zorplate')).body).toEqual({ status: 'not-found', cases: [] });
        });
    });

    it('German: the superlative has no "am" (D25), and an adjective that cannot be compared keeps the base word', async () => {
        expect(casesOf((await lookup('German/Adjective/gut')).body)).toEqual({ positiveDE: 'gut', komparativDE: 'besser', superlativDE: 'besten' });
        expect(casesOf((await lookup('German/Adjective/lila')).body)).toEqual({ positiveDE: 'lila' });
    });

    it('German: an adverb is Gradable when it has a comparative, else it gets the "Non-gradable" default', async () => {
        expect(casesOf((await lookup('German/Adverb/oft')).body)).toMatchObject({ gradableDE: 'Gradable', comparativeDE: 'öfter', superlativeDE: 'öftesten' });
        expect(casesOf((await lookup('German/Adverb/hier')).body)).toEqual({ gradableDE: 'Non-gradable', adverbDE: 'hier' });
    });

    it('a word not in the lexicon is not-found: there is no library to guess with', async () => {
        for (const path of ['English/Adjective/zorplate', 'Spanish/Adverb/zorplate', 'German/Adjective/zorplate']) {
            expect((await lookup(path)).body).toEqual({ status: 'not-found', cases: [] });
        }
    });

    it('a noun and an adjective with the same spelling do not mix', async () => {
        expect((await lookup('German/Noun/gut')).body.status).not.toBe('found');
    });

    it('type-ahead lists adjectives and adverbs, also words with no forms', async () => {
        expect(lemmas((await suggest('German/Adjective?prefix=li')).body)).toEqual(['lila']);
        expect(lemmas((await suggest('Spanish/Adverb?prefix=rá')).body)).toEqual(['rápidamente']);
        expect(lemmas((await suggest('English/Adjective?prefix=be')).body)).toEqual(['beautiful']);
    });
});

describe('reflexive verbs (Slice H5: reflexivity D33 for Spanish; reflexivity, pronoun case and object case D31, D32 for German)', () => {
    beforeEach(async () => {
        await loadLexiconFile(pool, FIXTURE);
        await loadLexiconFile(pool, ES_FIXTURE);
    });

    it('Spanish: a reflexive lemma is "Always reflexive"; the forms stay without the pronoun (D8)', async () => {
        const spanish = casesOf((await lookup('Spanish/Verb/quejarse')).body);
        expect(spanish).toMatchObject({ reflexivityES: 'Always reflexive' });
        expect(spanish.indicativePresent1sES).not.toMatch(/^me /);
        expect(spanish).not.toHaveProperty('reflexiveCaseES');
    });

    it('Spanish: "lavar" is Optionally reflexive, "bailar" Not reflexive (D33)', async () => {
        expect(casesOf((await lookup('Spanish/Verb/lavar')).body).reflexivityES).toBe('Optionally reflexive');
        expect(casesOf((await lookup('Spanish/Verb/bailar')).body).reflexivityES).toBe('Not reflexive');
    });

    it('German: an always reflexive verb: reflexivity, pronoun case, forms without the pronoun', async () => {
        expect(casesOf((await lookup('German/Verb/sputen')).body)).toMatchObject({
            reflexivityDE: 'Always reflexive', reflexiveCaseDE: 'Accusative', infinitiveDE: 'sputen', indicativePresent1sDE: 'spute',
        });
    });

    it('German: optionally reflexive, with the pronoun case from the dative tag ("denken" Dative, "nehmen" Both)', async () => {
        expect(casesOf((await lookup('German/Verb/waschen')).body)).toMatchObject({ reflexivityDE: 'Optionally reflexive', reflexiveCaseDE: 'Accusative' });
        expect(casesOf((await lookup('German/Verb/denken')).body)).toMatchObject({ reflexivityDE: 'Optionally reflexive', reflexiveCaseDE: 'Dative' });
        expect(casesOf((await lookup('German/Verb/nehmen')).body)).toMatchObject({ reflexivityDE: 'Optionally reflexive', reflexiveCaseDE: 'Both' });
    });

    it('German: a verb with no reflexive use is "Not reflexive" and has no pronoun case', async () => {
        const cases = casesOf((await lookup('German/Verb/tanzen')).body);
        expect(cases.reflexivityDE).toBe('Not reflexive');
        expect(cases).not.toHaveProperty('reflexiveCaseDE');
    });

    it('German: the accusative object comes from the transitive tag only (caseTypeDE "A"); nothing else is guessed (D32)', async () => {
        expect(casesOf((await lookup('German/Verb/geben')).body).caseTypeDE).toBe('A');
        expect(casesOf((await lookup('German/Verb/tanzen')).body)).not.toHaveProperty('caseTypeDE');
    });
});

describe('type-ahead suggestions (Slice E: GET /api/dictionary/:language/:partOfSpeech?prefix=)', () => {
    const suggest = (path) => request(app).get(`/api/dictionary/${path}`).set('Authorization', `Bearer ${token}`);
    const lemmas = (body) => body.suggestions.map(({ lemma, hint }) => (hint ? `${hint} ${lemma}` : lemma));

    beforeEach(async () => {
        await loadLexiconFile(pool, FIXTURE);
        await loadLexiconFile(pool, ES_FIXTURE);
    });

    it('lists the words that start with the prefix, most frequent first', async () => {
        const res = await suggest('German/Verb?prefix=se');
        expect(res.statusCode).toBe(200);
        expect(lemmas(res.body)).toEqual(['sein', 'sehen']);
    });

    it('equal ranks: the shorter word first, then alphabetical', async () => {
        // ser 8; sentar and sentir both 106.
        expect(lemmas((await suggest('Spanish/Verb?prefix=se')).body)).toEqual(['ser', 'sentar', 'sentir']);
    });

    it('ignores letter case, and every item carries an entry id', async () => {
        const res = await suggest('German/Noun?prefix=HA');
        expect(lemmas(res.body)).toEqual(['das Haus']);
        expect(res.body.suggestions[0].entryId).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('a homograph shows once per meaning, with the article as the hint (der See, die See — D15)', async () => {
        expect(lemmas((await suggest('German/Noun?prefix=see')).body)).toEqual(['der See', 'die See']);
        expect(lemmas((await suggest('Spanish/Noun?prefix=man')).body)).toEqual(['la mano', 'el mano']);
    });

    it('a stub entry is not listed ("Tag" and "Buch" show once)', async () => {
        expect(lemmas((await suggest('German/Noun?prefix=ta')).body)).toEqual(['der Tag']);
        expect(lemmas((await suggest('German/Noun?prefix=bu')).body)).toEqual(['das Buch']);
    });

    it('respects the limit', async () => {
        expect(lemmas((await suggest('German/Verb?prefix=se&limit=1')).body)).toEqual(['sein']);
    });

    it('a typed % or _ matches only itself, not any text', async () => {
        expect((await suggest('German/Verb?prefix=s%25')).body.suggestions).toEqual([]);
        expect((await suggest('German/Verb?prefix=s_')).body.suggestions).toEqual([]);
    });

    it('a pair with a dictionary but no lexicon (Estonian adjectives and adverbs) returns an empty list', async () => {
        expect((await suggest('Estonian/Adjective?prefix=su')).body).toEqual({ suggestions: [] });
        expect((await suggest('Estonian/Adverb?prefix=ki')).body).toEqual({ suggestions: [] });
    });

    it('400 for a pair without a dictionary, a prefix under 2 characters or a bad limit', async () => {
        expect((await suggest('Estonian/Pronoun?prefix=ka')).statusCode).toBe(400);
        expect((await suggest('German/Verb?prefix=s')).statusCode).toBe(400);
        expect((await suggest('German/Verb')).statusCode).toBe(400);
        expect((await suggest('German/Verb?prefix=se&limit=0')).statusCode).toBe(400);
        expect((await suggest('German/Verb?prefix=se&limit=21')).statusCode).toBe(400);
        expect((await suggest('German/Verb?prefix=se&limit=ten')).statusCode).toBe(400);
    });

    it('401 without a token', async () => {
        expect((await request(app).get('/api/dictionary/German/Verb?prefix=se')).statusCode).toBe(401);
    });

    describe('a lookup with ?entry= returns the picked entry', () => {
        const entryOf = async (prefix, hint) =>
            (await suggest(`German/Noun?prefix=${prefix}`)).body.suggestions.find((s) => s.hint === hint).entryId;

        it('die See, not the main sense der See', async () => {
            const res = await lookup(`German/Noun/See?entry=${await entryOf('see', 'die')}`);
            expect(res.body.status).toBe('found');
            expect(casesOf(res.body).genderDE).toBe('die');
        });

        it('an entry of another word is ignored: the usual D15 choice', async () => {
            const haus = await entryOf('ha', 'das');
            expect(casesOf((await lookup(`German/Noun/See?entry=${haus}`)).body).genderDE).toBe('der');
        });

        it('an unknown entry id is ignored', async () => {
            const res = await lookup('German/Noun/See?entry=00000000-0000-0000-0000-000000000000');
            expect(casesOf(res.body).genderDE).toBe('der');
        });

        it('400 for an entry that is not an id', async () => {
            expect((await lookup('German/Noun/See?entry=1')).statusCode).toBe(400);
        });
    });
});

describe('translate (Slice F: GET /api/dictionary/translate/:fromLanguage/:partOfSpeech/:query)', () => {
    const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');
    const translate = (path) => request(app).get(`/api/dictionary/translate/${path}`).set('Authorization', `Bearer ${token}`);
    const words = (list) => list.map(({ word, gender }) => (gender ? `${gender} ${word}` : word));
    const originalFetch = global.fetch;
    const saved = {};

    /** A fake Ekilex meaning search: `meanings` per searched word, each a list of [lang, word]. */
    function fakeMeaningSearch(meanings, { ok = true } = {}) {
        global.fetch = vi.fn(async (url) => {
            const word = decodeURIComponent(new URL(url).pathname.replace('/api/meaning/search/', ''));
            const results = (meanings[word] ?? []).map((list) => ({ meaningWords: list.map(([lang, wordValue]) => ({ lang, wordValue })) }));
            return { ok, status: ok ? 200 : 503, json: async () => ({ results }) };
        });
        return global.fetch;
    }

    beforeAll(() => {
        for (const key of ['EKILEX_API_URL', 'EKILEX_API_KEY']) saved[key] = process.env[key];
        process.env.EKILEX_API_URL = 'https://ekilex.test';
        process.env.EKILEX_API_KEY = 'test-key';
    });
    afterAll(() => {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    beforeEach(async () => {
        await loadLexiconFile(pool, TRANSLATIONS);
        await loadLexiconFile(pool, EN_FIXTURE);
        global.fetch = vi.fn(async () => { throw new Error('Ekilex must not be asked'); });
    });
    afterEach(() => { global.fetch = originalFetch; });

    it('from English: the senses in Wiktionary order, each with all five languages and the noun gender', async () => {
        const res = await translate('English/Noun/lake');
        expect(res.statusCode).toBe(200);
        expect(res.body.senses.map((s) => s.sense)).toEqual(['body of water', 'a kind of coloring agent']);
        const [water] = res.body.senses;
        expect(water.english).toBe('lake');
        expect(Object.fromEntries(Object.entries(water.words).map(([language, list]) => [language, words(list)]))).toEqual({
            English: ['lake'], Spanish: ['el lago'], German: ['der See'], Estonian: ['järv'], French: ['le lac'],
        });
        // Some sense has an Estonian word: Ekilex is not asked.
        expect(res.body.ekilex).toBeUndefined();
    });

    it('conjunctions and prepositions (slice 3c): from English, from German and from Estonian', async () => {
        const [because] = (await translate('English/Conjunction/because')).body.senses;
        expect(because.english).toBe('because');
        expect(words(because.words.German)).toEqual(expect.arrayContaining(['weil', 'denn']));
        expect(words(because.words.Spanish)).toContain('porque');
        expect(words(because.words.Estonian)).toContain('sest');
        // The reverse lookup reaches the same English word.
        expect((await translate('German/Conjunction/weil')).body.senses.map((s) => s.english)).toContain('because');
        expect((await translate(`Estonian/Preposition/${encodeURIComponent('pärast')}`)).body.senses.map((s) => s.english)).toContain('after');
        const [after] = (await translate('English/Preposition/after')).body.senses;
        expect(words(after.words.German)).toContain('nach');
        expect(words(after.words.Spanish)).toEqual(expect.arrayContaining(['después de', 'tras']));
    });

    it('a pair keeps its ellipsis in the translation words ("neither … nor")', async () => {
        const [pair] = (await translate(`English/Conjunction/${encodeURIComponent('neither … nor')}`)).body.senses;
        expect(words(pair.words.German)).toEqual(['weder … noch']);
        expect(words(pair.words.Spanish)).toEqual(['ni … ni']);
    });

    it('from German: "See" belongs to two English words (lake: der See, sea: die See)', async () => {
        const res = await translate('German/Noun/see');
        const byEnglish = Object.fromEntries(res.body.senses.map((s) => [s.english, words(s.words.German)]));
        expect(byEnglish).toEqual({ lake: ['der See'], sea: ['das Meer', 'die See'] });
    });

    it('from Spanish and from Estonian: the reverse lookup reaches the same sense', async () => {
        for (const path of ['Spanish/Noun/lago', `Estonian/Noun/${encodeURIComponent('järv')}`]) {
            const [sense] = (await translate(path)).body.senses;
            expect(sense).toMatchObject({ english: 'lake', sense: 'body of water' });
            expect(words(sense.words.German)).toEqual(['der See']);
        }
    });

    it('reverse order: the senses where the word is listed first come first', async () => {
        // "laufen" is the 1st German word of 5 senses of "run" ("to move quickly", …), and the 2nd of
        // "to move quickly on two feet" (after "rennen"): that sense comes after the 5, in Wiktionary order.
        const senses = (await translate('German/Verb/laufen')).body.senses;
        expect(senses.map((s) => s.sense)).toEqual([
            'to move quickly', 'to have a liquid flowing from', 'to extend in time, to last, to continue',
            'of a machine, to be operating normally', 'to be presented in the media',
            'to move quickly on two feet', 'to compete in a race',
        ]);
        expect(words(senses[5].words.German)).toEqual(['rennen', 'laufen']);
    });

    it('verbs, adjectives and adverbs have no gender; words keep their listed order', async () => {
        const [run] = (await translate('English/Verb/run')).body.senses;
        expect(words(run.words.Spanish)).toEqual(['correr', 'apeonar']);
        expect(words(run.words.Estonian)).toEqual(['jooksma']);
        const big = (await translate('English/Adjective/big')).body.senses;
        expect(big.map((s) => words(s.words.German))).toEqual([['groß'], ['groß']]);
        expect((await translate('Spanish/Adverb/deprisa')).body.senses[0].english).toBe('quickly');
    });

    it('no Estonian in any sense: Ekilex adds the Estonian words of the meanings that list the word', async () => {
        const fetchMock = fakeMeaningSearch({
            laca: [
                [['est', 'lakk'], ['spa', 'laca'], ['eng', 'lacquer']],
                // Another language's "laca" is not this word; a verb ("-ma") is not a noun.
                [['est', 'vale'], ['ita', 'laca']],
                [['est', 'lakkima'], ['spa', 'laca']],
            ],
        });
        const res = await translate('Spanish/Noun/laca');
        expect(res.body.senses.map((s) => s.sense)).toEqual(['a kind of coloring agent']);
        expect(res.body.ekilex).toEqual({ estonian: [{ word: 'lakk' }] });
        expect(fetchMock.mock.calls[0][0]).toBe('https://ekilex.test/api/meaning/search/laca');
    });

    it('a word not in the table: no senses, and Ekilex answers for a verb with "-ma" words only', async () => {
        fakeMeaningSearch({ swim: [[['est', 'ujuma'], ['est', 'ujumine'], ['eng', 'swim']]] });
        expect((await translate('English/Verb/swim')).body).toEqual({ senses: [], ekilex: { estonian: [{ word: 'ujuma' }] } });
    });

    it('Ekilex down: the route still answers, and says Ekilex was unavailable', async () => {
        fakeMeaningSearch({}, { ok: false });
        const res = await translate('Spanish/Noun/laca');
        expect(res.statusCode).toBe(200);
        expect(res.body.senses).toHaveLength(1);
        expect(res.body.ekilex).toEqual({ unavailable: true });
    });

    it('from Estonian: Ekilex is never asked', async () => {
        expect((await translate('Estonian/Noun/tundmatu')).body).toEqual({ senses: [] });
    });

    it('400 for an unknown language or part of speech, or a bad query; 401 without a token', async () => {
        expect((await translate('Klingon/Noun/lake')).statusCode).toBe(400);
        expect((await translate('English/Pronoun/it')).statusCode).toBe(400);
        expect((await translate(`English/Noun/${'a'.repeat(101)}`)).statusCode).toBe(400);
        expect((await translate('English/Noun/%20')).statusCode).toBe(400);
        expect((await request(app).get('/api/dictionary/translate/English/Noun/lake')).statusCode).toBe(401);
    });
});

describe('sense type-ahead (Slice G, G1: GET /api/dictionary/translate/:fromLanguage?prefix=)', () => {
    const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');
    const senses = (query) => request(app).get(`/api/dictionary/translate/${query}`).set('Authorization', `Bearer ${token}`);
    const line = ({ word, partOfSpeech, sense }) => `${word}|${partOfSpeech}|${sense}`;

    beforeEach(async () => {
        await loadLexiconFile(pool, TRANSLATIONS);
        await loadLexiconFile(pool, EN_FIXTURE);
    });

    it('from English: one line per sense, in Wiktionary order, with the sense key', async () => {
        const res = await senses('English?prefix=lak&partOfSpeech=Noun');
        expect(res.statusCode).toBe(200);
        expect(res.body.suggestions.map(line)).toEqual(['lake|Noun|body of water', 'lake|Noun|a kind of coloring agent']);
        expect(res.body.suggestions[0]).toEqual({
            word: 'lake', partOfSpeech: 'Noun', english: 'lake', sense: 'body of water',
            key: { englishLemma: 'lake', entryOrder: 0, senseOrder: 0 },
            languages: ['English', 'Spanish', 'German', 'Estonian', 'French'],
        });
    });

    it('each line lists the languages its sense covers (English is the hub, so always), in the fixed language order', async () => {
        const [lake] = (await senses('German?prefix=See&partOfSpeech=Noun')).body.suggestions.filter((s) => s.english === 'lake');
        expect(lake.languages).toEqual(['English', 'Spanish', 'German', 'Estonian', 'French']);
        const all = (await senses('English?prefix=ba')).body.suggestions;
        for (const suggestion of all) {
            expect(suggestion.languages[0]).toBe('English');
            expect(new Set(suggestion.languages).size).toBe(suggestion.languages.length);
        }
    });

    it('from German: the prefix is matched in German only, and the noun gender comes with the word', async () => {
        const res = await senses('German?prefix=se&partOfSpeech=Noun');
        const see = res.body.suggestions.filter((s) => s.word === 'See').map((s) => `${s.gender} ${s.word} = ${s.english}`);
        expect(see.sort()).toEqual(['der See = lake', 'die See = sea']);
        expect(res.body.suggestions.every((s) => s.word.toLowerCase().startsWith('se'))).toBe(true);
    });

    it('from Spanish and Estonian: the reverse lookup reaches the English sense', async () => {
        const [spanish] = (await senses('Spanish?prefix=lag&partOfSpeech=Noun')).body.suggestions;
        expect(spanish).toMatchObject({ word: 'lago', gender: 'el', english: 'lake', sense: 'body of water' });
        const [estonian] = (await senses(`Estonian?prefix=${encodeURIComponent('järv')}`)).body.suggestions;
        expect(estonian).toMatchObject({ word: 'järv', english: 'lake' });
    });

    it('"Any" lists every part of speech; one part of speech lists only that one', async () => {
        const any = (await senses('English?prefix=ru')).body.suggestions;
        expect(new Set(any.map((s) => s.partOfSpeech))).toContain('Verb');
        const nouns = (await senses('English?prefix=ru&partOfSpeech=Noun')).body.suggestions;
        expect(nouns.every((s) => s.partOfSpeech === 'Noun')).toBe(true);
    });

    it('at most 4 senses per word; limit cuts the list; the same sense is never listed twice', async () => {
        const run = (await senses('English?prefix=run&partOfSpeech=Verb')).body.suggestions;
        expect(run.length).toBeLessThanOrEqual(4);
        expect(new Set(run.map((s) => JSON.stringify(s.key))).size).toBe(run.length);
        expect((await senses('English?prefix=ba&limit=1')).body.suggestions).toHaveLength(1);
    });

    it('a typed % or _ matches itself, not everything', async () => {
        expect((await senses('English?prefix=%25%25')).body.suggestions).toEqual([]);
        expect((await senses('English?prefix=l_')).body.suggestions).toEqual([]);
    });

    it('a prefix with no match gives an empty list', async () => {
        expect((await senses('German?prefix=zzzz')).body).toEqual({ suggestions: [] });
    });

    it('400 for an unknown language or part of speech, a bad prefix or limit; 401 without a token', async () => {
        expect((await senses('Klingon?prefix=la')).statusCode).toBe(400);
        expect((await senses('English?prefix=la&partOfSpeech=Pronoun')).statusCode).toBe(400);
        expect((await senses('English')).statusCode).toBe(400);
        expect((await senses('English?prefix=a')).statusCode).toBe(400);
        expect((await senses(`English?prefix=${'a'.repeat(101)}`)).statusCode).toBe(400);
        expect((await senses('English?prefix=la&limit=0')).statusCode).toBe(400);
        expect((await senses('English?prefix=la&limit=21')).statusCode).toBe(400);
        expect((await request(app).get('/api/dictionary/translate/English?prefix=la')).statusCode).toBe(401);
    });
});

describe('one sense with its words (Slice G, G2: GET /api/dictionary/translate/sense/:partOfSpeech)', () => {
    const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');
    const ALL = 'English,Spanish,German,Estonian';
    const sense = (partOfSpeech, query) =>
        request(app).get(`/api/dictionary/translate/sense/${partOfSpeech}?${query}`).set('Authorization', `Bearer ${token}`);
    const words = (list) => list.map(({ word, gender }) => (gender ? `${gender} ${word}` : word));
    const originalFetch = global.fetch;
    const saved = {};

    /** A fake Ekilex meaning search: `meanings` per searched word, each a list of [lang, word]. */
    function fakeMeaningSearch(meanings, { ok = true } = {}) {
        global.fetch = vi.fn(async (url) => {
            const word = decodeURIComponent(new URL(url).pathname.replace('/api/meaning/search/', ''));
            const results = (meanings[word] ?? []).map((list) => ({ meaningWords: list.map(([lang, wordValue]) => ({ lang, wordValue })) }));
            return { ok, status: ok ? 200 : 503, json: async () => ({ results }) };
        });
        return global.fetch;
    }

    beforeAll(() => {
        for (const key of ['EKILEX_API_URL', 'EKILEX_API_KEY']) saved[key] = process.env[key];
        process.env.EKILEX_API_URL = 'https://ekilex.test';
        process.env.EKILEX_API_KEY = 'test-key';
    });
    afterAll(() => {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    beforeEach(async () => {
        await loadLexiconFile(pool, TRANSLATIONS);
        global.fetch = vi.fn(async () => { throw new Error('Ekilex must not be asked'); });
    });
    afterEach(() => { global.fetch = originalFetch; });

    it('a sense by its key: the words of all asked languages, with the noun gender', async () => {
        const res = await sense('Noun', `english=lake&entry=0&sense=0&languages=${ALL}`);
        expect(res.statusCode).toBe(200);
        expect(res.body.sense.english).toBe('lake');
        expect(res.body.sense.sense).toBe('body of water');
        expect(Object.fromEntries(Object.entries(res.body.sense.words).map(([language, list]) => [language, words(list)]))).toEqual({
            English: ['lake'], Spanish: ['el lago'], German: ['der See'], Estonian: ['järv'],
        });
        expect(res.body.ekilex).toBeUndefined();
    });

    it('only the asked languages come back; with no languages given, all five (French has no words yet)', async () => {
        const some = await sense('Noun', 'english=lake&entry=0&sense=0&languages=German,English');
        expect(Object.keys(some.body.sense.words).sort()).toEqual(['English', 'German']);
        const all = await sense('Noun', 'english=lake&entry=0&sense=0');
        expect(Object.keys(all.body.sense.words).sort()).toEqual(['English', 'Estonian', 'French', 'German', 'Spanish']);
    });

    it('words keep their listed order (the common one first)', async () => {
        const res = await sense('Noun', 'english=bank&entry=0&sense=0&languages=Spanish');
        expect(words(res.body.sense.words.Spanish)).toEqual(['la banca', 'el banco']);
    });

    it('Estonian asked, none in the sense: Ekilex adds its words', async () => {
        const fetchMock = fakeMeaningSearch({ lake: [[['est', 'lakk'], ['eng', 'lake']]] });
        const res = await sense('Noun', `english=lake&entry=3&sense=0&languages=${ALL}`);
        expect(res.body.sense.sense).toBe('a kind of coloring agent');
        expect(res.body.sense.words.Estonian).toEqual([]);
        expect(res.body.ekilex).toEqual({ estonian: [{ word: 'lakk' }] });
        expect(fetchMock.mock.calls[0][0]).toBe('https://ekilex.test/api/meaning/search/lake');
    });

    it('Estonian not asked: Ekilex is never asked, and the answer has no Estonian', async () => {
        const res = await sense('Noun', 'english=lake&entry=3&sense=0&languages=English,German');
        expect(res.statusCode).toBe(200);
        expect(res.body.sense.words.Estonian).toBeUndefined();
        expect(res.body.ekilex).toBeUndefined();
        expect(global.fetch).not.toHaveBeenCalledWith(expect.stringContaining('ekilex'));
    });

    it('Ekilex down: the route still answers, and says Ekilex was unavailable', async () => {
        fakeMeaningSearch({}, { ok: false });
        const res = await sense('Noun', `english=lake&entry=3&sense=0&languages=${ALL}`);
        expect(res.statusCode).toBe(200);
        expect(res.body.sense.words.German).toEqual([{ word: 'Färberlack', gender: 'der' }]);
        expect(res.body.ekilex).toEqual({ unavailable: true });
    });

    it('404 for a key that matches no sense; 400 for a bad part of speech, language or number; 401 without a token', async () => {
        expect((await sense('Noun', 'english=lake&entry=0&sense=99')).statusCode).toBe(404);
        expect((await sense('Verb', 'english=lake&entry=0&sense=0')).statusCode).toBe(404);
        expect((await sense('Pronoun', 'english=lake&entry=0&sense=0')).statusCode).toBe(400);
        expect((await sense('Noun', 'english=lake&entry=0&sense=0&languages=Klingon')).statusCode).toBe(400);
        expect((await sense('Noun', 'english=&entry=0&sense=0')).statusCode).toBe(400);
        expect((await sense('Noun', 'entry=0&sense=0')).statusCode).toBe(400);
        expect((await sense('Noun', 'english=lake&entry=-1&sense=0')).statusCode).toBe(400);
        expect((await sense('Noun', 'english=lake&entry=0&sense=x')).statusCode).toBe(400);
        expect((await request(app).get('/api/dictionary/translate/sense/Noun?english=lake&entry=0&sense=0')).statusCode).toBe(401);
    });
});

describe('draft (Slice G, G3: POST /api/dictionary/draft)', () => {
    const draft = (body) => request(app).post('/api/dictionary/draft').set('Authorization', `Bearer ${token}`).send(body);
    const casesOf = (translation) => Object.fromEntries(translation.cases.map(({ caseName, word }) => [caseName, word]));
    const originalFetch = global.fetch;
    const saved = {};

    beforeAll(() => {
        for (const key of ['EKILEX_API_URL', 'EKILEX_API_KEY']) saved[key] = process.env[key];
        process.env.EKILEX_API_URL = 'https://ekilex.test';
        process.env.EKILEX_API_KEY = 'test-key';
    });
    afterAll(() => {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    beforeEach(async () => {
        for (const file of [FIXTURE, ES_FIXTURE, EN_FIXTURE, ET_FIXTURE]) await loadLexiconFile(pool, file);
        global.fetch = vi.fn(async () => { throw new Error('Ekilex must not be asked'); });
    });
    afterEach(() => { global.fetch = originalFetch; });

    it('one call fills every language: the forms of each picked word, in the order of the picks', async () => {
        const res = await draft({
            partOfSpeech: 'Noun',
            picks: [
                { language: 'Spanish', word: 'casa', gender: 'la' },
                { language: 'German', word: 'Haus', gender: 'das' },
                { language: 'Estonian', word: 'maja' },
                { language: 'English', word: 'house' },
            ],
        });
        expect(res.statusCode).toBe(200);
        expect(res.body.translations.map((t) => [t.language, t.word, t.status])).toEqual([
            ['Spanish', 'casa', 'found'], ['German', 'Haus', 'found'], ['Estonian', 'maja', 'found'], ['English', 'house', 'found'],
        ]);
        expect(res.body.translations[0].gender).toBe('la');
        expect(casesOf(res.body.translations[1])).toMatchObject({ genderDE: 'das', singularNominativDE: 'Haus' });
        expect(casesOf(res.body.translations[3])).toEqual({ singularEN: 'house', pluralEN: 'houses' });
    });

    it('the gender chooses between homographs: die See / der See, la mano / el mano', async () => {
        const genderOf = async (language, word, gender, key) =>
            casesOf((await draft({ partOfSpeech: 'Noun', picks: [{ language, word, gender }] })).body.translations[0])[key];
        expect(await genderOf('German', 'See', 'die', 'genderDE')).toBe('die');
        expect(await genderOf('German', 'See', 'der', 'genderDE')).toBe('der');
        expect(await genderOf('Spanish', 'mano', 'la', 'genderES')).toBe('la');
        expect(await genderOf('Spanish', 'mano', 'el', 'genderES')).toBe('el');
    });

    it('a gender that no entry has, or no gender: the usual main-sense choice', async () => {
        const main = async (picks) => casesOf((await draft({ partOfSpeech: 'Noun', picks })).body.translations[0]).genderDE;
        expect(await main([{ language: 'German', word: 'Haus', gender: 'die' }])).toBe('das');
        expect(await main([{ language: 'German', word: 'See' }])).toBe('der');
    });

    it('a word with no entry: not-found, no cases (English nouns have no library to guess with)', async () => {
        const res = await draft({ partOfSpeech: 'Noun', picks: [{ language: 'English', word: 'zzyzx', gender: undefined }] });
        expect(res.body.translations[0]).toEqual({ language: 'English', word: 'zzyzx', status: 'not-found', cases: [] });
    });

    it('a lookup that fails comes back as "error"; the other languages still fill', async () => {
        global.fetch = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }));
        const res = await draft({
            partOfSpeech: 'Noun',
            picks: [{ language: 'German', word: 'Haus', gender: 'das' }, { language: 'Estonian', word: 'tundmatu' }],
        });
        expect(res.statusCode).toBe(200);
        expect(res.body.translations.map((t) => t.status)).toEqual(['found', 'error']);
        expect(res.body.translations[1].cases).toEqual([]);
        expect(res.body.translations[0].cases.length).toBeGreaterThan(0);
    });

    describe('conjunctions and prepositions (slice 3c)', () => {
        /** A fake Ekilex that knows "sest" as a conjunction and "pärast" as a preposition and a postposition. */
        function fakeEkilex() {
            global.fetch = vi.fn(async (url) => {
                const path = decodeURIComponent(new URL(url).pathname);
                const json = (body) => ({ ok: true, status: 200, json: async () => body });
                const known = { sest: [1, [{ code: 'konj' }], []], pärast: [2, [{ code: 'prep' }], [{ value: 'keda/mida' }]] };
                let match;
                if ((match = /^\/api\/word\/ids\/(.+)\/eki\/est$/.exec(path))) return json(known[match[1]] ? [known[match[1]][0]] : []);
                if ((match = /^\/api\/paradigm\/details\/(\d+)$/.exec(path))) {
                    const word = Object.keys(known).find((key) => known[key][0] === Number(match[1]));
                    return json([{ wordClass: 'muutumatu', paradigmForms: [{ morphCode: 'ID', value: word }] }]);
                }
                if ((match = /^\/api\/word\/details\/(\d+)$/.exec(path))) {
                    const entry = Object.values(known).find(([id]) => id === Number(match[1]));
                    return json({ lexemes: [{ pos: entry[1], governments: entry[2] }] });
                }
                return json({});
            });
        }

        it('one call fills every language: the lexicon words and the Estonian Ekilex word', async () => {
            fakeEkilex();
            const res = await draft({
                partOfSpeech: 'Preposition',
                picks: [{ language: 'German', word: 'nach' }, { language: 'Spanish', word: 'de' }, { language: 'English', word: 'in' }, { language: 'Estonian', word: 'pärast' }],
            });
            expect(res.statusCode).toBe(200);
            expect(res.body.translations.map((t) => [t.language, t.status])).toEqual([['German', 'found'], ['Spanish', 'found'], ['English', 'found'], ['Estonian', 'found']]);
            expect(casesOf(res.body.translations[0])).toEqual({ prepositionDE: 'nach', positionDE: 'Before or after the noun', governedCaseDE: 'D' });
            expect(casesOf(res.body.translations[3])).toEqual({ prepositionEE: 'pärast', positionEE: 'Before the noun', governedCasePreEE: 'Partitive' });
        });

        it('a conjunction draft: a marked type is filled, an unknown word is not-found', async () => {
            fakeEkilex();
            const res = await draft({
                partOfSpeech: 'Conjunction',
                picks: [{ language: 'German', word: 'und' }, { language: 'English', word: 'because' }, { language: 'Spanish', word: 'zorplate' }, { language: 'Estonian', word: 'sest' }],
            });
            expect(res.body.translations.map((t) => t.status)).toEqual(['found', 'found', 'not-found', 'found']);
            expect(casesOf(res.body.translations[0])).toEqual({ conjunctionDE: 'und', conjunctionTypeDE: 'Coordinating' });
            expect(casesOf(res.body.translations[3])).toEqual({ conjunctionEE: 'sest' });
        });

        it('a pair from the translation table ("weder … noch") that the lexicon does not store is split by rule: partial', async () => {
            fakeEkilex();
            const res = await draft({
                partOfSpeech: 'Conjunction',
                picks: [{ language: 'German', word: 'weder … noch' }, { language: 'Spanish', word: 'ni ... ni' }, { language: 'English', word: 'neither … nor' }, { language: 'Estonian', word: 'ei … ega' }],
            });
            expect(res.body.translations.map((t) => t.status)).toEqual(['partial', 'partial', 'found', 'partial']);
            expect(casesOf(res.body.translations[0])).toEqual({ conjunctionDE: 'weder', correlativeDE: 'true', secondPartDE: 'noch' });
            expect(casesOf(res.body.translations[1])).toEqual({ conjunctionES: 'ni', correlativeES: 'true', secondPartES: 'ni' });
            expect(casesOf(res.body.translations[2])).toEqual({ conjunctionEN: 'neither', correlativeEN: 'true', secondPartEN: 'nor' });
            expect(casesOf(res.body.translations[3])).toEqual({ conjunctionEE: 'ei', correlativeEE: 'true', secondPartEE: 'ega' });
        });
    });

    it('works for the other parts of speech too (a verb)', async () => {
        const res = await draft({ partOfSpeech: 'Verb', picks: [{ language: 'Spanish', word: 'bailar' }, { language: 'Estonian', word: 'tantsima' }] });
        expect(res.body.translations.map((t) => t.status)).toEqual(['found', 'found']);
    });

    it('400 for a bad part of speech, language, repeated language, word or number of picks; 401 without a token', async () => {
        const ok = { language: 'German', word: 'Haus' };
        expect((await draft({ partOfSpeech: 'Pronoun', picks: [ok] })).statusCode).toBe(400);
        expect((await draft({ partOfSpeech: 'Noun', picks: [] })).statusCode).toBe(400);
        expect((await draft({ partOfSpeech: 'Noun' })).statusCode).toBe(400);
        expect((await draft({ partOfSpeech: 'Noun', picks: [{ ...ok, language: 'Klingon' }] })).statusCode).toBe(400);
        expect((await draft({ partOfSpeech: 'Noun', picks: [ok, ok] })).statusCode).toBe(400);
        expect((await draft({ partOfSpeech: 'Noun', picks: [{ ...ok, word: ' ' }] })).statusCode).toBe(400);
        expect((await draft({ partOfSpeech: 'Noun', picks: [{ ...ok, word: 'a'.repeat(101) }] })).statusCode).toBe(400);
        expect((await draft({ partOfSpeech: 'Noun', picks: [{ ...ok, gender: 'x'.repeat(9) }] })).statusCode).toBe(400);
        const five = ['English', 'Spanish', 'German', 'Estonian', 'English'].map((language) => ({ language, word: 'x' }));
        expect((await draft({ partOfSpeech: 'Noun', picks: five })).statusCode).toBe(400);
        expect((await request(app).post('/api/dictionary/draft').send({ partOfSpeech: 'Noun', picks: [ok] })).statusCode).toBe(401);
    });
});

describe('French (slices 9a and 9b: the lexicon alone, a miss is not-found)', () => {
    const suggest = (path) => request(app).get(`/api/dictionary/${path}`).set('Authorization', `Bearer ${token}`);
    const draft = (body) => request(app).post('/api/dictionary/draft').set('Authorization', `Bearer ${token}`).send(body);
    const genderOf = async (word, gender) =>
        casesOf({ cases: (await draft({ partOfSpeech: 'Noun', picks: [{ language: 'French', word, gender }] })).body.translations[0].cases }).genderFR;

    beforeEach(() => loadLexiconFile(pool, FR_FIXTURE));

    it('a noun: gender, singular and plural, also an irregular plural', async () => {
        const maison = (await lookup('French/Noun/maison')).body;
        expect(maison.status).toBe('found');
        expect(casesOf(maison)).toEqual({ genderFR: 'la', singularFR: 'maison', pluralFR: 'maisons' });
        expect(casesOf((await lookup('French/Noun/cheval')).body).pluralFR).toBe('chevaux');
        expect(casesOf((await lookup('French/Noun/%C5%93il')).body)).toMatchObject({ genderFR: 'le', pluralFR: 'yeux' });
    });

    it('a noun with both genders is "le/la"; a plural-only noun has no plural', async () => {
        expect(casesOf((await lookup('French/Noun/enfant')).body).genderFR).toBe('le/la');
        expect(casesOf((await lookup('French/Noun/gens')).body)).toEqual({ genderFR: 'le', singularFR: 'gens' });
    });

    it('the gender chooses between homographs: le livre / la livre', async () => {
        expect(await genderOf('livre', 'le')).toBe('le');
        expect(await genderOf('livre', 'la')).toBe('la');
        expect(await genderOf('livre', 'le/la')).toBe('le');
    });

    it('an adjective fills the four agreement forms; "facile" has one shape for both genders', async () => {
        expect(casesOf((await lookup('French/Adjective/grand')).body)).toEqual({
            maleSingularFR: 'grand', femaleSingularFR: 'grande', malePluralFR: 'grands', femalePluralFR: 'grandes',
        });
        expect(casesOf((await lookup('French/Adjective/facile')).body)).toEqual({
            maleSingularFR: 'facile', femaleSingularFR: 'facile', malePluralFR: 'faciles', femalePluralFR: 'faciles',
        });
    });

    it('an adjective with a vowel form or an irregular comparative sends them; the superlative is never sent', async () => {
        expect(casesOf((await lookup('French/Adjective/beau')).body)).toMatchObject({ femaleSingularFR: 'belle', vowelFormFR: 'bel', hasVowelFormFR: 'true' });
        const bon = casesOf((await lookup('French/Adjective/bon')).body);
        expect(bon.comparativeFR).toBe('meilleur');
        expect(bon).not.toHaveProperty('superlativeFR');
    });

    it('an adverb is Gradable when a degree row exists, else it gets the "Non-gradable" default', async () => {
        expect(casesOf((await lookup('French/Adverb/bien')).body)).toEqual({ gradableFR: 'Gradable', adverbFR: 'bien', comparativeFR: 'mieux' });
        expect(casesOf((await lookup('French/Adverb/vite')).body)).toEqual({ gradableFR: 'Non-gradable', adverbFR: 'vite' });
    });

    it('a conjunction has a type only when Wiktionary states one; a preposition gets its position', async () => {
        expect(casesOf((await lookup('French/Conjunction/et')).body)).toEqual({ conjunctionFR: 'et', conjunctionTypeFR: 'Coordinating' });
        expect(casesOf((await lookup('French/Conjunction/parce%20que')).body)).toEqual({ conjunctionFR: 'parce que', conjunctionTypeFR: 'Subordinating' });
        expect(casesOf((await lookup('French/Preposition/dans')).body)).toEqual({ prepositionFR: 'dans', positionFR: 'Before the noun' });
    });

    it('a word not in the lexicon is not-found; a noun and an adjective with the same spelling do not mix', async () => {
        expect((await lookup('French/Adjective/zorplate')).body).toEqual({ status: 'not-found', cases: [] });
        expect((await lookup('French/Noun/grand')).body.status).not.toBe('found');
    });

    it('type-ahead lists French lemmas', async () => {
        const lemmas = (await suggest('French/Noun?prefix=mais')).body.suggestions.map(({ lemma }) => lemma);
        expect(lemmas).toEqual(['maison']);
    });

    it('a verb: infinitive, group, auxiliary, participles, tense boxes and the passé composé boxes', async () => {
        const aimer = casesOf((await lookup('French/Verb/aimer')).body);
        expect(aimer).toMatchObject({
            infinitiveFR: 'aimer', verbGroupFR: '1er groupe', auxVerbFR: 'avoir', reflexivityFR: 'Not reflexive',
            pastParticipleFR: 'aimé', presentParticipleFR: 'aimant', indicativePresent1sFR: 'aime', indicativeImperfect3plFR: 'aimaient',
            indicativeSimpleFuture2sFR: 'aimeras', indicativePerfect3plFR: 'aimé',
        });
        // 4 properties and 2 participles, 18 tense boxes, 6 passé composé boxes.
        expect(Object.keys(aimer)).toHaveLength(4 + 2 + 18 + 6);
        expect(casesOf((await lookup('French/Verb/aller')).body)).toMatchObject({ auxVerbFR: 'être', indicativePresent1sFR: 'vais' });
    });

    it('a verb that takes avoir and être leaves the auxiliary empty; a pronominal-only verb is Always reflexive', async () => {
        const partir = casesOf((await lookup('French/Verb/partir')).body);
        expect(partir).not.toHaveProperty('auxVerbFR');
        expect(partir.pastParticipleFR).toBe('parti');
        expect(casesOf((await lookup('French/Verb/se%20souvenir')).body)).toMatchObject({
            infinitiveFR: 'se souvenir', reflexivityFR: 'Always reflexive', auxVerbFR: 'être', indicativePresent1sFR: 'souviens',
        });
        expect(casesOf((await lookup('French/Verb/laver')).body)).toMatchObject({ infinitiveFR: 'laver', reflexivityFR: 'Optionally reflexive' });
    });

    it('"se laver" has no entry of its own: the forms of "laver" come back as a partial answer, Always reflexive, with the auxiliary être', async () => {
        const res = await lookup('French/Verb/se%20laver');
        expect(res.body.status).toBe('partial');
        expect(casesOf(res.body)).toMatchObject({
            infinitiveFR: 'se laver', reflexivityFR: 'Always reflexive', auxVerbFR: 'être', verbGroupFR: '1er groupe', indicativePresent1sFR: 'lave', pastParticipleFR: 'lavé',
        });
        expect(casesOf((await lookup("French/Verb/s'appeler")).body).infinitiveFR).toBe("s'appeler");
    });

    it('the pronominal fallback guesses nothing: a verb that is not marked reflexive stays not-found', async () => {
        expect((await lookup('French/Verb/se%20aimer')).body).toEqual({ status: 'not-found', cases: [] });
        expect((await lookup('French/Verb/se%20zzzer')).body).toEqual({ status: 'not-found', cases: [] });
        expect((await lookup('French/Verb/se')).body).toEqual({ status: 'not-found', cases: [] });
    });

    it('type-ahead lists French verbs, and an unknown verb is not-found', async () => {
        const lemmas = (await suggest('French/Verb?prefix=aim')).body.suggestions.map(({ lemma }) => lemma);
        expect(lemmas).toContain('aimer');
        expect((await lookup('French/Verb/zzzer')).body).toEqual({ status: 'not-found', cases: [] });
    });

    it('a draft can have one pick for each of the five languages', async () => {
        for (const file of [FIXTURE, ES_FIXTURE, EN_FIXTURE, ET_FIXTURE]) await loadLexiconFile(pool, file);
        const res = await draft({
            partOfSpeech: 'Noun',
            picks: [
                { language: 'French', word: 'maison', gender: 'la' },
                { language: 'Spanish', word: 'casa', gender: 'la' },
                { language: 'German', word: 'Haus', gender: 'das' },
                { language: 'Estonian', word: 'maja' },
                { language: 'English', word: 'house' },
            ],
        });
        expect(res.statusCode).toBe(200);
        expect(res.body.translations.map((t) => [t.language, t.status])).toEqual([
            ['French', 'found'], ['Spanish', 'found'], ['German', 'found'], ['Estonian', 'found'], ['English', 'found'],
        ]);
        const six = [...res.body.translations.map(({ language, word }) => ({ language, word })), { language: 'English', word: 'x' }];
        expect((await draft({ partOfSpeech: 'Noun', picks: six })).statusCode).toBe(400);
    });
});

describe('validation and access', () => {
    it('400 for a language and part of speech without a dictionary', async () => {
        expect((await lookup('English/Pronoun/it')).statusCode).toBe(400);
        expect((await lookup('Estonian/Pronoun/see')).statusCode).toBe(400);
        expect((await lookup('Klingon/Verb/x')).statusCode).toBe(400);
    });

    it('400 for a query longer than 100 characters', async () => {
        expect((await lookup(`English/Verb/${'a'.repeat(101)}`)).statusCode).toBe(400);
    });

    it('401 without a token', async () => {
        expect((await request(app).get('/api/dictionary/English/Verb/run')).statusCode).toBe(401);
    });
});
