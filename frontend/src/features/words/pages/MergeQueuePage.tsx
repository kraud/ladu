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
import { UI_LANGUAGES } from '@/lib/language';
import { useAuthStore } from '@/stores/authStore';
import { wordErrorKey } from '../errors';
import { MergeQueuePairCard } from '../components/MergeQueuePairCard';
import { initialOrder } from '../review/languageOrder';
import { accountLanguageOrder } from '../review/search';
import { BulkMergeError, useDismissQueuePair, useMergeQueue, useMergeQueued } from '../hooks';
import type { MergePreference, MergeQueuePair } from '../types';
import type { Lang } from '@/ts/enums';

const route = getRouteApi('/_protected/merge-queue');
const PREFERENCES: readonly MergePreference[] = ['tag', 'mine'];

export function MergeQueuePage() {
    const { t } = useTranslation();
    const { sourceTag } = route.useSearch();
    const user = useAuthStore((s) => s.user);
    const queue = useMergeQueue(sourceTag);
    const mergeAll = useMergeQueued(sourceTag);
    const dismiss = useDismissQueuePair();
    // The preference that waits for the answer of the confirm dialog.
    const [confirming, setConfirming] = useState<MergePreference | null>(null);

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
    // One column for each language that a word of the list has, in the order of the account.
    const used = new Set(pairs.flatMap((pair) => [...Object.keys(pair.word.forms), ...Object.keys(pair.otherWord.forms)]));
    const languages = initialOrder(accountLanguageOrder(user?.languages ?? []), UI_LANGUAGES.map((language) => language.key))
        .map((key) => UI_LANGUAGES.find((language) => language.key === key)!.label as Lang)
        .filter((language) => used.has(language));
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

                    <ul className="flex flex-col gap-3" data-testid="merge-queue">
                        {pairs.map((pair) => (
                            <li key={pair.id} className="card">
                                <MergeQueuePairCard
                                    pair={pair}
                                    languages={languages}
                                    userName={user?.name ?? ''}
                                    sourceTag={sourceTag}
                                    busy={busy}
                                    onDismiss={() =>
                                        dismiss.mutate(pair.id, { onError: (error) => toast.error(t(wordErrorKey(error))) })
                                    }
                                />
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
