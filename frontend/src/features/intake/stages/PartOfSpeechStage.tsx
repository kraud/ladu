/**
 * Stage 2 of `/add-words` (only with "Auto-select"): the part of speech of each word. The words that the
 * dictionary does not have are on top; the learner gives them a part of speech by hand, or drops them.
 * No server call: `resolve` answered the groups of every part of speech.
 */
import { WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DRAFT_PARTS_OF_SPEECH } from '@/features/words/start-from-word/StartFromWord';
import { partOfSpeechLabelKey } from '@/lib/words';
import { cn } from '@/lib/utils';
import type { PartOfSpeech } from '@/ts/enums';
import { AUTO, isNotFound, type IntakeAction } from '../intakeState';
import type { IntakeState } from '../types';

export function PartOfSpeechStage({ state, dispatch }: { state: IntakeState; dispatch: (action: IntakeAction) => void }) {
    const { t } = useTranslation();
    const notFound = (row: IntakeState['rows'][number]) => isNotFound(row, AUTO);
    // A stable sort: the not-found words first, else the order of the list.
    const rows = [...state.rows].sort((a, b) => Number(notFound(b)) - Number(notFound(a)));
    const name = (value: string) => t(partOfSpeechLabelKey(value as PartOfSpeech));

    return (
        <>
            <section className="flex flex-col gap-3">
                <h2 className="h2">{t('wordRelated:addWordsPage.partOfSpeech.title')}</h2>
                {rows.some(notFound) && <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.partOfSpeech.notFoundHint')}</p>}
                <ul className="card divide-y divide-(--border)">
                    {rows.map((row) => (
                        <li key={row.id} data-testid="intake-row" className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                            {/* The word and its mark, then the controls: on a narrow screen the controls go under the word. */}
                            <div className="flex min-w-48 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                                <span className={cn('min-w-0 flex-1 break-words font-medium', row.dropped && 'text-(--muted) line-through')}>{row.text}</span>
                                {notFound(row) && (
                                    <span className="t-badge b-unavail">
                                        <WarningIcon size={11} weight="bold" aria-hidden />
                                        {t('wordRelated:addWordsPage.partOfSpeech.notFound')}
                                    </span>
                                )}
                            </div>
                            <div className="ml-auto flex items-center gap-3">
                                {row.dropped ? (
                                    <span className="hint">{t('wordRelated:addWordsPage.partOfSpeech.dropped')}</span>
                                ) : (
                                    <Select<string>
                                        value={row.partOfSpeech ?? null}
                                        onValueChange={(value) => value && dispatch({ type: 'setPartOfSpeech', rowId: row.id, partOfSpeech: value })}
                                    >
                                        <SelectTrigger aria-label={t('wordRelated:addWordsPage.partOfSpeech.select', { word: row.text })} className="min-w-40">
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
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    aria-label={t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undoWord' : 'dropWord'}`, { word: row.text })}
                                    onClick={() => dispatch({ type: 'drop', rowId: row.id })}
                                >
                                    {t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undo' : 'drop'}`)}
                                </Button>
                            </div>
                        </li>
                    ))}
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
