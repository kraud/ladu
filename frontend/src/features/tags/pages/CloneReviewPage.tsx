/**
 * `/tag/$tagId/clone` — the clone review (.context/features/word-intake.md, FC-12 to
 * FC-14). "Clone" opens it when the tag has words that the user already has; else the clone dialog
 * (`CloneTagDialog`) is enough. One row for each such word, with Skip, Clone or Merge.
 * The other words are not listed: they are always cloned. A sticky footer holds "Set all to", Cancel and
 * the clone button. A Merge row shows the result row and its buttons: the merge is chosen before the
 * clone, and the one clone request does it. The choices are stored in the browser (`../cloneStorage.ts`).
 */
import { useState } from 'react';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
    ArrowLeftIcon,
    CheckIcon,
    CopyIcon,
    TagIcon,
    UserIcon,
    WarningIcon,
    WrenchIcon,
} from '@phosphor-icons/react';
import { toast } from 'react-toastify';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { SplitButton } from '@/components/common/SplitButton';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsDemo } from '@/features/demo/hooks';
import { formsLabel } from '@/features/words/formsLabel';
import { initialOrder } from '@/features/words/review/languageOrder';
import { accountLanguageOrder } from '@/features/words/review/search';
import { resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';
import { UI_LANGUAGES } from '@/lib/language';
import { useAuthStore } from '@/stores/authStore';
import {
    CLONE_CHOICES,
    choiceOf,
    cloneBody,
    cloneCounts,
    hasOpenMerge,
    historyLost,
    mergeDisabled,
    mergeOf,
    mergeSides,
    preferAll,
    setAll,
} from '../cloneReview';
import { useCloneForm } from '../cloneStorage';
import { CloneMatchCard, choiceIcon } from '../components/CloneMatchCard';
import { KeepTagSection } from '../components/KeepTagSection';
import { tagRelation } from '../components/TagBadge';
import { refusedMergeWordId, tagErrorKey } from '../errors';
import { useClonePreview, useCloneTag, useTag } from '../hooks';
import type { Lang } from '@/ts/enums';
import type { ClonePreview, ClonePreviewMatch, HiddenWordForms, TagSummary } from '../types';

const route = getRouteApi('/_protected/tag/$tagId/clone');

export function CloneReviewPage() {
    const { t } = useTranslation();
    const { tagId } = route.useParams();
    const tagQuery = useTag(tagId);
    const previewQuery = useClonePreview(tagId);
    const error = tagQuery.error ?? previewQuery.error;

    // Only with no data: a failed refresh must not remove the rows and the user's choices.
    if (error && (!tagQuery.data || !previewQuery.data)) {
        return (
            <EmptyState
                title={t(tagErrorKey(error))}
                action={
                    <Link to="/tag/$tagId" params={{ tagId }} className={buttonVariants({ size: 'sm' })}>
                        {t('tags:cloneReview.backToTag')}
                    </Link>
                }
            />
        );
    }

    if (!tagQuery.data || !previewQuery.data) {
        return (
            <div className="card flex flex-col gap-3 p-4" aria-busy="true">
                <Skeleton className="h-7 w-64" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
            </div>
        );
    }

    // The key: the choices of one tag never apply to another.
    return (
        <CloneReviewForm
            key={tagId}
            tag={tagQuery.data}
            preview={previewQuery.data}
            reload={() => void previewQuery.refetch()}
        />
    );
}

function CloneReviewForm({ tag, preview, reload }: { tag: TagSummary; preview: ClonePreview; reload: () => void }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const user = useAuthStore((s) => s.user);
    const userLanguages = user?.languages;
    // A demo's copy is always Private (demo-access.md D10 b): the choice is hidden, the default is sent.
    const isDemo = useIsDemo();
    const cloneTag = useCloneTag();

    const { form, update, discard } = useCloneForm(user?.id ?? '', tag.id);
    const [confirming, setConfirming] = useState(false);

    const { keepTag, visibility, linkMatches, choices, merges } = form;
    const { matches } = preview;
    const { copyCount, linkCount } = cloneCounts(preview, choices);
    const openMerge = hasOpenMerge(matches, choices, merges);
    const lost = historyLost(matches, choices, merges);
    const relation = tagRelation(tag);
    const endsFollow = relation === 'followed' || relation === 'unavailable';
    const labelOf = (word: HiddenWordForms) => formsLabel(word.forms, userLanguages ?? []);

    /** The result row and its buttons of a "Merge" row. */
    function resolutionOf(match: ClonePreviewMatch) {
        const merge = mergeOf(match, merges);
        return {
            sides: merge && mergeSides(match, merge),
            chosen: merge?.kind,
            busy: false,
            mineLabel: t('wordRelated:mergeQueue.useMine'),
            newLabel: t('wordRelated:mergeQueue.useTag'),
            onChoose: (kind: 'mine' | 'tag') =>
                update((current) => ({
                    merges: { ...current.merges, [match.word.id]: { ownWordId: match.ownWord.id, kind } },
                })),
            manual: (
                <Link
                    to="/merge"
                    search={{ a: match.ownWord.id, b: match.word.id, from: 'clone', tag: tag.id }}
                    className={buttonVariants({
                        size: 'sm',
                        variant: merge?.kind === 'manual' ? 'default' : 'outline',
                        className: 'w-full',
                    })}
                >
                    {merge?.kind === 'manual' ? (
                        <CheckIcon size={14} weight="bold" aria-hidden="true" />
                    ) : (
                        <WrenchIcon size={14} aria-hidden="true" />
                    )}
                    {t(`wordRelated:mergeQueue.${merge?.kind === 'manual' ? 'manualMerged' : 'manualMerge'}`)}
                </Link>
            ),
        };
    }

    function send() {
        cloneTag.mutate(
            { id: tag.id, body: cloneBody(matches, form) },
            {
                onSuccess: ({ tag: clone, wordCount: copied }) => {
                    discard();
                    resolveLoadingToastSuccess(
                        startLoadingToast(t('common:status.saving')),
                        clone
                            ? t('tags:page.toastCloned', { label: clone.label })
                            : t('tags:page.toastWordsCopied', { count: copied }),
                    );
                    // `replace`: the Back button must not return to the review of a clone that is done.
                    if (clone) void navigate({ to: '/tag/$tagId', params: { tagId: clone.id }, replace: true });
                    else void navigate({ to: '/words', replace: true });
                },
                // A refused merge: nothing was stored. Its row loses the choice, and the words are read again.
                onError: (error) => {
                    const wordId = refusedMergeWordId(error);
                    if (!wordId) return;
                    const refused = matches.find((match) => match.word.id === wordId);
                    update((current) => {
                        const { [wordId]: _removed, ...rest } = current.merges;
                        return { merges: rest };
                    });
                    toast.error(
                        t('tags:cloneReview.mergeRefused', { word: refused ? labelOf(refused.word) : '' }),
                    );
                    reload();
                },
            },
        );
    }

    // One column for each language that a word of the list has, in the order of the account.
    const used = new Set(matches.flatMap(({ word, ownWord }) => [...Object.keys(word.forms), ...Object.keys(ownWord.forms)]));
    const languages = initialOrder(accountLanguageOrder(userLanguages ?? []), UI_LANGUAGES.map((language) => language.key))
        .map((key) => UI_LANGUAGES.find((language) => language.key === key)!.label as Lang)
        .filter((language) => used.has(language));

    return (
        <div className="flex flex-col gap-3.5">
            <div className="flex items-center gap-2">
                <Link
                    to="/tag/$tagId"
                    params={{ tagId: tag.id }}
                    aria-label={t('tags:cloneReview.backToTag')}
                    className={buttonVariants({ variant: 'ghost', size: 'icon' })}
                >
                    <ArrowLeftIcon size={17} />
                </Link>
                <span className="hint">{t('tags:cloneReview.backToTag')}</span>
            </div>

            <header className="flex flex-col gap-1">
                <p className="meta break-words">
                    {tag.label} · {t('tags:clone.byAuthor', { username: tag.author.username })}
                </p>
                <h1 className="h1 flex items-center gap-2">
                    <CopyIcon size={22} aria-hidden="true" className="shrink-0 text-primary" />
                    {t('tags:cloneReview.title')}
                </h1>
                <p className="meta">
                    {t('tags:cloneReview.summary', { count: matches.length })}
                </p>
            </header>

            <KeepTagSection
                keepTag={keepTag}
                onKeepTagChange={(next) => update(() => ({ keepTag: next }))}
                visibility={visibility}
                onVisibilityChange={(next) => update(() => ({ visibility: next }))}
                canChooseVisibility={!isDemo}
                layout="columns"
                note={
                    endsFollow && (
                        <div className="flex items-start gap-2 border-t border-(--border) bg-(--warning-soft) px-4 py-2.5 text-sm text-(--warning)">
                            <WarningIcon size={14} weight="bold" className="mt-0.5 shrink-0" />
                            {t('tags:clone.endsFollowNote')}
                        </div>
                    )
                }
            />

            {matches.length === 0 ? (
                <EmptyState title={t('tags:cloneReview.noMatches')} />
            ) : (
                <>
                    {/* One row: the link checkbox at the left (when it applies), the merge hint at the right end. */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                        {keepTag && linkCount > 0 ? (
                            <label className="flex cursor-pointer items-center gap-2 text-sm">
                                <Checkbox
                                    checked={linkMatches}
                                    onCheckedChange={(checked) => update(() => ({ linkMatches: Boolean(checked) }))}
                                />
                                {t('tags:cloneReview.linkMatches', { count: linkCount })}
                            </label>
                        ) : (
                            <span />
                        )}
                        <span className="ml-auto text-xs text-(--muted)">{t('tags:cloneReview.mergeHint')}</span>
                    </div>

                    <ul className="flex flex-col gap-3" data-testid="clone-matches">
                        {matches.map((match) => (
                            <li key={match.word.id} className="card">
                                <CloneMatchCard
                                    match={match}
                                    languages={languages}
                                    userName={user?.name ?? ''}
                                    authorName={tag.author.username}
                                    label={labelOf(match.word)}
                                    choice={choiceOf(match, choices)}
                                    onChoose={(next) =>
                                        update((current) => ({ choices: { ...current.choices, [match.word.id]: next } }))
                                    }
                                    disabledChoices={mergeDisabled(matches, choices, match) ? ['merge'] : undefined}
                                    resolution={resolutionOf(match)}
                                />
                            </li>
                        ))}
                    </ul>
                </>
            )}

            {cloneTag.isError && !refusedMergeWordId(cloneTag.error) && <p className="text-sm text-(--danger)">{t(tagErrorKey(cloneTag.error))}</p>}

            <StickyFooter>
                {matches.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="label-n">{t('tags:cloneReview.setAll')}</span>
                        {CLONE_CHOICES.map((choice) => {
                            const apply = () => update((current) => ({ choices: setAll(matches, choice, current.choices) }));
                            const content = (
                                <>
                                    {choiceIcon(choice, 14)}
                                    {t(`tags:cloneReview.choice.${choice}`)}
                                </>
                            );
                            if (choice !== 'merge') {
                                return (
                                    <Button key={choice} type="button" size="sm" variant="outline" onClick={apply}>
                                        {content}
                                    </Button>
                                );
                            }
                            return (
                                <SplitButton
                                    key={choice}
                                    onClick={apply}
                                    menuLabel={t('tags:cloneReview.setAllMerge.more')}
                                    items={(['mine', 'tag'] as const).map((prefer) => ({
                                        label: t(`tags:cloneReview.setAllMerge.${prefer}`),
                                        icon:
                                            prefer === 'mine' ? (
                                                <UserIcon size={14} aria-hidden="true" />
                                            ) : (
                                                <TagIcon size={14} aria-hidden="true" />
                                            ),
                                        onSelect: () =>
                                            update((current) =>
                                                preferAll(matches, current.choices, current.merges, prefer),
                                            ),
                                    }))}
                                >
                                    {content}
                                </SplitButton>
                            );
                        })}
                    </div>
                )}
                <div className="ml-auto flex items-center gap-2">
                    <Link
                        to="/tag/$tagId"
                        params={{ tagId: tag.id }}
                        onClick={discard}
                        className={buttonVariants({ variant: 'ghost' })}
                    >
                        {t('common:buttons.cancel')}
                    </Link>
                    {/* `isSuccess`: the page is still on screen while the next one loads. */}
                    <Button
                        type="button"
                        onClick={() => (lost > 0 ? setConfirming(true) : send())}
                        disabled={copyCount === 0 || openMerge || cloneTag.isPending || cloneTag.isSuccess}
                    >
                        {t('tags:cloneReview.submit', { count: copyCount })}
                    </Button>
                </div>
            </StickyFooter>

            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={t('tags:cloneReview.confirm.title')}
                description={t('tags:cloneReview.confirm.history', { count: lost })}
                confirmLabel={t('tags:cloneReview.confirm.action')}
                onConfirm={() => {
                    setConfirming(false);
                    send();
                }}
            />
        </div>
    );
}
