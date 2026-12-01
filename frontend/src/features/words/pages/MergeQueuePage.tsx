/**
 * `/merge-queue?sourceTag=` — the pairs that "Clone and merge" queued: a new copy and the user's own
 * word (.context/plans/word-intake-2-follow-clone.md, FC-18 to FC-20). Each pair opens the merge screen,
 * which comes back here, or is removed as "Not a duplicate". Two buttons merge all listed pairs.
 */
import { useState } from 'react';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ArrowsMergeIcon } from '@phosphor-icons/react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { partOfSpeechLabelKey } from '@/lib/words';
import { useAuthStore } from '@/stores/authStore';
import { wordErrorKey } from '../errors';
import { formsLabel } from '../formsLabel';
import { BulkMergeError, useDismissQueuePair, useMergeQueue, useMergeQueued } from '../hooks';
import type { MergePreference, MergeQueuePair } from '../types';
import type { HiddenWordForms } from '@/features/tags/types';

const route = getRouteApi('/_protected/merge-queue');
const PREFERENCES: readonly MergePreference[] = ['tag', 'mine'];

export function MergeQueuePage() {
    const { t } = useTranslation();
    const { sourceTag } = route.useSearch();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const queue = useMergeQueue(sourceTag);
    const mergeAll = useMergeQueued(sourceTag);
    const dismiss = useDismissQueuePair();
    // The preference that waits for the answer of the confirm dialog.
    const [confirming, setConfirming] = useState<MergePreference | null>(null);

    const labelOf = (word: HiddenWordForms) => formsLabel(word.forms, userLanguages ?? []);
    const toTag = sourceTag !== undefined && sourceTag !== 'none';
    const wayBack = toTag ? (
        <Link to="/tag/$tagId" params={{ tagId: sourceTag }} className={buttonVariants({ size: 'sm' })}>
            {t('wordRelated:mergeQueue.backToTag')}
        </Link>
    ) : (
        <Link to="/words" className={buttonVariants({ size: 'sm' })}>
            {t('wordRelated:mergeQueue.toWords')}
        </Link>
    );

    // Only with no data: a failed refresh must not remove the list.
    if (!queue.data) {
        if (queue.isError) return <EmptyState title={t(wordErrorKey(queue.error))} action={wayBack} />;
        return (
            <div className="card flex flex-col gap-3 p-4" aria-busy="true">
                <Skeleton className="h-7 w-64" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
            </div>
        );
    }

    const pairs: MergeQueuePair[] = queue.data;
    const lostWith = (prefer: MergePreference) => pairs.reduce((sum, pair) => sum + pair.historyLost[prefer], 0);
    const busy = mergeAll.isPending || dismiss.isPending;
    const showMerged = (count: number) => toast.success(t('wordRelated:mergeQueue.toastMerged', { count }));

    function merge(prefer: MergePreference) {
        mergeAll.mutate(
            { ids: pairs.map((pair) => pair.id), prefer },
            {
                onSuccess: showMerged,
                onError: (error) => {
                    const failure = error instanceof BulkMergeError ? error : null;
                    if (failure && failure.mergedCount > 0) showMerged(failure.mergedCount);
                    toast.error(t(wordErrorKey(failure ? failure.cause : error)));
                },
            },
        );
    }

    return (
        <div className="flex flex-col gap-3.5">
            <header className="flex flex-col gap-1">
                <h1 className="h1 flex items-center gap-2">
                    <ArrowsMergeIcon size={22} aria-hidden="true" className="shrink-0 text-primary" />
                    {t('wordRelated:mergeQueue.title')}
                </h1>
                <p className="meta">{t('wordRelated:mergeQueue.subtitle')}</p>
            </header>

            {pairs.length === 0 ? (
                <EmptyState title={t('wordRelated:mergeQueue.empty')} action={wayBack} />
            ) : (
                <>
                    <div className="flex flex-wrap gap-2">
                        {PREFERENCES.map((prefer) => (
                            <Button
                                key={prefer}
                                type="button"
                                size="sm"
                                variant="outline"
                                // A long label wraps on a phone.
                                className="h-auto min-h-8 py-1.5 whitespace-normal"
                                disabled={busy}
                                onClick={() => (lostWith(prefer) > 0 ? setConfirming(prefer) : merge(prefer))}
                            >
                                {t(`wordRelated:mergeQueue.mergeAll.${prefer}`)}
                            </Button>
                        ))}
                    </div>

                    <ul className="card divide-y divide-(--border)" data-testid="merge-queue">
                        {pairs.map((pair) => (
                            <li key={pair.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                                <div className="min-w-0 break-words">
                                    <div className="flex flex-wrap items-baseline gap-x-2">
                                        <span className="font-medium">
                                            {t('wordRelated:mergeQueue.tagWord', { word: labelOf(pair.word) })}
                                        </span>
                                        <span className="hint">{t(partOfSpeechLabelKey(pair.word.partOfSpeech))}</span>
                                    </div>
                                    <div className="font-medium">
                                        {t('wordRelated:mergeQueue.myWord', { word: labelOf(pair.otherWord) })}
                                    </div>
                                    <div className="text-[13px] text-(--muted)">
                                        {t(`wordRelated:mergeQueue.strength.${pair.strength}`)}
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {/* `a` is the own word and `b` the copy, as in a bulk merge. */}
                                    <Link
                                        to="/merge"
                                        search={{ a: pair.otherWord.id, b: pair.word.id, from: 'queue', sourceTag }}
                                        className={buttonVariants({ size: 'sm', variant: 'outline' })}
                                    >
                                        {t('wordRelated:mergeQueue.merge')}
                                    </Link>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        disabled={busy}
                                        onClick={() =>
                                            dismiss.mutate(pair.id, { onError: (error) => toast.error(t(wordErrorKey(error))) })
                                        }
                                    >
                                        {t('wordRelated:mergeQueue.dismiss')}
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <ConfirmDialog
                open={confirming !== null}
                onOpenChange={(open) => !open && setConfirming(null)}
                title={t('wordRelated:mergeQueue.confirm.title')}
                description={
                    confirming
                        ? t('wordRelated:mergeQueue.confirm.history', { count: lostWith(confirming) })
                        : undefined
                }
                confirmLabel={t('wordRelated:mergeQueue.confirm.action')}
                onConfirm={() => {
                    const prefer = confirming;
                    setConfirming(null);
                    if (prefer) merge(prefer);
                }}
            />
        </div>
    );
}
