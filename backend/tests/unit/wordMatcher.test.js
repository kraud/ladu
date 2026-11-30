// How strongly two words are the same concept (services/words/matcher.ts).
const { classifyMatch, matchShape } = require('../../services/words/matcher');

const cases = (values) => Object.entries(values).map(([caseName, word]) => ({ caseName, word }));

const BASE_CASE = { English: 'singularEN', German: 'singularNominativDE', Spanish: 'singularES', French: 'singularFR' };

/** A noun shape: language → singular. */
const noun = (words, meaning = null) =>
    matchShape('Noun', Object.entries(words).map(([language, word]) => ({ language, cases: cases({ [BASE_CASE[language]]: word }) })), meaning);

const key = (sense, status = 'inferred', lemma = 'dog') => ({ lemma, sense, status });

describe('classifyMatch: the text of the base forms', () => {
    it.each([
        {
            name: 'walk / caminar against stroll / caminar',
            a: { English: 'walk', Spanish: 'caminar' }, b: { English: 'stroll', Spanish: 'caminar' },
            strength: 'conflict', matched: ['Spanish'], conflicts: ['English'],
        },
        {
            name: 'Hund / dog against Hund / perro',
            a: { German: 'Hund', English: 'dog' }, b: { German: 'Hund', Spanish: 'perro' },
            strength: 'weak', matched: ['German'], conflicts: [],
        },
        {
            name: 'Hund / dog / perro against Hund / dog',
            a: { German: 'Hund', English: 'dog', Spanish: 'perro' }, b: { German: 'Hund', English: 'dog' },
            strength: 'strong', matched: ['German', 'English'], conflicts: [],
        },
        {
            name: 'dog / Hund against dog / Hund',
            a: { English: 'dog', German: 'Hund' }, b: { English: 'dog', German: 'Hund' },
            strength: 'strong', matched: ['English', 'German'], conflicts: [],
        },
        {
            name: 'two words with no language in common',
            a: { English: 'dog' }, b: { German: 'Hund' },
            strength: 'none', matched: [], conflicts: [],
        },
    ])('$name is $strength', ({ a, b, strength, matched, conflicts }) => {
        expect(classifyMatch(noun(a), noun(b))).toEqual({ strength, matchedLanguages: matched, conflictLanguages: conflicts });
    });

    it('capital letters, outer spaces and the two spellings of an accent do not count', () => {
        const typed = noun({ French: `  ${'Café'.normalize('NFD')} ` });
        const stored = noun({ French: 'café'.normalize('NFC') });

        expect(classifyMatch(typed, stored).strength).toBe('weak');
    });
});

describe('classifyMatch: the meaning key', () => {
    it('the same trusted key is a meaning match, also when the text conflicts', () => {
        const a = noun({ English: 'dog', German: 'Hund' }, key('animal', 'chosen'));
        const b = noun({ English: 'hound', German: 'Hund' }, key('animal'));

        expect(classifyMatch(a, b)).toEqual({ strength: 'meaning', matchedLanguages: ['German'], conflictLanguages: ['English'] });
    });

    it('two different trusted keys are no match, also with the same text', () => {
        const words = { English: 'dog', German: 'Hund' };

        expect(classifyMatch(noun(words, key('animal')), noun(words, key('scoundrel'))).strength).toBe('none');
    });

    it('the same sense label of two English words is not the same key', () => {
        const a = noun({ German: 'See' }, key('body of water', 'inferred', 'lake'));
        const b = noun({ German: 'See' }, key('body of water', 'inferred', 'sea'));

        expect(classifyMatch(a, b).strength).toBe('none');
    });

    it('a tie counts as no key: the text decides', () => {
        const words = { English: 'dog', German: 'Hund' };

        expect(classifyMatch(noun(words, key('animal', 'inferred_tie')), noun(words, key('scoundrel'))).strength).toBe('strong');
    });
});

describe('classifyMatch: part of speech and pairs', () => {
    it('two parts of speech never match', () => {
        const asNoun = noun({ English: 'dog' }, key('animal'));
        const asVerb = matchShape('Verb', [{ language: 'English', cases: cases({ simplePresent1sEN: 'dog' }) }], key('animal'));

        expect(classifyMatch(asNoun, asVerb)).toEqual({ strength: 'none', matchedLanguages: [], conflictLanguages: [] });
    });

    const conjunction = (values) => matchShape('Conjunction', [{ language: 'German', cases: cases(values) }], null);
    const pair = { conjunctionDE: 'weder', correlativeDE: 'true', secondPartDE: 'noch' };

    it('a paired conjunction matches the same pair', () => {
        expect(classifyMatch(conjunction(pair), conjunction(pair)).strength).toBe('weak');
    });

    it('a paired conjunction conflicts with its first part alone', () => {
        expect(classifyMatch(conjunction(pair), conjunction({ conjunctionDE: 'weder' })).strength).toBe('conflict');
    });
});
