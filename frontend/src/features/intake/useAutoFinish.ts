/**
 * The automatic run of the text page: from a stage, it makes the calls that the stages would make (find the
 * words, look them up, build them) and applies the rules of `autoFinish.ts`. It works on a local copy of the
 * state: the page gets one `autoFinished` with the final state, only after every call succeeded (atomic). A
 * failure changes nothing, and `retry` starts again from the same stage; the groups of `resolve` and `drafts`
 * that succeeded are not sent again (`GroupMemo`). A page that is left during the run
 * keeps its stored state as it was.
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { buildDrafts, extractText, resolveIntake, type GroupMemo } from './api';
import { autoRunTiming } from './autoRunTiming';
import { applyAll, callsFrom, finished, meaningRule, summaryRule } from './autoFinish';
import { lookupRequest } from './chooseWords';
import { draftRequest, intakeReducer, type IntakeAction } from './intakeState';
import { summarize } from './summary';
import type { IntakeState, ResolvedItem, Stage } from './types';

/** The part of the run that waits for the server (the progress line names it). */
export type AutoPart = 'extract' | 'resolve' | 'drafts';

/**
 * The pipeline on a copy of `start`, from the stage `from`. The server refuses an empty list: a call with no items is skipped.
 * `memo` keeps the answers of the groups that succeeded, so a retry after a failure sends only the groups that are left.
 */
export async function runPipeline(start: IntakeState, from: Stage, onPart: (part: AutoPart) => void, memo?: GroupMemo): Promise<IntakeState> {
    let copy = start;
    const calls = callsFrom(from);
    const extract = calls.extract || !copy.extract;
    if (extract) {
        onPart('extract');
        const text = copy.pasteText;
        const { rows, tokens } = await extractText({ language: copy.language, text });
        copy = intakeReducer(copy, { type: 'extracted', rows, tokens, text });
    }
    if (extract || calls.resolve) {
        const { items, forms } = lookupRequest(copy);
        let answers: ResolvedItem[] = [];
        if (items.length > 0) {
            onPart('resolve');
            answers = await resolveIntake({ language: copy.language, targetLanguages: copy.targetLanguages, items }, { memo });
        }
        copy = intakeReducer(copy, { type: 'resolved', items: answers, forms });
    }
    // The meaning rule first: it does not change a row's version, so the drafts do not change.
    copy = applyAll(copy, meaningRule(copy));
    const { sent, items } = draftRequest(copy);
    if (items.length > 0) {
        onPart('drafts');
        const answers = await buildDrafts(items, { memo });
        copy = intakeReducer(copy, { type: 'drafted', sent, answers });
    }
    copy = applyAll(copy, summaryRule(summarize(copy)));
    return finished(copy);
}

/** Runs the pipeline from `from` on a copy of `state`; one `autoFinished` at the end; nothing on a failure. */
export function useAutoFinish(state: IntakeState, dispatch: (action: IntakeAction) => void) {
    const [part, setPart] = useState<AutoPart>();
    const [memo] = useState<GroupMemo>(() => new Map());
    const mutation = useMutation({
        mutationFn: async ({ from, start }: { from: Stage; start: IntakeState }) => {
            // Also a failure waits: the loading screen does not flash.
            const minimum = new Promise((resolve) => window.setTimeout(resolve, autoRunTiming.minMs));
            try {
                return await runPipeline(start, from, setPart, memo);
            } finally {
                await minimum;
            }
        },
        onSuccess: (final) => {
            memo.clear();
            dispatch({ type: 'autoFinished', state: final });
        },
        onSettled: () => setPart(undefined),
    });
    const from = mutation.variables?.from;
    const run = (stage: Stage) => mutation.mutate({ from: stage, start: state });
    return {
        run,
        /** The same stage as the failed run. */
        retry: () => from && run(from),
        running: mutation.isPending,
        part: mutation.isPending ? part : undefined,
        failed: mutation.isError,
        /** Where the failed run started: its alert shows there. */
        from: mutation.isError ? from : undefined,
        reset: mutation.reset,
    };
}
