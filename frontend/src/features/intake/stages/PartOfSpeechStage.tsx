/**
 * Stage 2 of `/add-words` (only with "Auto-select"): the part of speech of each word. One tab for each part of
 * speech that has words; first the words that have none (not in the dictionary:
 * the learner gives them one by hand, or drops them). A word with 2 or more possible parts of speech has a
 * caret button that moves it to another tab.
 * No server call: `resolve` answered the groups of every part of speech.
 * The words of a tab are in a grid: 3 columns on a large screen, fewer when a word would wrap.
 */
import { useEffect, useRef, useState } from 'react';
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
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { CountTabsList } from '../components/CountTabsList';
import { showCard } from '../showCard';
import { partOfSpeechColor } from '../partOfSpeechColor';
import { TextWordButton } from '../components/TextWordButton';

export function PartOfSpeechStage({
    state,
    dispatch,
    focusRequest,
}: {
    state: IntakeState;
    dispatch: (action: IntakeAction) => void;
    /** A tap on a word of the text panel: open the tab of the card of this row, and show the card (`showCard`). */
    focusRequest?: { rowId: string; nonce: number };
}) {
    const { t } = useTranslation();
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

    // The open tab: the chosen one while it has words, else the first.
    const [chosen, setChosen] = useState<string>();
    const tab = groups.find((group) => group.partOfSpeech === chosen)?.partOfSpeech ?? groups[0]?.partOfSpeech ?? '';
    // Measure again when the words of the open tab change: another tab, or a word that moves to another part of speech.
    const columns = useWordColumns(container, `${tab}|${state.rows.map((row) => `${row.id}:${row.partOfSpeech ?? ''}`).join(',')}`);
    const tabValue = (partOfSpeech: string) => partOfSpeech || 'none';
    const label = (partOfSpeech: string) =>
        partOfSpeech ? name(partOfSpeech) : t('wordRelated:addWordsPage.partOfSpeech.unassigned');
    // A dropped word stays in its tab, but no count has it (as on the next stages).
    const count = (rows: IntakeRow[]) => rows.filter((row) => !row.dropped).length;

    /** A word that moves to another tab takes its caret away: focus it again there, or the open tab. */
    const moved = useRef<string>(undefined);
    useEffect(() => {
        if (moved.current === undefined) return;
        const element = container.current;
        const trigger = [...(element?.querySelectorAll<HTMLElement>('[data-pos-of]') ?? [])]
            .find((caret) => caret.dataset.posOf === moved.current);
        moved.current = undefined;
        (trigger ?? element?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'))?.focus({ preventScroll: true });
    });

    // A tap in the text panel: open the tab that has the card (the effect runs again after the tab changes), then show it.
    const shown = useRef(0);
    useEffect(() => {
        if (!focusRequest || shown.current === focusRequest.nonce) return;
        const row = state.rows.find((candidate) => candidate.id === focusRequest.rowId);
        if (!row) return;
        if ((row.partOfSpeech ?? '') !== tab) {
            setChosen(row.partOfSpeech ?? '');
            return;
        }
        shown.current = focusRequest.nonce;
        showCard(row.id);
    }, [focusRequest, tab, state.rows]);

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
                            // The tab stays while it has other words; else it follows this one.
                            const left = state.rows.some((other) => other.id !== row.id && (other.partOfSpeech ?? '') === (row.partOfSpeech ?? ''));
                            setChosen(left ? (row.partOfSpeech ?? '') : value);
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
                {/* The step list shows the stage; the heading is for a screen reader. */}
                <h2 className="sr-only">{t('wordRelated:addWordsPage.partOfSpeech.title')}</h2>
                <div ref={container}>
                    <Tabs value={tabValue(tab)} onValueChange={(next) => setChosen(next === 'none' ? '' : String(next))}>
                        <CountTabsList
                            label={t('wordRelated:addWordsPage.partOfSpeech.title')}
                            tabs={groups.map(({ partOfSpeech, rows }) => ({
                                value: tabValue(partOfSpeech),
                                label: label(partOfSpeech),
                                count: count(rows),
                                mark: state.mode === 'text' ? { color: partOfSpeechColor(partOfSpeech) } : undefined,
                            }))}
                        />
                        {groups.map(({ partOfSpeech, rows }) => (
                            <TabsContent key={partOfSpeech} value={tabValue(partOfSpeech)} className="flex flex-col gap-3">
                                {!partOfSpeech && rows.some(notFound) && (
                                    <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.partOfSpeech.notFoundHint')}</p>
                                )}
                                <ul
                                    aria-label={`${label(partOfSpeech)} (${count(rows)})`}
                                    className="grid gap-2"
                                    style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                                >
                                    {rows.map(card)}
                                </ul>
                            </TabsContent>
                        ))}
                    </Tabs>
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
