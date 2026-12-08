/**
 * The state of the `/add-words` wizard. It is kept in the browser (`localStorage`, one entry for each
 * user), so a reload or a second tab does not lose it; the server keeps nothing. After 7 days it is
 * ignored. Every change goes through `intakeReducer`.
 */
import { useEffect, useReducer, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { searchKey } from './parseList';
import { baseKeyOf, defaultTicks } from './chooseWords';
import type { DraftedItem, DraftRequestItem, ExtractRow, ExtractToken, IntakeMode, IntakeRow, IntakeState, ResolvedItem, RowMerge, SenseGroup, Stage, TagChoice } from './types';

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const AUTO = 'Auto';

const NO_TAG: TagChoice = { kind: 'none', label: '', visibility: 'Private' };

/** `accountLanguages`: in the order of the account. */
export function initialState(accountLanguages: readonly string[], rememberedLanguage?: string | null, mode: IntakeMode = 'list'): IntakeState {
    const language = accountLanguages.find((l) => l === rememberedLanguage) ?? accountLanguages[0] ?? '';
    return {
        v: 1,
        stage: 'paste',
        mode,
        text: '',
        pasteText: '',
        language,
        listPartOfSpeech: AUTO,
        targetLanguages: accountLanguages.filter((l) => l !== language),
        rows: [],
        tag: NO_TAG,
        linkMatches: true,
        dismissIncomplete: false,
        dismissNotFound: false,
        savedAt: 0,
    };
}

export type IntakeAction =
    | { type: 'setText'; text: string }
    | { type: 'setPasteText'; text: string }
    | { type: 'extracted'; rows: ExtractRow[]; tokens?: ExtractToken[]; text?: string }
    | { type: 'toggleTick'; rowId: string }
    | { type: 'setTicks'; rowIds: string[]; on: boolean }
    | { type: 'chooseCandidate'; rowId: string; lemma: string }
    | { type: 'setLanguage'; language: string; accountLanguages: readonly string[] }
    | { type: 'setListPartOfSpeech'; partOfSpeech: string }
    | { type: 'setTargets'; languages: string[]; accountLanguages: readonly string[] }
    | { type: 'resolved'; items: ResolvedItem[]; forms?: Record<string, string[]> }
    | { type: 'setPartOfSpeech'; rowId: string; partOfSpeech: string }
    | { type: 'drop'; rowId: string }
    | { type: 'keepAsIs'; rowId: string }
    | { type: 'keepOriginal'; rowId: string }
    | { type: 'sawMoves'; rowIds: string[] }
    | { type: 'choose'; rowId: string; groupId: string }
    | { type: 'confirm'; rowIds: string[]; confirmed: boolean }
    /** The automatic run confirms the chosen meaning: a guess (`autoConfirmed`). */
    | { type: 'autoConfirm'; rowIds: string[] }
    | { type: 'drafted'; sent: SentRow[]; answers: DraftedItem[] }
    | { type: 'decide'; rowIds: string[]; decision: 'add' | 'skip' | 'merge' }
    /** `version`: the row as it was when its preview was asked; `undefined` removes the merge. */
    | { type: 'setMerge'; rowId: string; version: number; merge: RowMerge | undefined }
    | { type: 'setSaveOptions'; options: Partial<Pick<IntakeState, 'tag' | 'linkMatches' | 'dismissIncomplete' | 'dismissNotFound' | 'summaryTab'>> }
    | { type: 'goTo'; stage: Stage }
    | { type: 'setView'; view: 'auto' | 'steps' }
    /** The edit button of the automatic result: to the Input view; the result stays. */
    | { type: 'editText' }
    | { type: 'reset'; state: IntakeState }
    /** The end of the automatic run: its final state, as one change (the run is atomic). */
    | { type: 'autoFinished'; state: IntakeState };

/** The best group of a part of speech: the server's choice when it is one of them, else the first. */
function bestGroup(resolved: ResolvedItem, partOfSpeech: string | undefined): string | undefined {
    const groups = resolved.groups.filter((group) => group.partOfSpeech === partOfSpeech);
    return (groups.find((group) => group.id === resolved.chosen) ?? groups[0])?.id;
}

/** The row of a new answer. It keeps the choices of the old row when its chosen group still exists (PL-11). */
function rowOf(answer: ResolvedItem, listPartOfSpeech: string, old: IntakeRow | undefined, forms: string[] | undefined): IntakeRow {
    const fixed = listPartOfSpeech === AUTO ? undefined : listPartOfSpeech;
    const keep = old?.chosen !== undefined
        && (fixed === undefined || old.partOfSpeech === fixed)
        && answer.groups.some((group) => group.id === old.chosen && group.partOfSpeech === old.partOfSpeech);
    // A word that is still not in the dictionary keeps what the user gave it by hand.
    const stillNotFound = old !== undefined && old.chosen === undefined && answer.groups.length === 0;
    const partOfSpeech = keep ? old.partOfSpeech : (fixed ?? answer.partOfSpeech ?? (stillNotFound ? old.partOfSpeech : undefined));
    const completed = (keep || stillNotFound) && old?.completed?.partOfSpeech === partOfSpeech ? old.completed : undefined;
    return {
        id: searchKey(answer.text),
        text: answer.text,
        version: (old?.version ?? 0) + 1,
        resolved: answer,
        ...(forms ? { textForms: forms } : {}),
        partOfSpeech,
        chosen: keep ? old.chosen : bestGroup(answer, partOfSpeech),
        ...(keep && old.confirmed ? { confirmed: true } : {}),
        // A guess stays a guess: a new lookup is not a look of the user.
        ...(keep && old.confirmed && old.autoConfirmed ? { autoConfirmed: true } : {}),
        ...(old?.dropped ? { dropped: true } : {}),
        ...(completed ? { completed } : {}),
    };
}

/** The dictionary has no sense for the word (in the part of speech of the list, when the list has one). */
export function isNotFound(row: IntakeRow, listPartOfSpeech: string): boolean {
    if (!row.resolved) return true;
    return listPartOfSpeech === AUTO
        ? row.resolved.status === 'not-found'
        : !row.resolved.groups.some((group) => group.partOfSpeech === listPartOfSpeech);
}

/** A found word whose meaning is a real choice: "Build words" waits until the user confirms it. */
export const needsConfirm = (row: IntakeRow, listPartOfSpeech: string): boolean =>
    !isNotFound(row, listPartOfSpeech) && row.resolved?.confidenceByPartOfSpeech[row.partOfSpeech ?? ''] === 'check';

/** The tab of a word on the meaning stage: doubtful words to confirm, words that the dictionary lacks, the rest. */
export type MeaningTab = 'ready' | 'check' | 'notFound';

/**
 * The tab of the meaning stage that a row is in. A word that the user completed in Add word is no longer "Not
 * found". The stage and the text panel use this one rule.
 */
export function meaningTab(row: IntakeRow, listPartOfSpeech: string): MeaningTab {
    if (needsConfirm(row, listPartOfSpeech)) return 'check';
    return isNotFound(row, listPartOfSpeech) && !row.completed ? 'notFound' : 'ready';
}

export const chosenGroup = (row: IntakeRow): SenseGroup | undefined => row.resolved?.groups.find((group) => group.id === row.chosen);

/**
 * The pasted form that the word of a row came from, when it is not the word itself: the screens show
 * "wrote → write". `group` is a meaning of the row; without it, the chosen one. A word from a text has
 * all its forms of the text ("wrote, writes → write").
 */
export function formOrigin(row: IntakeRow, group: SenseGroup | undefined = chosenGroup(row)): string | undefined {
    // Text mode sent the base form: the forms of the text that are not the base form itself.
    if (row.textForms) return row.textForms.filter((form) => searchKey(form) !== searchKey(row.text)).join(', ') || undefined;
    return group?.fromForm;
}

/** A row as it was when it was sent to `drafts`. */
export interface SentRow {
    rowId: string;
    version: number;
}

/**
 * What "Build words" sends: the rows that changed since their last draft. A dropped or not-found word is
 * not sent. `sent[i]` is the row of `items[i]`.
 */
export function draftRequest(state: IntakeState): { sent: SentRow[]; items: DraftRequestItem[] } {
    const sent: SentRow[] = [];
    const items: DraftRequestItem[] = [];
    for (const row of state.rows) {
        const group = chosenGroup(row);
        if (row.dropped || !group || !row.partOfSpeech || isNotFound(row, state.listPartOfSpeech)) continue;
        if (row.draftedVersion === row.version) continue;
        sent.push({ rowId: row.id, version: row.version });
        items.push({
            partOfSpeech: row.partOfSpeech,
            meaning: { lemma: group.lemma, sense: group.sense },
            picks: [
                { language: state.language, ...group.source },
                // A language with no word for this meaning is left out (PL-16).
                ...state.targetLanguages.flatMap((language) => {
                    const word = group.words[language]?.[0];
                    return word ? [{ language, ...word }] : [];
                }),
            ],
            ...(group.ekilexNeeded ? { ekilexFor: 'Estonian' as const } : {}),
        });
    }
    return { sent, items };
}

/** A user action on a row: its meaning is no longer a guess. */
function withoutGuess(row: IntakeRow): IntakeRow {
    const { autoConfirmed: _guess, ...rest } = row;
    return rest;
}

const changeRow = (state: IntakeState, rowId: string, change: (row: IntakeRow) => IntakeRow): IntakeState => ({
    ...state,
    rows: state.rows.map((row) => (row.id === rowId ? change(row) : row)),
});

const STAGES: Stage[] = ['paste', 'choose', 'partOfSpeech', 'meaning', 'summary'];
export const stageIndex = (stage: Stage): number => STAGES.indexOf(stage);

/**
 * Text mode: the rows still answer the ticks and base forms of "Choose words", so a new lookup is not needed.
 * A change of the text, the languages, a tick or a base form resets `reached` to the stage of the change (`sourceOf`),
 * so a reached stage after "Choose words" means no such change since the last lookup.
 */
export function lookupCurrent(state: IntakeState): boolean {
    return Boolean(state.extract) && stageIndex(state.reached ?? state.stage) > stageIndex('choose');
}

/** What the later stages are made from: after a change of it, they are passed again with their buttons. */
const sourceOf = ({ mode, text, pasteText, extract, language, listPartOfSpeech, targetLanguages, rows }: IntakeState): string =>
    JSON.stringify([
        mode, text, pasteText, extract?.ticked, extract?.choices, language, listPartOfSpeech, targetLanguages,
        rows.map((row) => [row.partOfSpeech, row.chosen, Boolean(row.dropped), Boolean(row.confirmed)]),
    ]);

export function intakeReducer(state: IntakeState, action: IntakeAction): IntakeState {
    const next = apply(state, action);
    if (action.type === 'reset' || action.type === 'autoFinished') return next;
    // New answers of the lookup: nothing after their stage is reached.
    if (action.type === 'resolved' || action.type === 'extracted') return { ...next, reached: next.stage };
    const reached = sourceOf(next) === sourceOf(state) ? (state.reached ?? state.stage) : state.stage;
    return { ...next, reached: stageIndex(next.stage) > stageIndex(reached) ? next.stage : reached };
}

function apply(state: IntakeState, action: IntakeAction): IntakeState {
    switch (action.type) {
        case 'setText':
            return { ...state, text: action.text };
        case 'setPasteText':
            return { ...state, pasteText: action.text };
        case 'extracted': {
            // A row of the same id keeps its tick and its choice. The new rows get the default ticks, but only while
            // the different base forms stay at MAX_SELECTED: the kept ticks count first (.context/features/word-intake.md, "Speed and storage with 250 words").
            const old = state.extract;
            const known = new Set(old?.rows.map((row) => row.id));
            const choices = Object.fromEntries(
                action.rows.flatMap((row) => {
                    const lemma = old?.choices[row.id];
                    return lemma !== undefined && row.candidates.some((candidate) => candidate.lemma === lemma) ? [[row.id, lemma]] : [];
                }),
            );
            const kept = action.rows.filter((row) => known.has(row.id) && old?.ticked.includes(row.id));
            const ticks = new Set(defaultTicks(action.rows.filter((row) => !known.has(row.id)), new Set(kept.map((row) => baseKeyOf(row, choices)))));
            const ticked = action.rows.filter((row) => (known.has(row.id) ? old?.ticked.includes(row.id) : ticks.has(row.id))).map((row) => row.id);
            return { ...state, stage: 'choose', extract: { rows: action.rows, tokens: action.tokens, text: action.text, ticked, choices } };
        }
        case 'toggleTick': {
            if (!state.extract) return state;
            const { ticked } = state.extract;
            return {
                ...state,
                extract: { ...state.extract, ticked: ticked.includes(action.rowId) ? ticked.filter((id) => id !== action.rowId) : [...ticked, action.rowId] },
            };
        }
        case 'setTicks': {
            if (!state.extract) return state;
            const ticked = state.extract.ticked.filter((id) => !action.rowIds.includes(id));
            // The ids stay in text order.
            const next = state.extract.rows.map((row) => row.id).filter((id) => (action.on ? action.rowIds.includes(id) || ticked.includes(id) : ticked.includes(id)));
            return { ...state, extract: { ...state.extract, ticked: next } };
        }
        case 'chooseCandidate':
            return state.extract
                ? { ...state, extract: { ...state.extract, choices: { ...state.extract.choices, [action.rowId]: action.lemma } } }
                : state;
        case 'setLanguage': {
            // A language that the user unticked stays unticked; the old list language becomes a target.
            const unticked = action.accountLanguages.filter((l) => l !== state.language && !state.targetLanguages.includes(l));
            return {
                ...state,
                language: action.language,
                targetLanguages: action.accountLanguages.filter((l) => l !== action.language && !unticked.includes(l)),
            };
        }
        case 'setListPartOfSpeech':
            return { ...state, listPartOfSpeech: action.partOfSpeech };
        case 'setTargets':
            // Always in the account's order, not in the order of the clicks.
            return { ...state, targetLanguages: action.accountLanguages.filter((l) => action.languages.includes(l)) };
        case 'resolved': {
            const old = new Map(state.rows.map((row) => [row.id, row]));
            return {
                ...state,
                // New words must not be dismissed by an old tick, and a new summary opens its first tab.
                dismissIncomplete: false,
                dismissNotFound: false,
                summaryTab: undefined,
                stage: state.listPartOfSpeech === AUTO ? 'partOfSpeech' : 'meaning',
                rows: action.items.map((item) => rowOf(item, state.listPartOfSpeech, old.get(searchKey(item.text)), action.forms?.[searchKey(item.text)])),
            };
        }
        case 'setPartOfSpeech':
            return changeRow(state, action.rowId, (row) => ({
                ...withoutGuess(row),
                partOfSpeech: action.partOfSpeech,
                chosen: row.resolved && bestGroup(row.resolved, action.partOfSpeech),
                version: row.version + 1,
                // A completed word belongs to the part of speech and meaning that it was made for (PL-23).
                completed: row.partOfSpeech === action.partOfSpeech ? row.completed : undefined,
                confirmed: row.partOfSpeech === action.partOfSpeech ? row.confirmed : undefined,
                asIs: undefined,
                merge: undefined,
            }));
        case 'drop':
            return changeRow(state, action.rowId, (row) => ({ ...row, dropped: !row.dropped }));
        case 'keepAsIs':
            // Keep and Undo: the choice about a duplicate starts again.
            return changeRow(state, action.rowId, (row) => ({ ...row, asIs: !row.asIs, decision: undefined, merge: undefined, movedSeen: undefined }));
        case 'keepOriginal':
            // The completed word goes: the row is as after "Keep as is".
            return changeRow(state, action.rowId, (row) => ({
                ...row, completed: undefined, asIs: true, decision: undefined, merge: undefined, movedSeen: undefined,
            }));
        case 'choose':
            return changeRow(state, action.rowId, (row) =>
                row.chosen === action.groupId
                    ? row
                    // Another meaning by hand is a confirmation too.
                    : { ...withoutGuess(row), chosen: action.groupId, confirmed: true, version: row.version + 1, completed: undefined, asIs: undefined, merge: undefined });
        case 'sawMoves':
            return { ...state, rows: state.rows.map((row) => (action.rowIds.includes(row.id) ? { ...row, movedSeen: true } : row)) };
        case 'confirm':
            return { ...state, rows: state.rows.map((row) => (action.rowIds.includes(row.id) ? { ...withoutGuess(row), confirmed: action.confirmed } : row)) };
        case 'autoConfirm':
            return {
                ...state,
                rows: state.rows.map((row) => (action.rowIds.includes(row.id) ? { ...row, confirmed: true, autoConfirmed: true } : row)),
            };
        case 'drafted': {
            // An answer belongs to a row only while the row is as it was sent.
            const current = new Map(
                action.sent.flatMap(({ rowId, version }, index) =>
                    state.rows.some((row) => row.id === rowId && row.version === version) ? [[rowId, action.answers[index]] as const] : []),
            );
            return {
                ...state,
                dismissIncomplete: false,
                dismissNotFound: false,
                summaryTab: undefined,
                // The summary only when every answer fits, and the user still waits for it.
                stage: state.stage === 'meaning' && current.size === action.sent.length ? 'summary' : state.stage,
                rows: state.rows.map((row) =>
                    // A new draft can have other matches and problems: the choices about them start again.
                    current.has(row.id)
                        ? { ...row, drafted: current.get(row.id), draftedVersion: row.version, asIs: undefined, decision: undefined, merge: undefined, movedSeen: undefined }
                        : row),
            };
        }
        case 'decide':
            return { ...state, rows: state.rows.map((row) => (action.rowIds.includes(row.id) ? { ...row, decision: action.decision } : row)) };
        case 'setMerge':
            return changeRow(state, action.rowId, (row) => (row.version === action.version ? { ...row, merge: action.merge } : row));
        case 'setSaveOptions':
            return { ...state, ...action.options };
        case 'goTo':
            return { ...state, stage: action.stage };
        case 'setView':
            return { ...state, view: action.view };
        case 'editText':
            return { ...state, stage: 'paste', returnTo: inputKey(state) };
        case 'reset':
        case 'autoFinished':
            return action.state;
    }
}

/**
 * What the text page shows: the Input view (stage 1 with no step list), the automatic result, or the stages with
 * the step list. A stored state with no `view` after the Input stage (stored before the automatic run existed)
 * shows the steps.
 */
export function viewOf(state: IntakeState): 'input' | 'auto' | 'steps' {
    if (state.view === 'auto' && state.stage === 'summary') return 'auto';
    if (state.view === 'steps' || state.stage !== 'paste') return 'steps';
    return 'input';
}

/** What the user can change on the Input view of a text. */
const inputKey = ({ pasteText, language, targetLanguages }: IntakeState): string => JSON.stringify([pasteText, language, targetLanguages]);

/** The Input view that the edit button opened, with the input as the result has it: the result is still right. */
export const canReturnToResult = (state: IntakeState): boolean =>
    state.view === 'auto' && state.stage === 'paste' && state.returnTo === inputKey(state);

/** Nothing that a user would miss. */
export const isEmpty = (state: IntakeState): boolean => state.text === '' && state.pasteText === '' && state.rows.length === 0;

/** One stored state for each page: the list keeps the first key, the text has its own. */
export const storageKey = (userId: string, mode: IntakeMode = 'list') =>
    mode === 'text' ? `ladu.intake.text.${userId}` : `ladu.intake.${userId}`;

/** null: nothing stored, older than 7 days, another version, or broken data. */
export function read(key: string): IntakeState | null {
    try {
        const stored = JSON.parse(localStorage.getItem(key) ?? 'null') as IntakeState | null;
        if (stored?.v !== 1 || !Array.isArray(stored.rows) || Date.now() - stored.savedAt > MAX_AGE_MS) return null;
        return stored;
    } catch {
        return null;
    }
}

/** False when the browser refused to store it (a full or blocked storage): the list then only lives while the page is open. */
export function write(key: string, state: IntakeState | null): boolean {
    try {
        if (state === null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify({ ...state, savedAt: Date.now() }));
        return true;
    } catch {
        return false;
    }
}

/** The remembered list language, as "Start from a word" remembers its own. */
const REMEMBERED_LANGUAGE_KEY = 'ladu.intake.language';

export function rememberedLanguage(): string | null {
    try {
        return localStorage.getItem(REMEMBERED_LANGUAGE_KEY);
    } catch {
        return null;
    }
}

export function rememberLanguage(language: string): void {
    try {
        localStorage.setItem(REMEMBERED_LANGUAGE_KEY, language);
    } catch {
        // The next visit starts from the first account language.
    }
}

/** The stored state when its list language is still on the account; else a new one. */
function restore(key: string, accountLanguages: readonly string[], mode: IntakeMode): IntakeState {
    const stored = read(key);
    // A state without `mode` was stored before the text existed: it is a list.
    if (!stored || !accountLanguages.includes(stored.language) || (stored.mode ?? 'list') !== mode) {
        return initialState(accountLanguages, rememberedLanguage(), mode);
    }
    // A list that was stored before a field existed gets the default of the field.
    return { ...initialState(accountLanguages, null, mode), ...stored, targetLanguages: stored.targetLanguages.filter((l) => accountLanguages.includes(l)) };
}

export function useIntakeState(userId: string, accountLanguages: readonly string[], mode: IntakeMode) {
    const key = storageKey(userId, mode);
    const [state, dispatch] = useReducer(intakeReducer, undefined, () => restore(key, accountLanguages, mode));
    const { t } = useTranslation();
    // One warning for each visit of the page, not one for each change (.context/features/word-intake.md, "Speed and storage with 250 words").
    const warned = useRef(false);
    useEffect(() => {
        if (write(key, isEmpty(state) ? null : state) || warned.current) return;
        warned.current = true;
        toast.warning(t('wordRelated:addWordsPage.notStored'));
    }, [key, state, t]);
    return [state, dispatch] as const;
}
