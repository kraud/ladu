/**
 * Stage 3 of `/add-words`: each word with its chosen meaning and the words in the target languages. A row
 * opens to show the other meanings. A doubtful row is marked "Check". "Build words" asks for the forms
 * (the page makes the call). A word that the dictionary does not have is on top and is not saved.
 */
import { useState } from 'react';
import { CaretDownIcon, CaretUpIcon, WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { senseLine } from '@/features/words/start-from-word/senseText';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import { MeaningPicker } from '../components/MeaningPicker';
import { TargetWords } from '../components/TargetWords';
import { AUTO, chosenGroup, isNotFound, type IntakeAction } from '../intakeState';
import type { IntakeRow, IntakeState } from '../types';

export function MeaningStage({
    state,
    dispatch,
    pending,
    failed,
    onBuild,
}: {
    state: IntakeState;
    dispatch: (action: IntakeAction) => void;
    pending: boolean;
    failed: boolean;
    onBuild: () => void;
}) {
    const { t } = useTranslation();
    const [checkOnly, setCheckOnly] = useState(false);
    const [open, setOpen] = useState<Record<string, boolean>>({});

    const notFound = (row: IntakeRow) => isNotFound(row, state.listPartOfSpeech);
    const toCheck = (row: IntakeRow) =>
        !notFound(row) && row.resolved?.confidenceByPartOfSpeech[row.partOfSpeech ?? ''] === 'check';
    const kept = state.rows.filter((row) => !row.dropped);
    const checkCount = kept.filter(toCheck).length;
    const filtering = checkOnly && checkCount > 0;
    // A stable sort: the not-found words first, else the order of the list.
    const rows = (filtering ? kept.filter(toCheck) : [...kept]).sort((a, b) => Number(notFound(b)) - Number(notFound(a)));

    const badge = (label: string) => (
        <span className="t-badge b-unavail">
            <WarningIcon size={11} weight="bold" aria-hidden />
            {label}
        </span>
    );

    return (
        <>
            <section className="flex flex-col gap-3">
                <h2 className="h2">{t('wordRelated:addWordsPage.meaning.title')}</h2>
                <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.meaning.hint')}</p>
                {checkCount > 0 && (
                    <button type="button" className="chip self-start" aria-pressed={checkOnly} onClick={() => setCheckOnly((on) => !on)}>
                        {t('wordRelated:addWordsPage.meaning.checkOnly', { count: checkCount })}
                    </button>
                )}
                <ul className="card divide-y divide-(--border)">
                    {rows.map((row) => {
                        const group = chosenGroup(row);
                        const groups = row.resolved?.groups.filter((g) => g.partOfSpeech === row.partOfSpeech) ?? [];
                        const isOpen = open[row.id] === true;
                        const missing = notFound(row);
                        return (
                            <li key={row.id} data-testid="intake-row" className="flex flex-col gap-2 px-4 py-3">
                                <div className="flex items-center gap-3">
                                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                                        <span className="break-words font-medium">{group?.source.word ?? row.text}</span>
                                        {row.partOfSpeech && (
                                            <span className="hint">{t(partOfSpeechLabelKey(row.partOfSpeech as PartOfSpeech))}</span>
                                        )}
                                        {toCheck(row) && badge(t('wordRelated:addWordsPage.meaning.check'))}
                                        {missing && !row.completed && (
                                            <>
                                                {badge(t('wordRelated:addWordsPage.partOfSpeech.notFound'))}
                                                <span className="hint">{t('wordRelated:addWordsPage.meaning.notSaved')}</span>
                                            </>
                                        )}
                                    </div>
                                    {!missing && (
                                        <button
                                            type="button"
                                            className="icon-btn"
                                            aria-expanded={isOpen}
                                            aria-label={t(`wordRelated:addWordsPage.meaning.${isOpen ? 'hide' : 'show'}`, { word: row.text })}
                                            onClick={() => setOpen((current) => ({ ...current, [row.id]: !isOpen }))}
                                        >
                                            {isOpen ? <CaretUpIcon size={16} /> : <CaretDownIcon size={16} />}
                                        </button>
                                    )}
                                </div>
                                {!missing && group && !isOpen && (
                                    <>
                                        <span lang="en" className="text-sm text-(--muted)">
                                            {senseLine({ english: group.lemma, sense: group.sense }, state.language)}
                                        </span>
                                        <TargetWords group={group} targetLanguages={state.targetLanguages} />
                                    </>
                                )}
                                {!missing && isOpen && (
                                    <MeaningPicker
                                        word={row.text}
                                        groups={groups}
                                        chosen={row.chosen}
                                        language={state.language}
                                        targetLanguages={state.targetLanguages}
                                        onChoose={(groupId) => dispatch({ type: 'choose', rowId: row.id, groupId })}
                                    />
                                )}
                            </li>
                        );
                    })}
                </ul>
                {failed && !pending && (
                    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-(--danger)">
                        {t('wordRelated:addWordsPage.meaning.failed')}
                        <Button type="button" variant="outline" size="sm" onClick={onBuild}>
                            {t('wordRelated:addWordsPage.paste.retry')}
                        </Button>
                    </div>
                )}
            </section>

            <StickyFooter>
                <Button
                    type="button"
                    variant="outline"
                    onClick={() => dispatch({ type: 'goTo', stage: state.listPartOfSpeech === AUTO ? 'partOfSpeech' : 'paste' })}
                >
                    {t('wordRelated:addWordsPage.previous')}
                </Button>
                <Button type="button" className="ml-auto" onClick={onBuild} disabled={pending}>
                    {pending ? t('wordRelated:addWordsPage.meaning.building') : t('wordRelated:addWordsPage.meaning.build')}
                </Button>
            </StickyFooter>
        </>
    );
}
