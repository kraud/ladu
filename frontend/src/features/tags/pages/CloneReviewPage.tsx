/**
 * `/tag/$tagId/clone` — the clone review (.context/plans/word-intake-2-follow-clone.md, FC-12 to
 * FC-14). "Clone" opens it when the tag has words that the user already has; else the clone dialog
 * (`CloneTagDialog`) is enough. One row for each such word, with Skip, Clone or Merge.
 * The other words are not listed: they are always cloned. A sticky footer holds "Set all to", Cancel and
 * the clone button.
 */
import { useState } from 'react';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, CopyIcon, GlobeIcon, LockIcon, TagIcon, WarningIcon } from '@phosphor-icons/react';
import { EmptyState } from '@/components/common/EmptyState';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button, buttonVariants } from '@/components/ui/button';
import { RadioButton } from '@/components/common/RadioButton';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsDemo } from '@/features/demo/hooks';
import { formsLabel } from '@/features/words/formsLabel';
import { initialOrder } from '@/features/words/review/languageOrder';
import { accountLanguageOrder } from '@/features/words/review/search';
import { resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';
import { UI_LANGUAGES } from '@/lib/language';
import { useAuthStore } from '@/stores/authStore';
import { CLONE_CHOICES, choiceOf, cloneBody, cloneCounts, setAll, type CloneChoices } from '../cloneReview';
import { CloneMatchCard, choiceIcon } from '../components/CloneMatchCard';
import { tagRelation } from '../components/TagBadge';
import { tagErrorKey } from '../errors';
import { useClonePreview, useCloneTag, useTag } from '../hooks';
import type { Lang } from '@/ts/enums';
import type { ClonePreview, HiddenWordForms, TagSummary, TagVisibility } from '../types';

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
    const user = useAuthStore((s) => s.user);
    const userLanguages = user?.languages;
    // A demo's copy is always Private (demo-access.md D10 b): the choice is hidden, the default is sent.
    const isDemo = useIsDemo();
    const cloneTag = useCloneTag();

    const [keepTag, setKeepTag] = useState(true);
    const [visibility, setVisibility] = useState<TagVisibility>('Private');
    const [linkMatches, setLinkMatches] = useState(true);
    const [choices, setChoices] = useState<CloneChoices>({});

    const { matches, wordCount } = preview;
    const { copyCount, linkCount } = cloneCounts(preview, choices);
    const relation = tagRelation(tag);
    const endsFollow = relation === 'followed' || relation === 'unavailable';
    const labelOf = (word: HiddenWordForms) => formsLabel(word.forms, userLanguages ?? []);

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
                    {t('tags:cloneReview.summary', {
                        count: wordCount,
                        new: wordCount - matches.length,
                        matched: matches.length,
                    })}
                </p>
            </header>

            {/* Two columns, as the cards below: "Keep the tag" at the left; at the right,
                in a column of half the width, the visibility of the new tag (half of the card). */}
            <section className="card overflow-hidden">
                <div className="flex flex-col sm:flex-row">
                    <div className="flex min-w-0 flex-1 items-center gap-4 p-4">
                        {/* The tag icon: grey while the new tag is not kept, blue when it is. */}
                        <TagIcon
                            size={56}
                            weight="duotone"
                            aria-hidden="true"
                            data-testid="keep-tag-icon"
                            className={`shrink-0 transition-colors ${keepTag ? 'text-primary' : 'text-(--muted)'}`}
                        />
                        <div className="flex min-w-0 flex-col gap-1">
                            <label className="flex cursor-pointer items-center gap-2 text-sm">
                                <Checkbox
                                    checked={keepTag}
                                    onCheckedChange={(checked) => setKeepTag(Boolean(checked))}
                                />
                                {t('tags:clone.keepTag')}
                            </label>
                            <span className="text-xs text-(--muted)">
                                {t(keepTag ? 'tags:clone.keepTagHintOn' : 'tags:clone.keepTagHintOff')}
                            </span>
                        </div>
                    </div>
                    {keepTag && !isDemo && (
                        <div className="flex shrink-0 flex-col gap-2 border-t border-(--border) p-3 sm:w-1/2 sm:border-t-0 sm:border-l">
                            <RadioGroup
                                aria-label={t('tags:clone.visibilityLabel')}
                                className="flex-nowrap gap-2"
                                value={visibility}
                                onValueChange={(next) => setVisibility(next as TagVisibility)}
                            >
                                <RadioButton
                                    value="Private"
                                    label={t('tags:form.visibilityPrivate')}
                                    icon={<LockIcon size={16} aria-hidden="true" />}
                                    className="flex-1"
                                />
                                <RadioButton
                                    value="Public"
                                    label={t('tags:form.visibilityPublic')}
                                    icon={<GlobeIcon size={16} aria-hidden="true" />}
                                    className="flex-1"
                                />
                            </RadioGroup>
                            <p className="text-center text-xs text-(--muted)">
                                {t(`tags:clone.visibilityHint${visibility}`)}
                            </p>
                        </div>
                    )}
                </div>
                {endsFollow && (
                    <div className="flex items-start gap-2 border-t border-(--border) bg-(--warning-soft) px-4 py-2.5 text-sm text-(--warning)">
                        <WarningIcon size={14} weight="bold" className="mt-0.5 shrink-0" />
                        {t('tags:clone.endsFollowNote')}
                    </div>
                )}
            </section>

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
                                    onCheckedChange={(checked) => setLinkMatches(Boolean(checked))}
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
                                    onChoose={(next) => setChoices((current) => ({ ...current, [match.word.id]: next }))}
                                />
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
                                {choiceIcon(choice, 14)}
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
        </div>
    );
}
