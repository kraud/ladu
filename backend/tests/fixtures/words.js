/**
 * Complete translations for tests. A test writes only the cases it is about; `complete` adds the
 * mandatory fields that are missing (lib/wordRules.ts), so every word that a test saves is valid.
 * A radio gets its first option. A text field gets the first word of the translation: the case names
 * are real, the added forms are placeholders.
 */
const RULES = require('../../lib/wordRulesData.json');
const { translationProblem } = require('../../lib/wordRules');

function completeTranslation(partOfSpeech, translation) {
    const rules = RULES[partOfSpeech]?.[translation.language];
    if (!rules) throw new Error(`No word rules for ${partOfSpeech} ${translation.language}`);
    const cases = [...translation.cases];
    const text = cases[0]?.word ?? 'placeholder';
    // One pass per rule, in the order of the form: a condition reads fields that come before it.
    for (const { caseName, options, when } of rules.required) {
        if (cases.some((c) => c.caseName === caseName)) continue;
        const value = (name) => cases.find((c) => c.caseName === name)?.word;
        const applies = !when
            || (when.anyPresent ? when.anyPresent.some(value)
                : when.nonePresent ? !when.nonePresent.some(value)
                    : (value(when.caseName) === when.equals) !== !!when.invert);
        if (applies) cases.push({ caseName, word: options?.[0] ?? text });
    }
    const completed = { ...translation, cases };
    const problem = translationProblem(partOfSpeech, completed);
    if (problem) throw new Error(`Invalid test translation: ${problem}`);
    return completed;
}

const complete = (partOfSpeech, translations) => translations.map((t) => completeTranslation(partOfSpeech, t));

/** A request body of POST or PUT /api/words with complete translations. */
const completeBody = (body, partOfSpeech = body.partOfSpeech) =>
    partOfSpeech && body.translations ? { ...body, translations: complete(partOfSpeech, body.translations) } : body;

module.exports = { complete, completeBody };
