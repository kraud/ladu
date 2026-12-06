/**
 * Server-state hooks of word intake. The answers of `resolve` and `drafts` are not cached: they belong
 * to the wizard state (`intakeState.ts`).
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { metricsKeys } from '@/features/metrics/keys';
import { tagKeys } from '@/features/tags/keys';
import { wordKeys } from '@/features/words/keys';
import { buildDrafts, extractText, resolveIntake, saveBatch } from './api';
import { storageKey, write } from './intakeState';

export const useResolveIntake = () => useMutation({ mutationFn: resolveIntake });
export const useExtractText = () => useMutation({ mutationFn: extractText });
export const useBuildDrafts = () => useMutation({ mutationFn: buildDrafts });

/** A saved list is done: its stored state goes, also when the user left the page during the save. */
export function useSaveBatch(userId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: saveBatch,
        onSuccess: () => {
            write(storageKey(userId), null);
            void queryClient.invalidateQueries({ queryKey: wordKeys.all });
            void queryClient.invalidateQueries({ queryKey: tagKeys.all });
            void queryClient.invalidateQueries({ queryKey: metricsKeys.all });
        },
    });
}
