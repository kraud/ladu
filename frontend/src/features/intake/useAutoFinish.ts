/**
 * The automatic run of the text page: from a stage, it makes the calls that the stages would make (find the
 * words, look them up, build them) and applies the rules of `autoFinish.ts`. It works on a local copy of the
 * state: the page gets one `autoFinished` with the final state, only after every call succeeded (atomic). A
 * failure changes nothing, and `retry` starts again from the same stage; the groups of `resolve` and `drafts`
 * that succeeded are not sent again (`GroupMemo`). A run that needs no call (nothing changed since the last one)
 * gives its result at once, with no loading screen (`finishWithoutCalls`). A page that is left during the run
 * keeps its stored state as it was.
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { buildDrafts, extractText, isSlowBuild, resolveIntake, type GroupMemo, type GroupProgress } from './api';
import { autoRunTiming } from './autoRunTiming';
import { applyAll, callsFrom, finishSummary, finishWithoutCalls, meaningRule } from './autoFinish';
import { lookupRequest } from './chooseWords';
import { draftRequest, intakeReducer, type IntakeAction } from './intakeState';
import type { IntakeState, ResolvedItem, Stage } from './types';

/** The part of the run that waits for the server (the progress line names it). */
export type AutoPart = 'extract' | 'resolve' | 'drafts';

/** Where the run is: the part, how far its groups are, and (drafts) whether Estonian can make it slow. */
export interface AutoProgress {
    part: AutoPart;
    group?: GroupProgress;
    slow?: boolean;
}

/** The share of the bar of each part, from and to (user decision, .context/features/word-intake.md, "Paste a text"): building is the slow part. */
const SHARES: Record<AutoPart, [number, number]> = { extract: [0, 0.1], resolve: [0.1, 0.3], drafts: [0.3, 1] };

/** The bar of the whole run, 0 to 1. A part that does not run is skipped, so the bar never goes back. */
export function autoRunValue({ part, group }: AutoProgress): number {
    const [from, to] = SHARES[part];
    return from + (to - from) * (group && group.total > 0 ? group.done / group.total : 0);
}

/**
 * The pipeline on a copy of `start`, from the stage `from`. The server refuses an empty list: a call with no items is skipped.
 * `memo` keeps the answers of the groups that succeeded, so a retry after a failure sends only the groups that are left.
 */
export async function runPipeline(start: IntakeState, from: Stage, report: (progress: AutoProgress) => void, memo?: GroupMemo): Promise<IntakeState> {
    let copy = start;
    const { extract, resolve } = callsFrom(copy, from);
    if (extract) {
        report({ part: 'extract' });
        const text = copy.pasteText;
        const { rows, tokens } = await extractText({ language: copy.language, text });
        copy = intakeReducer(copy, { type: 'extracted', rows, tokens, text });
    }
    if (resolve) {
        const { items, forms } = lookupRequest(copy);
        let answers: ResolvedItem[] = [];
        if (items.length > 0) {
            report({ part: 'resolve' });
            const onGroup = (group: GroupProgress) => report({ part: 'resolve', group });
            answers = await resolveIntake({ language: copy.language, targetLanguages: copy.targetLanguages, items }, { memo, onGroup });
        }
        copy = intakeReducer(copy, { type: 'resolved', items: answers, forms });
    }
    // The meaning rule first: it does not change a row's version, so the drafts do not change.
    copy = applyAll(copy, meaningRule(copy));
    const { sent, items } = draftRequest(copy);
    if (items.length > 0) {
        const slow = isSlowBuild(items);
        report({ part: 'drafts', slow });
        const answers = await buildDrafts(items, { memo, onGroup: (group) => report({ part: 'drafts', group, slow }) });
        copy = intakeReducer(copy, { type: 'drafted', sent, answers });
    }
    return finishSummary(copy);
}

/** Runs the pipeline from `from` on a copy of `state`; one `autoFinished` at the end; nothing on a failure. */
export function useAutoFinish(state: IntakeState, dispatch: (action: IntakeAction) => void) {
    const [progress, setProgress] = useState<AutoProgress>();
    const [memo] = useState<GroupMemo>(() => new Map());
    const mutation = useMutation({
        mutationFn: async ({ from, start }: { from: Stage; start: IntakeState }) => {
            // Also a failure waits: the loading screen does not flash.
            const minimum = new Promise((resolve) => window.setTimeout(resolve, autoRunTiming.minMs));
            try {
                return await runPipeline(start, from, setProgress, memo);
            } finally {
                await minimum;
            }
        },
        onSuccess: (final) => {
            memo.clear();
            dispatch({ type: 'autoFinished', state: final });
        },
        onSettled: () => setProgress(undefined),
    });
    const from = mutation.variables?.from;
    const run = (stage: Stage) => {
        // Nothing to ask the server: the result opens at once, with no loading screen.
        const local = finishWithoutCalls(state, stage);
        if (local) {
            mutation.reset();
            dispatch({ type: 'autoFinished', state: local });
            return;
        }
        mutation.mutate({ from: stage, start: state });
    };
    return {
        run,
        /** The same stage as the failed run. */
        retry: () => from && run(from),
        running: mutation.isPending,
        part: mutation.isPending ? progress?.part : undefined,
        /** Where the run is (only while it runs). */
        progress: mutation.isPending ? progress : undefined,
        failed: mutation.isError,
        /** Where the failed run started: its alert shows there. */
        from: mutation.isError ? from : undefined,
        reset: mutation.reset,
    };
}
