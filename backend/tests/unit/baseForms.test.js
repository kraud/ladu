// Which case of a saved translation is its base form (lib/baseForms.ts).
const { baseFormsOf } = require('../../lib/baseForms');

const cases = (values) => Object.entries(values).map(([caseName, word]) => ({ caseName, word }));

describe('baseFormsOf', () => {
    it('a Spanish adjective without a masculine form uses the neutral one', () => {
        expect(baseFormsOf('Adjective', 'Spanish', cases({ neutralSingularES: 'azul' }))).toEqual(['azul']);
    });

    it('a plural-only English noun uses its plural; another noun without a singular has none', () => {
        expect(baseFormsOf('Noun', 'English', cases({ pluralEN: 'clothes' }))).toEqual(['clothes']);
        expect(baseFormsOf('Noun', 'English', cases({ pluralEN: 'dogs' }))).toEqual([]);
    });

    it('a missing base case gives no form', () => {
        expect(baseFormsOf('Verb', 'German', cases({ auxVerbDE: 'haben' }))).toEqual([]);
    });

    it('a paired conjunction gives each spelling of the pair, and not the first part alone', () => {
        const forms = baseFormsOf('Conjunction', 'German', cases({ conjunctionDE: 'sowohl', correlativeDE: 'true', secondPartDE: 'als auch' }));
        expect(forms).toEqual(expect.arrayContaining(['sowohl … als auch', 'sowohl ... als auch', 'sowohl... als auch']));
        expect(forms).not.toContain('sowohl');
    });
});
