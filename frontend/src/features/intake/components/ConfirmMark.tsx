/**
 * The mark of a doubtful word on the meaning stage: a button that confirms the chosen meaning. Not
 * confirmed, it is grey as a disabled mark; confirmed, it is green. A second press takes the
 * confirmation back. A meaning that the automatic run confirmed is a "Guess" (warning colours): a press
 * makes it the user's confirmation.
 */
import { CheckIcon, CircleDashedIcon, QuestionIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export function ConfirmMark({
    word,
    confirmed,
    guess,
    compact,
    onChange,
}: {
    word: string;
    confirmed: boolean;
    /** The automatic run confirmed it (`autoConfirmed`): nobody looked at it. */
    guess?: boolean;
    /** Only the icon, with the state as the title: for a card with no room for the text. */
    compact?: boolean;
    onChange: (confirmed: boolean) => void;
}) {
    const { t } = useTranslation();
    const isGuess = confirmed && guess;
    const state = isGuess
        ? t('wordRelated:addWordsPage.auto.guessShort')
        : t(`wordRelated:addWordsPage.meaning.${confirmed ? 'confirmed' : 'unconfirmed'}`);
    const Icon = isGuess ? QuestionIcon : confirmed ? CheckIcon : CircleDashedIcon;
    return (
        <button
            type="button"
            // The badge colours of a tag: green (as "followed"), grey (as "mine"), and the warning colours for a guess.
            className={cn('t-badge cursor-pointer border-0 max-[920px]:h-7', isGuess ? 'b-unavail' : confirmed ? 'b-followed' : 'b-mine')}
            aria-label={`${state}: ${word}`}
            title={compact ? state : undefined}
            onClick={() => onChange(isGuess || !confirmed)}
        >
            <Icon size={11} weight="bold" aria-hidden />
            {!compact && state}
        </button>
    );
}
