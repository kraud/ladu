/**
 * `/merge-queue?sourceTag=` — the pairs that "Clone and merge" queued: a new copy and the user's own
 * word (.context/plans/word-intake-2-follow-clone.md, FC-18 to FC-20). Each pair has a decision (use
 * mine, use the tag's, a manual merge saved on the merge screen, or, from the menu, "Keep only yours" and
 * "Keep both"). Nothing is done before "Finish merge": it is in a footer and waits until every pair has a
 * decision, and until then each decision can change. Two buttons set the decision of all pairs. A pair that has a decision, or that left the
 * queue, is under "Done".
 * The progress is kept in the browser (`mergeQueueProgress.ts`).
 */
import { useEffect, useState } from 'react';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ArrowsMergeIcon, TagIcon, UserIcon } from '@phosphor-icons/react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UI_LANGUAGES } from '@/lib/language';
import { useAuthStore } from '@/stores/authStore';
import { wordErrorKey } from '../errors';
import { MergeQueuePairCard } from '../components/MergeQueuePairCard';
import { historyLostBy, toMergeItem } from '../merge/queueDecision';
import { BulkMergeError, useMergeQueue, useMergeQueued } from '../hooks';
import { useQueueProgress } from '../mergeQueueProgress';
import { initialOrder } from '../review/languageOrder';
import { accountLanguageOrder } from '../review/search';
import type { MergePreference, MergeQueuePair } from '../types';
import type { Lang } from '@/ts/enums';

const route = getRouteApi('/_protected/merge-queue');
const PREFERENCES: readonly MergePreference[] = ['tag', 'mine'];
type View = 'all' | 'todo' | 'done';

export function MergeQueuePage() {
    const { t } = useTranslation();
    const { sourceTag } = route.useSearch();
    const navigate = useNavigate();
    const user = useAuthStore((s) => s.user);
    const queue = useMergeQueue(sourceTag);
    const mergeAll = useMergeQueued(sourceTag);
    const { progress, remember, toggleDecision, setDecision, setDecisions, clear } = useQueueProgress(user?.id ?? '', sourceTag);
    const [view, setView] = useState<View>('all');
    const [confirming, setConfirming] = useState(false);

    // The page remembers each pair that it sees, to list it under "Done" when it leaves the queue.
    useEffect(() => {
        if (queue.data) remember(queue.data);
        // `remember` is a new function in each render; the data decides.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [queue.data]);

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

    const pending: MergeQueuePair[] = queue.data;
    const pendingIds = new Set(pending.map((pair) => pair.id));
    // Every pair of the session, in the order that the page first saw them. A pair that is not in the queue is done.
    const entries = [
        ...Object.values(progress.known).map((pair) => pending.find((now) => now.id === pair.id) ?? pair),
        ...pending.filter((pair) => !progress.known[pair.id]),
    ].map((pair) => ({ pair, done: !pendingIds.has(pair.id) }));
    // To do: in the queue with no decision. Done: has a decision, or left the queue.
    const isTodo = ({ pair, done }: (typeof entries)[number]) => !done && !progress.decisions[pair.id];
    const shown = entries.filter((entry) => view === 'all' || (view === 'todo') === isTodo(entry));
    const todoCount = entries.filter(isTodo).length;

    // One column for each language that a word of the list has, in the order of the account.
    const used = new Set(entries.flatMap(({ pair }) => [...Object.keys(pair.word.forms), ...Object.keys(pair.otherWord.forms)]));
    const languages = initialOrder(accountLanguageOrder(user?.languages ?? []), UI_LANGUAGES.map((language) => language.key))
        .map((key) => UI_LANGUAGES.find((language) => language.key === key)!.label as Lang)
        .filter((language) => used.has(language));

    // Each number is for the pair alone; a merge that changes a later pair can make the real number differ.
    const lost = pending.reduce((sum, pair) => {
        const decision = progress.decisions[pair.id];
        return sum + (decision ? historyLostBy(pair, decision) : 0);
    }, 0);
    const unchosen = pending.filter((pair) => !progress.decisions[pair.id]).length;
    const busy = mergeAll.isPending;
    const showMerged = (count: number) => toast.success(t('wordRelated:mergeQueue.toastMerged', { count }));

    // The session ends: the user goes to the tag, or to the words when the queue has no tag.
    function leave() {
        clear();
        void (toTag ? navigate({ to: '/tag/$tagId', params: { tagId: sourceTag } }) : navigate({ to: '/words' }));
    }

    function finish() {
        // Nothing waits: the session ends.
        if (pending.length === 0) return leave();
        mergeAll.mutate(
            pending.map((pair) => toMergeItem(pair.id, progress.decisions[pair.id])),
            {
                onSuccess: (count) => {
                    if (count > 0) showMerged(count);
                    leave();
                },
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

            {entries.length === 0 ? (
                <EmptyState title={t('wordRelated:mergeQueue.empty')} action={wayBack} />
            ) : (
                <>
                    <Tabs value={view} onValueChange={(next) => setView(next as View)}>
                        <TabsList>
                            <TabsTrigger value="all">{t('wordRelated:mergeQueue.tabs.all', { count: entries.length })}</TabsTrigger>
                            <TabsTrigger value="todo">{t('wordRelated:mergeQueue.tabs.todo', { count: todoCount })}</TabsTrigger>
                            <TabsTrigger value="done">{t('wordRelated:mergeQueue.tabs.done', { count: entries.length - todoCount })}</TabsTrigger>
                        </TabsList>
                    </Tabs>

                    {shown.length === 0 ? (
                        <p className="hint py-6 text-center">{t(`wordRelated:mergeQueue.tabEmpty.${view === 'done' ? 'done' : 'todo'}`)}</p>
                    ) : (
                        <ul className="flex flex-col gap-3" data-testid="merge-queue">
                            {shown.map(({ pair, done }) => (
                                <li
                                    key={pair.id}
                                    className={`card${progress.decisions[pair.id] && !done ? ' card-decided' : ''}`}
                                    data-decided={progress.decisions[pair.id] && !done ? 'true' : undefined}
                                >
                                    <MergeQueuePairCard
                                        pair={pair}
                                        languages={languages}
                                        userName={user?.name ?? ''}
                                        sourceTag={sourceTag}
                                        busy={busy}
                                        done={done}
                                        decision={progress.decisions[pair.id]}
                                        onChoose={(kind) => toggleDecision(pair.id, kind)}
                                        onKeepYours={() => setDecision(pair.id, { kind: 'keepMine' })}
                                        onKeepBoth={() => setDecision(pair.id, { kind: 'keepBoth' })}
                                    />
                                </li>
                            ))}
                        </ul>
                    )}

                    <StickyFooter>
                        <div className="flex flex-wrap gap-2">
                            {PREFERENCES.map((prefer) => (
                                <Button
                                    key={prefer}
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busy || pending.length === 0}
                                    onClick={() =>
                                        // A manual merge, "Keep only yours" and "Keep both" stay: the user chose them by hand.
                                        setDecisions({
                                            ...progress.decisions,
                                            ...Object.fromEntries(
                                                pending
                                                    .filter((pair) => {
                                                        const kind = progress.decisions[pair.id]?.kind;
                                                        return kind === undefined || kind === 'mine' || kind === 'tag';
                                                    })
                                                    .map((pair) => [pair.id, { kind: prefer }]),
                                            ),
                                        })
                                    }
                                >
                                    {prefer === 'tag' ? <TagIcon size={14} aria-hidden="true" /> : <UserIcon size={14} aria-hidden="true" />}
                                    {t(`wordRelated:mergeQueue.setAll.${prefer}`)}
                                </Button>
                            ))}
                        </div>
                        <div className="ml-auto flex items-center gap-3">
                            {unchosen > 0 && <p className="hint">{t('wordRelated:mergeQueue.needChoice', { count: unchosen })}</p>}
                            <Button
                                type="button"
                                disabled={busy || unchosen > 0}
                                onClick={() => (lost > 0 ? setConfirming(true) : finish())}
                            >
                                {t('wordRelated:mergeQueue.finish')}
                            </Button>
                        </div>
                    </StickyFooter>
                </>
            )}

            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={t('wordRelated:mergeQueue.confirm.title')}
                description={t('wordRelated:mergeQueue.confirm.history', { count: lost })}
                confirmLabel={t('wordRelated:mergeQueue.confirm.action')}
                onConfirm={() => {
                    setConfirming(false);
                    finish();
                }}
            />
        </div>
    );
}
