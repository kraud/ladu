/**
 * The not-found words of the list summary in one table with one header (`NewWordsTable`): the part of speech
 * (a select with "Auto-select"), one column for each language of the list (the pasted word in the list
 * language, a dash in the others), and the actions of `WordActions` in a last column. "Complete" waits for a part of speech. On a phone the buttons are below the
 * row. A word that stays out (dropped or dismissed) is faded and struck through. A corrected word stays in
 * the table (`correctedWord.tsx`).
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DRAFT_PARTS_OF_SPEECH } from '@/features/words/start-from-word/StartFromWord';
import { useIsMobile } from '@/lib/useMediaQuery';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import type { IntakeAction } from '../intakeState';
import { completedForms, type SummaryRow } from '../summary';
import type { IntakeRow } from '../types';
import { correctedTableRow } from './correctedWord';
import { NewWordsTable, type WordTableRow } from './NewWordsTable';
import { WordActions } from './WordActions';

/** The first column holds the select, which fits the longest part of speech of the 5 languages. */
const SELECT_COLUMN_WIDTH = 144;

export function NotFoundTable({
    entries,
    language,
    languages,
    choosePartOfSpeech,
    dismissed,
    dismissAll,
    note,
    dispatch,
}: {
    /** The words that are not ready and the corrected ones, in the order of the list. */
    entries: (IntakeRow | SummaryRow)[];
    /** The list language: the only one with a word, until the user completes it. */
    language: string;
    /** The columns: the list language and the target languages, in the order of the account. */
    languages: Lang[];
    /** "Auto-select": the user gives each word its part of speech. */
    choosePartOfSpeech: boolean;
    /** "Dismiss all" is ticked: the words that are not ready stay out, with no actions. */
    dismissed: boolean;
    /** The tick itself: in the header of the button column; on a phone in a row above the table. */
    dismissAll: ReactNode;
    /** The line below a corrected word. */
    note: (entry: SummaryRow) => ReactNode;
    dispatch: (action: IntakeAction) => void;
}) {
    const { t } = useTranslation();
    const isMobile = useIsMobile();
    const partOfSpeech = (value: string) => t(partOfSpeechLabelKey(value as PartOfSpeech));

    type TableRow = WordTableRow & { source: IntakeRow | SummaryRow };
    const openRow = (row: IntakeRow): WordTableRow => ({
        row,
        partOfSpeech: row.partOfSpeech ?? '',
        // A completed word that the user dropped keeps what the user wrote.
        forms: row.completed ? completedForms(row.completed) : ({ [language]: row.text } as Partial<Record<Lang, string>>),
        partOfSpeechCell:
            choosePartOfSpeech && !row.completed && !row.dropped && !dismissed ? (
                <Select<string>
                    value={row.partOfSpeech ?? null}
                    onValueChange={(value) => value && dispatch({ type: 'setPartOfSpeech', rowId: row.id, partOfSpeech: value })}
                >
                    <SelectTrigger
                        size="sm"
                        aria-label={t('wordRelated:addWordsPage.partOfSpeech.select', { word: row.text })}
                        className="w-30 text-xs"
                    >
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
            ) : undefined,
        out: row.dropped
            ? t('wordRelated:addWordsPage.partOfSpeech.dropped')
            : dismissed
              ? t('wordRelated:addWordsPage.meaning.notSaved')
              : undefined,
    });
    const rows: TableRow[] = entries.map((entry) => ({
        ...('forms' in entry ? correctedTableRow(t, entry, language) : openRow(entry)),
        source: entry,
    }));
    /** A dismissed word that is not dropped has nothing to do. A corrected word is never dismissed. */
    const hasActions = ({ source }: TableRow) => 'forms' in source || Boolean(source.dropped) || !dismissed;

    const cell = (entry: TableRow) => {
        if (!hasActions(entry)) return null;
        const { source } = entry;
        const [row, word] = 'forms' in source ? [source.row, source.word] : [source, source.text];
        return <WordActions row={row} word={word} dispatch={dispatch} />;
    };
    const line = (entry: TableRow) => {
        const said = 'forms' in entry.source ? note(entry.source) : null;
        // A column beside the word would leave no room for it on a phone.
        const buttons = isMobile ? cell(entry) : null;
        return said || buttons ? (
            <>
                {said}
                {buttons}
            </>
        ) : null;
    };

    return (
        <>
            {isMobile && dismissAll && <div className="border-b border-(--border) px-4 py-2.5">{dismissAll}</div>}
            <NewWordsTable
                entries={rows}
                language={language}
                languages={languages}
                firstWidth={SELECT_COLUMN_WIDTH}
                line={line}
                // With no button in any row, only the header of the column stays, narrow, with the tick.
                aside={!isMobile && rows.some(hasActions) ? cell : undefined}
                asideHeader={isMobile ? undefined : dismissAll}
            />
        </>
    );
}
