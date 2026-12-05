/**
 * The not-found words of the list summary in one table with one header (`NewWordsTable`): the part of speech
 * (a select with "Auto-select"), one column for each language of the list (the pasted word in the list
 * language, a dash in the others), and the actions of `WordActions` in a last column. "Complete in Add word" waits for a part of speech. On a phone the buttons are below the
 * row. A word that stays out (dropped or dismissed) is faded and struck through.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DRAFT_PARTS_OF_SPEECH } from '@/features/words/start-from-word/StartFromWord';
import { useIsMobile } from '@/lib/useMediaQuery';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import type { IntakeAction } from '../intakeState';
import type { IntakeRow } from '../types';
import { NewWordsTable } from './NewWordsTable';
import { CompleteAction, DropAction } from './WordActions';

/** The first column holds the select, which fits the longest part of speech of the 5 languages. */
const SELECT_COLUMN_WIDTH = 144;

export function NotFoundTable({
    rows,
    language,
    languages,
    choosePartOfSpeech,
    dismissed,
    dismissAll,
    dispatch,
}: {
    rows: IntakeRow[];
    /** The list language: the only one with a word. */
    language: string;
    /** The columns: the list language and the target languages, in the order of the account. */
    languages: Lang[];
    /** "Auto-select": the user gives each word its part of speech. */
    choosePartOfSpeech: boolean;
    /** "Dismiss all" is ticked: the words stay out, with no actions. */
    dismissed: boolean;
    /** The tick itself: in the header of the button column; on a phone in a row above the table. */
    dismissAll: ReactNode;
    dispatch: (action: IntakeAction) => void;
}) {
    const { t } = useTranslation();
    const isMobile = useIsMobile();
    const partOfSpeech = (value: string) => t(partOfSpeechLabelKey(value as PartOfSpeech));
    /** A dismissed word that is not dropped has nothing to do. */
    const hasActions = (row: IntakeRow) => Boolean(row.dropped) || !dismissed;

    const entries = rows.map((row) => ({
        row,
        partOfSpeech: row.partOfSpeech ?? '',
        forms: { [language]: row.text } as Partial<Record<Lang, string>>,
        partOfSpeechCell:
            choosePartOfSpeech && !row.dropped && !dismissed ? (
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
    }));

    const actions = ({ row }: { row: IntakeRow }) =>
        hasActions(row) ? (
            <div className="flex min-h-[76px] w-full gap-2">
                {!row.dropped && <CompleteAction rowId={row.id} word={row.text} partOfSpeech={row.partOfSpeech} />}
                <DropAction word={row.text} dropped={!!row.dropped} onClick={() => dispatch({ type: 'drop', rowId: row.id })} />
            </div>
        ) : null;

    return (
        <>
            {isMobile && dismissAll && <div className="border-b border-(--border) px-4 py-2.5">{dismissAll}</div>}
            <NewWordsTable
                entries={entries}
                language={language}
                languages={languages}
                firstWidth={SELECT_COLUMN_WIDTH}
                // A column beside the word would leave no room for it on a phone.
                line={isMobile ? actions : undefined}
                // With no button in any row, only the header of the column stays, narrow, with the tick.
                aside={!isMobile && rows.some(hasActions) ? actions : undefined}
                asideHeader={isMobile ? undefined : dismissAll}
            />
        </>
    );
}
