/**
 * Stage 2 of `/add-words` (only with "Auto-select"): the part of speech of each word. The words that the
 * dictionary does not have are on top; the learner gives them a part of speech by hand, or drops them.
 * No server call: `resolve` answered the groups of every part of speech.
 * The words are in a grid: 3 columns on a large screen, fewer when a word would wrap.
 */
import { useRef } from 'react';
import { ArrowCounterClockwiseIcon, WarningIcon, XIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DRAFT_PARTS_OF_SPEECH } from '@/features/words/start-from-word/StartFromWord';
import { partOfSpeechLabelKey } from '@/lib/words';
import { cn } from '@/lib/utils';
import type { PartOfSpeech } from '@/ts/enums';
import { AUTO, isNotFound, type IntakeAction } from '../intakeState';
import type { IntakeState } from '../types';
import { useWordColumns } from './useWordColumns';

export function PartOfSpeechStage({ state, dispatch }: { state: IntakeState; dispatch: (action: IntakeAction) => void }) {
    const { t } = useTranslation();
    const notFound = (row: IntakeState['rows'][number]) => isNotFound(row, AUTO);
    // A stable sort: the not-found words first, else the order of the list.
    const rows = [...state.rows].sort((a, b) => Number(notFound(b)) - Number(notFound(a)));
    const name = (value: string) => t(partOfSpeechLabelKey(value as PartOfSpeech));
    const list = useRef<HTMLUListElement>(null);
    const columns = useWordColumns(list);

    return (
        <>
            <section className="flex flex-col gap-3">
                <h2 className="h2">{t('wordRelated:addWordsPage.partOfSpeech.title')}</h2>
                {rows.some(notFound) && <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.partOfSpeech.notFoundHint')}</p>}
                <ul ref={list} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                    {rows.map((row) => {
                        const drop = t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undo' : 'drop'}`);
                        return (
                            <li key={row.id} data-testid="intake-row" className="card flex items-center gap-2 py-1.5 pr-1.5 pl-3">
                                <div data-word-box className="flex min-w-0 flex-1 flex-col items-start gap-1">
                                    <span className={cn('max-w-full break-words font-medium', row.dropped && 'text-(--muted) line-through')}>
                                        <span data-word>{row.text}</span>
                                    </span>
                                    {notFound(row) && (
                                        <span className="t-badge b-unavail">
                                            <WarningIcon size={11} weight="bold" aria-hidden />
                                            {t('wordRelated:addWordsPage.partOfSpeech.notFound')}
                                        </span>
                                    )}
                                </div>
                                {row.dropped ? (
                                    <span className="hint w-33 shrink-0">{t('wordRelated:addWordsPage.partOfSpeech.dropped')}</span>
                                ) : (
                                    <Select<string>
                                        value={row.partOfSpeech ?? null}
                                        onValueChange={(value) => value && dispatch({ type: 'setPartOfSpeech', rowId: row.id, partOfSpeech: value })}
                                    >
                                        <SelectTrigger aria-label={t('wordRelated:addWordsPage.partOfSpeech.select', { word: row.text })} className="w-33 shrink-0">
                                            <SelectValue>
                                                {(value: string | null) => (value ? name(value) : t('wordRelated:addWordsPage.partOfSpeech.choose'))}
                                            </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent alignItemWithTrigger={false}>
                                            {(notFound(row) ? DRAFT_PARTS_OF_SPEECH : (row.resolved?.partsOfSpeech ?? [])).map((value) => (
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
                    })}
                </ul>
            </section>

            <StickyFooter>
                <Button type="button" variant="outline" onClick={() => dispatch({ type: 'goTo', stage: 'paste' })}>
                    {t('wordRelated:addWordsPage.previous')}
                </Button>
                <Button type="button" className="ml-auto" onClick={() => dispatch({ type: 'goTo', stage: 'meaning' })}>
                    {t('wordRelated:addWordsPage.next')}
                </Button>
            </StickyFooter>
        </>
    );
}
