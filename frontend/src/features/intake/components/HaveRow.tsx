/**
 * One word of a pasted list that the user already has: the clone review card with Skip, Add or Merge.
 * With Merge the card has the result row of the merge queue; "Use mine" and "Use new" read the draft
 * preview first, so the choice covers every translation of both words.
 */
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CheckIcon, PlusIcon, ProhibitIcon, WrenchIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { buttonVariants } from '@/components/ui/button';
import { CloneMatchCard, choiceIcon } from '@/features/tags/components/CloneMatchCard';
import { previewDraftMerge } from '@/features/words/api';
import { formsLabel } from '@/features/words/formsLabel';
import { useAuthStore } from '@/stores/authStore';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import type { IntakeAction } from '../intakeState';
import { draftMergeBody, preferredMerge } from '../rowMerge';
import type { SummaryRow } from '../summary';

export function HaveRow({
    entry,
    languages,
    dispatch,
}: {
    entry: SummaryRow;
    languages: Lang[];
    dispatch: (action: IntakeAction) => void;
}) {
    const { t } = useTranslation();
    const user = useAuthStore((s) => s.user);
    const match = entry.match!;
    const { merge } = entry;
    const preview = useMutation({
        mutationFn: async (prefer: 'mine' | 'tag') =>
            preferredMerge(match.word.id, await previewDraftMerge(draftMergeBody(entry)), prefer, user?.languages ?? []),
        onSuccess: (next) => dispatch({ type: 'setMerge', rowId: entry.row.id, version: entry.row.version, merge: next }),
        onError: () => toast.error(t('wordRelated:addWordsPage.merge.previewFailed')),
    });

    return (
        <CloneMatchCard
            match={{
                word: { id: entry.row.id, partOfSpeech: entry.partOfSpeech as PartOfSpeech, forms: entry.forms },
                ownWord: match.word,
                reason: 'match',
                strength: match.strength,
            }}
            languages={languages}
            userName={user?.name ?? ''}
            authorName={user?.name ?? ''}
            label={t('wordRelated:addWordsPage.summary.choice', { word: entry.word })}
            choice={entry.decision === 'add' ? 'clone' : entry.decision}
            onChoose={(next) => dispatch({ type: 'decide', rowIds: [entry.row.id], decision: next === 'clone' ? 'add' : next })}
            secondUnsaved
            disabledChoices={entry.mergeTaken ? ['merge'] : undefined}
            texts={{
                choice: {
                    skip: t('wordRelated:addWordsPage.summary.skip'),
                    clone: t('wordRelated:addWordsPage.summary.add'),
                    merge: t('tags:cloneReview.choice.merge'),
                },
                hint: {
                    skip: t('wordRelated:addWordsPage.merge.hintSkip'),
                    clone: t('wordRelated:addWordsPage.merge.hintAdd'),
                    merge: t('wordRelated:addWordsPage.merge.hintMerge'),
                },
                icon: { skip: <ProhibitIcon size={18} aria-hidden />, clone: <PlusIcon size={18} aria-hidden />, merge: choiceIcon('merge') },
                secondLabel: t('wordRelated:addWordsPage.merge.rowNew'),
                secondFullLabel: `${t('wordRelated:addWordsPage.merge.newVersion')}: ${formsLabel(entry.forms, user?.languages ?? [])}`,
            }}
            resolution={{
                sides: merge?.choices.languages,
                chosen: merge?.kind,
                busy: preview.isPending,
                mineLabel: t('wordRelated:mergeQueue.useMine'),
                newLabel: t('wordRelated:addWordsPage.merge.useNew'),
                onChoose: (kind) => preview.mutate(kind),
                manual: (
                    <Link
                        to="/merge"
                        search={{ a: match.word.id, from: 'list', row: entry.row.id }}
                        className={buttonVariants({ size: 'sm', variant: merge?.kind === 'manual' ? 'default' : 'outline', className: 'w-full' })}
                    >
                        {merge?.kind === 'manual' ? <CheckIcon size={14} weight="bold" aria-hidden /> : <WrenchIcon size={14} aria-hidden />}
                        {t(`wordRelated:mergeQueue.${merge?.kind === 'manual' ? 'manualMerged' : 'manualMerge'}`)}
                    </Link>
                ),
            }}
        />
    );
}
