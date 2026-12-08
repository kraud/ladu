/**
 * The "Choose words" stage of text mode (pure): which rows are ticked by default, which base forms they
 * stand for, and what "Look up" sends to `resolve`.
 */
import { searchKey } from './parseList';
import type { ExtractRow, IntakeItem, IntakeRow, IntakeState } from './types';

/** The longest text that `extract` takes (`MAX_EXTRACT_TEXT_LENGTH` of backend/services/intake/types.ts). */
export const MAX_TEXT_CHARACTERS = 3000;

/**
 * The most different base forms of one run: one save takes them (`MAX_BATCH_ITEMS` of the server). The
 * lookup and the build send them in groups (`api.ts`), as the server takes at most 100 in each request.
 */
export const MAX_SELECTED = 250;

/** About how many words a text has, before `extract` splits it (runs of letters): only for a hint. */
export const roughWordCount = (text: string): number => text.match(/\p{L}+/gu)?.length ?? 0;

/** The base form of a row: the user's choice for an ambiguous row, else the first candidate; none when not found. */
export const lemmaOf = (row: ExtractRow, choices: Record<string, string>): string | undefined =>
    row.candidates.find((candidate) => candidate.lemma === choices[row.id])?.lemma ?? row.candidates[0]?.lemma;

/** The candidate of `lemmaOf`. */
export const candidateOf = (row: ExtractRow, choices: Record<string, string>) =>
    row.candidates.find((candidate) => candidate.lemma === lemmaOf(row, choices));

/**
 * The ids of the rows that are ticked at first: every "New" row. Over MAX_SELECTED different base forms,
 * the most relevant ones: the higher count in the text first; then the larger rank (the rarer word of the
 * dictionary); then a word with no rank; then the order of the text. The ids stay in text order.
 * `taken`: base keys that are selected already (the user's ticks that a new text keeps); they count for the limit.
 */
export function defaultTicks(rows: ExtractRow[], taken: ReadonlySet<string> = new Set()): string[] {
    const fresh = rows.filter((row) => row.group === 'new');
    const key = (row: ExtractRow) => baseKeyOf(row, {});
    const rankOf = (row: ExtractRow) => row.candidates[0]?.rank ?? null;
    const relevant = fresh
        .map((row, index) => ({ row, index }))
        .sort((a, b) => {
            if (a.row.count !== b.row.count) return b.row.count - a.row.count;
            const rankA = rankOf(a.row);
            const rankB = rankOf(b.row);
            if (rankA !== rankB) {
                if (rankA === null) return 1;
                if (rankB === null) return -1;
                return rankB - rankA;
            }
            return a.index - b.index;
        });
    const keys = new Set<string>(taken);
    const chosen = new Set<string>();
    for (const { row } of relevant) {
        if (!keys.has(key(row)) && keys.size >= MAX_SELECTED) continue;
        keys.add(key(row));
        chosen.add(row.id);
    }
    return fresh.filter((row) => chosen.has(row.id)).map((row) => row.id);
}

/**
 * The ids that "Select all" ticks: the rows of the open tab in text order, as long as the number of
 * different base forms stays at MAX_SELECTED. A row whose base form is already selected is always ticked.
 */
export function tickAllIds(state: IntakeState, rows: ExtractRow[]): string[] {
    const choices = state.extract?.choices ?? {};
    const keys = new Set(selectedKeys(state));
    const ids: string[] = [];
    for (const row of rows) {
        const key = baseKeyOf(row, choices);
        if (!keys.has(key) && keys.size >= MAX_SELECTED) continue;
        keys.add(key);
        ids.push(row.id);
    }
    return ids;
}

/**
 * Whether a row cannot be ticked now: at the limit of different base forms, a row with a new base form is off;
 * a ticked row, and a row with a selected base form, are not. One function for the list and the text panel.
 */
export function blockedRows(state: IntakeState): (row: ExtractRow) => boolean {
    const ticked = new Set(state.extract?.ticked);
    const choices = state.extract?.choices ?? {};
    const selected = selectedKeys(state);
    const full = selected.length >= MAX_SELECTED;
    return (row) => !ticked.has(row.id) && full && !selected.includes(baseKeyOf(row, choices));
}

/** What a row stands for: the key of its base form, or (not found) the key of its first form. Two rows can share it. */
export const baseKeyOf = (row: ExtractRow, choices: Record<string, string>): string => searchKey(lemmaOf(row, choices) ?? row.forms[0]);

/**
 * The intake row that a word of the text leads to (a token has the id of an extract row): the row of its base
 * form, when the extract row is ticked and was looked up. The text panels use this one rule.
 */
export function intakeRowOfToken(state: IntakeState): (extractRowId: string) => IntakeRow | undefined {
    const rows = new Map(state.extract?.rows.map((row) => [row.id, row]));
    const ticked = new Set(state.extract?.ticked);
    const choices = state.extract?.choices ?? {};
    const intakeRows = new Map(state.rows.map((row) => [row.id, row]));
    return (extractRowId) => {
        const row = rows.get(extractRowId);
        return row && ticked.has(extractRowId) ? intakeRows.get(baseKeyOf(row, choices)) : undefined;
    };
}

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
 * base key to the spellings from the text. When the forms of the text allow only one part of speech
 * ("swollen" is a verb), the item says it, so the lookup does not open the more frequent one.
 */
export function lookupRequest(state: IntakeState): { items: IntakeItem[]; forms: Record<string, string[]> } {
    const choices = state.extract?.choices ?? {};
    const items = new Map<string, IntakeItem>();
    const forms: Record<string, string[]> = {};
    const shared: Record<string, string[]> = {};
    for (const row of tickedRows(state)) {
        const key = baseKeyOf(row, choices);
        const lemma = lemmaOf(row, choices);
        if (!items.has(key)) {
            items.set(key, lemma === undefined ? { text: row.forms[0], context: row.context } : { text: lemma, context: row.context, baseForm: true });
        }
        forms[key] = [...new Set([...(forms[key] ?? []), ...row.forms])];
        const parts = row.candidates.find((candidate) => candidate.lemma === lemma)?.formPartsOfSpeech ?? [];
        shared[key] = shared[key] ? shared[key].filter((partOfSpeech) => parts.includes(partOfSpeech)) : parts;
    }
    return {
        items: [...items].map(([key, item]) => (shared[key].length === 1 ? { ...item, partOfSpeech: shared[key][0] } : item)),
        forms,
    };
}
