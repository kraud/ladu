/**
 * One found word of the meaning stage: a table with the word of each language (the list language in bold),
 * in the style of the summary cards: the words, and the dictionary's definition below them. A word with more
 * than one meaning has a caret on the row of the words; open, the table lists every meaning in the same form,
 * with a radio button in the first column (the part of speech then moves to the top left cell). The choice of
 * another meaning closes the list; the arrow keys, which choose as they move, leave it open.
 * The mark of a doubtful word (`badge`) and the menu of the word (`menu`) are at the top right and the caret is in
 * the last column, which stays at the right edge. On a phone the table scrolls sideways, so the mark and the menu
 * are above it and the definitions stay in place. A word with 2 or more parts of speech (`partsOfSpeech`) has a
 * select in the top left cell. A dropped word is grey and struck through.
 */
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { LanguageHeadings } from '@/features/words/components/LanguageHeadings';
import { senseLine, wordWithGender } from '@/features/words/start-from-word/senseText';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import type { SenseGroup } from '../types';
import { EstonianLater } from './EstonianLater';

/**
 * The column widths: part of speech and the right column (desktop, phone), and the least width of a language.
 * The desktop right column holds the confirm mark in every UI language (see `ConfirmMark`, plus the cell
 * padding); a narrower one makes the table scroll sideways.
 */
const FIRST_WIDTH = { desktop: 104, phone: 88 };
const LAST_WIDTH = { desktop: 184, phone: 44 };
const LANGUAGE_MIN_WIDTH = 112;

export function MeaningCard({
    word,
    partOfSpeech,
    groups,
    chosen,
    language,
    languages,
    badge,
    menu,
    dropped,
    partsOfSpeech,
    onPartOfSpeech,
    origin,
    onChoose,
}: {
    /** The pasted word, for the names of the controls. */
    word: string;
    partOfSpeech: string;
    /** The groups of the row's part of speech, best first. */
    groups: SenseGroup[];
    chosen: SenseGroup;
    /** The list language. */
    language: string;
    /** The list language and the target languages, in the order of the account. */
    languages: string[];
    badge?: ReactNode;
    /** The menu of the word (a three-dots button), after the mark. */
    menu?: ReactNode;
    /** A dropped word is not saved: the card is grey and struck through, and its part of speech is fixed. */
    dropped?: boolean;
    /** Every part of speech that the word has; with 2 or more, the part of speech has a select. */
    partsOfSpeech?: readonly string[];
    onPartOfSpeech?: (partOfSpeech: string) => void;
    /** The pasted form that a meaning came from (`formOrigin`): shown before its word of the list language. */
    origin?: (group: SenseGroup) => string | undefined;
    onChoose: (groupId: string) => void;
}) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const id = useId();
    const caretButton = useRef<HTMLButtonElement>(null);
    /** Open and closed have their own caret button: give the focus to the new one. */
    const refocus = useRef(false);
    const byArrow = useRef(false);
    useEffect(() => {
        if (!refocus.current) return;
        refocus.current = false;
        caretButton.current?.focus();
    }, [open]);
    const several = groups.length > 1;
    const isMobile = useIsMobile();
    const size = isMobile ? 'phone' : 'desktop';

    const cells = (group: SenseGroup) =>
        languages.map((name) => {
            const found = name === language ? group.source : group.words[name]?.[0];
            const from = name === language ? origin?.(group) : undefined;
            return (
                <td
                    key={name}
                    className={cn('word-cell cell-word !whitespace-normal wrap-anywhere', name === language && 'font-bold', dropped && 'text-(--muted) line-through')}
                >
                    {/* The grey form and the arrow are for the eyes; a screen reader hears the text after the word. */}
                    {from && (
                        <span aria-hidden className="mr-1 font-normal text-(--muted)">
                            {from} →
                        </span>
                    )}
                    {found ? (
                        wordWithGender(found)
                    ) : name === 'Estonian' && group.ekilexNeeded ? (
                        <EstonianLater />
                    ) : (
                        <span className="hint">
                            {t('wordRelated:addWordsPage.meaning.noWord', { language: t(`common:languages.${name.toLowerCase()}`) })}
                        </span>
                    )}
                    {from && <span className="sr-only"> {t('wordRelated:addWordsPage.fromForm', { form: from })}</span>}
                </td>
            );
        });
    const sense = (group: SenseGroup) => senseLine({ english: group.lemma, sense: group.sense }, language) || group.lemma;
    const expanded = several && open;
    const partOfSpeechLabel = <span className="hint text-xs">{t(partOfSpeechLabelKey(partOfSpeech as PartOfSpeech))}</span>;
    const partOfSpeechName =
        !dropped && onPartOfSpeech && partsOfSpeech && partsOfSpeech.length > 1 ? (
            <Select<string>
                value={partOfSpeech}
                onValueChange={(value) => {
                    if (value && value !== partOfSpeech) onPartOfSpeech(value);
                }}
            >
                {/* The name of the part of speech is the button: it opens the other ones. */}
                <SelectTrigger
                    aria-label={t('wordRelated:addWordsPage.partOfSpeech.select', { word })}
                    className="-ml-2 cursor-pointer gap-0.5 border-transparent px-2 py-0 hover:bg-muted data-[size=default]:h-7"
                >
                    {partOfSpeechLabel}
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} align="start">
                    {partsOfSpeech.map((value) => (
                        <SelectItem key={value} value={value}>
                            {t(partOfSpeechLabelKey(value as PartOfSpeech))}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        ) : (
            partOfSpeechLabel
        );

    function toggle() {
        refocus.current = true;
        setOpen((current) => !current);
    }

    /** A new meaning closes the list, unless an arrow key chose it. */
    function choose(groupId: string) {
        if (groupId === chosen.id) return;
        onChoose(groupId);
        if (byArrow.current) return;
        refocus.current = true;
        setOpen(false);
    }

    const caretCell = (
        <td className="sticky right-0 bg-(--surface) !px-2 !py-0 text-right">
            {several && (
                <button
                    ref={caretButton}
                    type="button"
                    className="icon-btn ml-auto cursor-pointer"
                    aria-expanded={open}
                    aria-label={t(`wordRelated:addWordsPage.meaning.${open ? 'hide' : 'show'}`, { word })}
                    onClick={toggle}
                >
                    {open ? <CaretUpIcon size={16} /> : <CaretDownIcon size={16} />}
                </button>
            )}
        </td>
    );

    /** The definition under the words, as wide as the visible part of the table, after a short line. */
    const definition = (group: SenseGroup, id?: string) => (
        <>
            <span aria-hidden data-testid="meaning-separator" className="mx-auto block h-px w-[30%] bg-(--border)" />
            <p id={id} className="flex flex-wrap items-baseline justify-center gap-x-2 px-4 py-2 text-center text-[13px] text-(--muted)">
                {/* The dictionary's own text is English. */}
                <span lang="en" className="italic">
                    “{sense(group)}”
                </span>
                {expanded && group.senseCount > 1 && (
                    <span className="hint">{t('wordRelated:addWordsPage.meaning.similar', { count: group.senseCount - 1 })}</span>
                )}
            </p>
        </>
    );

    // `relative`: the hidden text of the form mark is absolute, and without it the page gets as wide as the table.
    const table = (
        <div className="@container relative overflow-x-auto">
            <table
                className="dtable flat table-fixed"
                style={{ minWidth: FIRST_WIDTH[size] + LAST_WIDTH[size] + languages.length * LANGUAGE_MIN_WIDTH }}
            >
                <colgroup>
                    <col style={{ width: FIRST_WIDTH[size] }} />
                    {languages.map((name) => (
                        <col key={name} />
                    ))}
                    <col style={{ width: LAST_WIDTH[size] }} />
                </colgroup>
                <thead>
                    <tr>
                        <th className="!whitespace-normal">{expanded && partOfSpeechName}</th>
                        <LanguageHeadings languages={languages} />
                        <th className="right-0 !z-[2] !px-2 !text-right">
                            {!isMobile && (badge || menu) && (
                                <div className="flex items-center justify-end gap-1">
                                    {badge}
                                    {menu}
                                </div>
                            )}
                        </th>
                    </tr>
                </thead>
                {expanded ? (
                    // The table section is the radio group of the meanings.
                    <RadioGroup
                        render={<tbody />}
                        className="!table-row-group"
                        aria-label={t('wordRelated:addWordsPage.meaning.group', { word })}
                        value={chosen.id}
                        onValueChange={(value) => choose(String(value))}
                        onKeyDownCapture={(event: KeyboardEvent) => {
                            byArrow.current = event.key.startsWith('Arrow');
                            // Space or Enter on the meaning that the arrow keys chose: take it and close.
                            const radio = event.target as HTMLElement;
                            if ((event.key === ' ' || event.key === 'Enter') && radio.getAttribute('aria-checked') === 'true') {
                                event.preventDefault();
                                toggle();
                            }
                        }}
                        onPointerDownCapture={() => {
                            byArrow.current = false;
                        }}
                    >
                        {groups.map((group, index) => (
                            <Fragment key={group.id}>
                                <tr data-testid="meaning-words" className="cursor-pointer [&>td]:!border-b-0" onClick={() => choose(group.id)}>
                                    {/* The click of the row chooses; the radio button does it by itself. */}
                                    <td onClick={(event) => event.stopPropagation()}>
                                        <RadioGroupItem value={group.id} aria-labelledby={`${id}-${index}`} className="align-middle" />
                                    </td>
                                    {cells(group)}
                                    {index === 0 ? caretCell : <td />}
                                </tr>
                                <tr className="cursor-pointer" onClick={() => choose(group.id)}>
                                    <td colSpan={languages.length + 2} className="!p-0 !whitespace-normal">
                                        <div className="sticky left-0 w-[100cqw]">{definition(group, `${id}-${index}`)}</div>
                                    </td>
                                </tr>
                            </Fragment>
                        ))}
                    </RadioGroup>
                ) : (
                    <tbody>
                        <tr>
                            <td className="!whitespace-normal">{partOfSpeechName}</td>
                            {cells(chosen)}
                            {caretCell}
                        </tr>
                    </tbody>
                )}
            </table>
        </div>
    );

    return (
        <>
            {isMobile && (badge || menu) && (
                <div className="flex items-center justify-end gap-1 px-2 pt-2">
                    {badge}
                    {menu}
                </div>
            )}
            {table}
            {!expanded && definition(chosen)}
        </>
    );
}
