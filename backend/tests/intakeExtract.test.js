// POST /api/dictionary/intake/extract (word intake step 4b, services/intake/extract.ts).
// The committed fixtures give real words; invented rows of the form index give the cases that they do not have.
// mockModule comes before require('../app'): see auth.test.js.
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const path = require('path');
const request = require('./request');
const app = require('../app');
const db = require('./db');
const { pool, db: database } = require('../src/db');
const { lexemeForms } = require('../src/db/schema');
const { searchKey } = require('../lib/lexicon/searchKey');
const { loadLexiconFile } = require('../scripts/lexicon/load');

const fixture = (name) => path.join(__dirname, '../scripts/lexicon/fixtures', name);

beforeAll(() => db.connectDB());
afterAll(async () => {
    await pool.end();
    await db.closeDB();
});

let token;
beforeEach(async () => {
    await db.clearDB();
    for (const file of ['lexicon-en-fixture.jsonl', 'lexicon-de-fixture.jsonl', 'lexicon-fr-fixture.jsonl']) {
        await loadLexiconFile(pool, fixture(file));
    }
    await request(app).post('/api/users').send({
        name: 'Extract User', email: 'extract@test.com', username: 'extractuser', password: 'pass123',
        languages: ['English', 'German', 'Spanish', 'French'],
    });
    token = (await request(app).post('/api/users/login').send({ email: 'extract@test.com', password: 'pass123' })).body.token;
});

const send = (body, auth = true) => {
    const call = request(app).post('/api/dictionary/intake/extract');
    return (auth ? call.set('Authorization', `Bearer ${token}`) : call).send(body);
};

async function extract(text, language = 'English') {
    const res = await send({ language, text });
    expect(res.statusCode).toBe(200);
    return res.body.rows;
}

/** One invented row of the form index. */
const seedForm = (language, form, lemma, partOfSpeech, frequencyRank = null, lastChoice = false) =>
    database.insert(lexemeForms).values({ language, formKey: searchKey(form), lemma, lemmaKey: searchKey(lemma), partOfSpeech, frequencyRank, lastChoice });

/** A noun of the user, English and German. */
const saveNoun = (english, german) => request(app).post('/api/words').set('Authorization', `Bearer ${token}`).send({
    partOfSpeech: 'Noun',
    translations: [
        { language: 'English', cases: [{ caseName: 'singularEN', word: english }] },
        { language: 'German', cases: [{ caseName: 'genderDE', word: 'das' }, { caseName: 'singularNominativDE', word: german }] },
    ],
});

const byId = (rows) => Object.fromEntries(rows.map((row) => [row.id, row]));

describe('an Estonian text', () => {
    it('finds the base form of every case and mood, and of a second form of a case', async () => {
        await loadLexiconFile(pool, fixture('lexicon-et-fixture.jsonl'));
        await request(app).post('/api/users').send({
            name: 'Estonian User', email: 'eesti@test.com', username: 'eestiuser', password: 'pass123',
            languages: ['English', 'Estonian'],
        });
        token = (await request(app).post('/api/users/login').send({ email: 'eesti@test.com', password: 'pass123' })).body.token;

        // Inessive, both illatives and the conditional.
        const rows = byId(await extract('majas majja majasse läheks', 'Estonian'));

        expect(rows['lemma:maja'].forms).toEqual(['majas', 'majja', 'majasse']);
        expect(rows['lemma:minema'].forms).toEqual(['läheks']);
    });
});

describe('the groups', () => {
    it('puts a stop word, an unknown name, a word of the user and a new word in their groups', async () => {
        await seedForm('English', 'zzpet', 'zzpet', 'Noun', 900);
        await seedForm('English', 'zzpets', 'zzpet', 'Noun', 900);
        await seedForm('English', 'zzhome', 'zzhome', 'Noun', 800);
        await seedForm('English', 'zzhomes', 'zzhome', 'Noun', 800);
        expect((await saveNoun('zzhome', 'Zzheim')).statusCode).toBe(200);

        const rows = byId(await extract('The zzpets and the zzhomes of Zzqname.'));

        expect(rows['form:the'].group).toBe('common');
        expect(rows['form:zzqname']).toMatchObject({ group: 'not-found', candidates: [], forms: ['Zzqname'] });
        expect(rows['lemma:zzhome']).toMatchObject({ group: 'owned', forms: ['zzhomes'] });
        expect(rows['lemma:zzpet']).toMatchObject({ group: 'new', forms: ['zzpets'], candidates: [{ lemma: 'zzpet', partsOfSpeech: ['Noun'], formPartsOfSpeech: ['Noun'], rank: 900, owned: false }] });
    });

    it('says "common" for an article that is not in the lexicon, not "not-found"', async () => {
        const [row] = await extract('the');

        expect(row).toMatchObject({ id: 'form:the', group: 'common', candidates: [] });
    });

    it('gives the rows in text order', async () => {
        const rows = await extract('zzb zza zzb');

        expect(rows.map((row) => row.id)).toEqual(['form:zzb', 'form:zza']);
        expect(rows.map((row) => row.firstIndex)).toEqual([0, 4]);
    });
});

describe('one row for each base form', () => {
    it('joins two forms of one base form, in text order, with the total count', async () => {
        await seedForm('English', 'zzwrite', 'zzwrite', 'Verb', 50);
        await seedForm('English', 'zzwrote', 'zzwrite', 'Verb', 50);
        await seedForm('English', 'zzwrites', 'zzwrite', 'Verb', 50);

        const rows = await extract('She zzwrote. He zzwrites. They zzwrote again.');

        expect(rows.filter((row) => row.id === 'lemma:zzwrite')).toEqual([
            expect.objectContaining({ forms: ['zzwrote', 'zzwrites'], count: 3, group: 'new', context: 'She zzwrote.' }),
        ]);
    });

    it('says what every form of a row can be', async () => {
        await seedForm('English', 'zzwalk', 'zzwalk', 'Noun', 50);
        await seedForm('English', 'zzwalk', 'zzwalk', 'Verb', 50);
        await seedForm('English', 'zzwalked', 'zzwalk', 'Verb', 50);

        const rows = byId(await extract('A zzwalk. He zzwalked.'));

        expect(rows['lemma:zzwalk'].candidates).toMatchObject([{ partsOfSpeech: ['Noun', 'Verb'], formPartsOfSpeech: ['Verb'] }]);
    });

    it('gives a form with two base forms its own row, the more frequent base form first, with owned for each', async () => {
        await seedForm('English', 'zzsaw', 'zzsee', 'Verb', 60);
        await seedForm('English', 'zzsaw', 'zzsaw', 'Noun', 700);
        await seedForm('English', 'zzsaw', 'zzsaw', 'Verb', 9000);
        await seedForm('English', 'zzsee', 'zzsee', 'Verb', 60);
        expect((await saveNoun('zzsaw', 'Zzsaege')).statusCode).toBe(200);

        const rows = byId(await extract('I zzsaw it. Then zzsee.'));

        expect(rows['form:zzsaw'].candidates).toEqual([
            { lemma: 'zzsee', partsOfSpeech: ['Verb'], formPartsOfSpeech: ['Verb'], rank: 60, owned: false },
            { lemma: 'zzsaw', partsOfSpeech: ['Noun', 'Verb'], formPartsOfSpeech: ['Noun', 'Verb'], rank: 700, owned: true, own: expect.objectContaining({ partOfSpeech: 'Noun', forms: { English: 'zzsaw', German: 'Zzsaege' } }) },
        ]);
        expect(rows['form:zzsaw'].group).toBe('new');
        expect(rows['lemma:zzsee'].forms).toEqual(['zzsee']);
    });
});

describe('a last choice', () => {
    it('puts a base form that is a last choice after the others, also when it is more frequent', async () => {
        await seedForm('English', 'zzhaus', 'zzhausen', 'Verb', 10, true);
        await seedForm('English', 'zzhaus', 'zzhaus', 'Noun', 900);

        const [row] = await extract('zzhaus');

        expect(row.candidates.map((candidate) => candidate.lemma)).toEqual(['zzhaus', 'zzhausen']);
    });
});

describe('the text', () => {
    it('cuts the elision of a French text', async () => {
        const rows = await extract("L'œil et j'ai vu l'homme.", 'French');

        expect(rows.map((row) => [row.id, row.forms])).toEqual(expect.arrayContaining([
            ['lemma:avoir', ['ai']], ['lemma:homme', ['homme']], ['lemma:voir', ['vu']],
        ]));
        expect(rows.find((row) => row.id === 'lemma:œil').context).toBe("L'œil et j'ai vu l'homme.");
    });

    it('gives the sentence of the first place as the context', async () => {
        const row = (await extract('Zza one. Zzb two! Zzb three.')).find((r) => r.id === 'form:zzb');

        expect(row).toMatchObject({ id: 'form:zzb', count: 2, context: 'Zzb two!' });
    });

    it('answers no rows for a text of digits only', async () => {
        expect(await extract('2026 7/11 ...')).toEqual([]);
    });
});

describe('the tokens', () => {
    const tokensOf = async (text, language = 'English') => {
        const res = await send({ language, text });
        expect(res.statusCode).toBe(200);
        return res.body.tokens;
    };

    it('gives the place of every word, in text order, with the row that owns it', async () => {
        await seedForm('English', 'zzwrite', 'zzwrite', 'Verb', 50);
        await seedForm('English', 'zzwrote', 'zzwrite', 'Verb', 50);
        const text = 'She zzwrote, then zzwrite 2026 and the Zzqname.';

        const tokens = await tokensOf(text);

        expect(tokens.map((token) => [text.slice(token.start, token.end), token.rowId])).toEqual([
            ['She', 'form:she'], ['zzwrote', 'lemma:zzwrite'], ['then', 'form:then'], ['zzwrite', 'lemma:zzwrite'],
            ['and', 'form:and'], ['the', 'form:the'], ['Zzqname', 'form:zzqname'],
        ]);
        // Every token belongs to a row of the answer.
        const res = await send({ language: 'English', text });
        const ids = new Set(res.body.rows.map((row) => row.id));
        expect(res.body.tokens.every((token) => ids.has(token.rowId))).toBe(true);
    });

    it('leaves a cut-off part out of the span: the French elision and the English "\'s"', async () => {
        const french = "L'œil et j'ai vu l'homme.";
        expect((await tokensOf(french, 'French')).map((t) => french.slice(t.start, t.end))).toEqual(['œil', 'et', 'ai', 'vu', 'homme']);

        const english = "The teacher's book";
        expect((await tokensOf(english)).map((t) => english.slice(t.start, t.end))).toEqual(['The', 'teacher', 'book']);
    });

    it('counts a character that needs two UTF-16 units as two', async () => {
        const text = '😀 Zza zzb';
        expect((await tokensOf(text)).map((t) => text.slice(t.start, t.end))).toEqual(['Zza', 'zzb']);
    });

    it('answers no tokens for a text of digits only', async () => {
        expect(await tokensOf('2026 7/11 ...')).toEqual([]);
    });
});

describe('the request', () => {
    it('takes 3,000 characters and refuses 3,001', async () => {
        expect((await send({ language: 'English', text: 'a'.repeat(3000) })).statusCode).toBe(200);
        expect((await send({ language: 'English', text: 'a'.repeat(3001) })).statusCode).toBe(400);
    });

    it.each([
        ['an empty text', { language: 'English', text: '' }],
        ['a text of white space', { language: 'English', text: ' \n\t ' }],
        ['no text', { language: 'English' }],
        ['a text that is not a string', { language: 'English', text: 5 }],
        ['an unknown language', { language: 'Latin', text: 'hello' }],
        ['a language that is not on the account', { language: 'Estonian', text: 'hello' }],
    ])('refuses %s with 400', async (_name, body) => {
        const res = await send(body);

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid extract request');
    });

    it('refuses a request with no token with 401', async () => {
        expect((await send({ language: 'English', text: 'hello' }, false)).statusCode).toBe(401);
    });
});
