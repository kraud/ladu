/**
 * Stage 4 of `/add-words`: what will be saved, what the user already has, and what is incomplete or not
 * found, in one tab each; the tag of the list is above them. "Save N words" (the page makes the call). The save
 * waits until each incomplete and not-found word is completed in Add word, kept as is (incomplete only) or
 * dropped, or the "Dismiss all" tick of its tab is on. A corrected word stays in its tab, marked as ready;
 * one that the user already has goes to "Existing", with a toast that says so.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
    BooksIcon,
    CircleDashedIcon,
    FloppyDiskIcon,
    MagnifyingGlassIcon,
    PencilSimpleIcon,
    PlusCircleIcon,
    PlusIcon,
    ProhibitIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { RadioButton } from '@/components/common/RadioButton';
import { RowMenu } from '@/components/common/RowMenu';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup } from '@/components/ui/radio-group';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { initialOrder } from '@/features/words/review/languageOrder';
import { accountLanguageOrder } from '@/features/words/review/search';
import { UI_LANGUAGES } from '@/lib/language';
import { toastWithAction } from '@/lib/toast';
import { partOfSpeechToRouteParam } from '@/lib/words';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { CountTabsList } from '../components/CountTabsList';
import { kindSearch, useIntakeKind } from '../intakeKind';
import { EkilexMark } from '../components/EkilexMark';
import { HaveRow } from '../components/HaveRow';
import { IncompleteTable, incompleteForms } from '../components/IncompleteTable';
import { FooterTagPicker } from '../components/FooterTagPicker';
import { MeaningMark } from '../components/MeaningMark';
import { NewWordsTable } from '../components/NewWordsTable';
import { NotFoundTable } from '../components/NotFoundTable';
import { SetAllRow } from '../components/SetAllRow';
import type { IntakeAction } from '../intakeState';
import { showCard } from '../showCard';
import { completedForms, summaryTabOf, type Summary, type SummaryRow } from '../summary';
import type { SummaryTab, TagChoice } from '../types';
import { SUMMARY_MARKS } from '../markLook';
import { IconTooltip } from '@/components/common/IconTooltip';
import { useElementWidth } from '@/lib/useElementWidth';
import { useIsMobile } from '@/lib/useMediaQuery';
import { WarningCircleIcon } from '@phosphor-icons/react';

/** The icon of each group, on its tab. */
const GROUP_ICONS = { new: PlusCircleIcon, have: BooksIcon, incomplete: CircleDashedIcon, notFound: MagnifyingGlassIcon };

export function SummaryStage({
    summary,
    language,
    targetLanguages,
    dispatch,
    tag,
    onTagChange,
    labelError,
    linkMatches,
    dismissIncomplete,
    dismissNotFound,
    summaryTab: storedTab,
    choosePartOfSpeech,
    saving,
    onSave,
    focusRequest,
    marked,
}: {
    summary: Summary;
    /** The list language. */
    language: string;
    targetLanguages: string[];
    dispatch: (action: IntakeAction) => void;
    tag: TagChoice;
    onTagChange: (tag: TagChoice) => void;
    labelError?: string;
    linkMatches: boolean;
    dismissIncomplete: boolean;
    dismissNotFound: boolean;
    /** The tab that the user last opened. */
    summaryTab?: SummaryTab;
    /** "Auto-select": the user can give a not-found word its part of speech. */
    choosePartOfSpeech: boolean;
    saving: boolean;
    onSave: () => void;
    /** A tap on a word of the text panel: open the tab of its row, and show the row (`showCard`). */
    focusRequest?: { rowId: string; nonce: number };
    /** The text page: the open tab has the mark of its words in the text panel. */
    marked?: boolean;
}) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const kind = useIntakeKind();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const { fresh, have, incomplete, notFound, rowIds } = summary;
    const phone = useIsMobile();
    // With no room for the sentence, the reason of "Save" is an icon. A width of 0 is unknown.
    const { ref: footer, width: footerWidth } = useElementWidth();
    const short = phone || (footerWidth > 0 && footerWidth < 800);
    // On a phone, with a tag, the tag has its own row, so "Save" fills the other one.
    const wideSave = phone && tag.kind !== 'none';
    /** A corrected word stays in its first tab: "New" has the words that were ready at once. */
    const added = fresh.filter((entry) => !entry.origin);
    const inOrder = <Entry,>(entries: Entry[], idOf: (entry: Entry) => string) =>
        [...entries].sort((a, b) => rowIds.indexOf(idOf(a)) - rowIds.indexOf(idOf(b)));
    const incompleteEntries = inOrder([...incomplete, ...fresh.filter((entry) => entry.origin === 'incomplete')], (entry) => entry.row.id);
    const notFoundEntries = inOrder(
        [...notFound, ...fresh.filter((entry) => entry.origin === 'notFound')],
        (entry) => ('forms' in entry ? entry.row.id : entry.id),
    );
    /** The words of each of those tabs that the user did not drop. */
    const openIncomplete = incomplete.filter((entry) => !entry.row.dropped).length;
    const openNotFound = notFound.filter((row) => !row.dropped).length;
    /** The words that are not finished: not corrected, dropped or dismissed. Their tabs count them. */
    const unfinishedIncomplete = dismissIncomplete ? 0 : openIncomplete;
    const unfinishedNotFound = dismissNotFound ? 0 : openNotFound;
    /** The save waits for them. */
    const left = unfinishedIncomplete + unfinishedNotFound;

    const decided = [...fresh, ...have];
    // A merge saves too: its word goes into one of the user's.
    const saveCount = decided.filter((entry) => entry.decision !== 'skip').length;
    const unresolved = have.filter((entry) => entry.decision === 'merge' && !entry.merge).length;
    /** One column for each language that a word of these rows has, in the order of the account. */
    const columns = (words: SummaryRow['forms'][]) => {
        const used = new Set(words.flatMap((forms) => Object.keys(forms)));
        return initialOrder(accountLanguageOrder(userLanguages ?? []), UI_LANGUAGES.map((language) => language.key))
            .map((key) => UI_LANGUAGES.find((language) => language.key === key)!.label as Lang)
            .filter((language) => used.has(language));
    };
    const freshLanguages = columns(added.map((entry) => entry.forms));
    const languages = columns(have.flatMap((entry) => [entry.forms, entry.match!.word.forms]));
    // A language with a problem has a column too, also with no word.
    const incompleteLanguages = columns(
        incompleteEntries.map((entry) => {
            if ('forms' in entry) return entry.forms;
            if (entry.row.completed) return completedForms(entry.row.completed);
            return { ...(entry.problems as Partial<Record<Lang, string>>), ...incompleteForms(entry, language) };
        }),
    );
    // A not-found row has the pasted word only: the columns are the languages of the list, and those of a
    // completed word.
    const notFoundLanguages = columns([
        Object.fromEntries([language, ...targetLanguages].map((name) => [name, ''])),
        ...notFoundEntries.map((entry) => ('forms' in entry ? entry.forms : entry.completed ? completedForms(entry.completed) : {})),
    ]);
    const skippedOwn = have.filter((entry) => entry.decision === 'skip').length;
    const tagMissing = (tag.kind === 'new' && tag.label.trim() === '') || (tag.kind === 'existing' && !tag.tag);
    /** Why "Save" waits. */
    const waits = tagMissing
        ? t(`wordRelated:addWordsPage.summary.${tag.kind === 'new' ? 'nameTag' : 'chooseTag'}`)
        : left > 0
          ? t('wordRelated:addWordsPage.summary.left', { count: left })
          : unresolved > 0 && t('wordRelated:addWordsPage.merge.left', { count: unresolved });

    /** The tabs, in their order. `words`: what the tab shows; `count`: the number on it. */
    const tabs = [
        { value: 'new', label: t('wordRelated:addWordsPage.summary.new'), words: added.length, count: added.length },
        { value: 'have', label: t('wordRelated:addWordsPage.summary.existing'), words: have.length, count: have.length },
        { value: 'incomplete', label: t('wordRelated:addWordsPage.summary.incomplete'), words: incompleteEntries.length, count: unfinishedIncomplete },
        { value: 'notFound', label: t('wordRelated:addWordsPage.summary.notFound'), words: notFoundEntries.length, count: unfinishedNotFound },
    ] as const;
    // The stored tab while it has words, else the first tab with words. The tab then stays when its words move.
    const [tab, setTab] = useState<SummaryTab>(
        () => (tabs.find((entry) => entry.value === storedTab && entry.words > 0) ?? tabs.find((entry) => entry.words > 0))?.value ?? 'new',
    );
    function openTab(next: SummaryTab) {
        setTab(next);
        dispatch({ type: 'setSaveOptions', options: { summaryTab: next } });
    }

    // A tap in the text panel: open the tab that has the row (the effect runs again after the tab changes), then show it.
    const shown = useRef(0);
    useEffect(() => {
        if (!focusRequest || shown.current === focusRequest.nonce) return;
        const wanted = summaryTabOf(summary).get(focusRequest.rowId);
        if (!wanted) return;
        if (wanted !== tab) {
            setTab(wanted);
            dispatch({ type: 'setSaveOptions', options: { summaryTab: wanted } });
            return;
        }
        shown.current = focusRequest.nonce;
        showCard(focusRequest.rowId);
    }, [focusRequest, tab, summary, dispatch]);

    /** The corrected words that went to "Existing", and that no toast named yet. */
    const moved = have.filter((entry) => entry.origin && !entry.row.movedSeen);
    useEffect(() => {
        if (moved.length === 0) return;
        for (const entry of moved) {
            // The id: React runs an effect twice in development, and one toast is enough.
            toastWithAction(`moved-${entry.row.id}`, t('wordRelated:addWordsPage.summary.moved', { word: entry.word }), {
                label: t('wordRelated:addWordsPage.summary.showExisting'),
                onClick: () => openTab('have'),
            });
        }
        dispatch({ type: 'sawMoves', rowIds: moved.map((entry) => entry.row.id) });
    });

    const sameAsLine = (entry: SummaryRow) =>
        entry.sameAs !== undefined && (
            <span className="flex flex-wrap items-center gap-x-3 text-sm text-(--warning)">
                {t('wordRelated:addWordsPage.summary.sameAs', { word: entry.sameAs })}
                <Button type="button" variant="link" className="h-auto p-0" onClick={() => dispatch({ type: 'goTo', stage: 'meaning' })}>
                    {t('wordRelated:addWordsPage.summary.change')}
                </Button>
            </span>
        );
    /** "Edit": a word that the user completed in Add word, or one with an Estonian word from Ekilex to check. */
    const editable = (entry: SummaryRow) => Boolean(entry.row.completed || entry.fromEkilex);
    const editLink = (entry: SummaryRow) =>
        editable(entry) && (
            <Link
                to="/addWord/{-$partOfSpeech}"
                params={{ partOfSpeech: partOfSpeechToRouteParam(entry.partOfSpeech as PartOfSpeech) }}
                search={{ intake: entry.row.id, ...kindSearch(kind) }}
                aria-label={t('wordRelated:addWordsPage.complete.editWord', { word: entry.word })}
                className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'ml-auto')}
            >
                {t('wordRelated:addWordsPage.complete.edit')}
            </Link>
        );

    /** Of a word kept as is: what is not saved. `undo`: where no button of the word takes the choice back. */
    const keptLine = (entry: SummaryRow, undo = true) =>
        entry.leftOut && (
            <span className="flex flex-wrap items-center gap-x-3 text-sm text-(--warning)">
                {t('wordRelated:addWordsPage.summary.without', {
                    languages: entry.leftOut.map((language) => t(`common:languages.${language.toLowerCase()}`)).join(', '),
                })}
                {undo && (
                    <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0"
                        aria-label={t('wordRelated:addWordsPage.summary.undoKeep', { word: entry.word })}
                        onClick={() => dispatch({ type: 'keepAsIs', rowId: entry.row.id })}
                    >
                        {t('wordRelated:addWordsPage.partOfSpeech.undo')}
                    </Button>
                )}
            </span>
        );

    /** "Edit" of a new word is in the menu of its row, so that the word keeps one line. */
    const editMenu = (entry: SummaryRow) =>
        editable(entry) ? (
            <RowMenu
                label={t('wordRelated:addWordsPage.summary.actions', { word: entry.word })}
                items={[{
                    label: t('wordRelated:addWordsPage.complete.edit'),
                    icon: <PencilSimpleIcon size={16} aria-hidden />,
                    onSelect: () =>
                        void navigate({
                            to: '/addWord/{-$partOfSpeech}',
                            params: { partOfSpeech: partOfSpeechToRouteParam(entry.partOfSpeech as PartOfSpeech) },
                            search: { intake: entry.row.id, ...kindSearch(kind) },
                        }),
                }]}
            />
        ) : undefined;

    /**
     * The line below a new or corrected word: "Same meaning as" with Skip and Add, or what a word kept as is
     * leaves out (no "Undo": its "Keep as is" button takes the choice back).
     */
    const newWordLine = (entry: SummaryRow) => {
        const choose = entry.sameAs !== undefined;
        if (!choose && !entry.leftOut) return null;
        return (
            <>
                {keptLine(entry, false)}
                {sameAsLine(entry)}
                {choose && (
                    <RadioGroup
                        aria-label={t('wordRelated:addWordsPage.summary.choice', { word: entry.word })}
                        className="ml-auto flex-nowrap gap-2"
                        value={entry.decision}
                        onValueChange={(decision) => dispatch({ type: 'decide', rowIds: [entry.row.id], decision: decision as 'add' | 'skip' })}
                    >
                        <RadioButton value="skip" label={t('wordRelated:addWordsPage.summary.skip')} icon={<ProhibitIcon size={16} />} />
                        <RadioButton value="add" label={t('wordRelated:addWordsPage.summary.add')} icon={<PlusIcon size={16} />} />
                    </RadioGroup>
                )}
            </>
        );
    };

    /** The tick of a tab: it leaves all words of that tab out of the save. */
    const dismissAll = (field: 'dismissIncomplete' | 'dismissNotFound', checked: boolean) => (
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-(--fg)">
            <Checkbox
                checked={checked}
                onCheckedChange={(next) => dispatch({ type: 'setSaveOptions', options: { [field]: Boolean(next) } })}
            />
            {t('wordRelated:addWordsPage.summary.dismissAll')}
        </label>
    );

    /** The card of a tab, or its empty text. */
    const panel = (count: number, content: ReactNode) =>
        count > 0 ? <div className="card overflow-hidden">{content}</div> : <EmptyState title={t('wordRelated:addWordsPage.summary.empty')} />;

    return (
        <>
            <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
                {/* The step list shows the stage; the heading is for a screen reader. */}
                <h2 className="sr-only">{t('wordRelated:addWordsPage.steps.summary')}</h2>
                <Tabs value={tab} onValueChange={(next) => openTab(next as SummaryTab)}>
                    <CountTabsList checkAtZero tabs={tabs.map((entry) => ({ ...entry, icon: GROUP_ICONS[entry.value], mark: marked ? SUMMARY_MARKS[entry.value] : undefined }))} />
                    <TabsContent value="new">
                        {panel(
                            added.length,
                            <NewWordsTable
                                entries={added.map((entry) => ({
                                    ...entry,
                                    meaningMark: entry.meaning && (
                                        <MeaningMark word={entry.word} meanings={[entry.meaning]} language={language} />
                                    ),
                                    menu: editMenu(entry),
                                    notes: entry.fromEkilex ? { Estonian: <EkilexMark /> } : undefined,
                                }))}
                                language={language}
                                languages={freshLanguages}
                                line={newWordLine}
                            />,
                        )}
                    </TabsContent>
                    <TabsContent value="have">
                        {panel(
                            have.length,
                            <ul>
                                <li className="border-b border-(--border)">
                                    <SetAllRow have={have} dispatch={dispatch} />
                                </li>
                                {have.map((entry) => (
                                    <li
                                        key={entry.row.id}
                                        data-testid="summary-row"
                                        data-intake-row={entry.row.id}
                                        tabIndex={-1}
                                        className="scroll-my-28 border-(--border-strong) outline-none not-last:border-b-2"
                                    >
                                        <HaveRow entry={entry} language={language} languages={languages} dispatch={dispatch} />
                                        {/* Only when there is something to say about the word, or to open. */}
                                        {(editable(entry) || entry.leftOut || entry.sameAs !== undefined || entry.mergeTaken) && (
                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-(--border) px-4 py-2">
                                                {keptLine(entry)}
                                                {sameAsLine(entry)}
                                                {entry.mergeTaken && <span className="hint">{t('wordRelated:addWordsPage.merge.taken')}</span>}
                                                {editLink(entry)}
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>,
                        )}
                    </TabsContent>
                    <TabsContent value="incomplete">
                        {panel(
                            incompleteEntries.length,
                            <IncompleteTable
                                entries={incompleteEntries}
                                language={language}
                                languages={incompleteLanguages}
                                dismissed={dismissIncomplete}
                                dismissAll={openIncomplete > 0 && dismissAll('dismissIncomplete', dismissIncomplete)}
                                note={newWordLine}
                                dispatch={dispatch}
                            />,
                        )}
                    </TabsContent>
                    <TabsContent value="notFound">
                        {panel(
                            notFoundEntries.length,
                            <NotFoundTable
                                entries={notFoundEntries}
                                language={language}
                                languages={notFoundLanguages}
                                choosePartOfSpeech={choosePartOfSpeech}
                                dismissed={dismissNotFound}
                                dismissAll={openNotFound > 0 && dismissAll('dismissNotFound', dismissNotFound)}
                                note={newWordLine}
                                dispatch={dispatch}
                            />,
                        )}
                    </TabsContent>
                </Tabs>
            </fieldset>

            <StickyFooter>
                <div ref={footer} className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 max-sm:-mx-2 max-sm:w-[calc(100%+1rem)] max-sm:gap-x-1.5">
                    <FooterTagPicker
                        choice={tag}
                        onChange={onTagChange}
                        labelError={labelError}
                        link={skippedOwn > 0
                            ? { checked: linkMatches, onChange: (checked) => dispatch({ type: 'setSaveOptions', options: { linkMatches: checked } }) }
                            : undefined}
                        disabled={saving}
                        phone={phone}
                    />
                    <div className={cn('ml-auto flex items-center justify-end gap-1 sm:gap-2', wideSave && 'w-full')}>
                        {/* One reason at a time: first what the tag needs, then the words. */}
                        {waits &&
                            (short ? (
                                <IconTooltip
                                    label={waits}
                                    text={waits}
                                    // At the right of a wide "Save", under the hint icon of the tag.
                                    className={cn('size-8 shrink-0 text-(--warning) max-sm:w-7', wideSave && 'order-last')}
                                >
                                    <WarningCircleIcon size={18} aria-hidden />
                                </IconTooltip>
                            ) : (
                                <span className="text-sm text-(--muted)">{waits}</span>
                            ))}
                        <Button type="button" className={cn(wideSave && 'flex-1')} disabled={saveCount === 0 || left > 0 || unresolved > 0 || tagMissing || saving} onClick={onSave}>
                            <FloppyDiskIcon weight="bold" />
                            {t('wordRelated:addWordsPage.summary.save', { count: saveCount })}
                        </Button>
                    </div>
                </div>
            </StickyFooter>
        </>
    );
}
