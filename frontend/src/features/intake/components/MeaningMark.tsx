/**
 * Next to a word of the list summary: an icon whose tooltip gives the meaning of the word, written as on the
 * meaning stage. Without it the user had to go back to that stage to read it. A card of "Existing" has one
 * icon for its two words: with two meanings, each one says whose it is.
 */
import { BookOpenTextIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';
import { senseLine } from '@/features/words/start-from-word/senseText';

export interface MarkedMeaning {
    /** Whose meaning it is, "(You)" or "(New)"; none when there is nothing to tell apart. */
    of?: string;
    lemma: string;
    sense: string;
}

export function MeaningMark({
    word,
    meanings,
    language,
}: {
    /** For the name of the button. */
    word: string;
    meanings: MarkedMeaning[];
    /** The list language: for an English list the meaning is shown without the English word. */
    language: string;
}) {
    const { t } = useTranslation();
    return (
        // The padding makes the target of a finger larger than the icon.
        <IconTooltip
            label={t('wordRelated:addWordsPage.meaning.group', { word })}
            text={meanings.map(({ of, lemma, sense }) => (
                <span key={of ?? ''} className="block">
                    {of && `${of} `}
                    <span className="italic">“{senseLine({ english: lemma, sense }, language) || lemma}”</span>
                </span>
            ))}
            className="-m-1.5 p-1.5 align-middle text-(--muted) hover:text-foreground"
        >
            <BookOpenTextIcon size={16} aria-hidden />
        </IconTooltip>
    );
}
