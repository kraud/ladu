/**
 * What the batch save sends. The cases of each translation are the ones Add word would save from the
 * same lookup, not the raw lookup: the same two form functions run on an empty form (plan Review log
 * 16). So a capital letter, a derived degree form ("le meilleur") and the like are as in a word that is
 * added by hand. Cases that no field of the form shows (a Spanish verb's conditional) stay.
 */
import { toAutocompleteResult } from '@/features/autocomplete/transforms';
import type { DraftTranslation } from '@/features/autocomplete/types';
import { applyLookup } from '@/features/words/form-engine/AutocompleteRow';
import { getFormConfig } from '@/features/words/form-engine/configs';
import { casesToFieldValues, casesWithoutField, fieldsToCases } from '@/features/words/form-engine/TranslationCard';
import type { TranslationInput } from '@/features/words/types';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import type { SummaryRow } from './summary';
import type { BatchItem } from './types';

export function savedTranslations(partOfSpeech: string, translations: DraftTranslation[]): TranslationInput[] {
    return translations.map(({ language, status, cases }) => {
        const config = getFormConfig(partOfSpeech as PartOfSpeech, language as Lang);
        if (!config || (status !== 'found' && status !== 'partial')) return { language: language as Lang, cases };

        const empty = casesToFieldValues(config.fields, undefined);
        const values = { ...empty };
        applyLookup(config.fields, toAutocompleteResult({ status, cases }), empty, ((name: string, value: unknown) => {
            values[name] = value;
        }) as Parameters<typeof applyLookup>[3]);
        const kept = casesWithoutField(config.fields, cases as Parameters<typeof casesWithoutField>[1]);
        return { language: language as Lang, cases: [...fieldsToCases(config.fields, values), ...kept] };
    });
}

export const batchItem = ({ row, partOfSpeech, meaning, drafted, decision, match, merge }: SummaryRow): BatchItem => ({
    partOfSpeech,
    // A completed word is form output already; a drafted one goes through the form functions here.
    translations: row.completed?.translations ?? savedTranslations(partOfSpeech, drafted?.translations ?? []),
    ...(meaning ? { meaning } : {}),
    ...(row.completed?.clue ? { clue: row.completed.clue } : {}),
    decision,
    ...(decision === 'merge' && merge ? { mergeWith: match?.word.id, merge: merge.choices } : {}),
});
