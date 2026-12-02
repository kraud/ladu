/**
 * `/tag/$tagId/clone` — the clone review (.context/plans/word-intake-2-follow-clone.md, FC-12 to
 * FC-14). "Clone" opens it when the tag has words that the user already has; else the clone dialog
 * (`CloneTagDialog`) is enough. One row for each such word, with Skip, Clone anyway or Clone and merge.
 * The other words are not listed: they are always cloned. A sticky footer holds "Set all to", Cancel and
 * the clone button.
 */
import { useState } from 'react';
import { getRouteApi, Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, ArrowSquareOutIcon, CopyIcon, WarningIcon } from '@phosphor-icons/react';
import { EmptyState } from '@/components/common/EmptyState';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsDemo } from '@/features/demo/hooks';
import { formsLabel } from '@/features/words/formsLabel';
import { OpenWordDialog } from '@/features/words/review/OpenWordDialog';
import { resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';
import { partOfSpeechLabelKey } from '@/lib/words';
import { useAuthStore } from '@/stores/authStore';
import { CLONE_CHOICES, choiceOf, cloneBody, cloneCounts, setAll, type CloneChoices } from '../cloneReview';
import { tagRelation } from '../components/TagBadge';
import { tagErrorKey } from '../errors';
import { useClonePreview, useCloneTag, useTag } from '../hooks';
import type { ClonePreview, ClonePreviewMatch, HiddenWordForms, TagSummary, TagVisibility } from '../types';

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
    return <CloneReviewForm key={tagId} tag={tagQuery.data} preview={previewQuery.data} />;
}

function CloneReviewForm({ tag, preview }: { tag: TagSummary; preview: ClonePreview }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const router = useRouter();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    // A demo's copy is always Private (demo-access.md D10 b): the choice is hidden, the default is sent.
    const isDemo = useIsDemo();
    const cloneTag = useCloneTag();

    const [keepTag, setKeepTag] = useState(true);
    const [visibility, setVisibility] = useState<TagVisibility>('Private');
    const [linkMatches, setLinkMatches] = useState(true);
    const [choices, setChoices] = useState<CloneChoices>({});
    const [openWord, setOpenWord] = useState<HiddenWordForms | null>(null);

    const { matches, wordCount } = preview;
    const { copyCount, linkCount } = cloneCounts(preview, choices);
    const relation = tagRelation(tag);
    const endsFollow = relation === 'followed' || relation === 'unavailable';
    const labelOf = (word: HiddenWordForms) => formsLabel(word.forms, userLanguages ?? []);

    function openInNewTab(wordId: string) {
        const { href } = router.buildLocation({ to: '/word/$wordId', params: { wordId } });
        window.open(href, '_blank', 'noopener');
    }

    function send() {
        cloneTag.mutate(
            { id: tag.id, body: cloneBody(matches, { keepTag, visibility, linkMatches, choices }) },
            {
                onSuccess: ({ tag: clone, wordCount: copied, mergeCount }) => {
                    resolveLoadingToastSuccess(
                        startLoadingToast(t('common:status.saving')),
                        clone
                            ? t('tags:page.toastCloned', { label: clone.label })
                            : t('tags:page.toastWordsCopied', { count: copied }),
                    );
                    // `replace`: the Back button must not return to the review of a clone that is done.
                    if (mergeCount > 0) {
                        void navigate({ to: '/merge-queue', search: { sourceTag: clone?.id ?? 'none' }, replace: true });
                    } else if (clone) void navigate({ to: '/tag/$tagId', params: { tagId: clone.id }, replace: true });
                    else void navigate({ to: '/words', replace: true });
                },
            },
        );
    }

    const reasonOf = ({ strength }: ClonePreviewMatch) => t(`tags:cloneReview.reason.${strength ?? 'copy'}`);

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
                    {t('tags:cloneReview.summary', {
                        count: wordCount,
                        new: wordCount - matches.length,
                        matched: matches.length,
                    })}
                </p>
            </header>

            <section className="card flex flex-col gap-3 p-4">
                <div className="flex flex-col gap-1">
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox checked={keepTag} onCheckedChange={(checked) => setKeepTag(Boolean(checked))} />
                        {t('tags:clone.keepTag')}
                    </label>
                    <span className="text-xs text-(--muted)">
                        {t(keepTag ? 'tags:clone.keepTagHintOn' : 'tags:clone.keepTagHintOff')}
                    </span>
                </div>
                {keepTag && !isDemo && (
                    <div className="flex flex-col gap-1.5">
                        <span className="label">{t('tags:clone.visibilityLabel')}</span>
                        <RadioGroup
                            aria-label={t('tags:clone.visibilityLabel')}
                            value={visibility}
                            onValueChange={(next) => setVisibility(next as TagVisibility)}
                        >
                            <label className="flex cursor-pointer items-center gap-1.5 text-sm">
                                <RadioGroupItem value="Private" />
                                {t('tags:form.visibilityPrivate')}
                            </label>
                            <label className="flex cursor-pointer items-center gap-1.5 text-sm">
                                <RadioGroupItem value="Public" />
                                {t('tags:form.visibilityPublic')}
                            </label>
                        </RadioGroup>
                        <span className="text-xs text-(--muted)">{t('tags:clone.visibilityHint')}</span>
                    </div>
                )}
                {endsFollow && (
                    <div className="flex items-start gap-2 rounded-md bg-(--warning-soft) px-3 py-2 text-sm text-(--warning)">
                        <WarningIcon size={14} weight="bold" className="mt-0.5 shrink-0" />
                        {t('tags:clone.endsFollowNote')}
                    </div>
                )}
            </section>

            {matches.length === 0 ? (
                <EmptyState title={t('tags:cloneReview.noMatches')} />
            ) : (
                <>
                    <div className="flex flex-col gap-2">
                        <span className="text-xs text-(--muted)">{t('tags:cloneReview.mergeHint')}</span>
                        {keepTag && linkCount > 0 && (
                            <label className="flex cursor-pointer items-center gap-2 text-sm">
                                <Checkbox
                                    checked={linkMatches}
                                    onCheckedChange={(checked) => setLinkMatches(Boolean(checked))}
                                />
                                {t('tags:cloneReview.linkMatches', { count: linkCount })}
                            </label>
                        )}
                    </div>

                    <ul className="card divide-y divide-(--border)" data-testid="clone-matches">
                        {matches.map((match) => (
                            <li key={match.word.id} className="flex flex-col gap-2 px-4 py-3">
                                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                                    <div className="min-w-0 break-words">
                                        <div className="flex flex-wrap items-baseline gap-x-2">
                                            <span className="font-medium">{labelOf(match.word)}</span>
                                            <span className="hint">{t(partOfSpeechLabelKey(match.word.partOfSpeech))}</span>
                                        </div>
                                        <div className="text-[13px] text-(--muted)">{reasonOf(match)}</div>
                                        <div className="text-[13px] text-(--muted)">
                                            {t('tags:cloneReview.ownWord', { word: labelOf(match.ownWord) })}
                                        </div>
                                    </div>
                                    <Button type="button" size="sm" variant="outline" onClick={() => setOpenWord(match.ownWord)}>
                                        <ArrowSquareOutIcon size={14} weight="bold" aria-hidden="true" />
                                        {t('wordRelated:duplicateNote.open')}
                                    </Button>
                                </div>
                                <RadioGroup
                                    aria-label={labelOf(match.word)}
                                    className="gap-x-4 gap-y-2"
                                    value={choiceOf(match, choices)}
                                    onValueChange={(next) =>
                                        setChoices((current) => ({ ...current, [match.word.id]: next as CloneChoices[string] }))
                                    }
                                >
                                    {CLONE_CHOICES.map((choice) => (
                                        <label key={choice} className="flex cursor-pointer items-center gap-1.5 text-sm">
                                            <RadioGroupItem value={choice} />
                                            {t(`tags:cloneReview.choice.${choice}`)}
                                        </label>
                                    ))}
                                </RadioGroup>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            {cloneTag.isError && <p className="text-sm text-(--danger)">{t(tagErrorKey(cloneTag.error))}</p>}

            <StickyFooter>
                {matches.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="label-n">{t('tags:cloneReview.setAll')}</span>
                        {CLONE_CHOICES.map((choice) => (
                            <Button
                                key={choice}
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setChoices(setAll(matches, choice))}
                            >
                                {t(`tags:cloneReview.choice.${choice}`)}
                            </Button>
                        ))}
                    </div>
                )}
                <div className="ml-auto flex items-center gap-2">
                    <Link to="/tag/$tagId" params={{ tagId: tag.id }} className={buttonVariants({ variant: 'ghost' })}>
                        {t('common:buttons.cancel')}
                    </Link>
                    {/* `isSuccess`: the page is still on screen while the next one loads. */}
                    <Button
                        type="button"
                        onClick={send}
                        disabled={copyCount === 0 || cloneTag.isPending || cloneTag.isSuccess}
                    >
                        {t('tags:cloneReview.submit', { count: copyCount })}
                    </Button>
                </div>
            </StickyFooter>

            <OpenWordDialog
                wordId={openWord?.id ?? null}
                label={openWord ? labelOf(openWord) : undefined}
                onClose={() => setOpenWord(null)}
                onOpen={openInNewTab}
            />
        </div>
    );
}
