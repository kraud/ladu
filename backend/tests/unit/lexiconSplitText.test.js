/**
 * Cutting a text into words (lib/lexicon/splitText.ts) and the stop lists (lib/lexicon/stopwords).
 * Both are pure: no database, no endpoint.
 */
const fs = require('fs');
const path = require('path');
const { splitText, contextOf } = require('../../lib/lexicon/splitText');
const { isStopWord } = require('../../lib/lexicon/stopwords');
const { searchKey } = require('../../lib/lexicon/searchKey');
const { LANGUAGE_INFO, LANGUAGE_NAMES } = require('../../lib/languages');

const forms = (language, text) => splitText(language, text).tokens.map((token) => token.form);

describe('splitText', () => {
    test('a hyphen and an apostrophe inside a word stay; the curly apostrophe counts as a straight one', () => {
        expect(forms('German', 'Die E-Mail kam an.')).toEqual(['Die', 'E-Mail', 'kam', 'an']);
        expect(forms('English', "I don't know, don’t ask.")).toEqual(['I', "don't", 'know', "don't", 'ask']);
    });

    test('digits, punctuation and symbols are dropped', () => {
        expect(forms('Spanish', '¿Qué? En 2026, 3 años — ¡sí!')).toEqual(['Qué', 'En', 'años', 'sí']);
        expect(forms('English', '2026 7/11 ...')).toEqual([]);
    });

    test('"Haus" and "haus" have one key; the token keeps its spelling and its offset', () => {
        const { tokens } = splitText('German', 'Haus haus');
        expect(tokens.map((token) => token.key)).toEqual(['haus', 'haus']);
        expect(tokens.map((token) => [token.form, token.index])).toEqual([['Haus', 0], ['haus', 5]]);
    });

    test('French: an elided short word is cut off; "aujourd\'hui" stays one word', () => {
        const { tokens } = splitText('French', "L'homme dit qu'il a mangé, j'ai faim aujourd'hui.");
        expect(tokens.map((token) => token.form)).toEqual(['homme', 'dit', 'il', 'a', 'mangé', 'ai', 'faim', "aujourd'hui"]);
        expect(tokens[0].index).toBe(2);
    });

    test('English: a final "\'s" is cut off (OP-6); other languages keep it', () => {
        expect(forms('English', "The teacher's book, it's here.")).toEqual(['The', 'teacher', 'book', 'it', 'here']);
        expect(forms('German', "Peter's Auto")).toEqual(["Peter's", 'Auto']);
    });
});

describe('splitText and numbers', () => {
    test('a number takes the letters that are joined to it; the places of the words stay', () => {
        const text = 'The 10th-century home, 3D and 10º.';
        const { tokens } = splitText('English', text);
        expect(tokens.map((token) => token.form)).toEqual(['The', 'century', 'home', 'and']);
        expect(tokens[1].index).toBe(text.indexOf('century'));
    });
});

describe('splitText and abbreviations', () => {
    const forms = (language, text) => splitText(language, text).tokens.map((token) => token.form);

    test.each([
        ['English', 'Mr. Smith and Mrs Jones, e.g. J. K. Rowling, etc.', ['Smith', 'and', 'Jones', 'Rowling']],
        ['German', 'Dr. Weber kommt z. B. um ca. 3 Uhr, d.h. bzw. später.', ['Weber', 'kommt', 'um', 'Uhr', 'später']],
        ['Spanish', 'La Sra. López, p. ej., vive en EE.UU. aprox.', ['La', 'López', 'vive', 'en']],
        ['French', 'Mme Dupont, p. ex., c.-à-d. M. Martin, etc.', ['Dupont', 'Martin']],
        ['Estonian', 'Pr. Tamm tuli nt eile jne.', ['Tamm', 'tuli', 'eile']],
    ])('%s: an abbreviation is not a word', (language, text, words) => {
        expect(forms(language, text)).toEqual(words);
    });

    test('a real word that looks like an abbreviation stays, and addresses are dropped', () => {
        expect(forms('English', 'I ate a fig. Stop at the strand.')).toEqual(['I', 'ate', 'a', 'fig', 'Stop', 'at', 'the', 'strand']);
        expect(forms('English', 'Write to a.b@mail.com or see https://ladu.ee/words.')).toEqual(['Write', 'to', 'or', 'see']);
    });

    test('the dot of an abbreviation ends no sentence', () => {
        const text = 'We met Mr. Smith. He left.';
        const split = splitText('English', text);

        expect(contextOf(text, split, split.tokens[0])).toBe('We met Mr. Smith.');
    });
});

describe('contextOf', () => {
    test('the context is the sentence of the word', () => {
        const text = 'First one. Second here! Third?';
        const split = splitText('English', text);
        const second = split.tokens.find((token) => token.form === 'Second');
        expect(contextOf(text, split, second)).toBe('Second here!');
    });

    test('a line break ends a sentence', () => {
        const text = 'Roses are red\nViolets are blue';
        const split = splitText('English', text);
        const violets = split.tokens.find((token) => token.form === 'Violets');
        expect(contextOf(text, split, violets)).toBe('Violets are blue');
    });

    test('a sentence over 500 characters is cut around the word', () => {
        const text = `${'word '.repeat(150)}target ${'word '.repeat(150)}`;
        const split = splitText('English', text);
        const target = split.tokens.find((token) => token.form === 'target');
        const context = contextOf(text, split, target);
        expect(context.length).toBeLessThanOrEqual(500);
        expect(context).toContain('target');
    });
});

describe('stop lists', () => {
    test.each(LANGUAGE_NAMES)('%s: the file has search keys only, no duplicates, and a sensible size', (language) => {
        const file = path.join(__dirname, '../../lib/lexicon/stopwords', `${LANGUAGE_INFO[language].wiktionary}.json`);
        const words = JSON.parse(fs.readFileSync(file, 'utf8'));
        expect(words.length).toBeGreaterThanOrEqual(100);
        // Estonian has every case form of its pronouns (about 30 each).
        expect(words.length).toBeLessThanOrEqual(language === 'Estonian' ? 900 : 250);
        for (const word of words) expect(word).toBe(searchKey(word));
        expect(new Set(words).size).toBe(words.length);
    });

    test('number words and the words for yes and no are common; ordinals are not', () => {
        for (const [language, word] of [
            ['English', 'yeah'], ['English', 'seven'], ['English', 'twenty-one'], ['German', 'dreiundzwanzig'],
            ['French', 'vingt-et-un'], ['French', 'quatre-vingts'], ['Spanish', 'veinticinco'], ['Estonian', 'kolm'],
        ]) expect([word, isStopWord(language, word)]).toEqual([word, true]);
        for (const [language, word] of [
            ['English', 'first'], ['English', 'tenth'], ['German', 'dritte'], ['French', 'premier'], ['French', 'et-un'],
        ]) expect([word, isStopWord(language, word)]).toEqual([word, false]);
    });

    test('isStopWord answers by language', () => {
        expect(isStopWord('English', 'the')).toBe(true);
        expect(isStopWord('German', 'der')).toBe(true);
        expect(isStopWord('French', 'le')).toBe(true);
        expect(isStopWord('Spanish', 'el')).toBe(true);
        expect(isStopWord('Estonian', 'ja')).toBe(true);
        expect(isStopWord('English', 'der')).toBe(false);
        expect(isStopWord('English', 'house')).toBe(false);
    });
});
