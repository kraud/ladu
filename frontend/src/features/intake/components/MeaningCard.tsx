/**
 * One found word of the meaning stage: a table with the word of each language (the list language in bold),
 * in the style of the summary cards. A word with more than one meaning has a caret on the same row; open,
 * each meaning takes the full width of the table (the dictionary's definition, then its words under the
 * same columns). The "Check" mark is at the top right and the caret is in the last column, which stays at
 * the right edge. On a phone the table scrolls sideways, so the mark is above it and the definitions stay.
 */
import { Fragment, useState, type ReactNode } from 'react';
import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { FlagIcon } from '@/components/common/FlagIcon';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { senseLine, wordWithGender } from '@/features/words/start-from-word/senseText';
import { languageByLabel } from '@/lib/language';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import type { SenseGroup } from '../types';
import { EstonianLater } from './EstonianLater';

/** The column widths: part of speech and the right column (desktop, phone), and the least width of a language. */
const FIRST_WIDTH = { desktop: 104, phone: 88 };
const LAST_WIDTH = { desktop: 104, phone: 44 };
const LANGUAGE_MIN_WIDTH = 112;

export function MeaningCard({
    word,
    partOfSpeech,
    groups,
    chosen,
    language,
    languages,
    badge,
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
    onChoose: (groupId: string) => void;
}) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const several = groups.length > 1;
    const isMobile = useIsMobile();
    const size = isMobile ? 'phone' : 'desktop';

    const cells = (group: SenseGroup) =>
        languages.map((name) => {
            const found = name === language ? group.source : group.words[name]?.[0];
            return (
                <td key={name} className={cn('word-cell cell-word !whitespace-normal wrap-anywhere', name === language && 'font-bold')}>
                    {found ? (
                        wordWithGender(found)
                    ) : name === 'Estonian' && group.ekilexNeeded ? (
                        <EstonianLater />
                    ) : (
                        <span className="hint">
                            {t('wordRelated:addWordsPage.meaning.noWord', { language: t(`common:languages.${name.toLowerCase()}`) })}
                        </span>
                    )}
                </td>
            );
        });
    const sense = (group: SenseGroup) => senseLine({ english: group.lemma, sense: group.sense }, language) || group.lemma;

    const table = (
        <div className="overflow-x-auto">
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
                        <th />
                        {languages.map((name) => (
                            <th key={name} className="lang-col">
                                <span className="flex items-center gap-1.5">
                                    <FlagIcon lang={languageByLabel(name)?.key ?? name} title={languageByLabel(name)?.native ?? name} />
                                    {languageByLabel(name)?.key}
                                </span>
                            </th>
                        ))}
                        <th className="right-0 !z-[2] !px-2 !text-right">{!isMobile && badge}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td className="!whitespace-normal">
                            <span className="hint text-xs">{t(partOfSpeechLabelKey(partOfSpeech as PartOfSpeech))}</span>
                        </td>
                        {cells(chosen)}
                        <td className="sticky right-0 bg-(--surface) !px-2 !py-0 text-right">
                            {several && (
                                <button
                                    type="button"
                                    className="icon-btn ml-auto cursor-pointer"
                                    aria-expanded={open}
                                    aria-label={t(`wordRelated:addWordsPage.meaning.${open ? 'hide' : 'show'}`, { word })}
                                    onClick={() => setOpen((current) => !current)}
                                >
                                    {open ? <CaretUpIcon size={16} /> : <CaretDownIcon size={16} />}
                                </button>
                            )}
                        </td>
                    </tr>
                </tbody>
                {several && open && (
                    // A table section of its own: the radio group of the meanings.
                    <RadioGroup
                        render={<tbody />}
                        className="!table-row-group"
                        aria-label={t('wordRelated:addWordsPage.meaning.group', { word })}
                        value={chosen.id}
                        onValueChange={(value) => onChoose(String(value))}
                    >
                        {groups.map((group) => (
                            <Fragment key={group.id}>
                                <tr className="[&>td]:!border-b-0 [&>td]:!pb-0">
                                    <td colSpan={languages.length + 2} className="!whitespace-normal">
                                        {/* The words row below is a part of the choice too. */}
                                        <label className="flex cursor-pointer items-start gap-2.5 text-sm max-[920px]:sticky max-[920px]:left-3 max-[920px]:w-fit max-[920px]:max-w-[calc(100vw-4.5rem)]">
                                            <RadioGroupItem value={group.id} className="mt-0.5" />
                                            <span className="flex flex-wrap items-baseline gap-x-2">
                                                {/* The dictionary's own text is English. */}
                                                <span lang="en">{sense(group)}</span>
                                                {group.senseCount > 1 && (
                                                    <span className="hint">
                                                        {t('wordRelated:addWordsPage.meaning.similar', { count: group.senseCount - 1 })}
                                                    </span>
                                                )}
                                            </span>
                                        </label>
                                    </td>
                                </tr>
                                <tr data-testid="meaning-words" className="cursor-pointer" onClick={() => onChoose(group.id)}>
                                    <td />
                                    {cells(group)}
                                    <td />
                                </tr>
                            </Fragment>
                        ))}
                    </RadioGroup>
                )}
            </table>
        </div>
    );

    return (
        <>
            {isMobile && badge && <div className="flex justify-end px-2 pt-2">{badge}</div>}
            {table}
            {!(several && open) && (
                <p lang="en" className="px-4 py-2 text-center text-[13px] text-(--muted)">
                    {sense(chosen)}
                </p>
            )}
        </>
    );
}
