/** The stages of the `/add-words` wizard, in a row: done (check), current (filled) and next (outline). */
import { CheckIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { AUTO } from '../intakeState';
import type { Stage } from '../types';

export function IntakeStepper({ stage, listPartOfSpeech }: { stage: Stage; listPartOfSpeech: string }) {
    const { t } = useTranslation();
    // A list with one part of speech has no part-of-speech stage.
    const stages: Stage[] = listPartOfSpeech === AUTO ? ['paste', 'partOfSpeech', 'meaning', 'summary'] : ['paste', 'meaning', 'summary'];
    const current = stages.indexOf(stage);

    return (
        <ol aria-label={t('wordRelated:addWordsPage.stepsLabel')} className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {stages.map((id, index) => (
                <li
                    key={id}
                    aria-current={index === current ? 'step' : undefined}
                    className={cn('flex items-center gap-2 text-sm', index > current ? 'text-(--muted)' : 'text-(--fg)', index === current && 'font-semibold')}
                >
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
                </li>
            ))}
        </ol>
    );
}
