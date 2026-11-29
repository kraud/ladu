/**
 * The server enforces the form's mandatory fields (`backend/lib/wordRulesData.json`,
 * `.context/features/word-forms/validation.md`). This test builds the same rules from the form configs
 * and the case enums, and fails when the two differ.
 *
 * After a change of a form config or a case enum, rewrite the file:
 *   npm run test -w frontend -- serverWordRules -u
 */
import { describe, expect, it } from 'vitest';
import { LANG_SUFFIX } from '@/lib/language';
import {
    AdjectiveCases, AdverbCases, ConjunctionCases, Lang, NounCases, PartOfSpeech, PrepositionCases, VerbCases,
} from '@/ts/enums';
import { getFormConfig } from './configs';
import type { FieldConfig, TranslationFormConfig } from './configs/types';

const RULES_FILE = '../../../../../backend/lib/wordRulesData.json';

const CASE_ENUMS: Partial<Record<PartOfSpeech, Record<string, string>>> = {
    [PartOfSpeech.noun]: NounCases,
    [PartOfSpeech.verb]: VerbCases,
    [PartOfSpeech.adjective]: AdjectiveCases,
    [PartOfSpeech.adverb]: AdverbCases,
    [PartOfSpeech.conjunction]: ConjunctionCases,
    [PartOfSpeech.preposition]: PrepositionCases,
};

/** The condition of a conditional field, in terms of the saved cases. */
function conditionOf(field: FieldConfig, config: TranslationFormConfig) {
    const visibility = field.visibleWhen;
    if (!visibility) return undefined;
    const source = config.fields.find((other) => other.name === visibility.field)!;
    if (source.caseName) {
        return { caseName: source.caseName, equals: String(visibility.equals), ...(visibility.invert ? { invert: true } : {}) };
    }
    // The Spanish adjective's gender radio is not saved: the neutral cases show which branch a word uses.
    const neutral = config.fields
        .filter((other) => other.visibleWhen?.field === source.name && other.visibleWhen.equals === 'Neutral')
        .map((other) => other.caseName!);
    expect(neutral.length).toBeGreaterThan(0);
    return visibility.equals === 'Neutral' ? { anyPresent: neutral } : { nonePresent: neutral };
}

function buildRules() {
    const rules: Record<string, Record<string, unknown>> = {};
    for (const [partOfSpeech, caseEnum] of Object.entries(CASE_ENUMS)) {
        for (const language of Object.values(Lang)) {
            const config = getFormConfig(partOfSpeech as PartOfSpeech, language);
            if (!config) continue;
            const required = config.fields
                // A field that is not saved, or that always shows derived text, cannot be asked of a saved word.
                .filter((f) => f.required && f.persisted !== false && !(f.kind === 'text' && f.derivedWhen && !f.derivedWhen.when))
                .map((f) => {
                    const when = conditionOf(f, config);
                    return {
                        caseName: f.caseName!,
                        ...('options' in f ? { options: f.options.map((o) => o.value) } : {}),
                        ...(when ? { when } : {}),
                    };
                });
            (rules[partOfSpeech] ??= {})[language] = {
                cases: Object.values(caseEnum).filter((name) => name.endsWith(LANG_SUFFIX[language])),
                required,
            };
        }
    }
    return rules;
}

describe('the word rules of the server', () => {
    it('equal the mandatory fields of the form and the case names of the enums', async () => {
        await expect(`${JSON.stringify(buildRules(), null, 2)}\n`).toMatchFileSnapshot(RULES_FILE);
    });
});
