/**
 * The stages of the `/add-words` wizard, in a row: done (check), current (filled) and next (outline). A done
 * stage is a button that goes back to it. A later stage is not: the footer button of a stage does its work.
 */
import { CheckIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { AUTO } from '../intakeState';
import type { Stage } from '../types';

export function IntakeStepper({
    stage,
    listPartOfSpeech,
    disabled,
    onGo,
}: {
    stage: Stage;
    listPartOfSpeech: string;
    /** While a lookup, a build or a save runs. */
    disabled: boolean;
    onGo: (stage: Stage) => void;
}) {
    const { t } = useTranslation();
    // A list with one part of speech has no part-of-speech stage.
    const stages: Stage[] = listPartOfSpeech === AUTO ? ['paste', 'partOfSpeech', 'meaning', 'summary'] : ['paste', 'meaning', 'summary'];
    const current = stages.indexOf(stage);

    return (
        <ol aria-label={t('wordRelated:addWordsPage.stepsLabel')} className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {stages.map((id, index) => {
                const content = (
                    <>
                        <span
                            aria-hidden
                            className={cn(
                                'grid size-[26px] shrink-0 place-items-center rounded-full border text-xs font-semibold',
                                index < current && 'border-transparent bg-(--success-soft) text-(--success)',
                                index === current && 'border-(--accent) bg-(--accent) text-(--accent-ink)',
                                index > current && 'border-(--border) bg-(--surface)',
                            )}
                        >
                            {index < current ? <CheckIcon size={13} weight="bold" /> : index + 1}
                        </span>
                        {t(`wordRelated:addWordsPage.steps.${id}`)}
                    </>
                );
                return (
                    <li
                        key={id}
                        aria-current={index === current ? 'step' : undefined}
                        className={cn('flex items-center gap-2 text-sm', index > current ? 'text-(--muted)' : 'text-(--fg)', index === current && 'font-semibold')}
                    >
                        {index < current ? (
                            <button
                                type="button"
                                className="flex cursor-pointer items-center gap-2 rounded-full outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none"
                                disabled={disabled}
                                onClick={() => onGo(id)}
                            >
                                {content}
                            </button>
                        ) : (
                            content
                        )}
                    </li>
                );
            })}
        </ol>
    );
}
