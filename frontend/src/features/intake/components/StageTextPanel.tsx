/**
 * The content of the "Your text" panel for the stage that the text page is on: what each word of the text looks like,
 * and what a tap on it does.
 *
 * - "Choose words": ticked words are selected (blue marker); the others show their group: existing light blue and
 *   dotted, not in the dictionary amber and dashed, common grey and dotted; with a legend; a tap ticks or clears
 *   the row, like its checkbox (the same limit of words, `blockedRows`).
 * - "Part of speech": the colour of the part of speech of the card (`--pos-*`), with a legend; a tap leads to the card.
 * - "Meaning": the status of the card (ready and confirmed green and solid, to confirm amber and dashed, not found red
 *   and dotted, dropped grey and struck through), with a legend; a tap opens the card's tab and leads to the card.
 * - "Summary": the group of the word in the summary (new green and solid, existing blue and double, incomplete amber
 *   and dashed, not found red and dotted, a corrected word green and solid, a dropped or dismissed word grey and
 *   struck through), with a legend; a tap opens the tab and leads to the row.
 *
 * A word leads to a card only when its row is ticked and was looked up; any other word is text. The colour is never
 * alone: a title and an accessible name give the state, and on the later stages the line style differs too.
 */
import { useTranslation } from 'react-i18next';
import { htmlLangByI18nCode, languageByLabel } from '@/lib/language';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import { baseKeyOf, blockedRows } from '../chooseWords';
import { meaningTab, type IntakeAction } from '../intakeState';
import { summaryTabOf, type Summary } from '../summary';
import { partOfSpeechColor, partOfSpeechRank } from '../partOfSpeechColor';
import type { IntakeRow, IntakeState } from '../types';
import { MarkLegend, type LegendItem } from './MarkLegend';
import { TextPanel, type ColoredMark, type WordMark } from './TextPanel';
import { TextPanelBody } from './TextPanelBody';

export function StageTextPanel({
    state,
    dispatch,
    pending,
    summary,
    onShow,
}: {
    state: IntakeState;
    dispatch: (action: IntakeAction) => void;
    /** A call is running: no word can change. */
    pending: boolean;
    /** The summary stage: the groups of the rows. */
    summary?: Summary;
    /** The meaning and summary stages: lead to the card or row of this row id (the stage opens its tab first). */
    onShow: (rowId: string) => void;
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

    const summaryTabs = summary ? summaryTabOf(summary) : new Map();
    const corrected = new Set(summary?.fresh.filter((entry) => entry.origin).map((entry) => entry.row.id));
    const uncorrected = {
        incomplete: new Set(summary?.incomplete.map((entry) => entry.row.id)),
        notFound: new Set(summary?.notFound.map((row) => row.id)),
    };
    const SUMMARY_NAME = { new: 'new', have: 'existing', incomplete: 'incomplete', notFound: 'notFound' } as const;
    /** The summary mark of a card: its group, or struck through when the word is not saved. */
    const summaryMark = (card: IntakeRow): ColoredMark => {
        const tab = summaryTabs.get(card.id);
        if (!tab) return { label: dropped, struck: true };
        const name = t(`wordRelated:addWordsPage.summary.${SUMMARY_NAME[tab as keyof typeof SUMMARY_NAME]}`);
        if (card.dropped) return { label: `${name}, ${dropped}`, struck: true };
        const dismissed = (tab === 'incomplete' && state.dismissIncomplete && uncorrected.incomplete.has(card.id))
            || (tab === 'notFound' && state.dismissNotFound && uncorrected.notFound.has(card.id));
        if (dismissed) return { label: `${name}, ${t('wordRelated:addWordsPage.meaning.notSaved')}`, struck: true };
        if (corrected.has(card.id)) return { color: 'var(--success)', label: `${name}, ${t('wordRelated:addWordsPage.summary.ready')}` };
        if (tab === 'have') return { color: 'var(--accent)', border: 'double', label: name };
        if (tab === 'incomplete') return { color: 'var(--warning)', border: 'dashed', label: name };
        if (tab === 'notFound') return { color: 'var(--danger)', border: 'dotted', label: name };
        return { color: 'var(--success)', label: name };
    };

    /** The mark of a word that is not ticked on "Choose words": its group, as the name of its tab says. */
    const groupMark = (rowId: string): WordMark => {
        switch (rows.get(rowId)?.group) {
            case 'owned':
                return { color: 'var(--accent)', border: 'dotted', faint: true, label: t('wordRelated:addWordsPage.choose.tabHave'), pressed: false };
            case 'not-found':
                return { color: 'var(--warning)', border: 'dashed', label: t('wordRelated:addWordsPage.choose.tabNotFound'), pressed: false };
            case 'common':
                return { color: 'var(--muted)', border: 'dotted', label: t('wordRelated:addWordsPage.choose.tabCommon'), pressed: false };
            default:
                return 'plain';
        }
    };

    const markOf = (rowId: string): WordMark => {
        if (stage === 'choose') return ticked.has(rowId) ? 'selected' : groupMark(rowId);
        if (stage === 'partOfSpeech') return partOfSpeechMark(rowId);
        const card = cardOf(rowId);
        if (!card) return unmarked(rowId);
        return stage === 'summary' ? summaryMark(card) : statusOf(card);
    };

    let legend: LegendItem[] | undefined;
    if (stage === 'choose') {
        // The marks that the text has now, in the order of the tabs.
        const ids = [...new Set(extract.tokens.map((token) => token.rowId))];
        legend = [];
        if (ids.some((id) => ticked.has(id))) {
            legend.push({ key: 'selected', label: t('wordRelated:textPanel.selected'), color: 'var(--accent)', background: 'var(--accent-soft2)' });
        }
        for (const group of ['owned', 'common', 'not-found'] as const) {
            const id = ids.find((rowId) => !ticked.has(rowId) && rows.get(rowId)?.group === group);
            const mark = id === undefined ? undefined : groupMark(id);
            if (typeof mark !== 'object') continue;
            const { label, color, border, faint } = mark;
            legend.push({ key: group, label, color, border, faint });
        }
    } else if (stage === 'partOfSpeech') {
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

    if (stage === 'summary') {
        // The groups in the order of the tabs, then the corrected words, then the words that are not saved.
        const rank = (row: IntakeRow) => (corrected.has(row.id) ? 4 : ['new', 'have', 'incomplete', 'notFound'].indexOf(summaryTabs.get(row.id) ?? 'new'));
        const seen = new Map<string, { rank: number; item: LegendItem }>();
        let notSaved = false;
        for (const row of state.rows) {
            const mark = summaryMark(row);
            if (mark.struck) {
                notSaved = true;
                continue;
            }
            seen.set(mark.label, { rank: rank(row), item: { key: mark.label, label: mark.label, color: mark.color, border: mark.border } });
        }
        legend = [...seen.values()].sort((a, b) => a.rank - b.rank).map(({ item }) => item);
        if (notSaved) legend.push({ key: 'dropped', label: dropped });
    }

    const blocked = blockedRows(state);
    const choosing = stage === 'choose';
    return (
        <TextPanelBody
            hint={t(`wordRelated:textPanel.hint.${stage === 'partOfSpeech' ? 'partOfSpeech' : stage}`)}
            legend={legend && <MarkLegend label={t(`wordRelated:textPanel.${stage === 'partOfSpeech' ? 'legend' : 'legendStatus'}`)} items={legend} />}
            show={stage === 'meaning' || stage === 'summary' ? onShow : undefined}
        >
            {(go) => (
                <TextPanel
                    text={extract.text!}
                    tokens={extract.tokens!}
                    lang={htmlLangByI18nCode(languageByLabel(state.language)?.i18n)}
                    markOf={markOf}
                    disabledOf={choosing ? (rowId) => pending || blocked(rows.get(rowId)!) : undefined}
                    interactiveOf={
                        choosing ? undefined : (rowId) => {
                            const card = cardOf(rowId);
                            return card !== undefined && (stage !== 'summary' || summaryTabs.has(card.id));
                        }
                    }
                    cardOf={choosing ? undefined : (rowId) => cardOf(rowId)?.id}
                    onWord={choosing ? (rowId) => dispatch({ type: 'toggleTick', rowId }) : (rowId) => go(cardOf(rowId)?.id)}
                />
            )}
        </TextPanelBody>
    );
}
