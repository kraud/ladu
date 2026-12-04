/**
 * The summary of a list: which rows will be saved, which the user already has, and which are not saved.
 * Pure functions of the wizard state.
 */
import type { DraftTranslation } from '@/features/autocomplete/types';
import type { WordMatch } from '@/features/words/types';
import { chosenGroup, isNotFound } from './intakeState';
import type { DraftedItem, IntakeRow, IntakeState, SenseGroup } from './types';

export interface SummaryRow {
    row: IntakeRow;
    group: SenseGroup;
    partOfSpeech: string;
    drafted: DraftedItem;
    /** The best of the user's own words that the row duplicates. */
    match?: WordMatch;
    /** The word of an earlier row with the same meaning (PL-12). */
    sameAs?: string;
    decision: 'add' | 'skip';
}

export interface IncompleteRow {
    row: IntakeRow;
    word: string;
    translations: DraftTranslation[];
    problems: Partial<Record<string, string[]>>;
}

export interface Summary {
    /** Complete rows that duplicate no word of the user. */
    fresh: SummaryRow[];
    /** Complete rows that the user already has. */
    have: SummaryRow[];
    incomplete: IncompleteRow[];
    notFound: IntakeRow[];
}

export function summarize(state: IntakeState): Summary {
    const summary: Summary = { fresh: [], have: [], incomplete: [], notFound: [] };
    /** Meaning (group id) → the word of the first row that will save it. */
    const taken = new Map<string, string>();

    for (const row of state.rows) {
        if (row.dropped) continue;
        const group = chosenGroup(row);
        if (isNotFound(row, state.listPartOfSpeech) || !group || !row.partOfSpeech) {
            summary.notFound.push(row);
            continue;
        }
        const drafted = row.drafted;
        if (!drafted?.complete) {
            summary.incomplete.push({
                row,
                word: group.source.word,
                translations: drafted?.translations ?? [],
                problems: drafted?.problems ?? {},
            });
            continue;
        }
        const match = drafted.matches[0];
        const sameAs = taken.get(group.id);
        // The defaults of the clone review (FC-13): a sure duplicate is skipped, a weak one is added.
        const byDefault = sameAs !== undefined || match?.strength === 'meaning' || match?.strength === 'strong' ? 'skip' : 'add';
        const decision = row.decision === undefined ? byDefault : row.decision === 'add' ? 'add' : 'skip';
        if (decision === 'add' && sameAs === undefined) taken.set(group.id, group.source.word);
        const entry: SummaryRow = { row, group, partOfSpeech: row.partOfSpeech, drafted, match, sameAs, decision };
        (match ? summary.have : summary.fresh).push(entry);
    }
    return summary;
}
