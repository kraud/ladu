/**
 * The mandatory fields of a saved word (.context/features/word-forms/validation.md).
 *
 * Every path that writes translations calls this check: create, edit, clone, onboarding and the demo.
 * The data is `wordRulesData.json`: per part of speech and language, the real case names and the fields
 * the form requires. A frontend test (`serverWordRules.test.ts`) builds that file from the form
 * configs, so the server and the form cannot differ. Do not edit the file by hand.
 */

const { HttpError }: typeof import('./httpError') = require('./httpError');

type Condition =
    | { caseName: string; equals: string; invert?: boolean }
    | { anyPresent: string[] }
    | { nonePresent: string[] };

interface LanguageRules {
    cases: string[];
    required: { caseName: string; options?: string[]; when?: Condition }[];
}

const RULES: Record<string, Record<string, LanguageRules>> = require('./wordRulesData.json');

const MIN_TRANSLATIONS = 2;

/** `RULES[key]` for a key of a request body: never a property of the object prototype. */
const own = <T>(record: Record<string, T>, key: unknown): T | undefined =>
    typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function applies(condition: Condition | undefined, values: Map<string, string>): boolean {
    if (!condition) return true;
    const present = (name: string) => !!values.get(name)?.trim();
    if ('anyPresent' in condition) return condition.anyPresent.some(present);
    if ('nonePresent' in condition) return !condition.nonePresent.some(present);
    return (values.get(condition.caseName) === condition.equals) !== !!condition.invert;
}

/** What is wrong with one translation, or `undefined` when it can be saved. */
export function translationProblem(partOfSpeech: unknown, translation: unknown): string | undefined {
    const byLanguage = own(RULES, partOfSpeech);
    if (!byLanguage) return 'Unknown part of speech';
    if (!isObject(translation)) return 'Invalid translation';
    const rules = own(byLanguage, translation.language);
    if (!rules) return 'Unknown language';
    const language = translation.language as string;
    if (!Array.isArray(translation.cases)) return `${language}: the cases are missing`;

    const values = new Map<string, string>();
    for (const item of translation.cases as unknown[]) {
        if (!isObject(item) || typeof item.caseName !== 'string' || typeof item.word !== 'string') {
            return `${language}: invalid case`;
        }
        if (!rules.cases.includes(item.caseName)) return `${language}: unknown case name "${item.caseName}"`;
        if (values.has(item.caseName)) return `${language}: the case "${item.caseName}" is repeated`;
        values.set(item.caseName, item.word);
    }

    for (const { caseName, options, when } of rules.required) {
        if (!applies(when, values)) continue;
        const value = values.get(caseName);
        if (!value?.trim()) return `${language}: the field "${caseName}" is required`;
        if (options && !options.includes(value)) return `${language}: invalid value for "${caseName}"`;
    }
    return undefined;
}

/** What is wrong with a whole word, or `undefined` when it can be saved. */
export function wordProblem(partOfSpeech: unknown, translations: unknown): string | undefined {
    if (!Array.isArray(translations) || translations.length < MIN_TRANSLATIONS) return 'Please add 2 or more translations';
    const languages = new Set<unknown>();
    for (const translation of translations) {
        const problem = translationProblem(partOfSpeech, translation);
        if (problem) return problem;
        const { language } = translation as { language: unknown };
        if (languages.has(language)) return `${language}: the language is repeated`;
        languages.add(language);
    }
    return undefined;
}

/** Throws an `HttpError` 400 when the word cannot be saved. */
export function assertValidWord(partOfSpeech: unknown, translations: unknown): void {
    const problem = wordProblem(partOfSpeech, translations);
    if (problem) throw new HttpError(400, problem);
}
