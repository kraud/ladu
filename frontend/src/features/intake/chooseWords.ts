/**
 * The "Choose words" stage of text mode (pure): which rows are ticked by default, which base forms they
 * stand for, and what "Look up" sends to `resolve`.
 */
import { searchKey } from './parseList';
import type { ExtractRow, IntakeItem, IntakeState } from './types';

/** The longest text that `extract` takes (`MAX_EXTRACT_TEXT_LENGTH` of backend/services/intake/types.ts). */
export const MAX_TEXT_CHARACTERS = 5000;

/** The ids of the rows that are ticked at first: every "New" row. */
export const defaultTicks = (rows: ExtractRow[]): string[] => rows.filter((row) => row.group === 'new').map((row) => row.id);

/** The base form of a row: the user's choice for an ambiguous row, else the first candidate; none when not found. */
export const lemmaOf = (row: ExtractRow, choices: Record<string, string>): string | undefined =>
    row.candidates.find((candidate) => candidate.lemma === choices[row.id])?.lemma ?? row.candidates[0]?.lemma;

/** What a row stands for: the key of its base form, or (not found) the key of its first form. Two rows can share it. */
export const baseKeyOf = (row: ExtractRow, choices: Record<string, string>): string => searchKey(lemmaOf(row, choices) ?? row.forms[0]);

/** The ticked rows, in text order. */
const tickedRows = (state: IntakeState): ExtractRow[] =>
    (state.extract?.rows ?? []).filter((row) => state.extract?.ticked.includes(row.id));

/** The different base keys of the ticked rows. */
export function selectedKeys(state: IntakeState): string[] {
    const choices = state.extract?.choices ?? {};
    return [...new Set(tickedRows(state).map((row) => baseKeyOf(row, choices)))];
}

/**
 * What "Look up" sends: one item for each different base key. A base form goes with `baseForm: true`; a
 * not-found word goes as its first form and becomes a "Not found" word, as in a list. `forms` maps each
 * base key to the spellings from the text.
 */
export function lookupRequest(state: IntakeState): { items: IntakeItem[]; forms: Record<string, string[]> } {
    const choices = state.extract?.choices ?? {};
    const items = new Map<string, IntakeItem>();
    const forms: Record<string, string[]> = {};
    for (const row of tickedRows(state)) {
        const key = baseKeyOf(row, choices);
        const lemma = lemmaOf(row, choices);
        if (!items.has(key)) {
            items.set(key, lemma === undefined ? { text: row.forms[0], context: row.context } : { text: lemma, context: row.context, baseForm: true });
        }
        forms[key] = [...new Set([...(forms[key] ?? []), ...row.forms])];
    }
    return { items: [...items.values()], forms };
}
