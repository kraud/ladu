/**
 * The "Hidden" tab of a followed tag (.context/plans/word-intake-2-follow-clone.md, FC-8): the words
 * that Ladu does not show in the user's lists, each with the reason and the user's own word. A match
 * has "Show anyway"; a copy has no such button. Below them, the words shown anyway have "Hide again".
 * "Open my word" asks first, then opens the word in a new tab, as the duplicate note does.
 */
import { useState, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ArrowSquareOutIcon, EyeIcon, EyeSlashIcon } from '@phosphor-icons/react';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { wordErrorKey } from '@/features/words/errors';
import { formsLabel } from '@/features/words/formsLabel';
import { OpenWordDialog } from '@/features/words/review/OpenWordDialog';
import { partOfSpeechLabelKey } from '@/lib/words';
import { useAuthStore } from '@/stores/authStore';
import { useHideWordAgain, useRevealWord } from '../hooks';
import type { HiddenWordForms, HiddenWordsResponse } from '../types';

export interface HiddenWordsPanelProps {
    /** `undefined` while the list loads, or when it failed. */
    data?: HiddenWordsResponse;
    isError: boolean;
    onRetry: () => void;
}

export function HiddenWordsPanel({ data, isError, onRetry }: HiddenWordsPanelProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const reveal = useRevealWord();
    const hideAgain = useHideWordAgain();
    const [openWord, setOpenWord] = useState<HiddenWordForms | null>(null);

    const labelOf = (word: HiddenWordForms) => formsLabel(word.forms, userLanguages ?? []);
    const showError = (error: unknown) => toast.error(t(wordErrorKey(error)));

    function openInNewTab(wordId: string) {
        const { href } = router.buildLocation({ to: '/word/$wordId', params: { wordId } });
        window.open(href, '_blank', 'noopener');
    }

    const openButton = (word: HiddenWordForms) => (
        <Button type="button" size="sm" variant="outline" onClick={() => setOpenWord(word)}>
            <ArrowSquareOutIcon size={14} weight="bold" aria-hidden="true" />
            {t('wordRelated:duplicateNote.open')}
        </Button>
    );

    const row = (word: HiddenWordForms, reason: string | null, actions: ReactNode) => (
        <li key={word.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-0 break-words">
                <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{labelOf(word)}</span>
                    <span className="hint">{t(partOfSpeechLabelKey(word.partOfSpeech))}</span>
                </div>
                {reason && <div className="text-[13px] text-(--muted)">{reason}</div>}
            </div>
            <div className="flex flex-wrap gap-2">{actions}</div>
        </li>
    );

    if (isError) {
        return (
            <EmptyState
                title={t('tags:hidden.loadFailed')}
                action={
                    <Button type="button" size="sm" variant="outline" onClick={onRetry}>
                        {t('tags:hidden.retry')}
                    </Button>
                }
            />
        );
    }

    if (!data) {
        return (
            <div className="card flex flex-col gap-3 p-4" aria-busy="true">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-3.5">
            {data.hidden.length === 0 ? (
                <EmptyState title={t('tags:hidden.empty')} />
            ) : (
                <ul className="card divide-y divide-(--border)" data-testid="hidden-words">
                    {data.hidden.map(({ word, reason, ownWord }) =>
                        row(
                            word,
                            t(reason === 'copy' ? 'tags:hidden.copyReason' : 'tags:hidden.matchReason', { word: labelOf(ownWord) }),
                            <>
                                {openButton(ownWord)}
                                {reason === 'match' && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={reveal.isPending && reveal.variables === word.id}
                                        onClick={() => reveal.mutate(word.id, { onError: showError })}
                                    >
                                        <EyeIcon size={14} weight="bold" aria-hidden="true" />
                                        {t('tags:hidden.showAnyway')}
                                    </Button>
                                )}
                            </>,
                        ),
                    )}
                </ul>
            )}
            {data.shownAnyway.length > 0 && (
                <section className="flex flex-col gap-2">
                    <h2 className="h3">{t('tags:hidden.shownTitle')}</h2>
                    <ul className="card divide-y divide-(--border)" data-testid="shown-anyway">
                        {data.shownAnyway.map(({ word, ownWord }) =>
                            row(
                                word,
                                ownWord ? t('tags:hidden.matchReason', { word: labelOf(ownWord) }) : null,
                                <>
                                    {ownWord && openButton(ownWord)}
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={hideAgain.isPending && hideAgain.variables === word.id}
                                        onClick={() => hideAgain.mutate(word.id, { onError: showError })}
                                    >
                                        <EyeSlashIcon size={14} weight="bold" aria-hidden="true" />
                                        {t('tags:hidden.hideAgain')}
                                    </Button>
                                </>,
                            ),
                        )}
                    </ul>
                </section>
            )}
            <OpenWordDialog
                wordId={openWord?.id ?? null}
                label={openWord ? labelOf(openWord) : undefined}
                onClose={() => setOpenWord(null)}
                onOpen={openInNewTab}
            />
        </div>
    );
}
