/**
 * One found word of the meaning stage: a table with the word of each language (the list language in bold),
 * in the style of the summary cards: the words, and the dictionary's definition below them. A word with more
 * than one meaning has a caret on the row of the words; open, the table lists every meaning in the same form,
 * with a radio button in the first column (the part of speech then moves to the top left cell). The choice of
 * another meaning closes the list; the arrow keys, which choose as they move, leave it open.
 * The header row has the mark of a doubtful word (`badge`) at the left, in the cell above the part of speech, and the
 * menu of the word (`menu`) at the right, with the flags of the languages between them (never in a row of their own).
 * The caret is in the same last column, which stays at the right edge when the table scrolls sideways; the
 * definitions stay in place. When the card is narrower than the table needs with the full mark, the card is
 * `compact`: `badge` is a function that gets `compact` and gives the icon-only mark, and the first column is narrower.
 * A word with 2 or more parts of speech (`partsOfSpeech`) has a select in the first column. When the meanings are
 * open, the part of speech moves to the header cell, after the mark. A dropped word is grey and struck through.
 */
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { LanguageHeadings } from '@/features/words/components/LanguageHeadings';
import { senseLine, wordWithGender } from '@/features/words/start-from-word/senseText';
import { useElementWidth } from '@/lib/useElementWidth';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import type { SenseGroup } from '../types';
import { EstonianLater } from './EstonianLater';
import { TextWordButton } from './TextWordButton';

/**
 * The column widths: the first column (part of speech and the header mark), the last column (the menu and the
 * caret), and the least width of a language. The first column needs 144 px for the full mark (up to 119 px in
 * Spanish, and the padding); compact (an icon of 27 px) 104 px on a desktop and 88 px on a phone. The last column
 * needs 48 px (the menu of 32 px, and the padding). A narrower table makes the card scroll sideways.
 */
const FIRST_WIDTH = { full: 144, compact: { desktop: 104, phone: 88 } };
const LAST_WIDTH = 48;
const LANGUAGE_MIN_WIDTH = 112;

export function MeaningCard({
    word,
    rowId,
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
    /** The id of the card: the word of the list language leads to the word in the text panel (a text page). */
    rowId?: string;
    partOfSpeech: string;
    /** The groups of the row's part of speech, best first. */
    groups: SenseGroup[];
    chosen: SenseGroup;
    /** The list language. */
    language: string;
    /** The list language and the target languages, in the order of the account. */
    languages: string[];
    badge?: ReactNode | ((compact: boolean) => ReactNode);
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
    // The card is compact when it is narrower than the table needs with the full mark (0: not measured yet).
    const { ref: scroller, width: cardWidth } = useElementWidth();
    const compact = cardWidth > 0 && cardWidth < FIRST_WIDTH.full + LAST_WIDTH + languages.length * LANGUAGE_MIN_WIDTH;
    const firstWidth = compact ? FIRST_WIDTH.compact[size] : FIRST_WIDTH.full;
    const mark = typeof badge === 'function' ? badge(compact) : badge;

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
                        name === language && rowId ? <TextWordButton cardId={rowId}>{wordWithGender(found)}</TextWordButton> : wordWithGender(found)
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
        <div ref={scroller} className="@container relative overflow-x-auto">
            <table
                className="dtable flat table-fixed"
                style={{ minWidth: firstWidth + LAST_WIDTH + languages.length * LANGUAGE_MIN_WIDTH }}
            >
                <colgroup>
                    <col style={{ width: firstWidth }} />
                    {languages.map((name) => (
                        <col key={name} />
                    ))}
                    <col style={{ width: LAST_WIDTH }} />
                </colgroup>
                <thead>
                    <tr>
                        <th className="!whitespace-normal">
                            {(mark || expanded) && (
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    {mark}
                                    {expanded && partOfSpeechName}
                                </div>
                            )}
                        </th>
                        <LanguageHeadings languages={languages} />
                        <th className="right-0 !z-[2] !px-2 !text-right">{menu}</th>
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
            {table}
            {!expanded && definition(chosen)}
        </>
    );
}
