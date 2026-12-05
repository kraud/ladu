/**
 * Stage 4 of `/add-words`: what will be saved, what the user already has, and what is incomplete or not
 * found, in one tab each; the tag of the list is above them. "Save N words" (the page makes the call). The save
 * waits until each incomplete and not-found word is completed in Add word, kept as is (incomplete only) or
 * dropped, or the "Dismiss" tick of its tab is on.
 */
import { useState, type ReactNode } from 'react';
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
import { partOfSpeechToRouteParam } from '@/lib/words';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { CountTabsList } from '../components/CountTabsList';
import { EkilexMark } from '../components/EkilexMark';
import { HaveRow } from '../components/HaveRow';
import { IncompleteTable, incompleteForms } from '../components/IncompleteTable';
import { IntakeTagPicker } from '../components/IntakeTagPicker';
import { MeaningMark } from '../components/MeaningMark';
import { NewWordsTable } from '../components/NewWordsTable';
import { NotFoundTable } from '../components/NotFoundTable';
import type { IntakeAction } from '../intakeState';
import type { Summary, SummaryRow } from '../summary';
import type { SummaryTab, TagChoice } from '../types';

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
}) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const { fresh, have, incomplete, notFound } = summary;
    /** The words of each of those tabs that the user did not drop. */
    const openIncomplete = incomplete.filter((entry) => !entry.row.dropped).length;
    const openNotFound = notFound.filter((row) => !row.dropped).length;
    /** The words that the user must still drop (or dismiss) before the save. */
    const left = (dismissIncomplete ? 0 : openIncomplete) + (dismissNotFound ? 0 : openNotFound);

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
    const freshLanguages = columns(fresh.map((entry) => entry.forms));
    const languages = columns(have.flatMap((entry) => [entry.forms, entry.match!.word.forms]));
    // A language with a problem has a column too, also with no word.
    const incompleteLanguages = columns(
        incomplete.map((entry) => ({ ...(entry.problems as Partial<Record<Lang, string>>), ...incompleteForms(entry, language) })),
    );
    // No word of a not-found row but the pasted one: the columns are the languages of the list.
    const notFoundLanguages = columns([Object.fromEntries([language, ...targetLanguages].map((name) => [name, '']))]);
    /** "Set all to": Merge goes to one row for each own word (`summarize` keeps it so). */
    const setAll = (decision: 'add' | 'skip' | 'merge') =>
        dispatch({ type: 'decide', rowIds: have.map((entry) => entry.row.id), decision });
    const skippedOwn = have.filter((entry) => entry.decision === 'skip').length;
    const tagMissing = (tag.kind === 'new' && tag.label.trim() === '') || (tag.kind === 'existing' && !tag.tag);
    /** Why "Save" waits. */
    const waits = tagMissing
        ? t(`wordRelated:addWordsPage.summary.${tag.kind === 'new' ? 'nameTag' : 'chooseTag'}`)
        : left > 0
          ? t('wordRelated:addWordsPage.summary.left', { count: left })
          : unresolved > 0 && t('wordRelated:addWordsPage.merge.left', { count: unresolved });

    /** The tabs, in their order. */
    const tabs = [
        { value: 'new', label: t('wordRelated:addWordsPage.summary.new'), count: fresh.length },
        { value: 'have', label: t('wordRelated:addWordsPage.summary.existing'), count: have.length },
        { value: 'incomplete', label: t('wordRelated:addWordsPage.summary.incomplete'), count: incomplete.length },
        { value: 'notFound', label: t('wordRelated:addWordsPage.summary.notFound'), count: notFound.length },
    ] as const;
    // The stored tab while it has words, else the first tab with words. The tab then stays when its words move.
    const [tab, setTab] = useState<SummaryTab>(
        () => (tabs.find((entry) => entry.value === storedTab && entry.count > 0) ?? tabs.find((entry) => entry.count > 0))?.value ?? 'new',
    );
    function openTab(next: SummaryTab) {
        setTab(next);
        dispatch({ type: 'setSaveOptions', options: { summaryTab: next } });
    }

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
                search={{ intake: entry.row.id }}
                aria-label={t('wordRelated:addWordsPage.complete.editWord', { word: entry.word })}
                className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'ml-auto')}
            >
                {t('wordRelated:addWordsPage.complete.edit')}
            </Link>
        );

    /** Of a word kept as is: what is not saved, and Undo. */
    const keptLine = (entry: SummaryRow) =>
        entry.leftOut && (
            <span className="flex flex-wrap items-center gap-x-3 text-sm text-(--warning)">
                {t('wordRelated:addWordsPage.summary.without', {
                    languages: entry.leftOut.map((language) => t(`common:languages.${language.toLowerCase()}`)).join(', '),
                })}
                <Button
                    type="button"
                    variant="link"
                    className="h-auto p-0"
                    aria-label={t('wordRelated:addWordsPage.summary.undoKeep', { word: entry.word })}
                    onClick={() => dispatch({ type: 'keepAsIs', rowId: entry.row.id })}
                >
                    {t('wordRelated:addWordsPage.partOfSpeech.undo')}
                </Button>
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
                            search: { intake: entry.row.id },
                        }),
                }]}
            />
        ) : undefined;

    /** The line below a new word: what a word kept as is leaves out, or "Same meaning as" with Skip and Add. */
    const newWordLine = (entry: SummaryRow) => {
        const choose = entry.sameAs !== undefined;
        if (!choose && !entry.leftOut) return null;
        return (
            <>
                {keptLine(entry)}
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
    const dismissRow = (field: 'dismissIncomplete' | 'dismissNotFound', checked: boolean) => (
        <label className="flex cursor-pointer items-center gap-2 px-4 py-2.5 text-sm">
            <Checkbox
                checked={checked}
                onCheckedChange={(next) => dispatch({ type: 'setSaveOptions', options: { [field]: Boolean(next) } })}
            />
            {t(`wordRelated:addWordsPage.summary.${field}`)}
        </label>
    );

    /** The card of a tab, or its empty text. */
    const panel = (count: number, content: ReactNode) =>
        count > 0 ? <div className="card overflow-hidden">{content}</div> : <EmptyState title={t('wordRelated:addWordsPage.summary.empty')} />;

    return (
        <>
            <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
                <h2 className="h2">{t('wordRelated:addWordsPage.steps.summary')}</h2>
                <IntakeTagPicker choice={tag} onChange={onTagChange} labelError={labelError} />

                <Tabs value={tab} onValueChange={(next) => openTab(next as SummaryTab)}>
                    <CountTabsList tabs={tabs.map((entry) => ({ ...entry, icon: GROUP_ICONS[entry.value] }))} />
                    <TabsContent value="new">
                        {panel(
                            fresh.length,
                            <NewWordsTable
                                entries={fresh.map((entry) => ({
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
                            <ul className="divide-y divide-(--border)">
                                <li className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                                    <span className="label-n">{t('tags:cloneReview.setAll')}</span>
                                    {(['skip', 'add', 'merge'] as const).map((decision) => (
                                        <Button key={decision} type="button" size="sm" variant="outline" onClick={() => setAll(decision)}>
                                            {t(decision === 'merge' ? 'tags:cloneReview.choice.merge' : `wordRelated:addWordsPage.summary.${decision}`)}
                                        </Button>
                                    ))}
                                </li>
                                {have.map((entry) => (
                                    <li key={entry.row.id} data-testid="summary-row">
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
                            incomplete.length,
                            <div className="divide-y divide-(--border)">
                                {openIncomplete > 0 && dismissRow('dismissIncomplete', dismissIncomplete)}
                                <IncompleteTable
                                    entries={incomplete}
                                    language={language}
                                    languages={incompleteLanguages}
                                    dismissed={dismissIncomplete}
                                    dispatch={dispatch}
                                />
                            </div>,
                        )}
                    </TabsContent>
                    <TabsContent value="notFound">
                        {panel(
                            notFound.length,
                            <div className="divide-y divide-(--border)">
                                {openNotFound > 0 && dismissRow('dismissNotFound', dismissNotFound)}
                                <NotFoundTable
                                    rows={notFound}
                                    language={language}
                                    languages={notFoundLanguages}
                                    choosePartOfSpeech={choosePartOfSpeech}
                                    dismissed={dismissNotFound}
                                    dispatch={dispatch}
                                />
                            </div>,
                        )}
                    </TabsContent>
                </Tabs>
            </fieldset>

            <StickyFooter>
                <Button type="button" variant="outline" disabled={saving} onClick={() => dispatch({ type: 'goTo', stage: 'meaning' })}>
                    {t('wordRelated:addWordsPage.previous')}
                </Button>
                {tag.kind !== 'none' && skippedOwn > 0 && (
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox
                            checked={linkMatches}
                            onCheckedChange={(checked) => dispatch({ type: 'setSaveOptions', options: { linkMatches: Boolean(checked) } })}
                        />
                        {t('wordRelated:addWordsPage.summary.link')}
                    </label>
                )}
                {/* One block: on a narrow screen the line and the button stay together at the right. */}
                <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                    {/* One line at a time: first what the tag needs, then the words. */}
                    {waits && <span className="text-sm text-(--muted)">{waits}</span>}
                    <Button type="button" disabled={saveCount === 0 || left > 0 || unresolved > 0 || tagMissing || saving} onClick={onSave}>
                        <FloppyDiskIcon weight="bold" />
                        {t('wordRelated:addWordsPage.summary.save', { count: saveCount })}
                    </Button>
                </div>
            </StickyFooter>
        </>
    );
}
