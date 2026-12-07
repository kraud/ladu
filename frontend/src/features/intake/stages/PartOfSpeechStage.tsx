/**
 * Stage 2 of `/add-words` (only with "Auto-select"): the part of speech of each word. The words are in one
 * group for each part of speech, under its name; first the words that have none (not in the dictionary:
 * the learner gives them one by hand, or drops them). A word with 2 or more possible parts of speech has a
 * caret button that moves it to another group.
 * No server call: `resolve` answered the groups of every part of speech.
 * Each group is a grid: 3 columns on a large screen, fewer when a word would wrap.
 */
import { useEffect, useId, useRef } from 'react';
import { ArrowCounterClockwiseIcon, WarningIcon, XIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DRAFT_PARTS_OF_SPEECH } from '@/features/words/start-from-word/StartFromWord';
import { partOfSpeechLabelKey } from '@/lib/words';
import { cn } from '@/lib/utils';
import type { PartOfSpeech } from '@/ts/enums';
import { AUTO, isNotFound, type IntakeAction } from '../intakeState';
import type { IntakeRow, IntakeState } from '../types';
import { useWordColumns } from './useWordColumns';
import { markLook } from '../markLook';
import { partOfSpeechColor } from '../partOfSpeechColor';
import { TextWordButton } from '../components/TextWordButton';

export function PartOfSpeechStage({ state, dispatch }: { state: IntakeState; dispatch: (action: IntakeAction) => void }) {
    const { t } = useTranslation();
    const id = useId();
    const notFound = (row: IntakeRow) => isNotFound(row, AUTO);
    const name = (value: string) => t(partOfSpeechLabelKey(value as PartOfSpeech));

    /** The words with no part of speech first, then one group for each part of speech, in the app's order. */
    const order: string[] = ['', ...DRAFT_PARTS_OF_SPEECH];
    for (const { partOfSpeech } of state.rows) if (partOfSpeech && !order.includes(partOfSpeech)) order.push(partOfSpeech);
    const groups = order.flatMap((partOfSpeech) => {
        // A stable sort: the not-found words first, else the order of the list.
        const rows = state.rows
            .filter((row) => (row.partOfSpeech ?? '') === partOfSpeech)
            .sort((a, b) => Number(notFound(b)) - Number(notFound(a)));
        return rows.length > 0 ? [{ partOfSpeech, rows }] : [];
    });

    const container = useRef<HTMLDivElement>(null);
    const columns = useWordColumns(container);

    /** A word that moves to another group is a new element there: give its caret the focus again. */
    const moved = useRef<string>(undefined);
    useEffect(() => {
        if (moved.current === undefined) return;
        const trigger = [...(container.current?.querySelectorAll<HTMLElement>('[data-pos-of]') ?? [])]
            .find((element) => element.dataset.posOf === moved.current);
        moved.current = undefined;
        trigger?.focus({ preventScroll: true });
    });

    const card = (row: IntakeRow) => {
        const drop = t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undo' : 'drop'}`);
        const choices: readonly string[] = notFound(row) ? DRAFT_PARTS_OF_SPEECH : (row.resolved?.partsOfSpeech ?? []);
        return (
            <li
                key={row.id}
                data-testid="intake-row"
                data-intake-row={row.id}
                tabIndex={-1}
                className="card flex scroll-my-28 flex-wrap items-center gap-1 py-1.5 pr-1.5 pl-3 outline-none"
            >
                <div data-word-box className="min-w-0 flex-1">
                    <span className={cn('break-words font-medium', row.dropped && 'text-(--muted) line-through')}>
                        <span data-word><TextWordButton cardId={row.id}>{row.text}</TextWordButton></span>
                    </span>
                </div>
                {/* An icon, so that the word and its buttons keep one line. */}
                {notFound(row) && (
                    <IconTooltip
                        label={t('wordRelated:addWordsPage.partOfSpeech.notFound')}
                        text={t('wordRelated:addWordsPage.partOfSpeech.notFound')}
                        className="size-8 shrink-0 text-(--warning)"
                    >
                        <WarningIcon size={16} weight="bold" aria-hidden />
                    </IconTooltip>
                )}
                {row.dropped && <span className="hint shrink-0">{t('wordRelated:addWordsPage.partOfSpeech.dropped')}</span>}
                {/* One possible part of speech: nothing to change. */}
                {!row.dropped && (choices.length > 1 || !row.partOfSpeech) && (
                    <Select<string>
                        value={row.partOfSpeech ?? null}
                        onValueChange={(value) => {
                            if (!value || value === row.partOfSpeech) return;
                            moved.current = row.id;
                            dispatch({ type: 'setPartOfSpeech', rowId: row.id, partOfSpeech: value });
                        }}
                    >
                        {/* Only the caret: the title of the group says the part of speech. */}
                        <SelectTrigger
                            data-pos-of={row.id}
                            aria-label={t('wordRelated:addWordsPage.partOfSpeech.select', { word: row.text })}
                            className="size-8 shrink-0 cursor-pointer justify-center border-transparent p-0 hover:bg-muted data-[size=default]:h-8"
                        />
                        <SelectContent alignItemWithTrigger={false} align="end">
                            {choices.map((value) => (
                                <SelectItem key={value} value={value}>{name(value)}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
                <Tooltip>
                    <TooltipTrigger
                        render={
                            <button
                                type="button"
                                className="icon-btn shrink-0 cursor-pointer"
                                aria-label={t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undoWord' : 'dropWord'}`, { word: row.text })}
                                onClick={() => dispatch({ type: 'drop', rowId: row.id })}
                            >
                                {row.dropped ? <ArrowCounterClockwiseIcon size={16} weight="bold" aria-hidden /> : <XIcon size={16} weight="bold" aria-hidden />}
                            </button>
                        }
                    />
                    <TooltipContent>{drop}</TooltipContent>
                </Tooltip>
            </li>
        );
    };

    return (
        <>
            <section className="flex flex-col gap-3">
                <h2 className="h2">{t('wordRelated:addWordsPage.partOfSpeech.title')}</h2>
                {state.rows.some(notFound) && (
                    <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.partOfSpeech.notFoundHint')}</p>
                )}
                <div ref={container} className="flex flex-col gap-4">
                    {groups.map(({ partOfSpeech, rows }) => {
                        const headingId = `${id}-${partOfSpeech || 'none'}`;
                        const mark = state.mode === 'text' ? markLook({ color: partOfSpeechColor(partOfSpeech) }) : undefined;
                        return (
                            <div key={partOfSpeech} className="flex flex-col gap-2">
                                <h3 id={headingId} className="text-sm font-semibold">
                                    {/* On the text page, the title has the mark of its words in the text panel. */}
                                    <span className={cn(mark && 'px-1.5 py-0.5', mark?.className)} style={mark?.style}>
                                        {partOfSpeech ? name(partOfSpeech) : t('wordRelated:addWordsPage.partOfSpeech.unassigned')} ({rows.length})
                                    </span>
                                </h3>
                                <ul
                                    aria-labelledby={headingId}
                                    className="grid gap-2"
                                    style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                                >
                                    {rows.map(card)}
                                </ul>
                            </div>
                        );
                    })}
                </div>
            </section>

            <StickyFooter>
                <Button type="button" variant="outline" onClick={() => dispatch({ type: 'goTo', stage: state.mode === 'text' ? 'choose' : 'paste' })}>
                    {t('wordRelated:addWordsPage.previous')}
                </Button>
                <Button type="button" className="ml-auto" onClick={() => dispatch({ type: 'goTo', stage: 'meaning' })}>
                    {t('wordRelated:addWordsPage.next')}
                </Button>
            </StickyFooter>
        </>
    );
}
