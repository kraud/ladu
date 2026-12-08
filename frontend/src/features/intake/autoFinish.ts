/**
 * The rules of the automatic run of the text page (pure). The run finds the words, looks them up and builds
 * them (`useAutoFinish`); these rules then do what a user would do on each stage, with the existing reducer
 * actions. A rule only touches what the user did not decide:
 * - Choose words and Part of speech: no rule (the default ticks and the part of speech of the lookup stay).
 * - Meaning: a doubtful meaning that is not confirmed is confirmed as it is, and marked as a guess.
 * - Summary: today's defaults for a word that the user has (no merge); "Keep as is" for an incomplete word with
 *   2 good languages; the two "Dismiss all" ticks leave out the words that are not ready (they stay in their tabs).
 * See `.context/features/word-intake.md`, "Paste a text".
 */
import { draftRequest, intakeReducer, lookupCurrent, needsConfirm, type IntakeAction } from './intakeState';
import { summarize, type Summary } from './summary';
import type { IntakeState, Stage } from './types';

/**
 * The calls of a run from `stage`: Input → extract and resolve; Choose words → resolve, but only when the ticks
 * or base forms changed since the last lookup (`lookupCurrent`); later stages → drafts only. No extract: from the start.
 */
export function callsFrom(state: IntakeState, stage: Stage): { extract: boolean; resolve: boolean } {
    const extract = stage === 'paste' || !state.extract;
    return { extract, resolve: extract || (stage === 'choose' && !lookupCurrent(state)) };
}

/** Stage 4: autoConfirm for each needsConfirm row that is not confirmed and not dropped ([] when none). */
export function meaningRule(state: IntakeState): IntakeAction[] {
    const rowIds = state.rows
        .filter((row) => needsConfirm(row, state.listPartOfSpeech) && !row.confirmed && !row.dropped)
        .map((row) => row.id);
    return rowIds.length > 0 ? [{ type: 'autoConfirm', rowIds }] : [];
}

/**
 * Stage 5: keepAsIs for each incomplete row with canKeep, no asIs, not dropped; then the two dismiss ticks.
 * `keepAsIs` is a toggle, so a row that has it already gets nothing. No `decide` and no `setMerge`: the user's
 * own words do not change without a look.
 */
export function summaryRule(summary: Summary): IntakeAction[] {
    const keep: IntakeAction[] = summary.incomplete
        .filter((entry) => entry.canKeep && !entry.row.asIs && !entry.row.dropped)
        .map((entry) => ({ type: 'keepAsIs', rowId: entry.row.id }));
    return [...keep, { type: 'setSaveOptions', options: { dismissIncomplete: true, dismissNotFound: true } }];
}

/** Applies actions to a copy with intakeReducer. */
export function applyAll(state: IntakeState, actions: IntakeAction[]): IntakeState {
    return actions.reduce(intakeReducer, state);
}

/** The state that `autoFinished` gets: the summary, reached, in the automatic result, on its first tab. */
export function finished(state: IntakeState): IntakeState {
    return { ...state, stage: 'summary', reached: 'summary', view: 'auto', summaryTab: undefined };
}

/** The end of every run, after the words are built: the summary rule, then the result. */
export function finishSummary(state: IntakeState): IntakeState {
    return finished(applyAll(state, summaryRule(summarize(state))));
}

/**
 * The result of a run from `stage` that needs no call, or undefined when it needs one. With no call there is no
 * loading screen: the result opens at once (for example, back to the result after the user only looked at the steps).
 * The meaning rule does not change a row's version, so it does not change the drafts.
 */
export function finishWithoutCalls(state: IntakeState, stage: Stage): IntakeState | undefined {
    const calls = callsFrom(state, stage);
    if (calls.extract || calls.resolve) return undefined;
    const confirmed = applyAll(state, meaningRule(state));
    return draftRequest(confirmed).items.length > 0 ? undefined : finishSummary(confirmed);
}
