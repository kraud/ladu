/**
 * The summary of a list: which rows will be saved, which the user already has, and which are incomplete
 * or not found. The save waits until the user drops (or dismisses) the words of the last two kinds (PL-20).
 * A word that the user completed in Add word counts as complete. So does an incomplete word that the user
 * keeps as is: it goes without the languages that have a problem. Such a corrected word has its first tab
 * in `origin`. Pure functions of the wizard state: also the rule of "Save" (`saveGate`) and the counts of the
 * automatic result of the text page (`autoSummary`).
 */
import type { DraftTranslation } from '@/features/autocomplete/types';
import type { WordMatch } from '@/features/words/types';
import { primaryCaseWord } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { baseKeyOf, defaultTicks, selectedKeys } from './chooseWords';
import { chosenGroup, isNotFound } from './intakeState';
import { partOfSpeechRank } from './partOfSpeechColor';
import type { CompletedWord, DraftedItem, IntakeRow, IntakeState, RowMerge, SummaryTab, TagChoice } from './types';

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

/** The rule of "Save", for the summary and the automatic result. */
export interface SaveGate {
    /** The words that the save adds or merges. */
    saveCount: number;
    /** The words of "Incomplete" and "Not found" that the user did not drop. */
    openIncomplete: number;
    openNotFound: number;
    /** Of those, the words that "Dismiss all" does not leave out: the save waits for them. */
    unfinishedIncomplete: number;
    unfinishedNotFound: number;
    left: number;
    /** "Merge" rows with no merge chosen. */
    unresolved: number;
    /** A new tag with no name, or "Existing tag" with no tag. */
    tagMissing: boolean;
    /** The words that the user has and that the save skips. */
    skippedOwn: number;
    /** "Save" is off (also while a save runs, which the page knows). */
    blocked: boolean;
}

export function saveGate(
    { fresh, have, incomplete, notFound }: Summary,
    { tag, dismissIncomplete, dismissNotFound }: { tag: TagChoice; dismissIncomplete: boolean; dismissNotFound: boolean },
): SaveGate {
    const openIncomplete = incomplete.filter((entry) => !entry.row.dropped).length;
    const openNotFound = notFound.filter((row) => !row.dropped).length;
    const unfinishedIncomplete = dismissIncomplete ? 0 : openIncomplete;
    const unfinishedNotFound = dismissNotFound ? 0 : openNotFound;
    const left = unfinishedIncomplete + unfinishedNotFound;
    // A merge saves too: its word goes into one of the user's.
    const saveCount = [...fresh, ...have].filter((entry) => entry.decision !== 'skip').length;
    const unresolved = have.filter((entry) => entry.decision === 'merge' && !entry.merge).length;
    const tagMissing = (tag.kind === 'new' && tag.label.trim() === '') || (tag.kind === 'existing' && !tag.tag);
    return {
        saveCount,
        openIncomplete,
        openNotFound,
        unfinishedIncomplete,
        unfinishedNotFound,
        left,
        unresolved,
        tagMissing,
        skippedOwn: have.filter((entry) => entry.decision === 'skip').length,
        blocked: saveCount === 0 || left > 0 || unresolved > 0 || tagMissing,
    };
}

/**
 * Why "Save" waits, one reason at a time: first what the tag needs, then the words to complete or drop, then the
 * merges. The key of the string (group `wordRelated:addWordsPage`) and its count; none when nothing waits.
 */
export function saveWaitReason({ tagMissing, left, unresolved }: SaveGate, tag: TagChoice): { key: string; count?: number } | undefined {
    if (tagMissing) return { key: `summary.${tag.kind === 'new' ? 'nameTag' : 'chooseTag'}` };
    if (left > 0) return { key: 'summary.left', count: left };
    if (unresolved > 0) return { key: 'merge.left', count: unresolved };
    return undefined;
}

/** The counts of the automatic result of the text page. */
export interface AutoSummary {
    /** The words that the save adds or merges. */
    toAdd: number;
    /** `toAdd` for each part of speech, in the order of the app. */
    byPartOfSpeech: { partOfSpeech: string; count: number }[];
    /** The words of `toAdd` whose meaning the automatic run chose (`autoConfirmed`). */
    guesses: number;
    /** The words that the user has and that the save skips. */
    have: number;
    /** What the steps can still add. A word that the user dropped or unticked is in no line: the user chose it. */
    more: {
        /** Not-found words of the text that are not ticked, and looked-up words with no meaning or part of speech. */
        notFound: number;
        /** Incomplete words that cannot be kept as is (fewer than 2 good languages). */
        fewLanguages: number;
        /** The languages that the words of `toAdd` are saved without ("Keep as is"). */
        leftOut: number;
        /**
         * New base forms that the default ticks left out (over MAX_SELECTED) and that are not selected (rule R-1 of the
         * auto-finish plan; shown again by plan word-intake-4b-limits.md, L3). A word that the user unticked is not here.
         */
        overLimit: number;
    };
}

export function autoSummary(state: IntakeState, summary: Summary): AutoSummary {
    const added = [...summary.fresh, ...summary.have].filter((entry) => entry.decision !== 'skip');
    const counts = new Map<string, number>();
    for (const entry of added) counts.set(entry.partOfSpeech, (counts.get(entry.partOfSpeech) ?? 0) + 1);
    const extract = state.extract;
    const ticked = new Set(extract?.ticked);
    const choices = extract?.choices ?? {};
    const ticks = new Set(defaultTicks(extract?.rows ?? []));
    const selected = new Set(selectedKeys(state));
    const overLimit = new Set(
        (extract?.rows ?? [])
            .filter((row) => row.group === 'new' && !ticks.has(row.id) && !ticked.has(row.id))
            .map((row) => baseKeyOf(row, choices))
            .filter((key) => !selected.has(key)),
    );
    return {
        toAdd: added.length,
        byPartOfSpeech: [...counts]
            .map(([partOfSpeech, count]) => ({ partOfSpeech, count }))
            .sort((a, b) => partOfSpeechRank(a.partOfSpeech) - partOfSpeechRank(b.partOfSpeech) || a.partOfSpeech.localeCompare(b.partOfSpeech)),
        guesses: added.filter((entry) => entry.row.autoConfirmed).length,
        have: summary.have.filter((entry) => entry.decision === 'skip').length,
        more: {
            notFound: (extract?.rows ?? []).filter((row) => row.group === 'not-found' && !ticked.has(row.id)).length
                + summary.notFound.filter((row) => !row.dropped).length,
            fewLanguages: summary.incomplete.filter((entry) => !entry.row.dropped).length,
            leftOut: added.reduce((sum, entry) => sum + (entry.leftOut?.length ?? 0), 0),
            overLimit: overLimit.size,
        },
    };
}
