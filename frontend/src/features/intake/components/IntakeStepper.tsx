/**
 * The stages of the `/add-words` wizard, in a row: reached (check), current (filled) and next (outline). A
 * reached stage is a button, back or forward, while nothing before it changed (`reached` of the state). A
 * stage that is not reached is passed with the footer button of the stage before it.
 * When the column is wide enough, the row takes the full width, with a line between two stages: green up to the
 * furthest stage that is reached or current, grey after it. Else the stages wrap, with no lines. The width is the
 * one of the column (a container query), not of the window: next to the docked text panel the column is narrow
 * on a wide window.
 */
import { CheckIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { AUTO, stageIndex } from '../intakeState';
import type { IntakeMode, Stage } from '../types';

export function IntakeStepper({
    stage,
    reached,
    listPartOfSpeech,
    mode,
    disabled,
    onGo,
}: {
    stage: Stage;
    /** The furthest stage that can be opened. */
    reached: Stage;
    listPartOfSpeech: string;
    /** Text mode has the stage "Choose words". */
    mode: IntakeMode;
    /** While a lookup, a build or a save runs. */
    disabled: boolean;
    onGo: (stage: Stage) => void;
}) {
    const { t } = useTranslation();
    // A list with one part of speech has no part-of-speech stage; only a text has "Choose words".
    const stages: Stage[] = [
        'paste',
        ...(mode === 'text' ? (['choose'] as const) : []),
        ...(listPartOfSpeech === AUTO ? (['partOfSpeech'] as const) : []),
        'meaning',
        'summary',
    ];
    const current = stages.indexOf(stage);
    const isOpen = (id: Stage, index: number) => index !== current && (index < current || stageIndex(id) <= stageIndex(reached));

    return (
        <div className="@container">
            <ol
                aria-label={t('wordRelated:addWordsPage.stepsLabel')}
                className="flex flex-wrap items-center gap-x-5 gap-y-2 @min-[640px]:flex-nowrap @min-[640px]:gap-x-3"
            >
                {stages.map((id, index) => {
                    const open = isOpen(id, index);
                    const next = stages[index + 1];
                    const content = (
                        <>
                            <span
                                aria-hidden
                                className={cn(
                                    'grid size-[26px] shrink-0 place-items-center rounded-full border text-xs font-semibold',
                                    open && 'border-transparent bg-(--success-soft) text-(--success)',
                                    index === current && 'border-(--accent) bg-(--accent) text-(--accent-ink)',
                                    !open && index !== current && 'border-(--border) bg-(--surface)',
                                )}
                            >
                                {open ? <CheckIcon size={13} weight="bold" /> : index + 1}
                            </span>
                            {t(`wordRelated:addWordsPage.steps.${id}`)}
                        </>
                    );
                    return (
                        <li
                            key={id}
                            aria-current={index === current ? 'step' : undefined}
                            className={cn(
                                'flex items-center gap-2 text-sm',
                                next && '@min-[640px]:flex-1',
                                open || index === current ? 'text-(--fg)' : 'text-(--muted)',
                                index === current && 'font-semibold',
                            )}
                        >
                            {open ? (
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
                            {next && (
                                // The line to the next stage.
                                <span
                                    aria-hidden
                                    data-testid="step-line"
                                    className={cn(
                                        'ml-1 hidden h-0.5 min-w-6 flex-1 rounded-full @min-[640px]:block',
                                        index + 1 === current || isOpen(next, index + 1) ? 'bg-(--success)' : 'bg-(--border)',
                                    )}
                                />
                            )}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
