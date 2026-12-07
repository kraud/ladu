/**
 * Words of the list summary in one table with one header: one row for each word, with its part of speech, the
 * word of each language (the list language in bold), a menu of the row (`menu`) and an icon for its meaning. `line` gives the line below the row of a word, and
 * `aside` a last column beside it. On a phone the table scrolls sideways and the line stays in place.
 * The new words use `line` (Edit, or "Same meaning as" with Skip and Add). The incomplete words
 * (`IncompleteTable`) mark the languages that have a problem (`flags`: a warning icon with the reason in a
 * tooltip) and put their actions in `aside`. So do the not-found words (`NotFoundTable`), with a select of the
 * part of speech. In both, a corrected word is marked as ready (`done`): a green tint and a check icon.
 * A word that came through a form shows it before the word of the list language ("wrote → write").
 */
import type { ReactNode } from 'react';
import { CheckCircleIcon, WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';
import { LanguageHeadings } from '@/features/words/components/LanguageHeadings';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { formOrigin } from '../intakeState';
import { TextWordButton } from './TextWordButton';
import type { SummaryRow } from '../summary';

/** One row of the table. */
export type WordTableRow = Pick<SummaryRow, 'row' | 'partOfSpeech' | 'forms'> & {
    /** In place of the name of the part of speech (a select). */
    partOfSpeechCell?: ReactNode;
    /** The menu of the actions of the row (`RowMenu`). */
    menu?: ReactNode;
    /** The icon of the meaning (`MeaningMark`); none for a word with no meaning. */
    meaningMark?: ReactNode;
    /** The languages with a problem, with the text of each. */
    flags?: Partial<Record<string, string>>;
    /** A mark after the word of a language. */
    notes?: Partial<Record<string, ReactNode>>;
    /** The word stays out of the save: faded and struck through, with this text for a screen reader. */
    out?: string;
    /** The word was corrected and will be saved: a green tint, and a check icon with this text. */
    done?: string;
};

/** The width of the part-of-speech column, and the least width of a language column. */
const FIRST_WIDTH = 104;
const MEANING_WIDTH = 40;
const MENU_WIDTH = 44;
const LANGUAGE_MIN_WIDTH = 112;
/** With `aside`: five languages, the other columns and the buttons then fit from 921 px (long words wrap). */
const NARROW_MIN_WIDTH = 84;
/** The column of `aside`: three large buttons. */
const ASIDE_WIDTH = 272;
/** `asideHeader` with no `aside`: the room that the header takes at the end of its row. */
const HEADER_ONLY_WIDTH = 140;
const OUT = 'line-through opacity-50 [&>span]:line-through';

export function NewWordsTable<Row extends WordTableRow>({
    entries,
    language,
    languages,
    line,
    aside,
    asideHeader,
    firstWidth = FIRST_WIDTH,
}: {
    entries: Row[];
    /** The list language. */
    language: string;
    /** The columns, in the order of the account. */
    languages: Lang[];
    line?: (entry: Row) => ReactNode;
    aside?: (entry: Row) => ReactNode;
    /** What the header cell of the `aside` column holds. With no `aside` it stays at the end of the header row, and the rows have no column of their own for it. */
    asideHeader?: ReactNode;
    /** The width of the part-of-speech column. */
    firstWidth?: number;
}) {
    const { t } = useTranslation();
    const languageMinWidth = aside ? NARROW_MIN_WIDTH : LANGUAGE_MIN_WIDTH;
    // No column of icons when no word has a meaning (the words that were not found).
    const meanings = entries.some((entry) => entry.meaningMark);
    const menus = entries.some((entry) => entry.menu);
    // Then the last cell of each row takes the room under the header.
    const headerOnly = !aside && Boolean(asideHeader);
    const headerOnlyWidth = HEADER_ONLY_WIDTH - (meanings ? MEANING_WIDTH : 0);
    return (
        <div className="@container relative overflow-x-auto">
            <table className="dtable flat table-fixed" style={{ minWidth: firstWidth + (menus ? MENU_WIDTH : 0) + (meanings ? MEANING_WIDTH : 0) + languages.length * languageMinWidth + (aside ? ASIDE_WIDTH : 0) + (headerOnly ? headerOnlyWidth : 0) }}>
                <colgroup>
                    <col style={{ width: firstWidth }} />
                    {languages.map((name) => (
                        <col key={name} />
                    ))}
                    {menus && <col style={{ width: MENU_WIDTH }} />}
                    {meanings && <col style={{ width: MEANING_WIDTH }} />}
                    {headerOnly && <col style={{ width: headerOnlyWidth }} />}
                    {aside && <col style={{ width: ASIDE_WIDTH }} />}
                </colgroup>
                <thead>
                    <tr>
                        <th />
                        <LanguageHeadings languages={languages} />
                        {menus && <th />}
                        {meanings && !headerOnly && <th />}
                        {headerOnly && (
                            <th colSpan={meanings ? 2 : 1} className="text-right">
                                {asideHeader}
                            </th>
                        )}
                        {aside && <th className="!border-l !border-(--border) text-center">{asideHeader}</th>}
                    </tr>
                </thead>
                {entries.map((entry) => {
                    const below = line?.(entry);
                    return (
                        // One section for each word, with a border between two words.
                        <tbody
                            key={entry.row.id}
                            data-testid="summary-row"
                            data-intake-row={entry.row.id}
                            tabIndex={-1}
                            className={cn(
                                'scroll-my-28 outline-none [&>tr:last-child>td]:!border-b [&>tr:last-child>td]:!border-(--border) [&:last-child>tr:last-child>td]:!border-b-0',
                                entry.done && 'bg-(--success-soft)',
                            )}
                        >
                            <tr>
                                <td className={cn('!whitespace-normal', below && '!border-b-0', entry.out && OUT)}>
                                    {entry.out && <span className="sr-only">{entry.out}</span>}
                                    {entry.done && (
                                        <IconTooltip label={entry.done} text={entry.done} className="-m-1.5 mr-0 p-1.5 align-middle text-(--success)">
                                            <CheckCircleIcon size={15} weight="fill" aria-hidden />
                                        </IconTooltip>
                                    )}
                                    {entry.partOfSpeechCell ?? (
                                        <span className="hint text-xs">
                                            {entry.partOfSpeech ? t(partOfSpeechLabelKey(entry.partOfSpeech as PartOfSpeech)) : '—'}
                                        </span>
                                    )}
                                </td>
                                {languages.map((name, index) => {
                                    const from = name === language && entry.forms[name] ? formOrigin(entry.row) : undefined;
                                    return (
                                        <td
                                            key={name}
                                            colSpan={headerOnly && !meanings && index === languages.length - 1 ? 2 : undefined}
                                            className={cn(
                                                'word-cell cell-word !whitespace-normal wrap-anywhere',
                                                below && '!border-b-0',
                                                name === language && 'font-bold',
                                                entry.out && OUT,
                                            )}
                                        >
                                            {from && (
                                                <span aria-hidden className="mr-1 font-normal text-(--muted)">
                                                    {from} →
                                                </span>
                                            )}
                                            {entry.flags?.[name] ? (
                                                <span className="inline-flex items-center gap-1.5 text-(--warning)">
                                                    {/* The padding makes the target of a finger larger than the icon. */}
                                                    <IconTooltip label={entry.flags[name]} text={entry.flags[name]} className="-m-1.5 p-1.5">
                                                        <WarningIcon size={13} weight="bold" aria-hidden />
                                                    </IconTooltip>
                                                    {entry.forms[name] || '—'}
                                                </span>
                                            ) : (
                                                entry.forms[name] ? (
                                                    name === language ? <TextWordButton cardId={entry.row.id}>{entry.forms[name]}</TextWordButton> : entry.forms[name]
                                                ) : (
                                                    <span className="hint">—</span>
                                                )
                                            )}
                                            {from && <span className="sr-only"> {t('wordRelated:addWordsPage.fromForm', { form: from })}</span>}
                                            {entry.notes?.[name]}
                                        </td>
                                    );
                                })}
                                {menus && (
                                    <td className={cn('!px-1 text-center', below && '!border-b-0')}>{entry.menu}</td>
                                )}
                                {meanings && (
                                    <td
                                        colSpan={headerOnly ? 2 : undefined}
                                        className={cn(headerOnly ? 'text-right' : '!px-1 text-center', below && '!border-b-0', entry.out && 'opacity-50')}
                                    >
                                        {entry.meaningMark}
                                    </td>
                                )}
                                {/* Beside the line below too, so that no border stops at the buttons. */}
                                {aside && (
                                    <td rowSpan={below ? 2 : undefined} className="!border-l !border-(--border) !p-3 !whitespace-normal">
                                        {aside(entry)}
                                    </td>
                                )}
                            </tr>
                            {below && (
                                <tr>
                                    <td colSpan={languages.length + 1 + (menus ? 1 : 0) + (meanings ? 1 : 0) + (headerOnly ? 1 : 0)} className="!p-0 !whitespace-normal">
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
