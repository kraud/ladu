/**
 * The text of the automatic result (text page, view 2), in the page column: a word that the save adds or merges has
 * the colour of its part of speech (`--pos-*`); a guess (`autoConfirmed`) has the same colour with a dashed line.
 * The name of the part of speech (and "Guess") is the title and the accessible name, so the colour never stands alone.
 * Any other word is plain text. A hover, focus or tap on a marked word opens a tooltip: the base form, the part of
 * speech, the words of the target languages and the meaning. The header of the card has a legend of the marks
 * and the hint; the edit button next to the text goes back to the Input view.
 */
import { PencilSimpleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { senseLine } from '@/features/words/start-from-word/senseText';
import { htmlLangByI18nCode, languageByLabel } from '@/lib/language';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { intakeRowOfToken } from '../chooseWords';
import { partOfSpeechColor, partOfSpeechRank } from '../partOfSpeechColor';
import type { Summary, SummaryRow } from '../summary';
import type { IntakeState } from '../types';
import { MarkLegend, type LegendItem } from './MarkLegend';
import { TextPanel, type WordMark } from './TextPanel';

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

    const tooltipOf = (extractRowId: string) => {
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
                    <span>
                        {targets.map((language, index) => (
                            <span key={language}>
                                {index > 0 && ', '}
                                <span className="font-mono text-[11px] opacity-80">{languageByLabel(language)?.key}</span> {entry.forms[language as Lang]}
                            </span>
                        ))}
                    </span>
                )}
                {meaning && <span className="italic">“{meaning}”</span>}
                {entry.row.autoConfirmed && <span>{t('wordRelated:addWordsPage.auto.guess')}</span>}
            </span>
        );
    };

    const legend: LegendItem[] = [...new Set([...saved.values()].map((entry) => entry.partOfSpeech))]
        .sort((a, b) => partOfSpeechRank(a) - partOfSpeechRank(b))
        .map((partOfSpeech) => ({ key: partOfSpeech, label: partOfSpeechName(partOfSpeech), color: partOfSpeechColor(partOfSpeech) }));
    if ([...saved.values()].some((entry) => entry.row.autoConfirmed)) legend.push({ key: 'guess', label: guessName, border: 'dashed' });

    return (
        <section aria-label={t('wordRelated:textPanel.title')} className="card flex min-w-0 flex-col">
            <header className="flex flex-col gap-2 border-b border-(--border) px-5 py-3">
                {legend.length > 0 && <MarkLegend label={t('wordRelated:textPanel.legend')} items={legend} />}
                <p className="hint text-sm">{t('wordRelated:addWordsPage.auto.textHint')}</p>
            </header>
            {/* The button has its own column, so it never covers the text. */}
            <div className="flex items-start gap-2 py-3 pr-3 pl-5">
                <div className="min-w-0 flex-1">
                    <TextPanel
                        text={extract.text}
                        tokens={extract.tokens}
                        lang={htmlLangByI18nCode(languageByLabel(state.language)?.i18n)}
                        markOf={markOf}
                        interactiveOf={(extractRowId) => entryOf(extractRowId) !== undefined}
                        cardOf={(extractRowId) => rowOfToken(extractRowId)?.id}
                        tooltipOf={tooltipOf}
                        onWord={() => {}}
                    />
                </div>
                <button type="button" className="icon-btn shrink-0" aria-label={t('common:buttons.edit')} title={t('common:buttons.edit')} disabled={disabled} onClick={onEdit}>
                    <PencilSimpleIcon size={18} />
                </button>
            </div>
        </section>
    );
}
