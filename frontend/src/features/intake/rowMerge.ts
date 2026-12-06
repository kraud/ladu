/**
 * The merge of a "Merge" row, chosen before the save: what the draft preview gets, and the choices of
 * "Use mine", "Use new" and the merge screen. Nothing is merged here.
 */
import { choicesFromRequest, planMerge, sidesOfPreference, type MergePlan } from '@/features/words/merge/mergeChoices';
import type { DraftMergeBody, MergePreview } from '@/features/words/types';
import type { PartOfSpeech } from '@/ts/enums';
import { read, storageKey, write } from './intakeState';
import { batchItem } from './saveBody';
import { summarize, type SummaryRow } from './summary';
import type { IntakeMode, RowMerge } from './types';

/** The row as the save sends it, and the own word that it matches. */
export function draftMergeBody(entry: SummaryRow): DraftMergeBody {
    const { partOfSpeech, translations, clue } = batchItem({ ...entry, decision: 'add' });
    return { a: entry.match!.word.id, draft: { partOfSpeech: partOfSpeech as PartOfSpeech, translations, ...(clue ? { clue } : {}) } };
}

/** What a plan of the merge screen becomes in the list. */
export function rowMergeOf(matchId: string, kind: RowMerge['kind'], plan: MergePlan): RowMerge {
    const { languages, clue, origin } = plan.body;
    const historyLost = plan.deletions.filter((deletion) => deletion.kind === 'translation' && deletion.hasHistory).length;
    return { matchId, kind, choices: { languages, clue, origin }, historyLost };
}

/** "Use mine" or "Use new": that word wins every language that it has, and the clue. */
export function preferredMerge(matchId: string, preview: MergePreview, prefer: 'mine' | 'tag', userLanguages: readonly string[]): RowMerge {
    const { a, b } = preview.words;
    const languages = sidesOfPreference(prefer, a.translations.map((t) => t.language), b.translations.map((t) => t.language));
    const side = prefer === 'mine' ? 'a' : 'b';
    return rowMergeOf(matchId, prefer, planMerge(preview, choicesFromRequest(preview, { languages, clue: side }), userLanguages));
}

/** For the merge screen in list mode; undefined when the stored list has no such row with a match. */
export function mergeHandoff(userId: string, rowId: string, mode: IntakeMode = 'list'): { body: DraftMergeBody; saved?: RowMerge; version: number } | undefined {
    const state = read(storageKey(userId, mode));
    const entry = state && summarize(state).have.find((candidate) => candidate.row.id === rowId);
    return entry ? { body: draftMergeBody(entry), saved: entry.merge, version: entry.row.version } : undefined;
}

/** The choices of the merge screen go into the stored row. */
export function saveRowMerge(userId: string, rowId: string, merge: RowMerge, mode: IntakeMode = 'list'): void {
    const key = storageKey(userId, mode);
    const state = read(key);
    if (!state) return;
    write(key, { ...state, rows: state.rows.map((row) => (row.id === rowId ? { ...row, decision: 'merge', merge } : row)) });
}
