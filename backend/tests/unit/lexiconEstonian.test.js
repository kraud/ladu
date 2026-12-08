/**
 * The Estonian frequency rank and the names of the text forms (lib/lexicon/estonian.ts).
 */
const { estonianRanks, estonianTextCase } = require('../../lib/lexicon/estonian');

const row = (lemma, ...forms) => ({ lemma, forms: Object.fromEntries(forms.map((form, i) => [`case${i}`, form])) });
const ranked = (rows, counts, fallback = []) =>
    [...estonianRanks(rows, new Map(Object.entries(counts)), new Map(fallback)).keys()];

describe('estonianRanks', () => {
    it('counts only the forms that one base form has: "või" (or) does not lift the noun "või" (butter)', () => {
        const rows = [row('või', 'võid'), row('võima', 'võib', 'või', 'võid')];

        expect(ranked(rows, { 'või': 1000, 'võid': 500, 'võib': 10 }, [['või', 1]])).toEqual(['võima', 'või']);
    });

    it('does not count a stop word for a word that is not one', () => {
        // "selles" is a pronoun form and a form of the noun "sell".
        const rows = [row('sell', 'selles'), row('maja', 'majas')];

        expect(ranked(rows, { selles: 1000, majas: 10 }, [['sell', 2]])).toEqual(['maja', 'sell']);
    });

    it('breaks a tie with the fallback rank, and gives no rank to a word with neither', () => {
        const rows = [row('alg', 'algu'), row('ala', 'alas'), row('tundmatu', 'tundmatus')];

        expect(ranked(rows, {}, [['alg', 20], ['ala', 10]])).toEqual(['ala', 'alg']);
    });
});

test('names a text form after its cell and its place', () => {
    expect([estonianTextCase('ill.sg', 1), estonianTextCase('ill.sg', 2), estonianTextCase('ind.prs.1sg', 1), estonianTextCase('sup', 1)])
        .toEqual(['illSgEE', 'illSg2EE', 'indPrs1sgEE', 'supEE']);
});
