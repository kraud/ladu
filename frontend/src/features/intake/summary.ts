/**
 * The summary of a list: which rows will be saved, which the user already has, and which are incomplete
 * or not found. The save waits until the user drops (or dismisses) the words of the last two kinds (PL-20).
 * A word that the user completed in Add word counts as complete. So does an incomplete word that the user
 * keeps as is: it goes without the languages that have a problem. Such a corrected word has its first tab
 * in `origin`. Pure functions of the wizard state.
 */
import type { DraftTranslation } from '@/features/autocomplete/types';
import type { WordMatch } from '@/features/words/types';
import { primaryCaseWord } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { chosenGroup, isNotFound } from './intakeState';
import type { CompletedWord, DraftedItem, IntakeRow, IntakeState, RowMerge, SummaryTab } from './types';

export interface SummaryRow {
    row: IntakeRow;
    /** The word in the list language. */
    word: string;
    partOfSpeech: string;
    /** One display word for each language. */
    forms: Partial<Record<Lang, string>>;
    /** The sense group of the row; a completed word that was not found has none. */
    meaningId?: string;
    meaning?: { lemma: string; sense: string };
    /** Set unless the user completed the word. */
    drafted?: DraftedItem;
    /** The Estonian word came from Ekilex, which selects it by the English word, not by the meaning. */
    fromEkilex?: boolean;
    /** Of a word kept as is: the languages that are not saved. */
    leftOut?: string[];
    /** Of a corrected word: the tab where it was not ready. It stays there while the user has no such word. */
    origin?: 'incomplete' | 'notFound';
    /** Of a corrected word of "Incomplete": as `IncompleteRow.canKeep`. */
    canKeep?: boolean;
    /** The best of the user's own words that the row duplicates. */
    match?: WordMatch;
    /** The word of an earlier row with the same meaning (PL-12). */
    sameAs?: string;
    decision: 'add' | 'skip' | 'merge';
    /** Of a `merge` row: how it is merged; none while the user did not choose. */
    merge?: RowMerge;
    /** Another row merges into the same own word: this one cannot (PL-25). */
    mergeTaken?: boolean;
}

export interface IncompleteRow {
    row: IntakeRow;
    word: string;
    translations: DraftTranslation[];
    problems: Partial<Record<string, string[]>>;
    /** Enough languages have no problem to save the word without the others. */
    canKeep: boolean;
}

export interface Summary {
    /** Complete rows that duplicate no word of the user. */
    fresh: SummaryRow[];
    /** Complete rows that the user already has. */
    have: SummaryRow[];
    incomplete: IncompleteRow[];
    notFound: IntakeRow[];
    /** The rows in the order of the list. */
    rowIds: string[];
}

/** A word needs this many languages (the rule of the server, `lib/wordRules.ts`). */
const MIN_LANGUAGES = 2;

/** The languages of a draft that have no problem, and if they are enough to keep the word as is. */
function goodLanguages(drafted: DraftedItem | undefined) {
    const good = (drafted?.translations ?? []).filter(({ language }) => !drafted!.problems[language]);
    return { good, canKeep: good.length >= MIN_LANGUAGES };
}

/** One display word for each language of a completed word. */
export const completedForms = ({ partOfSpeech, translations }: CompletedWord): Partial<Record<Lang, string>> =>
    Object.fromEntries(translations.map((translation) => [translation.language, primaryCaseWord(partOfSpeech as PartOfSpeech, translation)]));

/**
 * The tab of the summary that each row is in. A corrected word stays in the tab where it was not ready (`origin`);
 * a word that the user already has is in "Existing". The stage and the text panel use this one rule. A row that is
 * in no group (a dropped word that was never built) has no tab.
 */
export function summaryTabOf({ fresh, have, incomplete, notFound }: Summary): Map<string, SummaryTab> {
    const tabs = new Map<string, SummaryTab>();
    for (const entry of fresh) tabs.set(entry.row.id, entry.origin ?? 'new');
    for (const entry of have) tabs.set(entry.row.id, 'have');
    for (const entry of incomplete) tabs.set(entry.row.id, 'incomplete');
    for (const row of notFound) tabs.set(row.id, 'notFound');
    return tabs;
}

export function summarize(state: IntakeState): Summary {
    const summary: Summary = { fresh: [], have: [], incomplete: [], notFound: [], rowIds: state.rows.map((row) => row.id) };
    /** Meaning (group id) → the word of the first row that will save it. */
    const taken = new Map<string, string>();
    /** The own words that a row merges into. */
    const mergedInto = new Set<string>();

    /** A row that will be saved, with its default or chosen Skip or Add. */
    function ready(entry: Omit<SummaryRow, 'match' | 'sameAs' | 'decision' | 'merge' | 'mergeTaken'>, match: WordMatch | undefined) {
        const sameAs = entry.meaningId === undefined ? undefined : taken.get(entry.meaningId);
        // The defaults of the clone review (FC-13): a sure duplicate is skipped, a weak one is added.
        const byDefault = sameAs !== undefined || match?.strength === 'meaning' || match?.strength === 'strong' ? 'skip' : 'add';
        let decision: SummaryRow['decision'] = entry.row.decision ?? byDefault;
        // One merge for each own word: the first row that asks for it.
        if (decision === 'merge' && (!match || mergedInto.has(match.word.id))) decision = 'skip';
        if (decision === 'merge') mergedInto.add(match!.word.id);
        if (decision !== 'skip' && sameAs === undefined && entry.meaningId !== undefined) taken.set(entry.meaningId, entry.word);
        const merge = decision === 'merge' && entry.row.merge?.matchId === match?.word.id ? entry.row.merge : undefined;
        (match ? summary.have : summary.fresh).push({ ...entry, match, sameAs, decision, merge });
    }

    for (const row of state.rows) {
        const group = chosenGroup(row);
        const completed = row.completed;
        // A dropped word shows with the others that are not ready, until Undo.
        if (completed && !row.dropped) {
            const forms = completedForms(completed);
            const unknown = isNotFound(row, state.listPartOfSpeech) || !group;
            const origin = unknown ? 'notFound' : row.drafted && !row.drafted.complete ? 'incomplete' : undefined;
            ready({
                row,
                word: forms[state.language as Lang] || row.text,
                partOfSpeech: completed.partOfSpeech,
                forms,
                meaningId: group?.id,
                meaning: completed.meaning,
                origin,
                canKeep: origin === 'incomplete' ? goodLanguages(row.drafted).canKeep : undefined,
            }, completed.matches[0]);
            continue;
        }
        if (isNotFound(row, state.listPartOfSpeech) || !group || !row.partOfSpeech) {
            summary.notFound.push(row);
            continue;
        }
        let drafted = row.drafted;
        let leftOut: string[] | undefined;
        // A found word that was dropped before it was built, or with a complete draft, does not show.
        if (row.dropped && (!drafted || drafted.complete)) continue;
        if (!drafted?.complete) {
            const translations = drafted?.translations ?? [];
            const problems: IncompleteRow['problems'] = drafted?.problems ?? {};
            const { good, canKeep } = goodLanguages(drafted);
            if (!drafted || !row.asIs || !canKeep || row.dropped) {
                summary.incomplete.push({ row, word: group.source.word, translations, problems, canKeep });
                continue;
            }
            leftOut = translations.filter(({ language }) => problems[language]).map(({ language }) => language);
            drafted = { ...drafted, translations: good };
        }
        ready({
            row,
            word: group.source.word,
            partOfSpeech: row.partOfSpeech,
            forms: Object.fromEntries(drafted.translations.map(({ language, word }) => [language, word])) as Partial<Record<Lang, string>>,
            meaningId: group.id,
            meaning: { lemma: group.lemma, sense: group.sense },
            drafted,
            fromEkilex: group.ekilexNeeded && drafted.translations.some(({ language, word }) => language === 'Estonian' && word),
            leftOut,
            origin: leftOut && 'incomplete',
            canKeep: leftOut && true,
        }, drafted.matches[0]);
    }
    for (const entry of summary.have) entry.mergeTaken = entry.decision !== 'merge' && mergedInto.has(entry.match!.word.id);
    return summary;
}
