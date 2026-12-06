/**
 * The content of the "Your text" panel for the stage that the text page is on: what each word of the text looks like,
 * and what a tap on it does.
 *
 * - "Choose words": ticked words are selected (blue marker); a common word is grey and italic; a tap ticks or clears
 *   the row, like its checkbox (the same limit of words, `blockedRows`).
 * - "Part of speech": the colour of the part of speech of the card (`--pos-*`), with a legend; a tap leads to the card.
 * - "Meaning": the status of the card (ready and confirmed green and solid, to confirm amber and dashed, not found red
 *   and dotted, dropped grey and struck through), with a legend; a tap opens the card's tab and leads to the card.
 *
 * A word leads to a card only when its row is ticked and was looked up; any other word is text. The colour is never
 * alone: a title and an accessible name give the state, and on the meaning stage the line style differs too.
 */
import { useTranslation } from 'react-i18next';
import { htmlLangByI18nCode, languageByLabel } from '@/lib/language';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import { baseKeyOf, blockedRows } from '../chooseWords';
import { meaningTab, type IntakeAction } from '../intakeState';
import { partOfSpeechColor, partOfSpeechRank } from '../partOfSpeechColor';
import type { IntakeRow, IntakeState } from '../types';
import { MarkLegend, type LegendItem } from './MarkLegend';
import { TextPanel, type ColoredMark, type WordMark } from './TextPanel';
import { TextPanelBody } from './TextPanelBody';

export function StageTextPanel({
    state,
    dispatch,
    pending,
    onShowMeaning,
}: {
    state: IntakeState;
    dispatch: (action: IntakeAction) => void;
    /** A call is running: no word can change. */
    pending: boolean;
    /** The meaning stage: lead to the card of this row (it opens its tab first). */
    onShowMeaning: (rowId: string) => void;
}) {
    const { t } = useTranslation();
    const extract = state.extract;
    if (!extract?.text || !extract.tokens) return null;

    const rows = new Map(extract.rows.map((row) => [row.id, row]));
    const ticked = new Set(extract.ticked);
    const intakeRows = new Map(state.rows.map((row) => [row.id, row]));
    /** The card of the stage that a word leads to: the row of its base form, when it is ticked and was looked up. */
    const cardOf = (rowId: string) => {
        const row = rows.get(rowId);
        return row && ticked.has(rowId) ? intakeRows.get(baseKeyOf(row, extract.choices)) : undefined;
    };
    const unmarked = (rowId: string): WordMark => (rows.get(rowId)?.group === 'common' ? 'common' : 'plain');
    const dropped = t('wordRelated:addWordsPage.partOfSpeech.dropped');
    const stage = state.stage;

    /** The meaning-stage mark of a card (a row of the wizard). */
    const statusOf = (card: IntakeRow): ColoredMark => {
        const tab = meaningTab(card, state.listPartOfSpeech);
        const mark: ColoredMark =
            tab === 'notFound'
                ? { color: 'var(--danger)', border: 'dotted', label: t('wordRelated:addWordsPage.meaning.notFoundOnly') }
                : tab === 'check' && !card.confirmed
                  ? { color: 'var(--warning)', border: 'dashed', label: t('wordRelated:addWordsPage.meaning.toConfirm') }
                  : { color: 'var(--success)', label: t(`wordRelated:addWordsPage.meaning.${tab === 'check' ? 'confirmed' : 'ready'}`) };
        return card.dropped ? { label: `${mark.label}, ${dropped}`, struck: true } : mark;
    };

    const partOfSpeechMark = (rowId: string): WordMark => {
        const card = cardOf(rowId);
        if (!card) return unmarked(rowId);
        const name = card.partOfSpeech ? t(partOfSpeechLabelKey(card.partOfSpeech as PartOfSpeech)) : t('wordRelated:addWordsPage.partOfSpeech.unassigned');
        return { color: partOfSpeechColor(card.partOfSpeech), label: card.dropped ? `${name}, ${dropped}` : name, struck: card.dropped };
    };

    const markOf = (rowId: string): WordMark => {
        if (stage === 'choose') return ticked.has(rowId) ? 'selected' : unmarked(rowId);
        if (stage === 'partOfSpeech') return partOfSpeechMark(rowId);
        const card = cardOf(rowId);
        return card ? statusOf(card) : unmarked(rowId);
    };

    let legend: LegendItem[] | undefined;
    if (stage === 'partOfSpeech') {
        const present = [...new Set(state.rows.flatMap((row) => (row.partOfSpeech ? [row.partOfSpeech] : [])))].sort(
            (a, b) => partOfSpeechRank(a) - partOfSpeechRank(b),
        );
        legend = present.map((partOfSpeech) => ({
            key: partOfSpeech,
            label: t(partOfSpeechLabelKey(partOfSpeech as PartOfSpeech)),
            color: partOfSpeechColor(partOfSpeech),
        }));
        if (state.rows.some((row) => !row.partOfSpeech)) legend.push({ key: 'none', label: t('wordRelated:addWordsPage.partOfSpeech.unassigned') });
    } else if (stage === 'meaning') {
        const seen = new Map<string, LegendItem>();
        for (const row of state.rows) {
            if (row.dropped) continue;
            const mark = statusOf(row);
            seen.set(mark.label, { key: mark.label, label: mark.label, color: mark.color, border: mark.border });
        }
        legend = [...seen.values()];
        if (state.rows.some((row) => row.dropped)) legend.push({ key: 'dropped', label: dropped });
    }

    const blocked = blockedRows(state);
    const choosing = stage === 'choose';
    return (
        <TextPanelBody
            hint={t(`wordRelated:textPanel.hint.${stage === 'meaning' ? 'meaning' : choosing ? 'choose' : 'partOfSpeech'}`)}
            legend={legend && <MarkLegend label={t(`wordRelated:textPanel.${stage === 'meaning' ? 'legendStatus' : 'legend'}`)} items={legend} />}
            show={stage === 'meaning' ? onShowMeaning : undefined}
        >
            {(go) => (
                <TextPanel
                    text={extract.text!}
                    tokens={extract.tokens!}
                    lang={htmlLangByI18nCode(languageByLabel(state.language)?.i18n)}
                    markOf={markOf}
                    disabledOf={choosing ? (rowId) => pending || blocked(rows.get(rowId)!) : undefined}
                    interactiveOf={choosing ? undefined : (rowId) => cardOf(rowId) !== undefined}
                    onWord={choosing ? (rowId) => dispatch({ type: 'toggleTick', rowId }) : (rowId) => go(cardOf(rowId)?.id)}
                />
            )}
        </TextPanelBody>
    );
}
