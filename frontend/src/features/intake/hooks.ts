/**
 * Server-state hooks of word intake. The answers of `resolve` and `drafts` are not cached: they belong
 * to the wizard state (`intakeState.ts`).
 */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { metricsKeys } from '@/features/metrics/keys';
import { tagKeys } from '@/features/tags/keys';
import { wordKeys } from '@/features/words/keys';
import { buildDrafts, extractText, isSlowBuild, resolveIntake, saveBatch, type GroupMemo, type GroupProgress } from './api';
import { storageKey, write } from './intakeState';
import type { DraftRequestItem, IntakeMode, ResolveBody } from './types';

/** The answers of the groups that succeeded before a failure; a success clears them (`GroupMemo`). */
const useGroupMemo = () => useState<GroupMemo>(() => new Map())[0];

/** "Look up": `resolve` in groups; after a failure, the next "Look up" sends only the groups that are left. */
export function useResolveIntake() {
    const memo = useGroupMemo();
    return useMutation({ mutationFn: (body: ResolveBody) => resolveIntake(body, { memo }), onSuccess: () => memo.clear() });
}

/** The manual path of the text page; the automatic run calls `extractText` itself. */
export const useExtractText = () => useMutation({ mutationFn: extractText });

/**
 * "Build words": `drafts` in groups, as `useResolveIntake`. `progress`: how far the groups are, while it runs;
 * `slow`: the build has more than 50 rows with Estonian (the page says that it can be slow).
 */
export function useBuildDrafts() {
    const memo = useGroupMemo();
    const [progress, setProgress] = useState<GroupProgress>();
    const [slow, setSlow] = useState(false);
    const mutation = useMutation({
        mutationFn: (items: DraftRequestItem[]) => {
            setSlow(isSlowBuild(items));
            return buildDrafts(items, { memo, onGroup: setProgress });
        },
        onSuccess: () => memo.clear(),
        onSettled: () => setProgress(undefined),
    });
    return { ...mutation, progress: mutation.isPending ? progress : undefined, slow: mutation.isPending && slow };
}

/** A saved list is done: its stored state goes, also when the user left the page during the save. */
export function useSaveBatch(userId: string, mode: IntakeMode) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: saveBatch,
        onSuccess: () => {
            write(storageKey(userId, mode), null);
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
            void queryClient.invalidateQueries({ queryKey: tagKeys.all });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
    });
}
