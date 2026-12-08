/**
 * One word of a pasted list that the user already has: the clone review card with Skip, Add or Merge.
 * With Merge the card has the result row; "Use mine" and "Use new" read the draft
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
import { kindSearch, useIntakeKind } from '../intakeKind';
import { draftMergeBody, preferredMerge } from '../rowMerge';
import type { SummaryRow } from '../summary';
import { EkilexMark } from './EkilexMark';
import { TextWordButton } from './TextWordButton';
import { MeaningMark, type MarkedMeaning } from './MeaningMark';

export function HaveRow({
    entry,
    language,
    languages,
    dispatch,
}: {
    entry: SummaryRow;
    /** The list language. */
    language: string;
    languages: Lang[];
    dispatch: (action: IntakeAction) => void;
}) {
    const { t } = useTranslation();
    const kind = useIntakeKind();
    const user = useAuthStore((s) => s.user);
    const match = entry.match!;
    const { merge } = entry;
    // A meaning that the server only guessed between two equal senses is not shown as the meaning of the word.
    const ownMeaning = match.word.meaning?.status === 'inferred_tie' ? null : match.word.meaning;
    const newMeaning = entry.meaning;
    // One text when both words have the same meaning, else each with whose it is.
    const same = ownMeaning && newMeaning && ownMeaning.lemma === newMeaning.lemma && ownMeaning.sense === newMeaning.sense;
    const meanings: MarkedMeaning[] = same
        ? [newMeaning]
        : [
              ...(ownMeaning ? [{ ...ownMeaning, of: t('wordRelated:compare.rowYou') }] : []),
              ...(newMeaning ? [{ ...newMeaning, of: t('wordRelated:addWordsPage.merge.rowNew') }] : []),
          ];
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
            partOfSpeechInHeader
            headerMark={meanings.length > 0 && <MeaningMark word={entry.word} meanings={meanings} language={language} />}
            secondWord={(name, word) => (name === language ? <TextWordButton cardId={entry.row.id}>{word}</TextWordButton> : undefined)}
            secondMarks={entry.fromEkilex ? { Estonian: <EkilexMark /> } : undefined}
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
                mineLabel: t('wordRelated:compare.useMine'),
                newLabel: t('wordRelated:addWordsPage.merge.useNew'),
                onChoose: (kind) => preview.mutate(kind),
                manual: (
                    <Link
                        to="/merge"
                        search={{ a: match.word.id, from: 'list', row: entry.row.id, ...kindSearch(kind) }}
                        className={buttonVariants({ size: 'sm', variant: merge?.kind === 'manual' ? 'default' : 'outline', className: 'w-full' })}
                    >
                        {merge?.kind === 'manual' ? <CheckIcon size={14} weight="bold" aria-hidden /> : <WrenchIcon size={14} aria-hidden />}
                        {t(`wordRelated:compare.${merge?.kind === 'manual' ? 'manualMerged' : 'manualMerge'}`)}
                    </Link>
                ),
            }}
        />
    );
}
