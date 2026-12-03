/**
 * Stage 4 of `/add-words`: what will be saved, what the user already has, and what is not saved; then
 * the tag and "Save N words" (the page makes the call). Dropped words do not show.
 */
import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { CaretDownIcon, CaretUpIcon, FloppyDiskIcon, PlusIcon, ProhibitIcon, WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RadioButton } from '@/components/common/RadioButton';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup } from '@/components/ui/radio-group';
import { StatCard } from '@/features/metrics/components/StatCard';
import { formsLabel } from '@/features/words/formsLabel';
import { partOfSpeechLabelKey } from '@/lib/words';
import { useAuthStore } from '@/stores/authStore';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { IntakeTagPicker, type TagChoice } from '../components/IntakeTagPicker';
import type { IntakeAction } from '../intakeState';
import type { IncompleteRow, Summary, SummaryRow } from '../summary';

export function SummaryStage({
    summary,
    dispatch,
    tag,
    onTagChange,
    labelError,
    linkMatches,
    onLinkMatchesChange,
    saving,
    onSave,
}: {
    summary: Summary;
    dispatch: (action: IntakeAction) => void;
    tag: TagChoice;
    onTagChange: (tag: TagChoice) => void;
    labelError?: string;
    linkMatches: boolean;
    onLinkMatchesChange: (linkMatches: boolean) => void;
    saving: boolean;
    onSave: () => void;
}) {
    const { t } = useTranslation();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const { fresh, have, incomplete, notFound } = summary;

    const decided = [...fresh, ...have];
    const saveCount = decided.filter((entry) => entry.decision === 'add').length;
    const skippedOwn = have.filter((entry) => entry.decision === 'skip').length;
    const tagMissing = (tag.kind === 'new' && tag.label.trim() === '') || (tag.kind === 'existing' && !tag.tag);

    const partOfSpeech = (value: string) => t(partOfSpeechLabelKey(value as PartOfSpeech));
    const wordsOf = ({ drafted }: SummaryRow) =>
        formsLabel(
            Object.fromEntries(drafted.translations.map(({ language, word }) => [language, word])) as Partial<Record<Lang, string>>,
            userLanguages ?? [],
        );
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

    /** A complete row. `choose`: the user decides between Skip and Add. */
    const decidedRow = (entry: SummaryRow, choose: boolean) => (
        <li key={entry.row.id} data-testid="summary-row" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="flex min-w-48 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="break-words font-medium">{entry.group.source.word}</span>
                    <span className="hint">{partOfSpeech(entry.partOfSpeech)}</span>
                </span>
                <span className="text-sm break-words text-(--muted)">{wordsOf(entry)}</span>
                {entry.match && (
                    <span className="flex flex-wrap items-center gap-x-3 text-sm">
                        {t('wordRelated:addWordsPage.summary.youHave', {
                            word: formsLabel(entry.match.word.forms, userLanguages ?? []),
                        })}
                        {/* A new tab: the list stays as it is. */}
                        <Link to="/word/$wordId" params={{ wordId: entry.match.word.id }} target="_blank" className="text-(--accent-strong) hover:underline">
                            {t('wordRelated:addWordsPage.summary.open')}
                        </Link>
                    </span>
                )}
                {entry.sameAs !== undefined && (
                    <span className="flex flex-wrap items-center gap-x-3 text-sm text-(--warning)">
                        {t('wordRelated:addWordsPage.summary.sameAs', { word: entry.sameAs })}
                        <Button type="button" variant="link" className="h-auto p-0" onClick={() => dispatch({ type: 'goTo', stage: 'meaning' })}>
                            {t('wordRelated:addWordsPage.summary.change')}
                        </Button>
                    </span>
                )}
            </div>
            {choose && (
                <RadioGroup
                    aria-label={t('wordRelated:addWordsPage.summary.choice', { word: entry.group.source.word })}
                    className="flex-nowrap gap-2"
                    value={entry.decision}
                    onValueChange={(decision) => dispatch({ type: 'decide', rowId: entry.row.id, decision: decision as 'add' | 'skip' })}
                >
                    <RadioButton value="skip" label={t('wordRelated:addWordsPage.summary.skip')} icon={<ProhibitIcon size={16} />} />
                    <RadioButton value="add" label={t('wordRelated:addWordsPage.summary.add')} icon={<PlusIcon size={16} />} />
                </RadioGroup>
            )}
        </li>
    );

    const notSavedRow = (key: string, word: string, lines: string[]) => (
        <li key={key} data-testid="summary-row" className="flex flex-col gap-1 px-4 py-3">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="break-words font-medium">{word}</span>
                {notSaved}
            </span>
            {lines.map((line) => (
                <span key={line} className="text-sm text-(--muted)">{line}</span>
            ))}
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
                    // Open when a row needs a look: two words with one meaning.
                    <Group title={t('wordRelated:addWordsPage.summary.new')} count={fresh.length} defaultOpen={fresh.some((e) => e.sameAs !== undefined)}>
                        {fresh.map((entry) => decidedRow(entry, entry.sameAs !== undefined))}
                    </Group>
                )}
                {have.length > 0 && (
                    <Group title={t('wordRelated:addWordsPage.summary.have')} count={have.length} defaultOpen>
                        {have.map((entry) => decidedRow(entry, true))}
                    </Group>
                )}
                {incomplete.length > 0 && (
                    <Group title={t('wordRelated:addWordsPage.summary.incomplete')} count={incomplete.length}>
                        {incomplete.map((entry) => notSavedRow(entry.row.id, entry.word, reasons(entry)))}
                    </Group>
                )}
                {notFound.length > 0 && (
                    <Group title={t('wordRelated:addWordsPage.summary.notFound')} count={notFound.length}>
                        {notFound.map((row) => notSavedRow(row.id, row.text, []))}
                    </Group>
                )}

                <IntakeTagPicker choice={tag} onChange={onTagChange} labelError={labelError} />
            </fieldset>

            <StickyFooter>
                <Button type="button" variant="outline" disabled={saving} onClick={() => dispatch({ type: 'goTo', stage: 'meaning' })}>
                    {t('wordRelated:addWordsPage.previous')}
                </Button>
                {tag.kind !== 'none' && skippedOwn > 0 && (
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox checked={linkMatches} onCheckedChange={(checked) => onLinkMatchesChange(Boolean(checked))} />
                        {t('wordRelated:addWordsPage.summary.link')}
                    </label>
                )}
                <Button type="button" className="ml-auto" disabled={saveCount === 0 || tagMissing || saving} onClick={onSave}>
                    <FloppyDiskIcon weight="bold" />
                    {t('wordRelated:addWordsPage.summary.save', { count: saveCount })}
                </Button>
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
