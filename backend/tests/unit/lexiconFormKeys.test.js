/**
 * Each case key of the lexicon is either a word form or metadata (lib/lexicon/formKeys.ts). Only the
 * word forms go into the form index, so a key in neither list is a form that no text can find.
 */
const fs = require('fs');
const path = require('path');
const { FORM_CASES, METADATA_CASES } = require('../../lib/lexicon/formKeys');

const FIXTURES = path.join(__dirname, '../../scripts/lexicon/fixtures');

const fixtureCaseKeys = () => {
    const files = fs.readdirSync(FIXTURES).filter((file) => file.startsWith('lexicon-'));
    const keys = files.flatMap((file) =>
        fs
            .readFileSync(path.join(FIXTURES, file), 'utf8')
            .split('\n')
            .filter(Boolean)
            .flatMap((line) => Object.keys(JSON.parse(line).forms ?? {}))
    );
    return [...new Set(keys)];
};

describe('lexicon case lists', () => {
    test('every case key of the five lexicon fixtures is in one of the two lists', () => {
        const keys = fixtureCaseKeys();
        const unclassified = keys.filter((key) => !FORM_CASES.includes(key) && !METADATA_CASES.includes(key));
        expect(keys.length).toBeGreaterThan(0);
        expect(unclassified).toEqual([]);
    });

    test('no key is in both lists', () => {
        expect(FORM_CASES.filter((key) => METADATA_CASES.includes(key))).toEqual([]);
    });
});
