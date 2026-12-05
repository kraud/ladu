/**
 * The actions of a word of the list summary that is not ready, as large buttons with the icon above the label
 * (as the choices of the cards of "Existing"): "Complete in Add word" and "Drop" or "Undo". The incomplete
 * and the not-found words use them.
 */
import { Link } from '@tanstack/react-router';
import { ArrowCounterClockwiseIcon, PencilSimpleIcon, XIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@/components/ui/button';
import { partOfSpeechToRouteParam } from '@/lib/words';
import { cn } from '@/lib/utils';
import type { PartOfSpeech } from '@/ts/enums';
import { WORD_ACTION } from './wordAction';

/** Disabled while the word has no part of speech: Add word needs one. */
export function CompleteAction({ rowId, word, partOfSpeech }: { rowId: string; word: string; partOfSpeech: string | undefined }) {
    const { t } = useTranslation();
    const label = t('wordRelated:addWordsPage.complete.completeWord', { word });
    const content = (
        <>
            <PencilSimpleIcon size={18} aria-hidden />
            {t('wordRelated:addWordsPage.complete.button')}
        </>
    );
    return partOfSpeech ? (
        <Link
            to="/addWord/{-$partOfSpeech}"
            params={{ partOfSpeech: partOfSpeechToRouteParam(partOfSpeech as PartOfSpeech) }}
            search={{ intake: rowId }}
            aria-label={label}
            className={cn(buttonVariants({ variant: 'outline' }), WORD_ACTION)}
        >
            {content}
        </Link>
    ) : (
        <Button type="button" variant="outline" className={WORD_ACTION} disabled aria-label={label}>
            {content}
        </Button>
    );
}

export function DropAction({ word, dropped, onClick }: { word: string; dropped: boolean; onClick: () => void }) {
    const { t } = useTranslation();
    return (
        <Button
            type="button"
            variant="outline"
            className={WORD_ACTION}
            aria-label={t(`wordRelated:addWordsPage.partOfSpeech.${dropped ? 'undoWord' : 'dropWord'}`, { word })}
            onClick={onClick}
        >
            {dropped ? <ArrowCounterClockwiseIcon size={18} aria-hidden /> : <XIcon size={18} aria-hidden />}
            {t(`wordRelated:addWordsPage.partOfSpeech.${dropped ? 'undo' : 'drop'}`)}
        </Button>
    );
}
