/**
 * The mark of a doubtful word on the meaning stage: a button that confirms the chosen meaning. Not
 * confirmed, it is grey as a disabled mark; confirmed, it is green. A second press takes the
 * confirmation back.
 */
import { CheckIcon, CircleDashedIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export function ConfirmMark({
    word,
    confirmed,
    compact,
    onChange,
}: {
    word: string;
    confirmed: boolean;
    /** Only the icon, with the state as the title: for a card with no room for the text. */
    compact?: boolean;
    onChange: (confirmed: boolean) => void;
}) {
    const { t } = useTranslation();
    const state = t(`wordRelated:addWordsPage.meaning.${confirmed ? 'confirmed' : 'unconfirmed'}`);
    return (
        <button
            type="button"
            // The badge colours of a tag: green (as "followed") and grey (as "mine").
            className={cn('t-badge cursor-pointer border-0 max-[920px]:h-7', confirmed ? 'b-followed' : 'b-mine')}
            aria-label={`${state}: ${word}`}
            title={compact ? state : undefined}
            onClick={() => onChange(!confirmed)}
        >
            {confirmed ? <CheckIcon size={11} weight="bold" aria-hidden /> : <CircleDashedIcon size={11} weight="bold" aria-hidden />}
            {!compact && state}
        </button>
    );
}
