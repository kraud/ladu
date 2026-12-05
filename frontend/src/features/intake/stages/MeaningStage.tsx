/**
 * Stage 3 of `/add-words`: a card for each word with its chosen meaning (`MeaningCard`). A doubtful word is
 * marked "Check"; the tabs show all words, those to check, or those not found. "Build words" asks for the
 * forms (the page makes the call). A word that the dictionary does not have is on top and is not saved.
 */
import { useState } from 'react';
import { ListBulletsIcon, MagnifyingGlassIcon, WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { EmptyState } from '@/components/common/EmptyState';
import { initialOrder } from '@/features/words/review/languageOrder';
import { accountLanguageOrder } from '@/features/words/review/search';
import { UI_LANGUAGES } from '@/lib/language';
import { partOfSpeechLabelKey } from '@/lib/words';
import { useAuthStore } from '@/stores/authStore';
import type { PartOfSpeech } from '@/ts/enums';
import { CountTabsList } from '../components/CountTabsList';
import { MeaningCard } from '../components/MeaningCard';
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
    const [filter, setFilter] = useState<'all' | 'check' | 'notFound'>('all');
    const userLanguages = useAuthStore((s) => s.user?.languages);

    const notFound = (row: IntakeRow) => isNotFound(row, state.listPartOfSpeech);
    const toCheck = (row: IntakeRow) =>
        !notFound(row) && row.resolved?.confidenceByPartOfSpeech[row.partOfSpeech ?? ''] === 'check';
    // A word that the user completed in Add word is no longer "Not found".
    const unavailable = (row: IntakeRow) => notFound(row) && !row.completed;
    const kept = state.rows.filter((row) => !row.dropped);
    const matching = { all: kept, check: kept.filter(toCheck), notFound: kept.filter(unavailable) };
    const tabs = [
        { value: 'all', label: t('wordRelated:addWordsPage.meaning.all'), count: matching.all.length, icon: ListBulletsIcon },
        { value: 'check', label: t('wordRelated:addWordsPage.meaning.checkOnly'), count: matching.check.length, icon: WarningIcon },
        { value: 'notFound', label: t('wordRelated:addWordsPage.meaning.notFoundOnly'), count: matching.notFound.length, icon: MagnifyingGlassIcon },
    ];
    // The columns of the tables, in the order of the account.
    const used = [state.language, ...state.targetLanguages];
    const languages = initialOrder(accountLanguageOrder(userLanguages ?? []), UI_LANGUAGES.map((language) => language.key))
        .map((key) => UI_LANGUAGES.find((language) => language.key === key)!.label as string)
        .filter((language) => used.includes(language));

    const badge = (label: string) => (
        <span className="t-badge b-unavail">
            <WarningIcon size={11} weight="bold" aria-hidden />
            {label}
        </span>
    );

    /** The card of one word. */
    const card = (row: IntakeRow) => {
        const group = chosenGroup(row);
        const found = !notFound(row) && group && row.partOfSpeech;
        return (
            <li key={row.id} data-testid="intake-row" className="card overflow-hidden">
                {found ? (
                    <MeaningCard
                        word={row.text}
                        partOfSpeech={row.partOfSpeech!}
                        groups={row.resolved?.groups.filter((g) => g.partOfSpeech === row.partOfSpeech) ?? []}
                        chosen={group}
                        language={state.language}
                        languages={languages}
                        badge={toCheck(row) && badge(t('wordRelated:addWordsPage.meaning.check'))}
                        onChoose={(groupId) => dispatch({ type: 'choose', rowId: row.id, groupId })}
                    />
                ) : (
                    <div className="flex items-start gap-3 px-4 py-3">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="break-words font-medium">{row.text}</span>
                            {row.partOfSpeech && (
                                <span className="hint">{t(partOfSpeechLabelKey(row.partOfSpeech as PartOfSpeech))}</span>
                            )}
                            {unavailable(row) && <span className="hint">{t('wordRelated:addWordsPage.meaning.notSaved')}</span>}
                        </div>
                        {unavailable(row) && badge(t('wordRelated:addWordsPage.partOfSpeech.notFound'))}
                    </div>
                )}
            </li>
        );
    };

    return (
        <>
            <section className="flex flex-col gap-3">
                <h2 className="h2">{t('wordRelated:addWordsPage.meaning.title')}</h2>
                <Tabs value={filter} onValueChange={(next) => setFilter(next as typeof filter)}>
                    <CountTabsList tabs={tabs} label={t('wordRelated:addWordsPage.meaning.filter')} />
                    {(['all', 'check', 'notFound'] as const).map((value) => (
                        <TabsContent key={value} value={value} className="flex flex-col gap-3">
                            {/* What the list of the tab holds. */}
                            <p className="text-sm text-(--muted)">{t(`wordRelated:addWordsPage.meaning.tabHint.${value}`)}</p>
                            {matching[value].length > 0 ? (
                                <ul className="flex flex-col gap-2">
                                    {/* A stable sort: the not-found words first, else the order of the list. */}
                                    {[...matching[value]].sort((a, b) => Number(notFound(b)) - Number(notFound(a))).map(card)}
                                </ul>
                            ) : (
                                <EmptyState title={t('wordRelated:addWordsPage.summary.empty')} />
                            )}
                        </TabsContent>
                    ))}
                </Tabs>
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
