/**
 * The incomplete words of the list summary in one table with one header (`NewWordsTable`): what the dictionary
 * gave in each language (a language with a problem is marked), and for each word the buttons of `WordActions`
 * in a last column: "Complete", "Keep as is" and "Drop". On a phone the buttons are below the row.
 * A word that stays out (dropped or dismissed) is faded and struck through. A corrected word stays in the
 * table (`correctedWord.tsx`).
 */
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '@/lib/useMediaQuery';
import type { Lang } from '@/ts/enums';
import { chosenGroup, type IntakeAction } from '../intakeState';
import { completedForms, type IncompleteRow, type SummaryRow } from '../summary';
import { correctedTableRow } from './correctedWord';
import { MeaningMark } from './MeaningMark';
import { NewWordsTable, type WordTableRow } from './NewWordsTable';
import { WordActions } from './WordActions';

/** The problem of one language, in words. */
function problemText(t: TFunction, entry: IncompleteRow, language: string): string {
    const status = entry.translations.find((translation) => translation.language === language)?.status;
    const key = status === 'not-found' ? 'noEntry' : status === 'error' ? 'lookupFailed' : 'missing';
    return t(`wordRelated:addWordsPage.summary.${key}`, { language: t(`common:languages.${language.toLowerCase()}`) });
}

/** The word of each language that the lookup gave, with the list word when it gave none. */
export function incompleteForms(entry: IncompleteRow, listLanguage: string): Partial<Record<Lang, string>> {
    const forms = Object.fromEntries(entry.translations.filter(({ word }) => word).map(({ language, word }) => [language, word]));
    return { [listLanguage]: entry.word, ...forms };
}

export function IncompleteTable({
    entries,
    language,
    languages,
    dismissed,
    dismissAll,
    note,
    dispatch,
}: {
    /** The words that are not ready and the corrected ones, in the order of the list. */
    entries: (IncompleteRow | SummaryRow)[];
    /** The list language. */
    language: string;
    /** The columns, in the order of the account. */
    languages: Lang[];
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

    type TableRow = WordTableRow & { source: IncompleteRow | SummaryRow };
    const openRow = (entry: IncompleteRow): WordTableRow => {
        const group = chosenGroup(entry.row);
        // A completed word that the user dropped keeps what the user wrote.
        const { completed } = entry.row;
        return {
            row: entry.row,
            partOfSpeech: entry.row.partOfSpeech as string,
            forms: completed ? completedForms(completed) : incompleteForms(entry, language),
            meaningMark: group && <MeaningMark word={entry.word} meanings={[group]} language={language} />,
            // `_word` is a problem of the whole word (too few languages): "Keep as is" is then off, with the reason.
            flags: completed
                ? undefined
                : Object.fromEntries(
                      Object.keys(entry.problems).filter((name) => name !== '_word').map((name) => [name, problemText(t, entry, name)]),
                  ),
            out: entry.row.dropped
                ? t('wordRelated:addWordsPage.partOfSpeech.dropped')
                : dismissed
                  ? t('wordRelated:addWordsPage.meaning.notSaved')
                  : undefined,
        };
    };
    const rows: TableRow[] = entries.map((entry) => ({
        ...('forms' in entry ? correctedTableRow(t, entry, language) : openRow(entry)),
        source: entry,
    }));
    /** A dismissed word that is not dropped has nothing to do. A corrected word is never dismissed. */
    const hasActions = ({ source }: TableRow) => 'forms' in source || Boolean(source.row.dropped) || !dismissed;

    const cell = (entry: TableRow) =>
        hasActions(entry) ? (
            <WordActions row={entry.source.row} word={entry.source.word} canKeep={Boolean(entry.source.canKeep)} dispatch={dispatch} />
        ) : null;
    const line = (entry: TableRow) => {
        const said = 'forms' in entry.source ? note(entry.source) : null;
        // A column beside the words would be off the screen of a phone.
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
                line={line}
                // With no button in any row, only the header of the column stays, narrow, with the tick.
                aside={!isMobile && rows.some(hasActions) ? cell : undefined}
                asideHeader={isMobile ? undefined : dismissAll}
            />
        </>
    );
}
