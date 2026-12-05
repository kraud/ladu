/**
 * The new words of the list summary in one table with one header: one row for each word, with its part of
 * speech and the word of each language, the list language in bold. `line` gives the line below the row of a
 * word (Edit, or "Same meaning as" with Skip and Add). On a phone the table scrolls sideways and that line
 * stays in place. An incomplete word (`IncompleteCard`) uses it for its one row, with the languages that
 * have a problem marked (`flags`).
 */
import type { ReactNode } from 'react';
import { WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { LanguageHeadings } from '@/features/words/components/LanguageHeadings';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import type { SummaryRow } from '../summary';

/** One row of the table. `flags`: the languages with a problem, with the text of each. */
export type WordTableRow = Pick<SummaryRow, 'row' | 'partOfSpeech' | 'forms'> & { flags?: Partial<Record<string, string>> };

/** The width of the part-of-speech column, and the least width of a language column. */
const FIRST_WIDTH = 104;
const LANGUAGE_MIN_WIDTH = 112;

export function NewWordsTable<Row extends WordTableRow>({
    entries,
    language,
    languages,
    line,
    languageMinWidth = LANGUAGE_MIN_WIDTH,
}: {
    entries: Row[];
    /** The list language. */
    language: string;
    /** The columns, in the order of the account. */
    languages: Lang[];
    line?: (entry: Row) => ReactNode;
    /** The least width of a language column; a table with a column of buttons beside it needs less. */
    languageMinWidth?: number;
}) {
    const { t } = useTranslation();
    return (
        <div className="@container overflow-x-auto">
            <table className="dtable flat table-fixed" style={{ minWidth: FIRST_WIDTH + languages.length * languageMinWidth }}>
                <colgroup>
                    <col style={{ width: FIRST_WIDTH }} />
                    {languages.map((name) => (
                        <col key={name} />
                    ))}
                </colgroup>
                <thead>
                    <tr>
                        <th />
                        <LanguageHeadings languages={languages} />
                    </tr>
                </thead>
                {entries.map((entry) => {
                    const below = line?.(entry);
                    return (
                        // One section for each word, with a border between two words.
                        <tbody
                            key={entry.row.id}
                            // Its own row of the summary; a card with one table has the mark on itself.
                            data-testid={line ? 'summary-row' : undefined}
                            className="[&>tr:last-child>td]:!border-b [&>tr:last-child>td]:!border-(--border) [&:last-child>tr:last-child>td]:!border-b-0"
                        >
                            <tr>
                                <td className={cn('!whitespace-normal', below && '!border-b-0')}>
                                    <span className="hint text-xs">{t(partOfSpeechLabelKey(entry.partOfSpeech as PartOfSpeech))}</span>
                                </td>
                                {languages.map((name) => (
                                    <td
                                        key={name}
                                        className={cn(
                                            'word-cell cell-word !whitespace-normal wrap-anywhere',
                                            below && '!border-b-0',
                                            name === language && 'font-bold',
                                        )}
                                    >
                                        {entry.flags?.[name] ? (
                                            <span className="inline-flex items-center gap-1.5 text-(--warning)">
                                                <WarningIcon size={13} weight="bold" role="img" aria-label={entry.flags[name]} />
                                                {entry.forms[name] || '—'}
                                            </span>
                                        ) : (
                                            entry.forms[name] || <span className="hint">—</span>
                                        )}
                                    </td>
                                ))}
                            </tr>
                            {below && (
                                <tr>
                                    <td colSpan={languages.length + 1} className="!p-0 !whitespace-normal">
                                        {/* As wide as the visible part of the table. */}
                                        <div className="sticky left-0 flex w-[100cqw] flex-wrap items-center gap-x-4 gap-y-2 px-3 pt-1 pb-2.5">
                                            {below}
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    );
                })}
            </table>
        </div>
    );
}
