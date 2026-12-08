/**
 * The text of the automatic result (text page, view 2), in the page column: a word that the save adds or merges has
 * the colour of its part of speech (`--pos-*`); a guess (`autoConfirmed`) has the same colour with a dashed line.
 * The name of the part of speech (and "Guess") is the title and the accessible name, so the colour never stands alone.
 * Any other word is plain text. A hover, focus or tap on a marked word opens a pop-up: the base form, the part of
 * speech, the words of the target languages (as flags; "(more)" shows them)
 * and the meaning, which has a dashed line when it is a guess. The header of the card has a legend of the marks
 * and the hint; the edit button next to the text goes back to the Input view.
 * From 921 px the card is no higher than the window: the header and the button stay, the text scrolls.
 */
import { PencilSimpleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlagIcon } from '@/components/common/FlagIcon';
import { Button } from '@/components/ui/button';
import { senseLine } from '@/features/words/start-from-word/senseText';
import { htmlLangByI18nCode, languageByLabel } from '@/lib/language';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { intakeRowOfToken } from '../chooseWords';
import { partOfSpeechColor, partOfSpeechRank } from '../partOfSpeechColor';
import type { Summary, SummaryRow } from '../summary';
import type { IntakeState } from '../types';
import { MarkLegend, type LegendItem } from './MarkLegend';
import { TextPanel, type WordMark } from './TextPanel';

/** The languages of a word as flags; "(more)" shows the word of each one, to check it. */
function TargetWords({ words }: { words: { language: string; word: string }[] }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    return (
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            {words.map(({ language, word }) => (
                <span key={language} className="flex items-center gap-1">
                    <FlagIcon lang={language} title={languageByLabel(language)?.native} width={14} height={14} />
                    {open && word}
                </span>
            ))}
            <Button
                type="button"
                variant="link"
                className="h-auto p-0 text-xs text-background underline"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                {t(`wordRelated:addWordsPage.auto.${open ? 'showLess' : 'showMore'}`)}
            </Button>
        </span>
    );
}

export function AutoTextPanel({
    state,
    summary,
    onEdit,
    disabled,
}: {
    state: IntakeState;
    summary: Summary;
    /** Back to the Input view, to change the text. */
    onEdit: () => void;
    disabled?: boolean;
}) {
    const { t } = useTranslation();
    const extract = state.extract;
    if (!extract?.text || !extract.tokens) return null;

    /** The words that the save adds or merges, by intake row. */
    const saved = new Map<string, SummaryRow>(
        [...summary.fresh, ...summary.have].filter((entry) => entry.decision !== 'skip').map((entry) => [entry.row.id, entry]),
    );
    const rowOfToken = intakeRowOfToken(state);
    const entryOf = (extractRowId: string) => {
        const row = rowOfToken(extractRowId);
        return row && saved.get(row.id);
    };
    const partOfSpeechName = (partOfSpeech: string) => t(partOfSpeechLabelKey(partOfSpeech as PartOfSpeech));
    const guessName = t('wordRelated:addWordsPage.auto.guessShort');

    const markOf = (extractRowId: string): WordMark => {
        const entry = entryOf(extractRowId);
        if (!entry) return 'plain';
        const guess = Boolean(entry.row.autoConfirmed);
        const name = partOfSpeechName(entry.partOfSpeech);
        return { color: partOfSpeechColor(entry.partOfSpeech), border: guess ? 'dashed' : 'solid', label: guess ? `${name}, ${guessName}` : name };
    };

    const detailsOf = (extractRowId: string) => {
        const entry = entryOf(extractRowId);
        if (!entry) return undefined;
        const meaning = entry.meaning && (senseLine({ english: entry.meaning.lemma, sense: entry.meaning.sense }, state.language) || entry.meaning.lemma);
        const targets = state.targetLanguages.filter((language) => entry.forms[language as Lang]);
        return (
            <span className="flex flex-col gap-1">
                <span>
                    <strong>{entry.word}</strong> · {partOfSpeechName(entry.partOfSpeech)}
                </span>
                {targets.length > 0 && (
                    <TargetWords words={targets.map((language) => ({ language, word: entry.forms[language as Lang]! }))} />
                )}
                {meaning && (
                    <span className="italic">
                        {/* A guess has the dashed line of its word in the text, under each line of its meaning. */}
                        <span className={cn(entry.row.autoConfirmed && 'border-b-2 border-dashed border-current')}>“{meaning}”</span>
                    </span>
                )}
            </span>
        );
    };

    const legend: LegendItem[] = [...new Set([...saved.values()].map((entry) => entry.partOfSpeech))]
        .sort((a, b) => partOfSpeechRank(a) - partOfSpeechRank(b))
        .map((partOfSpeech) => ({ key: partOfSpeech, label: partOfSpeechName(partOfSpeech), color: partOfSpeechColor(partOfSpeech) }));
    if ([...saved.values()].some((entry) => entry.row.autoConfirmed)) legend.push({ key: 'guess', label: guessName, border: 'dashed' });

    return (
        <section
            aria-label={t('wordRelated:textPanel.title')}
            // Two columns: the card fits in the window (title above, bottom bar below), and only its text scrolls.
            className="card flex min-w-0 flex-col min-[921px]:max-h-[max(16rem,calc(100dvh-12.375rem-var(--bottom-nav-h)))]"
        >
            <header className="flex flex-col gap-2 border-b border-(--border) px-5 py-3">
                {legend.length > 0 && <MarkLegend label={t('wordRelated:textPanel.legend')} items={legend} />}
                <p className="hint text-sm">{t('wordRelated:addWordsPage.auto.textHint')}</p>
            </header>
            <div className="relative flex min-h-0 flex-col">
                {/* The scroll bar is at the right edge, inside the rounded corners of the card. The right padding keeps the words clear of the button. */}
                <div className="mr-1 mb-3 min-h-0 overflow-y-auto pt-3 pr-15 pl-5 [scrollbar-color:color-mix(in_srgb,var(--fg)_25%,transparent)_transparent] [scrollbar-width:thin]">
                    <TextPanel
                        text={extract.text}
                        tokens={extract.tokens}
                        lang={htmlLangByI18nCode(languageByLabel(state.language)?.i18n)}
                        markOf={markOf}
                        interactiveOf={(extractRowId) => entryOf(extractRowId) !== undefined}
                        cardOf={(extractRowId) => rowOfToken(extractRowId)?.id}
                        detailsOf={detailsOf}
                        onWord={() => {}}
                    />
                </div>
                {/* Over the top right corner, left of the place of the scroll bar. */}
                <button type="button" className="icon-btn absolute top-3 right-5" aria-label={t('common:buttons.edit')} title={t('common:buttons.edit')} disabled={disabled} onClick={onEdit}>
                    <PencilSimpleIcon size={18} />
                </button>
            </div>
        </section>
    );
}
