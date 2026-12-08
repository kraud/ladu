/**
 * Stage 3 of `/add-words`: a card for each word with its chosen meaning (`MeaningCard`). A doubtful word is
 * to be confirmed (`ConfirmMark`; "Confirm all" does all, and takes all back when all are confirmed). Each word is in one tab: ready (no mark), to confirm,
 * or not found. "Build words" waits until each doubtful word is confirmed, then asks for the forms (the page
 * makes the call). A word that the dictionary does not have is not saved. A word with 2 or more parts of speech
 * can change it here. Each word has a menu to drop it: a dropped word stays in its tab, grey and struck through,
 * and no tab counts it.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowCounterClockwiseIcon, CheckCircleIcon, ChecksIcon, MagnifyingGlassIcon, WarningIcon, XIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RowMenu } from '@/components/common/RowMenu';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { EmptyState } from '@/components/common/EmptyState';
import { initialOrder } from '@/features/words/review/languageOrder';
import { accountLanguageOrder } from '@/features/words/review/search';
import { UI_LANGUAGES } from '@/lib/language';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import { useAuthStore } from '@/stores/authStore';
import type { PartOfSpeech } from '@/ts/enums';
import { ConfirmMark } from '../components/ConfirmMark';
import { CountTabsList } from '../components/CountTabsList';
import { MeaningCard } from '../components/MeaningCard';
import { AUTO, chosenGroup, formOrigin, isNotFound, meaningTab, needsConfirm, type IntakeAction, type MeaningTab } from '../intakeState';
import { MEANING_MARKS } from '../markLook';
import { showCard } from '../showCard';
import type { GroupProgress } from '../api';
import type { IntakeRow, IntakeState } from '../types';

/** The tabs, in their order. */
const TABS: readonly MeaningTab[] = ['ready', 'check', 'notFound'];
type Tab = MeaningTab;

export function MeaningStage({
    state,
    dispatch,
    pending,
    progress,
    slow,
    failed,
    onBuild,
    focusRequest,
}: {
    state: IntakeState;
    dispatch: (action: IntakeAction) => void;
    pending: boolean;
    /** How far "Build words" is; with 2 or more groups the busy button counts the words. */
    progress?: GroupProgress;
    /** The build has more than 50 rows with Estonian: a line says that it can be slow. */
    slow?: boolean;
    failed: boolean;
    onBuild: () => void;
    /** A tap on a word of the text panel: open the tab of the card of this row, and show the card (`showCard`). */
    focusRequest?: { rowId: string; nonce: number };
}) {
    const { t } = useTranslation();
    const userLanguages = useAuthStore((s) => s.user?.languages);

    const notFound = (row: IntakeRow) => isNotFound(row, state.listPartOfSpeech);
    const toCheck = (row: IntakeRow) => needsConfirm(row, state.listPartOfSpeech);
    // A word that the user completed in Add word is no longer "Not found".
    const unavailable = (row: IntakeRow) => meaningTab(row, state.listPartOfSpeech) === 'notFound';
    // A dropped word stays in its tab, but nothing waits for it and no count has it.
    const matching = {
        ready: state.rows.filter((row) => meaningTab(row, state.listPartOfSpeech) === 'ready'),
        check: state.rows.filter((row) => meaningTab(row, state.listPartOfSpeech) === 'check'),
        notFound: state.rows.filter(unavailable),
    };
    const active = (rows: IntakeRow[]) => rows.filter((row) => !row.dropped);
    const toConfirm = active(matching.check);
    /** The doubtful words that "Build words" waits for. */
    const unconfirmed = toConfirm.filter((row) => !row.confirmed);
    // A guess of the automatic run is not the user's confirmation: "Confirm all" then confirms it.
    const allConfirmed = toConfirm.length > 0 && unconfirmed.length === 0 && !toConfirm.some((row) => row.autoConfirmed);
    const confirm = (rows: IntakeRow[], confirmed: boolean) =>
        dispatch({ type: 'confirm', rowIds: rows.map((row) => row.id), confirmed });
    // The words to confirm (or the guesses of the automatic run) first, else the first tab that has words.
    const [filter, setFilter] = useState<Tab>(() =>
        unconfirmed.length > 0 || toConfirm.some((row) => row.autoConfirmed) ? 'check' : (TABS.find((tab) => matching[tab].length > 0) ?? 'ready'));
    // A tap in the text panel: open the tab that has the card (the effect runs again after the tab changes), then show it.
    const shown = useRef(0);
    useEffect(() => {
        if (!focusRequest || shown.current === focusRequest.nonce) return;
        const row = state.rows.find((candidate) => candidate.id === focusRequest.rowId);
        if (!row) return;
        const tab = meaningTab(row, state.listPartOfSpeech);
        if (tab !== filter) {
            setFilter(tab);
            return;
        }
        shown.current = focusRequest.nonce;
        showCard(row.id);
    }, [focusRequest, filter, state.rows, state.listPartOfSpeech]);
    const tabs = [
        { value: 'ready', label: t('wordRelated:addWordsPage.meaning.ready'), count: active(matching.ready).length, icon: CheckCircleIcon },
        // The words left to confirm, as the tabs of the summary: a check mark when none is left.
        { value: 'check', label: t('wordRelated:addWordsPage.meaning.toConfirm'), count: unconfirmed.length, icon: WarningIcon, checkAtZero: true },
        { value: 'notFound', label: t('wordRelated:addWordsPage.meaning.notFoundOnly'), count: active(matching.notFound).length, icon: MagnifyingGlassIcon },
    ].map((tab) => ({ ...tab, mark: state.mode === 'text' ? MEANING_MARKS[tab.value as Tab] : undefined }));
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

    /** The three-dots button of a word: for now, only "Drop" (the same as on the part of speech stage). */
    const menu = (row: IntakeRow) => (
        <RowMenu
            label={t('wordRelated:addWordsPage.summary.actions', { word: row.text })}
            items={[
                {
                    label: t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undo' : 'drop'}`),
                    icon: row.dropped ? <ArrowCounterClockwiseIcon size={16} weight="bold" aria-hidden /> : <XIcon size={16} weight="bold" aria-hidden />,
                    onSelect: () => dispatch({ type: 'drop', rowId: row.id }),
                },
            ]}
        />
    );

    /** The card of one word. */
    const card = (row: IntakeRow) => {
        const group = chosenGroup(row);
        const found = !notFound(row) && group && row.partOfSpeech;
        return (
            <li
                key={row.id}
                data-testid="intake-row"
                data-intake-row={row.id}
                tabIndex={-1}
                className="card scroll-my-28 overflow-hidden outline-none"
            >
                {found ? (
                    <MeaningCard
                        word={row.text}
                        rowId={row.id}
                        partOfSpeech={row.partOfSpeech!}
                        groups={row.resolved?.groups.filter((g) => g.partOfSpeech === row.partOfSpeech) ?? []}
                        chosen={group}
                        language={state.language}
                        languages={languages}
                        badge={(compact) =>
                            row.dropped ? (
                                // A compact card has no room for the word; the struck-through word says it, and a screen reader hears it.
                                <span className={compact ? 'sr-only' : 'hint'}>{t('wordRelated:addWordsPage.partOfSpeech.dropped')}</span>
                            ) : (
                                toCheck(row) && (
                                    <ConfirmMark
                                        word={row.text}
                                        confirmed={Boolean(row.confirmed)}
                                        guess={row.autoConfirmed}
                                        compact={compact}
                                        onChange={(confirmed) => confirm([row], confirmed)}
                                    />
                                )
                            )
                        }
                        menu={menu(row)}
                        dropped={row.dropped}
                        partsOfSpeech={row.resolved?.partsOfSpeech}
                        onPartOfSpeech={(partOfSpeech) => dispatch({ type: 'setPartOfSpeech', rowId: row.id, partOfSpeech })}
                        origin={(meaning) => formOrigin(row, meaning)}
                        onChoose={(groupId) => dispatch({ type: 'choose', rowId: row.id, groupId })}
                    />
                ) : (
                    <div className="flex items-start gap-3 px-4 py-3">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                            <span className={cn('break-words font-medium', row.dropped && 'text-(--muted) line-through')}>{row.text}</span>
                            {row.partOfSpeech && (
                                <span className="hint">{t(partOfSpeechLabelKey(row.partOfSpeech as PartOfSpeech))}</span>
                            )}
                            {unavailable(row) && !row.dropped && <span className="hint">{t('wordRelated:addWordsPage.meaning.notSaved')}</span>}
                            {row.dropped && <span className="hint">{t('wordRelated:addWordsPage.partOfSpeech.dropped')}</span>}
                        </div>
                        {unavailable(row) && badge(t('wordRelated:addWordsPage.partOfSpeech.notFound'))}
                        {menu(row)}
                    </div>
                )}
            </li>
        );
    };

    return (
        <>
            <section className="flex flex-col gap-3">
                {/* The step list shows the stage; the heading is for a screen reader. */}
                <h2 className="sr-only">{t('wordRelated:addWordsPage.meaning.title')}</h2>
                <Tabs value={filter} onValueChange={(next) => setFilter(next as Tab)}>
                    <CountTabsList tabs={tabs} label={t('wordRelated:addWordsPage.meaning.filter')} />
                    {TABS.map((value) => (
                        <TabsContent key={value} value={value} className="flex flex-col gap-3">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                {/* What the list of the tab holds. */}
                                <p className="min-w-48 flex-1 text-sm text-(--muted)">{t(`wordRelated:addWordsPage.meaning.tabHint.${value}`)}</p>
                                {value === 'check' && toConfirm.length > 0 && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        // A toggle: it takes all back only when all are confirmed. A soft pressed
                                        // look, because "Build words" is the one solid button.
                                        aria-pressed={allConfirmed}
                                        className="ml-auto aria-pressed:border-(--accent-soft2) aria-pressed:bg-(--accent-soft) aria-pressed:text-(--accent-strong)"
                                        onClick={() => confirm(toConfirm, !allConfirmed)}
                                    >
                                        <ChecksIcon weight="bold" />
                                        {t('wordRelated:addWordsPage.meaning.confirmAll')}
                                    </Button>
                                )}
                            </div>
                            {matching[value].length > 0 ? (
                                <ul className="flex flex-col gap-2">{matching[value].map(card)}</ul>
                            ) : (
                                <EmptyState title={t('wordRelated:addWordsPage.summary.empty')} />
                            )}
                        </TabsContent>
                    ))}
                </Tabs>
                {failed && !pending && (
                    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-(--danger)">
                        {t('wordRelated:addWordsPage.meaning.failed')}
                        <Button type="button" variant="outline" size="sm" onClick={onBuild} disabled={unconfirmed.length > 0}>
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
                {/* One block: on a narrow screen the line and the button stay together at the right. */}
                <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                    {unconfirmed.length > 0 && (
                        <span className="text-sm text-(--muted)">
                            {t('wordRelated:addWordsPage.meaning.left', { count: unconfirmed.length })}
                        </span>
                    )}
                    {slow && <span className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.auto.estonianSlow')}</span>}
                    <Button type="button" onClick={onBuild} disabled={pending || unconfirmed.length > 0}>
                        {!pending
                            ? t('wordRelated:addWordsPage.meaning.build')
                            : progress && progress.groups > 1
                              ? t('wordRelated:addWordsPage.meaning.buildingCount', { done: progress.done, total: progress.total })
                              : t('wordRelated:addWordsPage.meaning.building')}
                    </Button>
                </div>
            </StickyFooter>
        </>
    );
}
