/**
 * The text of the automatic result (text page, view 2), in the page column: a word that the save adds or merges has
 * the colour of its part of speech (`--pos-*`); a guess (`autoConfirmed`) has the same colour with a dashed line.
 * The name of the part of speech (and "Guess") is the title and the accessible name, so the colour never stands alone.
 * The words of the count "discarded words" have a neutral dotted line ("Discarded"), and their pop-up says why. The
 * checkbox "Show existing words" after the hint, off at first, also marks in light grey the words that the user has.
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
import { Checkbox } from '@/components/ui/checkbox';
import { senseLine } from '@/features/words/start-from-word/senseText';
import { htmlLangByI18nCode, languageByLabel } from '@/lib/language';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { intakeRowOfToken } from '../chooseWords';
import { RESULT_MARKS } from '../markLook';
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
    const [showExisting, setShowExisting] = useState(false);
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

    const extractRows = new Map(extract.rows.map((row) => [row.id, row]));
    const ticked = new Set(extract.ticked);
    /** The user's words that the save skips, by intake row. */
    const skipped = new Map(summary.have.filter((entry) => entry.decision === 'skip').map((entry) => [entry.row.id, entry.match!.word]));
    /** The user's word at this place: a skipped duplicate, or an "Existing" word of the text that was not looked up. */
    const ownOf = (extractRowId: string) => {
        const row = rowOfToken(extractRowId);
        if (row) return skipped.get(row.id);
        const found = extractRows.get(extractRowId);
        if (!found || found.group !== 'owned' || ticked.has(extractRowId)) return undefined;
        const lemma = extract.choices[extractRowId];
        return (found.candidates.find((candidate) => candidate.lemma === lemma) ?? found.candidates[0])?.own;
    };
    /** The same words as the count "discarded words", with the reason. */
    const notFound = new Set(summary.notFound.filter((row) => !row.dropped).map((row) => row.id));
    const discardedOf = (extractRowId: string) => {
        const found = extractRows.get(extractRowId);
        if (!found) return undefined;
        const row = rowOfToken(extractRowId);
        const discarded = row ? notFound.has(row.id) : found.group === 'not-found' && !ticked.has(extractRowId);
        if (!discarded) return undefined;
        // With no base form the dictionary cannot say what the word is; with one, it has no meaning for it.
        return { word: row?.text ?? found.forms[0]!, reason: found.candidates.length === 0 ? 'noPartOfSpeech' : 'noMeaning' };
    };
    /** Which of the neutral marks a place has. */
    const neutralOf = (extractRowId: string) => {
        if (showExisting && ownOf(extractRowId)) return 'existing';
        if (discardedOf(extractRowId)) return 'discarded';
        return undefined;
    };
    const existingName = t('wordRelated:addWordsPage.auto.existing');
    const discardedName = t('wordRelated:addWordsPage.auto.discardedShort');

    const markOf = (extractRowId: string): WordMark => {
        const entry = entryOf(extractRowId);
        if (!entry) {
            const neutral = neutralOf(extractRowId);
            if (!neutral) return 'plain';
            return { ...RESULT_MARKS[neutral], label: neutral === 'existing' ? existingName : discardedName };
        }
        const guess = Boolean(entry.row.autoConfirmed);
        const name = partOfSpeechName(entry.partOfSpeech);
        return { color: partOfSpeechColor(entry.partOfSpeech), border: guess ? 'dashed' : 'solid', label: guess ? `${name}, ${guessName}` : name };
    };

    const wordDetails = ({ word, partOfSpeech, forms, targets, meaning, guess }: {
        word: string;
        partOfSpeech: string;
        forms: Partial<Record<Lang, string>>;
        targets: string[];
        meaning?: { lemma: string; sense: string } | null;
        guess?: boolean;
    }) => {
        const line = meaning && (senseLine({ english: meaning.lemma, sense: meaning.sense }, state.language) || meaning.lemma);
        const shown = targets.filter((language) => forms[language as Lang]);
        return (
            <span className="flex flex-col gap-1">
                <span>
                    <strong>{word}</strong> · {partOfSpeechName(partOfSpeech)}
                </span>
                {shown.length > 0 && <TargetWords words={shown.map((language) => ({ language, word: forms[language as Lang]! }))} />}
                {line && (
                    <span className="italic">
                        {/* A guess has the dashed line of its word in the text, under each line of its meaning. */}
                        <span className={cn(guess && 'border-b-2 border-dashed border-current')}>“{line}”</span>
                    </span>
                )}
            </span>
        );
    };

    const detailsOf = (extractRowId: string) => {
        const entry = entryOf(extractRowId);
        if (entry) {
            return wordDetails({ ...entry, targets: state.targetLanguages, guess: entry.row.autoConfirmed });
        }
        const neutral = neutralOf(extractRowId);
        if (neutral === 'existing') {
            const own = ownOf(extractRowId)!;
            // All the languages of the user's word, not only the selected ones.
            return wordDetails({
                word: own.forms[state.language as Lang] ?? '',
                partOfSpeech: own.partOfSpeech,
                forms: own.forms,
                targets: Object.keys(own.forms).filter((language) => language !== state.language),
                meaning: own.meaning,
            });
        }
        if (neutral === 'discarded') {
            const { word, reason } = discardedOf(extractRowId)!;
            return (
                <span className="flex flex-col gap-1">
                    <strong>{word}</strong>
                    <span>{t(`wordRelated:addWordsPage.auto.${reason}`)}</span>
                </span>
            );
        }
        return undefined;
    };

    const legend: LegendItem[] = [...new Set([...saved.values()].map((entry) => entry.partOfSpeech))]
        .sort((a, b) => partOfSpeechRank(a) - partOfSpeechRank(b))
        .map((partOfSpeech) => ({ key: partOfSpeech, label: partOfSpeechName(partOfSpeech), color: partOfSpeechColor(partOfSpeech) }));
    // "Discarded" is a mark as the parts of speech, before "Guess".
    if (extract.tokens.some((token) => discardedOf(token.rowId))) {
        legend.push({ key: 'discarded', label: discardedName, ...RESULT_MARKS.discarded });
    }
    if ([...saved.values()].some((entry) => entry.row.autoConfirmed)) legend.push({ key: 'guess', label: guessName, border: 'dashed' });
    // The checkbox only when it would mark something.
    const hasExisting = extract.tokens.some((token) => ownOf(token.rowId));

    return (
        <section
            aria-label={t('wordRelated:textPanel.title')}
            // Two columns: the card fits in the window (title above, bottom bar below), and only its text scrolls.
            className="card flex min-w-0 flex-col min-[921px]:max-h-[max(16rem,calc(100dvh-12.375rem-var(--bottom-nav-h)))]"
        >
            <header className="flex flex-col gap-2 border-b border-(--border) px-5 py-3">
                {legend.length > 0 && <MarkLegend label={t('wordRelated:textPanel.legend')} items={legend} />}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <p className="hint text-sm">{t('wordRelated:addWordsPage.auto.textHint')}</p>
                    {hasExisting && (
                        <label className="flex cursor-pointer items-center gap-1.5 text-[13px]">
                            {/* The grey square of the mark; the check says that it is on. */}
                            <Checkbox
                                checked={showExisting}
                                onCheckedChange={setShowExisting}
                                className="size-3.5 border-0 bg-(--fg-soft2) text-foreground data-checked:bg-(--fg-soft2)"
                            />
                            {t('wordRelated:addWordsPage.auto.showExisting')}
                        </label>
                    )}
                </div>
            </header>
            <div className="relative flex min-h-0 flex-col">
                {/* The scroll bar is at the right edge, inside the rounded corners of the card. The right padding keeps the words clear of the button. */}
                <div className="mr-1 mb-3 min-h-0 overflow-y-auto pt-3 pr-15 pl-5 [scrollbar-color:color-mix(in_srgb,var(--fg)_25%,transparent)_transparent] [scrollbar-width:thin]">
                    <TextPanel
                        text={extract.text}
                        tokens={extract.tokens}
                        lang={htmlLangByI18nCode(languageByLabel(state.language)?.i18n)}
                        markOf={markOf}
                        interactiveOf={(extractRowId) => entryOf(extractRowId) !== undefined || neutralOf(extractRowId) !== undefined}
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
