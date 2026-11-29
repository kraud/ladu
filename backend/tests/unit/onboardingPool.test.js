/**
 * The committed onboarding pool (scripts/onboarding/pool.tsv) and its parser (lib/onboardingPool.ts).
 * The file is edited by hand during the review, so this test is the guard for every edit.
 * pool-forms.json (Slice 3a) must match it: after an edit, run scripts/lexicon/onboarding-forms.ts.
 * Plan: .context/features/onboarding.md, Slices 2 and 3a.
 */
const { translationProblem } = require('../../lib/wordRules');
const {
    readPool, parsePool, readForms, sameFormCases, adverbPoolCases, SAME_FORM_NOUNS_EN, readOverrides, withOverrides,
    POOL_COLUMNS, POOL_STATUSES, POOL_TOPICS, POOL_BANDS, POOL_PARTS_OF_SPEECH, POOL_GENDERS,
} = require('../../lib/onboardingPool');

describe('scripts/onboarding/pool.tsv', () => {
    const pool = readPool();

    it('has concepts', () => {
        expect(pool.length).toBeGreaterThan(0);
    });

    it('has unique ids', () => {
        const ids = pool.map((concept) => concept.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it.each(pool.map((concept) => [concept.id, concept]))('%s is valid', (id, concept) => {
        expect(POOL_STATUSES).toContain(concept.status);
        expect(POOL_TOPICS).toContain(concept.topic);
        expect(concept.topics.length).toBeGreaterThanOrEqual(1);
        concept.topics.forEach((topic) => expect(POOL_TOPICS).toContain(topic));
        expect(concept.topics).toContain(concept.topic);
        expect(new Set(concept.topics).size).toBe(concept.topics.length);
        expect(concept.senseKey).toMatch(/^(\d+\.\d+|manual)$/);
        expect(POOL_BANDS).toContain(concept.band);
        expect(POOL_PARTS_OF_SPEECH).toContain(concept.partOfSpeech);
        expect(Number.isInteger(concept.rank) && concept.rank > 0).toBe(true);
        expect(concept.words.English?.word).toBeTruthy();
        // English + at least one other language: a Word needs two (D9).
        expect(Object.keys(concept.words).length).toBeGreaterThanOrEqual(2);
        for (const [language, code] of [['Spanish', 'es'], ['German', 'de'], ['French', 'fr']]) {
            const gender = concept.words[language]?.gender;
            if (gender) expect(POOL_GENDERS[code]).toContain(gender);
        }
    });
});

describe('parsePool', () => {
    const header = POOL_COLUMNS.join('\t');
    const line = ['keep', 'noun:apple', 'food_drink', 'food_drink,core', 'beginner', 'Noun', '2628', 'apple', 'manzana', 'la', 'Apfel', 'der', 'õun', 'pomme', 'la', 'fruit', '0.1', ''].join('\t');

    it('reads the words, genders and flags of a line', () => {
        const [concept] = parsePool(`${header}\n${line}\n`);
        expect(concept).toMatchObject({
            status: 'keep', id: 'noun:apple', topic: 'food_drink', topics: ['food_drink', 'core'], senseKey: '0.1',
            partOfSpeech: 'Noun', rank: 2628, flags: [],
        });
        expect(concept.words).toEqual({
            English: { word: 'apple', gender: null },
            Spanish: { word: 'manzana', gender: 'la' },
            German: { word: 'Apfel', gender: 'der' },
            Estonian: { word: 'õun', gender: null },
            French: { word: 'pomme', gender: 'la' },
        });
    });

    it('leaves out a language with an empty word', () => {
        const [concept] = parsePool(`${header}\n${line.replace('\tõun\t', '\t\t')}`);
        expect(concept.words.Estonian).toBeUndefined();
    });

    it('rejects an unknown topic or band, a primary topic missing from topics, and a bad sense_key', () => {
        const edit = (from, to) => `${header}\n${line.replace(from, to)}\n`;
        expect(() => parsePool(edit('food_drink,core', 'food_drink,nope'))).toThrow(/unknown topic "nope"/);
        expect(() => parsePool(edit('\tfood_drink,core\t', '\tanimals\t'))).toThrow(/must include the primary topic/);
        expect(() => parsePool(edit('beginner', 'Beginner'))).toThrow(/unknown band/);
        expect(() => parsePool(edit('\t0.1\t', '\t1\t'))).toThrow(/sense_key/);
        expect(parsePool(edit('\t0.1\t', '\tmanual\t'))[0].senseKey).toBe('manual');
    });

    it('rejects an unknown status, part of speech or gender', () => {
        expect(() => parsePool(`${header}\n${line.replace('keep', 'maybe')}\n`)).toThrow(/unknown status/);
        expect(() => parsePool(`${header}\n${line.replace('\tNoun\t', '\tPronoun\t')}\n`)).toThrow(/part of speech/);
        expect(() => parsePool(`${header}\n${line.replace('\tla\t', '\tlos\t')}\n`)).toThrow(/Spanish gender/);
        expect(() => parsePool(`${header}\n${line.replace('\tpomme\tla\t', '\tpomme\tdie\t')}\n`)).toThrow(/French gender/);
    });

    it('rejects a wrong header or a line with missing columns', () => {
        expect(() => parsePool(`status\tid\n${line}`)).toThrow(/header/);
        expect(() => parsePool(`${header}\nkeep\tnoun:apple`)).toThrow(/line 2/);
    });
});

describe('scripts/onboarding/pool-forms.json', () => {
    const keep = readPool().filter((concept) => concept.status === 'keep');
    const { format, concepts } = readForms();

    it('has the expected format', () => {
        expect(format).toBe('ladu-onboarding-forms/1');
    });

    it('has exactly the keep concepts of pool.tsv (else run onboarding-forms.ts again)', () => {
        expect(Object.keys(concepts).sort()).toEqual(keep.map((concept) => concept.id).sort());
    });

    it.each(keep.map((concept) => [concept.id, concept]))('%s matches pool.tsv and has its key cases', (id, concept) => {
        for (const [language, { word, cases }] of Object.entries(concepts[id])) {
            expect(word).toBe(concept.words[language]?.word);
            const list = Object.entries(cases).map(([caseName, value]) => ({ caseName, word: value }));
                expect(translationProblem(concept.partOfSpeech, { language, cases: list })).toBeUndefined();
        }
    });
});

describe('pool-forms.json adverbs', () => {
    const SUFFIX = { English: 'EN', Spanish: 'ES', German: 'DE', Estonian: 'EE', French: 'FR' };
    const adverbs = Object.entries(readForms().concepts).filter(([id]) => id.startsWith('adverb:'));

    it.each(adverbs)('%s: every language has the radio value (gradable-radio plan, Q2)', (_id, concept) => {
        for (const [language, { cases }] of Object.entries(concept)) {
            const suffix = SUFFIX[language];
            const degrees = !!cases[`comparative${suffix}`] || !!cases[`superlative${suffix}`];
            expect(cases[`gradable${suffix}`]).toBe(degrees ? 'Gradable' : 'Non-gradable');
        }
    });
});

describe('adverbPoolCases', () => {
    it('an adverb with no degrees is Non-gradable, in every language', () => {
        expect(adverbPoolCases('English', { adverbEN: 'now' })).toEqual({ adverbEN: 'now', gradableEN: 'Non-gradable' });
        expect(adverbPoolCases('Spanish', { adverbES: 'ayer' })).toEqual({ adverbES: 'ayer', gradableES: 'Non-gradable' });
        expect(adverbPoolCases('German', { adverbDE: 'heute' })).toEqual({ adverbDE: 'heute', gradableDE: 'Non-gradable' });
        expect(adverbPoolCases('Estonian', { adverbEE: 'täna' })).toEqual({ adverbEE: 'täna', gradableEE: 'Non-gradable' });
        expect(adverbPoolCases('French', { adverbFR: 'hier' })).toEqual({ adverbFR: 'hier', gradableFR: 'Non-gradable' });
    });

    it('a comparative or a superlative makes it Gradable', () => {
        expect(adverbPoolCases('English', { adverbEN: 'soon', comparativeEN: 'sooner', superlativeEN: 'soonest' }).gradableEN).toBe('Gradable');
        expect(adverbPoolCases('German', { adverbDE: 'bald', superlativeDE: 'baldigsten' }).gradableDE).toBe('Gradable');
        // French: only an irregular adverb has a degree in the lexicon (bien → mieux), so a regular one reads Non-gradable.
        expect(adverbPoolCases('French', { adverbFR: 'bien', comparativeFR: 'mieux' }).gradableFR).toBe('Gradable');
    });

    it('builds the phrase of the "more / most" box again, so the saved word holds the box and the text (Q9)', () => {
        expect(adverbPoolCases('English', { adverbEN: 'usually', periphrasticEN: 'true' })).toEqual({
            adverbEN: 'usually', periphrasticEN: 'true', comparativeEN: 'more usually', superlativeEN: 'most usually', gradableEN: 'Gradable',
        });
    });

    it('builds "más" for Spanish and "kõige" for Estonian, and keeps a typed form', () => {
        expect(adverbPoolCases('Spanish', { adverbES: 'pronto', periphrasticComparativeES: 'true', superlativeES: 'prontísimo' })).toEqual({
            adverbES: 'pronto', periphrasticComparativeES: 'true', superlativeES: 'prontísimo', comparativeES: 'más pronto', gradableES: 'Gradable',
        });
        expect(adverbPoolCases('Estonian', { adverbEE: 'varsti', comparativeEE: 'varem', periphrasticSuperlativeEE: 'true' })).toEqual({
            adverbEE: 'varsti', comparativeEE: 'varem', periphrasticSuperlativeEE: 'true', superlativeEE: 'kõige varem', gradableEE: 'Gradable',
        });
    });
});

describe('nouns written the same in the singular and the plural', () => {
    it('stores the word as singularEN and pluralEN', () => {
        for (const word of SAME_FORM_NOUNS_EN) {
            expect(sameFormCases(word)).toEqual({ singularEN: word, pluralEN: word });
        }
    });
});

describe('pool-overrides.json', () => {
    const overrides = readOverrides();
    const pool = new Map(readPool().map((concept) => [concept.id, concept]));
    const forms = readForms().concepts;

    it('names words of the pool, and pool-forms.json has each case', () => {
        for (const [id, byLanguage] of Object.entries(overrides)) {
            for (const [language, { word, cases }] of Object.entries(byLanguage)) {
                expect(pool.get(id)?.words[language]?.word, `${id} ${language}`).toBe(word);
                expect(forms[id]?.[language]?.cases, `${id} ${language}`).toMatchObject(cases);
            }
        }
    });

    it('adds its cases to the looked-up ones, only for its own word', () => {
        const own = { a: { French: { word: 'beau', cases: { femaleSingularFR: 'belle' } } } };
        const looked = { maleSingularFR: 'beau' };
        expect(withOverrides(own, 'a', 'French', 'beau', looked)).toEqual({ maleSingularFR: 'beau', femaleSingularFR: 'belle' });
        expect(withOverrides(own, 'a', 'French', 'joli', looked)).toBe(looked);
        expect(withOverrides(own, 'b', 'French', 'beau', looked)).toBe(looked);
    });
});

