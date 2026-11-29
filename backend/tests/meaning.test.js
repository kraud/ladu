// The meaning inference (services/dictionary/meaning.ts; plan: word-intake-0-meaning-key.md, slice 1),
// against the real database and the committed translation fixture.
const path = require('path');
const db = require('./db');
const { db: drizzleDb, pool } = require('../src/db');
const { loadLexiconFile } = require('../scripts/lexicon/load');
const { inferMeaning, inferMeanings, fitsMeaning, findSense } = require('../services/dictionary/meaning');

const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');

beforeAll(() => db.connectDB());
beforeEach(async () => {
    await db.clearDB();
    await loadLexiconFile(pool, TRANSLATIONS);
});
afterAll(async () => {
    await pool.end();
    await db.closeDB();
});

/** One translation of a word: the language and its case name → value pairs. */
const translation = (language, cases) => ({
    language,
    cases: Object.entries(cases).map(([caseName, word]) => ({ caseName, word })),
});

const DANCE = [
    translation('English', { simplePresent1sEN: 'dance' }),
    translation('German', { infinitiveDE: 'tanzen' }),
    translation('Spanish', { infinitiveNonFiniteSimpleES: 'bailar' }),
];
const RUN = [translation('English', { simplePresent1sEN: 'run' }), translation('German', { infinitiveDE: 'laufen' })];
const MAIN_RUN = { lemma: 'run', sense: 'to move quickly on two feet' };

describe('inferMeaning', () => {
    it('one sense matches the most languages: inferred', async () => {
        const result = await inferMeaning(drizzleDb, 'Verb', DANCE);
        expect(result).toMatchObject({ lemma: 'dance', sense: 'move rhythmically to music', status: 'inferred' });
        expect(result.winners).toHaveLength(1);
    });

    it('senses tie: the main sense in dictionary order, inferred_tie', async () => {
        const result = await inferMeaning(drizzleDb, 'Verb', RUN);
        expect(result).toMatchObject({ ...MAIN_RUN, entryOrder: 0, senseOrder: 0, status: 'inferred_tie' });
        expect(result.winners.length).toBeGreaterThan(1);
    });

    it('a language with no match does not stop the others', async () => {
        const result = await inferMeaning(drizzleDb, 'Noun', [
            translation('English', { singularEN: 'lake' }),
            translation('German', { singularNominativDE: 'See' }),
            translation('Spanish', { singularES: 'palabrainventada' }),
        ]);
        expect(result).toMatchObject({ lemma: 'lake', sense: 'body of water', status: 'inferred' });
    });

    it('no sense lists any word: null', async () => {
        const result = await inferMeaning(drizzleDb, 'Verb', [
            translation('English', { simplePresent1sEN: 'blorf' }),
            translation('German', { infinitiveDE: 'blorfen' }),
        ]);
        expect(result).toBeNull();
    });

    it('a pair saved in two parts matches the pair of the dictionary', async () => {
        const result = await inferMeaning(drizzleDb, 'Conjunction', [
            translation('German', { conjunctionDE: 'weder', correlativeDE: 'true', secondPartDE: 'noch' }),
            translation('Spanish', { conjunctionES: 'ni', correlativeES: 'true', secondPartES: 'ni' }),
        ]);
        expect(result).toMatchObject({ lemma: 'neither … nor', status: 'inferred' });
    });

    it('many words in one call give the same results as one call each', async () => {
        const items = [{ partOfSpeech: 'Verb', translations: DANCE }, { partOfSpeech: 'Verb', translations: RUN }];
        const single = [await inferMeaning(drizzleDb, 'Verb', DANCE), await inferMeaning(drizzleDb, 'Verb', RUN)];
        expect(await inferMeanings(drizzleDb, items)).toEqual(single);
    });
});

describe('fitsMeaning and findSense', () => {
    it('every winner of a tie fits, another sense of the same word does not', async () => {
        const result = await inferMeaning(drizzleDb, 'Verb', RUN);
        expect(fitsMeaning(result, { lemma: 'run', sense: 'to move quickly' })).toBe(true);
        expect(fitsMeaning(result, { lemma: 'run', sense: 'to flow' })).toBe(false);
    });

    it('findSense gives the position of a key, and null for a label the dictionary does not have', async () => {
        expect(await findSense(drizzleDb, 'Verb', MAIN_RUN)).toEqual({ ...MAIN_RUN, entryOrder: 0, senseOrder: 0 });
        expect(await findSense(drizzleDb, 'Verb', { lemma: 'run', sense: 'no such sense' })).toBeNull();
    });
});
