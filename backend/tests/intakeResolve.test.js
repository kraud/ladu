// POST /api/dictionary/intake/resolve (word intake step 3, services/intake/resolve.ts).
// The committed fixtures give real words; invented rows give the cases that the fixtures do not have.
// mockModule comes before require('../app'): see auth.test.js.
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const path = require('path');
const request = require('./request');
const app = require('../app');
const db = require('./db');
const { pool, db: database } = require('../src/db');
const { lexemeForms, lexemes, lexemeTranslations } = require('../src/db/schema');
const { searchKey } = require('../lib/lexicon/searchKey');
const { loadLexiconFile } = require('../scripts/lexicon/load');

const fixture = (name) => path.join(__dirname, '../scripts/lexicon/fixtures', name);
const TARGETS = ['English', 'Spanish', 'Estonian', 'French'];

beforeAll(() => db.connectDB());
afterAll(async () => {
    await pool.end();
    await db.closeDB();
});

let token;
beforeEach(async () => {
    await db.clearDB();
    await loadLexiconFile(pool, fixture('translations-en-fixture.jsonl'));
    await loadLexiconFile(pool, fixture('lexicon-de-fixture.jsonl'));
    await loadLexiconFile(pool, fixture('lexicon-en-fixture.jsonl'));
    await request(app).post('/api/users').send({
        name: 'Intake User', email: 'intake@test.com', username: 'intakeuser', password: 'pass123',
        languages: ['English', 'German', 'Spanish', 'French', 'Estonian'],
    });
    token = (await request(app).post('/api/users/login').send({ email: 'intake@test.com', password: 'pass123' })).body.token;
});

const send = (body) => request(app).post('/api/dictionary/intake/resolve').set('Authorization', `Bearer ${token}`).send(body);

/** Resolves a list and answers the items; German to the other four languages by default. */
async function resolve(texts, { language = 'German', targetLanguages = TARGETS } = {}) {
    const res = await send({ language, targetLanguages, items: texts.map((t) => (typeof t === 'string' ? { text: t } : t)) });
    expect(res.statusCode).toBe(200);
    return res.body.items;
}

/** One dictionary sense: `words` is { language: word }. */
const seedSense = (partOfSpeech, englishLemma, sense, words, senseOrder = 0, senseTags = []) =>
    database.insert(lexemeTranslations).values(Object.entries(words).map(([language, word]) => ({
        englishLemma, englishSearchKey: englishLemma, partOfSpeech, entryOrder: 0, sense, senseOrder,
        language, word, wordOrder: 0, searchKey: word.toLowerCase(), senseTags, source: 'test', licence: 'test', sourceVersion: 'test',
    })));

/** The frequency rank of an invented English word. */
const seedRank = (partOfSpeech, word, frequencyRank) =>
    database.insert(lexemes).values({
        language: 'English', partOfSpeech, lemma: word, searchKey: word, forms: {}, frequencyRank,
        source: 'test', licence: 'test', sourceVersion: 'test',
    });

/** One invented row of the form index. */
const seedForm = (language, form, lemma, partOfSpeech, frequencyRank = null, lastChoice = false) =>
    database.insert(lexemeForms).values({ language, formKey: searchKey(form), lemma, lemmaKey: searchKey(lemma), partOfSpeech, frequencyRank, lastChoice });

describe('sense groups and the best guess', () => {
    it('answers one group, sure, for a word with one sense', async () => {
        const [item] = await resolve(['schnell']);

        expect(item).toMatchObject({
            text: 'schnell', status: 'found', partsOfSpeech: ['Adverb'], partOfSpeech: 'Adverb',
            chosen: 'Adverb|quickly|rapidly, fast', confidence: 'sure', confidenceByPartOfSpeech: { Adverb: 'sure' },
        });
        expect(item.groups).toHaveLength(1);
    });

    it('joins the senses that give the same words, and gives the dictionary spelling of the pasted word', async () => {
        const [item] = await resolve(['haus']);

        const [home, chamber] = item.groups;
        expect(home).toMatchObject({
            id: 'Noun|house|human abode', partOfSpeech: 'Noun', lemma: 'house', sense: 'human abode', senseCount: 3,
            source: { word: 'Haus', gender: 'das' },
        });
        expect(home.words.English).toEqual([{ word: 'house' }]);
        expect(home.words.Spanish[0]).toEqual({ word: 'casa', gender: 'la' });
        expect(home.words.Estonian[0]).toEqual({ word: 'maja' });
        expect(chamber.words.Spanish[0].word).toBe('cámara');
        expect(item.chosen).toBe(home.id);
    });

    it('marks a word with a real choice as check, with the best sense first', async () => {
        await seedRank('Noun', 'bank', 500); // the fixtures give "bank" no rank

        const [item] = await resolve(['Bank']);

        expect(item.groups.length).toBeGreaterThan(1);
        expect(item.chosen).toBe('Noun|bank|institution');
        expect(item.groups[0].id).toBe(item.chosen);
        expect(item.confidence).toBe('check');
    });

    it('reads an English list, where the entry itself is the pasted word', async () => {
        const [item] = await resolve(['House'], { language: 'English', targetLanguages: ['German', 'Spanish'] });

        expect(item.status).toBe('found');
        expect(item.groups[0]).toMatchObject({ lemma: 'house', source: { word: 'house' } });
        expect(item.groups[0].words.German[0]).toEqual({ word: 'Haus', gender: 'das' });
        expect(Object.keys(item.groups[0].words)).toEqual(['German', 'Spanish']);
    });

    it('answers not-found for a word that the dictionary does not have, and keeps the order of the items', async () => {
        const items = await resolve(['zorplate', 'schnell', { text: 'blorf', partOfSpeech: 'Verb' }]);

        expect(items.map((item) => [item.text, item.status])).toEqual([['zorplate', 'not-found'], ['schnell', 'found'], ['blorf', 'not-found']]);
        expect(items[0]).toMatchObject({ partsOfSpeech: [], partOfSpeech: null, groups: [], chosen: null });
        expect(items[2].partOfSpeech).toBe('Verb');
    });
});

describe('the order of the senses', () => {
    it('puts the main sense of a word before a later sense of a more frequent word', async () => {
        // As German "Bank": "bed" (rank 524, its fifth sense) against "bank" (rank 917, its first).
        await seedSense('Noun', 'bed', 'of shellfish', { German: 'blam', Spanish: 'lecho' }, 4);
        await seedSense('Noun', 'bank', 'institution', { German: 'blam', Spanish: 'banca' }, 0);
        await seedRank('Noun', 'bed', 524);
        await seedRank('Noun', 'bank', 917);

        const [item] = await resolve(['blam']);

        expect(item.groups.map((group) => group.lemma)).toEqual(['bank', 'bed']);
        expect(item.chosen).toBe('Noun|bank|institution');
    });

    it('puts a slang sense after the others, also when rule D would put it first', async () => {
        // As German "Gurke": "lemon" (rank 3885, third sense, slang) against "cucumber" (rank 12880).
        await seedSense('Noun', 'lemon', 'defective item', { German: 'blam', Spanish: 'cacharro' }, 2, ['slang']);
        await seedSense('Noun', 'cucumber', 'plant', { German: 'blam', Spanish: 'pepino' }, 0);
        await seedRank('Noun', 'lemon', 3885);
        await seedRank('Noun', 'cucumber', 12880);

        const [item] = await resolve(['blam']);

        expect(item.groups.map((group) => group.lemma)).toEqual(['cucumber', 'lemon']);
        expect(item.chosen).toBe('Noun|cucumber|plant');
    });

    it('keeps the usual order when every sense is marked, and ignores other register tags', async () => {
        await seedSense('Noun', 'wanker', 'idiot', { German: 'blam', Spanish: 'idiota' }, 1, ['vulgar']);
        await seedSense('Noun', 'jerk', 'person', { German: 'blam', Spanish: 'cretino' }, 0, ['derogatory']);
        await seedRank('Noun', 'wanker', 100);
        await seedRank('Noun', 'jerk', 5000);
        await seedSense('Noun', 'dad', 'father', { German: 'plim', Spanish: 'papa' }, 0, ['informal']);
        await seedSense('Noun', 'pope', 'bishop of Rome', { German: 'plim', Spanish: 'pontifice' }, 0);
        await seedRank('Noun', 'dad', 100);
        await seedRank('Noun', 'pope', 5000);

        const [allMarked, informal] = await resolve(['blam', 'plim']);

        expect(allMarked.groups.map((group) => group.lemma)).toEqual(['wanker', 'jerk']);
        expect(informal.groups.map((group) => group.lemma)).toEqual(['dad', 'pope']);
    });
});

describe('parts of speech and hints', () => {
    // "zorp" is a noun with one meaning and a verb with two.
    beforeEach(async () => {
        await seedSense('Noun', 'thing', 'an object', { German: 'zorp', Spanish: 'cosa' });
        await seedSense('Verb', 'jump', 'to leap', { German: 'zorp', Spanish: 'saltar' });
        await seedSense('Verb', 'skip', 'to hop', { German: 'zorp', Spanish: 'brincar' });
        await seedRank('Verb', 'jump', 100);
        await seedRank('Verb', 'skip', 150);
    });

    it('gives the groups and the confidence of every part of speech, the one with more senses first', async () => {
        const [item] = await resolve(['zorp']);

        expect(item.partsOfSpeech).toEqual(['Verb', 'Noun']);
        expect(item.partOfSpeech).toBe('Verb');
        expect(item.groups.map((group) => group.id)).toEqual(['Verb|jump|to leap', 'Verb|skip|to hop', 'Noun|thing|an object']);
        expect(item.confidenceByPartOfSpeech).toEqual({ Verb: 'check', Noun: 'sure' });
        // No Estonian word in the data: the next call must ask Ekilex.
        expect(item.groups[0]).toMatchObject({ ekilexNeeded: true, words: { Estonian: [] } });
    });

    it('uses a part of speech and meaning hint that the dictionary has', async () => {
        const [noun, skip] = await resolve([
            { text: 'zorp', partOfSpeech: 'Noun' },
            { text: 'zorp', meaning: { lemma: 'skip', sense: 'to hop' }, context: 'Er zorpt.' },
        ]);

        expect(noun).toMatchObject({ partOfSpeech: 'Noun', chosen: 'Noun|thing|an object' });
        expect(skip).toMatchObject({ chosen: 'Verb|skip|to hop', confidence: 'sure', confidenceByPartOfSpeech: { Verb: 'sure' } });
    });

    it('takes its own best guess, with no error, for a hint that the dictionary does not have', async () => {
        const [item] = await resolve([{ text: 'zorp', partOfSpeech: 'Adjective', meaning: { lemma: 'thing', sense: 'an invention' } }]);

        expect(item).toMatchObject({ partOfSpeech: 'Verb', chosen: 'Verb|jump|to leap', confidence: 'check' });
    });
});

describe('the check mark', () => {
    /** "blim" is listed first in two senses; the English words have the given ranks. */
    async function seedChoice(firstRank, secondRank) {
        await seedSense('Noun', 'alpha', 'one', { German: 'blim', Spanish: 'uno' });
        await seedSense('Noun', 'beta', 'two', { German: 'blim', Spanish: 'dos' });
        await seedRank('Noun', 'alpha', firstRank);
        if (secondRank) await seedRank('Noun', 'beta', secondRank);
    }

    it.each([
        ['check when the second English word is almost as frequent', 100, 199, 'check'],
        ['sure when the second English word is 2 times less frequent', 100, 200, 'sure'],
        ['sure when the second English word has no rank', 100, undefined, 'sure'],
    ])('is %s', async (_name, firstRank, secondRank, confidence) => {
        await seedChoice(firstRank, secondRank);

        const [item] = await resolve(['blim']);

        expect(item.groups).toHaveLength(2);
        expect(item.confidence).toBe(confidence);
    });

    it('does not count a sense that lists the pasted word after another word', async () => {
        // "See" is listed first for "lake" and second for "sea".
        const [item] = await resolve(['See']);

        expect(item.groups.map((group) => group.lemma)).toEqual(['lake', 'sea']);
        expect(item.confidence).toBe('sure');
    });
});

describe('validation', () => {
    const valid = { language: 'German', targetLanguages: ['English'], items: [{ text: 'Haus' }] };

    it.each([
        ['an unknown list language', { language: 'Latin' }],
        ['no target languages', { targetLanguages: [] }],
        ['the list language as a target', { targetLanguages: ['German'] }],
        ['a repeated target language', { targetLanguages: ['English', 'English'] }],
        ['no items', { items: [] }],
        ['101 items', { items: Array(101).fill({ text: 'Haus' }) }],
        ['a text that is empty after trim', { items: [{ text: '   ' }] }],
        ['a text of 101 characters', { items: [{ text: 'a'.repeat(101) }] }],
        ['a context of 501 characters', { items: [{ text: 'Haus', context: 'a'.repeat(501) }] }],
        ['an unknown part of speech', { items: [{ text: 'Haus', partOfSpeech: 'Pronoun' }] }],
        ['baseForm that is not true', { items: [{ text: 'Haus', baseForm: 'yes' }] }],
        ['a meaning of the wrong shape', { items: [{ text: 'Haus', meaning: { lemma: 'house' } }] }],
    ])('refuses %s with 400', async (_name, change) => {
        const res = await send({ ...valid, ...change });

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid intake request');
    });

    it('refuses a target language that is not an account language', async () => {
        await request(app).post('/api/users').send({
            name: 'Two', email: 'two@test.com', username: 'twouser', password: 'pass123', languages: ['English', 'German'],
        });
        token = (await request(app).post('/api/users/login').send({ email: 'two@test.com', password: 'pass123' })).body.token;

        expect((await send({ ...valid, targetLanguages: ['French'] })).statusCode).toBe(400);
    });

    it('needs a token', async () => {
        const res = await request(app).post('/api/dictionary/intake/resolve').send(valid);

        expect(res.statusCode).toBe(401);
    });
});

describe('an inflected word', () => {
    it('finds an Estonian base form from a case that no field of the word form shows', async () => {
        await loadLexiconFile(pool, fixture('lexicon-et-fixture.jsonl'));

        const [item] = await resolve(['majas'], { language: 'Estonian', targetLanguages: ['English'] });

        expect(item.status).toBe('found');
        expect(item.groups[0]).toMatchObject({ fromForm: 'majas', source: { word: 'maja' } });
    });

    it('gives the meanings of its base form, with fromForm and the base form as the source', async () => {
        const [item] = await resolve(['Häuser']);

        expect(item).toMatchObject({ text: 'Häuser', status: 'found', partOfSpeech: 'Noun', chosen: 'Noun|house|human abode' });
        expect(item.groups[0]).toMatchObject({ fromForm: 'Häuser', source: { word: 'Haus', gender: 'das' } });
        expect(item.groups.every((group) => group.fromForm === 'Häuser')).toBe(true);
    });

    it('gives the meanings of both base forms of an ambiguous form', async () => {
        await seedSense('Verb', 'alpha', 'first', { German: 'blam', Spanish: 'uno' });
        await seedSense('Verb', 'beta', 'second', { German: 'blim', Spanish: 'dos' });
        await seedForm('German', 'blum', 'blam', 'Verb', 10);
        await seedForm('German', 'blum', 'blim', 'Verb', 20);

        const [item] = await resolve(['blum']);

        expect(item.groups.map((group) => [group.source.word, group.fromForm])).toEqual([['blam', 'blum'], ['blim', 'blum']]);
    });

    it('counts a form only for the part of speech of its form row', async () => {
        await seedSense('Verb', 'alpha', 'to do', { German: 'blam', Spanish: 'hacer' });
        await seedSense('Noun', 'beta', 'a thing', { German: 'blam', Spanish: 'cosa' });
        await seedForm('German', 'blammst', 'blam', 'Verb');

        const [item] = await resolve(['blammst']);

        expect(item.partsOfSpeech).toEqual(['Verb']);
        expect(item.groups.map((group) => group.lemma)).toEqual(['alpha']);
    });

    it('puts the word itself first, also when the other base form is more frequent', async () => {
        // As English "saw": the noun and the verb "saw", and the past of "see".
        await seedSense('Noun', 'sawtool', 'tool', { German: 'blum', Spanish: 'sierra' });
        await seedSense('Verb', 'sawcut', 'to cut', { German: 'blum', Spanish: 'serrar' });
        await seedSense('Verb', 'see', 'to look', { German: 'blam', Spanish: 'ver' });
        await seedRank('Verb', 'see', 1);
        await database.insert(lexemes).values([['Noun', 270], ['Verb', 22658]].map(([partOfSpeech, frequencyRank]) => ({
            language: 'German', partOfSpeech, lemma: 'blum', searchKey: 'blum', forms: {}, frequencyRank,
            source: 'test', licence: 'test', sourceVersion: 'test',
        })));
        await seedForm('German', 'blum', 'blam', 'Verb', 1);

        const [item] = await resolve(['Blum']); // with a capital: the German lower case rule is below

        // The rank of "blam" does not move the verb before the noun.
        expect(item.partsOfSpeech).toEqual(['Noun', 'Verb']);
        expect(item.partOfSpeech).toBe('Noun');
        const verbs = item.groups.filter((group) => group.partOfSpeech === 'Verb');
        expect(verbs.map((group) => [group.lemma, group.fromForm])).toEqual([['sawcut', undefined], ['see', 'Blum']]);
        expect(item.confidenceByPartOfSpeech).toEqual({ Noun: 'sure', Verb: 'sure' });
    });

    it('puts a German noun after the base form when the word is in lower case', async () => {
        // As German "schrieb": the past of "schreiben", and the rare noun "Schrieb".
        await seedSense('Noun', 'missive', 'a letter', { German: 'Blum', Spanish: 'carta' });
        await seedSense('Verb', 'write', 'to write', { German: 'blam', Spanish: 'escribir' });
        await seedForm('German', 'blum', 'blam', 'Verb');

        const [lower, capital] = await resolve(['blum', 'Blum']);

        expect([lower.partsOfSpeech, lower.partOfSpeech, lower.chosen]).toEqual([['Verb', 'Noun'], 'Verb', 'Verb|write|to write']);
        expect([capital.partsOfSpeech, capital.chosen]).toEqual([['Noun', 'Verb'], 'Noun|missive|a letter']);
    });

    it('keeps a German noun first when the other base form is a last choice', async () => {
        // As German "haus": the noun "Haus", and the imperative of "hausen".
        await seedSense('Noun', 'missive', 'a letter', { German: 'Blum', Spanish: 'carta' });
        await seedSense('Verb', 'write', 'to write', { German: 'blam', Spanish: 'escribir' });
        await seedForm('German', 'blum', 'blam', 'Verb', 1, true);

        const [item] = await resolve(['blum']);

        expect([item.partsOfSpeech, item.chosen]).toEqual([['Noun', 'Verb'], 'Noun|missive|a letter']);
    });

    it('puts a last choice after the other base form, also when it is more frequent', async () => {
        await seedSense('Verb', 'alpha', 'first', { German: 'blam', Spanish: 'uno' });
        await seedSense('Verb', 'beta', 'second', { German: 'blim', Spanish: 'dos' });
        await seedForm('German', 'blum', 'blam', 'Verb', 10, true);
        await seedForm('German', 'blum', 'blim', 'Verb', 20);

        const [item] = await resolve(['blum']);

        expect(item.groups.map((group) => group.source.word)).toEqual(['blim', 'blam']);
    });

    it('maps an English form to the English base form', async () => {
        const [item] = await resolve(['houses'], { language: 'English', targetLanguages: ['German'] });

        expect(item.groups[0]).toMatchObject({ lemma: 'house', fromForm: 'houses', source: { word: 'house' } });
        expect(item.groups[0].words.German[0]).toEqual({ word: 'Haus', gender: 'das' });
    });

    it('answers a base form as it does with an empty form index', async () => {
        await seedRank('Noun', 'bank', 500);
        const german = () => resolve(['haus', 'Bank', 'schnell']);
        const english = () => resolve(['house'], { language: 'English', targetLanguages: ['German', 'Spanish'] });
        const withForms = [await german(), await english()];

        await pool.query('TRUNCATE lexeme_forms');

        expect([await german(), await english()]).toEqual(withForms);
    });

    it('does not map an item with baseForm to the base form of another word', async () => {
        const [mapped, direct] = await resolve(['Häuser', { text: 'Häuser', baseForm: true }]);

        expect(mapped.status).toBe('found');
        expect(direct).toMatchObject({ status: 'not-found', groups: [] });
    });
});
