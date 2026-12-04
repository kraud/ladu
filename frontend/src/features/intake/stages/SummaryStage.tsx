/**
 * Stage 4 of `/add-words`: what will be saved, what the user already has, and what is incomplete or not
 * found; then the tag and "Save N words" (the page makes the call). The save waits until each of those
 * words is completed in Add word or dropped, or "Dismiss the incomplete words" is ticked.
 */
import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { CaretDownIcon, CaretUpIcon, FloppyDiskIcon, PlusIcon, ProhibitIcon, WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RadioButton } from '@/components/common/RadioButton';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { StatCard } from '@/features/metrics/components/StatCard';
import { formsLabel } from '@/features/words/formsLabel';
import { initialOrder } from '@/features/words/review/languageOrder';
import { accountLanguageOrder } from '@/features/words/review/search';
import { DRAFT_PARTS_OF_SPEECH } from '@/features/words/start-from-word/StartFromWord';
import { UI_LANGUAGES } from '@/lib/language';
import { partOfSpeechLabelKey, partOfSpeechToRouteParam } from '@/lib/words';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { HaveRow } from '../components/HaveRow';
import { IntakeTagPicker } from '../components/IntakeTagPicker';
import type { IntakeAction } from '../intakeState';
import type { IncompleteRow, Summary, SummaryRow } from '../summary';
import type { IntakeRow, TagChoice } from '../types';

export function SummaryStage({
    summary,
    dispatch,
    tag,
    onTagChange,
    labelError,
    linkMatches,
    dismissOpen,
    choosePartOfSpeech,
    saving,
    onSave,
}: {
    summary: Summary;
    dispatch: (action: IntakeAction) => void;
    tag: TagChoice;
    onTagChange: (tag: TagChoice) => void;
    labelError?: string;
    linkMatches: boolean;
    dismissOpen: boolean;
    /** "Auto-select": the user can give a not-found word its part of speech. */
    choosePartOfSpeech: boolean;
    saving: boolean;
    onSave: () => void;
}) {
    const { t } = useTranslation();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const { fresh, have, incomplete, notFound, undropped } = summary;
    /** The words that the user must still drop before the save. */
    const left = dismissOpen ? 0 : undropped;

    const decided = [...fresh, ...have];
    // A merge saves too: its word goes into one of the user's.
    const saveCount = decided.filter((entry) => entry.decision !== 'skip').length;
    const unresolved = have.filter((entry) => entry.decision === 'merge' && !entry.merge).length;
    // One column for each language that a word of these rows has, in the order of the account.
    const used = new Set(have.flatMap((entry) => [...Object.keys(entry.forms), ...Object.keys(entry.match!.word.forms)]));
    const languages = initialOrder(accountLanguageOrder(userLanguages ?? []), UI_LANGUAGES.map((language) => language.key))
        .map((key) => UI_LANGUAGES.find((language) => language.key === key)!.label as Lang)
        .filter((language) => used.has(language));
    /** "Set all to": Merge goes to one row for each own word (`summarize` keeps it so). */
    const setAll = (decision: 'add' | 'skip' | 'merge') =>
        dispatch({ type: 'decide', rowIds: have.map((entry) => entry.row.id), decision });
    const skippedOwn = have.filter((entry) => entry.decision === 'skip').length;
    const tagMissing = (tag.kind === 'new' && tag.label.trim() === '') || (tag.kind === 'existing' && !tag.tag);

    const partOfSpeech = (value: string) => t(partOfSpeechLabelKey(value as PartOfSpeech));
    /** "Noun 2 · Verb 1" */
    const perPartOfSpeech = (entries: SummaryRow[]) => {
        const counts = new Map<string, number>();
        for (const entry of entries) counts.set(entry.partOfSpeech, (counts.get(entry.partOfSpeech) ?? 0) + 1);
        return [...counts].map(([value, count]) => `${partOfSpeech(value)} ${count}`).join(' · ');
    };

    const reasons = ({ translations, problems }: IncompleteRow) =>
        Object.keys(problems).map((language) => {
            if (language === '_word') return t('wordRelated:addWordsPage.summary.needTwo');
            const status = translations.find((translation) => translation.language === language)?.status;
            const key = status === 'not-found' ? 'noEntry' : status === 'error' ? 'lookupFailed' : 'missing';
            return t(`wordRelated:addWordsPage.summary.${key}`, { language: t(`common:languages.${language.toLowerCase()}`) });
        });

    const notSaved = (
        <span className="t-badge b-unavail">
            <WarningIcon size={11} weight="bold" aria-hidden />
            {t('wordRelated:addWordsPage.meaning.notSaved')}
        </span>
    );

    const sameAsLine = (entry: SummaryRow) =>
        entry.sameAs !== undefined && (
            <span className="flex flex-wrap items-center gap-x-3 text-sm text-(--warning)">
                {t('wordRelated:addWordsPage.summary.sameAs', { word: entry.sameAs })}
                <Button type="button" variant="link" className="h-auto p-0" onClick={() => dispatch({ type: 'goTo', stage: 'meaning' })}>
                    {t('wordRelated:addWordsPage.summary.change')}
                </Button>
            </span>
        );
    /** "Edit" of a word that the user completed in Add word. */
    const editLink = (entry: SummaryRow) =>
        entry.row.completed && (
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

    /** A complete row. `choose`: the user decides between Skip and Add. */
    const decidedRow = (entry: SummaryRow, choose: boolean) => (
        <li key={entry.row.id} data-testid="summary-row" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="flex min-w-48 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="break-words font-medium">{entry.word}</span>
                    <span className="hint">{partOfSpeech(entry.partOfSpeech)}</span>
                </span>
                <span className="text-sm break-words text-(--muted)">{formsLabel(entry.forms, userLanguages ?? [])}</span>
                {sameAsLine(entry)}
            </div>
            {editLink(entry)}
            {choose && (
                <RadioGroup
                    aria-label={t('wordRelated:addWordsPage.summary.choice', { word: entry.word })}
                    className="flex-nowrap gap-2"
                    value={entry.decision}
                    onValueChange={(decision) => dispatch({ type: 'decide', rowIds: [entry.row.id], decision: decision as 'add' | 'skip' })}
                >
                    <RadioButton value="skip" label={t('wordRelated:addWordsPage.summary.skip')} icon={<ProhibitIcon size={16} />} />
                    <RadioButton value="add" label={t('wordRelated:addWordsPage.summary.add')} icon={<PlusIcon size={16} />} />
                </RadioGroup>
            )}
        </li>
    );

    /** "Complete in Add word"; disabled while a not-found word has no part of speech. */
    const completeAction = (row: IntakeRow, word: string) => {
        const label = t('wordRelated:addWordsPage.complete.completeWord', { word });
        const text = t('wordRelated:addWordsPage.complete.button');
        return row.partOfSpeech ? (
            <Link
                to="/addWord/{-$partOfSpeech}"
                params={{ partOfSpeech: partOfSpeechToRouteParam(row.partOfSpeech as PartOfSpeech) }}
                search={{ intake: row.id }}
                aria-label={label}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
                {text}
            </Link>
        ) : (
            <Button type="button" variant="outline" size="sm" disabled aria-label={label}>
                {text}
            </Button>
        );
    };

    /** An incomplete or not-found word: complete it, or Drop and Undo as on the part-of-speech stage. */
    const openRow = (row: IntakeRow, word: string, lines: string[], missing = false) => (
        <li key={row.id} data-testid="summary-row" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="flex min-w-48 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className={cn('break-words font-medium', row.dropped && 'text-(--muted) line-through')}>{word}</span>
                    {!row.dropped && dismissOpen && notSaved}
                </span>
                {!row.dropped && lines.map((line) => (
                    <span key={line} className="text-sm text-(--muted)">{line}</span>
                ))}
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                {missing && choosePartOfSpeech && !row.dropped && !dismissOpen && (
                    <Select<string>
                        value={row.partOfSpeech ?? null}
                        onValueChange={(value) => value && dispatch({ type: 'setPartOfSpeech', rowId: row.id, partOfSpeech: value })}
                    >
                        <SelectTrigger aria-label={t('wordRelated:addWordsPage.partOfSpeech.select', { word })} className="min-w-40">
                            <SelectValue>
                                {(value: string | null) => (value ? partOfSpeech(value) : t('wordRelated:addWordsPage.partOfSpeech.choose'))}
                            </SelectValue>
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                            {DRAFT_PARTS_OF_SPEECH.map((value) => (
                                <SelectItem key={value} value={value}>{partOfSpeech(value)}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
                {!row.dropped && !dismissOpen && completeAction(row, word)}
                {row.dropped && <span className="hint">{t('wordRelated:addWordsPage.partOfSpeech.dropped')}</span>}
                {(row.dropped || !dismissOpen) && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undoWord' : 'dropWord'}`, { word })}
                        onClick={() => dispatch({ type: 'drop', rowId: row.id })}
                    >
                        {t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undo' : 'drop'}`)}
                    </Button>
                )}
            </div>
        </li>
    );

    return (
        <>
            <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
                <h2 className="h2">{t('wordRelated:addWordsPage.steps.summary')}</h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <StatCard value={String(fresh.length)} label={t('wordRelated:addWordsPage.summary.new')} sub={perPartOfSpeech(fresh)} />
                    <StatCard value={String(have.length)} label={t('wordRelated:addWordsPage.summary.have')} />
                    <StatCard value={String(incomplete.length)} label={t('wordRelated:addWordsPage.summary.incomplete')} />
                    <StatCard value={String(notFound.length)} label={t('wordRelated:addWordsPage.summary.notFound')} />
                </div>

                {fresh.length > 0 && (
                    // Open when a row needs a look: two words with one meaning, or a word that the user completed.
                    <Group
                        title={t('wordRelated:addWordsPage.summary.new')}
                        count={fresh.length}
                        defaultOpen={fresh.some((e) => e.sameAs !== undefined || e.row.completed)}
                    >
                        {fresh.map((entry) => decidedRow(entry, entry.sameAs !== undefined))}
                    </Group>
                )}
                {have.length > 0 && (
                    <Group title={t('wordRelated:addWordsPage.summary.have')} count={have.length} defaultOpen>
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
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3">
                                    <span className="break-words font-medium">{entry.word}</span>
                                    <span className="hint">{partOfSpeech(entry.partOfSpeech)}</span>
                                    {sameAsLine(entry)}
                                    {entry.mergeTaken && <span className="hint">{t('wordRelated:addWordsPage.merge.taken')}</span>}
                                    {editLink(entry)}
                                </div>
                                <HaveRow entry={entry} languages={languages} dispatch={dispatch} />
                            </li>
                        ))}
                    </Group>
                )}
                {incomplete.length > 0 && (
                    // Open when it holds the reason why "Save" is disabled.
                    <Group
                        title={t('wordRelated:addWordsPage.summary.incomplete')}
                        count={incomplete.length}
                        defaultOpen={!dismissOpen && incomplete.some((entry) => !entry.row.dropped)}
                    >
                        {incomplete.map((entry) => openRow(entry.row, entry.word, reasons(entry)))}
                    </Group>
                )}
                {notFound.length > 0 && (
                    <Group
                        title={t('wordRelated:addWordsPage.summary.notFound')}
                        count={notFound.length}
                        defaultOpen={!dismissOpen && notFound.some((row) => !row.dropped)}
                    >
                        {notFound.map((row) => openRow(row, row.text, [], true))}
                    </Group>
                )}
                {undropped > 0 && (
                    <label className="flex cursor-pointer items-center gap-2 self-start text-sm">
                        <Checkbox
                            checked={dismissOpen}
                            onCheckedChange={(checked) => dispatch({ type: 'setSaveOptions', options: { dismissOpen: Boolean(checked) } })}
                        />
                        {t('wordRelated:addWordsPage.summary.dismiss')}
                    </label>
                )}

                <IntakeTagPicker choice={tag} onChange={onTagChange} labelError={labelError} />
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
                    {left > 0 && <span className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.summary.left', { count: left })}</span>}
                    {left === 0 && unresolved > 0 && (
                        <span className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.merge.left', { count: unresolved })}</span>
                    )}
                    <Button type="button" disabled={saveCount === 0 || left > 0 || unresolved > 0 || tagMissing || saving} onClick={onSave}>
                        <FloppyDiskIcon weight="bold" />
                        {t('wordRelated:addWordsPage.summary.save', { count: saveCount })}
                    </Button>
                </div>
            </StickyFooter>
        </>
    );
}

/** A list that opens and closes with its header, as a row of the meaning stage. */
function Group({ title, count, defaultOpen = false, children }: { title: string; count: number; defaultOpen?: boolean; children: ReactNode }) {
    const [open, setOpen] = useState(defaultOpen);
    return (
        <section className="card overflow-hidden">
            <button
                type="button"
                className="flex w-full cursor-pointer items-center gap-2 px-4 py-3 text-left text-sm font-semibold"
                aria-expanded={open}
                onClick={() => setOpen((current) => !current)}
            >
                <span className="min-w-0 flex-1">{title}</span>
                <span className="hint font-mono">{count}</span>
                {open ? <CaretUpIcon size={16} aria-hidden /> : <CaretDownIcon size={16} aria-hidden />}
            </button>
            {open && <ul className="divide-y divide-(--border) border-t border-(--border)">{children}</ul>}
        </section>
    );
}
