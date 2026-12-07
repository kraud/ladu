/**
 * One word of a tag that the user already has, on the clone review page: the user's own word and the tag's word
 * as two rows (`CompareRows`), and one button for each choice
 * (Skip, Clone, Merge) in a cell as high as the two rows. The buttons are a radio group. The style of the words
 * follows the choice: struck through, bold or italics.
 * The list summary of `/add-words` uses it too, with its own texts, a second word that is not saved yet,
 * and the merge resolved in the card (`resolution`). On a phone all buttons go under the words: those of the
 * merge in one row below the table, then the choice.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowsMergeIcon, CopyIcon, InfoIcon, ProhibitIcon } from '@phosphor-icons/react';
import { RadioButton } from '@/components/common/RadioButton';
import { RadioGroup } from '@/components/ui/radio-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIsMobile } from '@/lib/useMediaQuery';
import { partOfSpeechLabelKey } from '@/lib/words';
import { LanguageHeadings } from '@/features/words/components/LanguageHeadings';
import { ChoiceToggle, ResultRow, WordRow } from '@/features/words/components/CompareRows';
import type { LanguageSide } from '@/features/words/merge/mergeChoices';
import type { Lang } from '@/ts/enums';
import { CLONE_CHOICES } from '../cloneReview';
import type { CloneChoice, ClonePreviewMatch } from '../types';

/** The icon of each choice; the footer buttons use the same ones, smaller. */
export const choiceIcon = (choice: CloneChoice, size = 18): ReactNode => {
    const Icon = { skip: ProhibitIcon, clone: CopyIcon, merge: ArrowsMergeIcon }[choice];
    return <Icon size={size} aria-hidden="true" />;
};

interface Props {
    match: Omit<ClonePreviewMatch, 'historyLost'>;
    /** The languages to show as columns, in the order of the account. */
    languages: Lang[];
    userName: string;
    /** The name of the author of the tag: the badge of the tag's word. */
    authorName: string;
    /** The name of the group of radios. */
    label: string;
    choice: CloneChoice;
    onChoose: (choice: CloneChoice) => void;
    /** Other texts and icons than those of the clone review; `clone` is then "Add". */
    texts?: {
        choice: Record<CloneChoice, string>;
        hint: Record<CloneChoice, string>;
        icon: Record<CloneChoice, ReactNode>;
        secondLabel: string;
        secondFullLabel: string;
    };
    /** The second word is not saved yet: no "Open" button. */
    secondUnsaved?: boolean;
    /** The part of speech (the same for both words) in the top left cell, and no column for it (the list summary). */
    partOfSpeechInHeader?: boolean;
    /** With `partOfSpeechInHeader`: an icon next to the part of speech (the meanings, on the list summary). */
    headerMark?: ReactNode;
    /** A mark after a word of the second row. */
    secondMarks?: Partial<Record<Lang, ReactNode>>;
    /** Wraps a word of the second row (see `renderWord` of `WordRow`). */
    secondWord?: (language: Lang, word: string) => ReactNode;
    disabledChoices?: readonly CloneChoice[];
    /** With `choice` "merge": the result row and its buttons. */
    resolution?: {
        /** The side of each language in the result (`a`: your word); none while not chosen. */
        sides: Partial<Record<Lang, LanguageSide>> | undefined;
        chosen: 'mine' | 'tag' | 'manual' | undefined;
        busy: boolean;
        mineLabel: string;
        newLabel: string;
        onChoose: (kind: 'mine' | 'tag') => void;
        /** The link to the merge screen. */
        manual: ReactNode;
    };
}

export function CloneMatchCard({
    match,
    languages,
    userName,
    authorName,
    label,
    choice,
    onChoose,
    texts,
    secondUnsaved,
    secondMarks,
    secondWord,
    headerMark,
    partOfSpeechInHeader,
    disabledChoices,
    resolution,
}: Props) {
    const { t } = useTranslation();
    const isMobile = useIsMobile();
    const reason = t(`tags:cloneReview.reason.${match.strength ?? 'copy'}`);
    // Skip: the tag's word is not copied (struck through, crosses in its empty cells) and your word stays (bold).
    // Clone: both words stay (bold). Merge: the two words will become one (all in italics).
    const all = new Set(languages);
    const resolving = choice === 'merge' ? resolution : undefined;
    const sides = resolving?.sides;
    /** The languages that the result takes, or does not take, from one word. */
    const from = (side: 'a' | 'b', taken: boolean) =>
        sides ? new Set(languages.filter((language) => (sides[language] === side) === taken)) : undefined;
    const merged = choice === 'merge' && !resolving;
    // The buttons of the merge are in a column of the table; on a phone that column is off the screen.
    const inTable = !!resolving && !isMobile;
    const choiceButton = (kind: 'mine' | 'tag', text: string) => (
        <ChoiceToggle
            pressed={resolving?.chosen === kind}
            label={text}
            icon={null}
            disabled={!!resolving?.busy}
            onClick={() => resolving?.onChoose(kind)}
        />
    );
    const choiceCell = (kind: 'mine' | 'tag', text: string) =>
        inTable ? <td className="shrink-col">{choiceButton(kind, text)}</td> : null;
    return (
        <div className="flex overflow-hidden rounded-[calc(var(--radius-lg)-1px)] max-[920px]:flex-col">
            <div className="flex min-w-0 flex-1 flex-col">
                <div className="overflow-x-auto">
                    {/* No least width on a desktop: the card has a column of buttons beside the table. */}
                    <table className="dtable flat min-[921px]:min-w-0">
                        <thead>
                            <tr>
                                <th className="shrink-col">
                                    {partOfSpeechInHeader && (
                                        <span className="inline-flex items-center gap-2">
                                            {t(partOfSpeechLabelKey(match.ownWord.partOfSpeech))}
                                            {headerMark}
                                        </span>
                                    )}
                                </th>
                                {!partOfSpeechInHeader && <th className="shrink-col" />}
                                <LanguageHeadings languages={languages} />
                                <th className="shrink-col" />
                                {inTable && <th className="shrink-col" />}
                            </tr>
                        </thead>
                        <tbody>
                            <WordRow
                                word={match.ownWord}
                                languages={languages}
                                badgeName={userName}
                                label={t('wordRelated:compare.rowYou')}
                                fullLabel={t('wordRelated:compare.yourVersion')}
                                own
                                linked
                                hidePartOfSpeech={partOfSpeechInHeader}
                                bold={choice === 'skip' || choice === 'clone'}
                                used={merged ? all : from('a', true)}
                                struck={from('a', false)}
                                actionCell={resolving ? choiceCell('mine', resolving.mineLabel) : null}
                            />
                            {resolving && (
                                <ResultRow
                                    hidePartOfSpeech={partOfSpeechInHeader}
                                    pair={{ word: match.word, otherWord: match.ownWord }}
                                    languages={languages}
                                    sides={sides}
                                    struck={false}
                                    highlighted={!!sides}
                                    action={inTable ? resolving.manual : undefined}
                                />
                            )}
                            <WordRow
                                word={match.word}
                                languages={languages}
                                badgeName={authorName}
                                label={texts?.secondLabel ?? t('wordRelated:compare.rowTag')}
                                fullLabel={texts?.secondFullLabel ?? t('wordRelated:compare.tagVersion')}
                                own={false}
                                linked={!secondUnsaved}
                                marks={secondMarks}
                                renderWord={secondWord}
                                hidePartOfSpeech={partOfSpeechInHeader}
                                bold={choice === 'clone'}
                                struck={choice === 'skip' ? all : from('b', false)}
                                crossed={choice === 'skip'}
                                used={merged ? all : from('b', true)}
                                actionCell={resolving ? choiceCell('tag', resolving.newLabel) : null}
                            />
                        </tbody>
                    </table>
                </div>

                {resolving && isMobile && (
                    // The order of the rows: your word, the result, the other word. The icon is above its label, and a long label takes two lines or more.
                    <div
                        className="grid grid-cols-3 gap-2 border-t border-(--border) p-3 *:h-auto *:min-w-0 *:flex-col *:gap-1 *:px-1 *:py-1.5 *:text-center *:text-xs *:leading-tight *:whitespace-normal *:hyphens-auto *:wrap-anywhere"
                        data-testid="merge-buttons"
                    >
                        {choiceButton('mine', resolving.mineLabel)}
                        {resolving.manual}
                        {choiceButton('tag', resolving.newLabel)}
                    </div>
                )}

                <div className="mt-auto flex items-center justify-center gap-1.5 border-t border-(--border) px-4 py-2.5 text-[13px] text-(--muted)">
                    {reason}
                    {match.strength && (
                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <button
                                        type="button"
                                        className="inline-grid cursor-help place-items-center text-(--muted) hover:text-foreground"
                                        aria-label={t('wordRelated:compare.strengthHelpLabel')}
                                    >
                                        <InfoIcon size={16} />
                                    </button>
                                }
                            />
                            <TooltipContent className="max-w-64">
                                {t(`wordRelated:compare.strengthHelp.${match.strength}`)}
                            </TooltipContent>
                        </Tooltip>
                    )}
                </div>
            </div>

            {/* The choice: a column of its own, with a line on its left. The hint follows the chosen button. */}
            <div className="flex w-[272px] shrink-0 flex-col gap-2 border-l border-(--border) p-3 max-[920px]:w-full max-[920px]:border-t max-[920px]:border-l-0">
                <RadioGroup
                    aria-label={label}
                    className="min-h-[76px] flex-1 flex-nowrap gap-2"
                    value={choice}
                    onValueChange={(next) => onChoose(next as CloneChoice)}
                >
                    {CLONE_CHOICES.map((value) => (
                        <RadioButton
                            key={value}
                            value={value}
                            layout="square"
                            label={texts?.choice[value] ?? t(`tags:cloneReview.choice.${value}`)}
                            icon={texts?.icon[value] ?? choiceIcon(value)}
                            disabled={disabledChoices?.includes(value)}
                            className="flex-1"
                        />
                    ))}
                </RadioGroup>
                {/* Always two lines: the text, then the part in parentheses (the string has the line break). */}
                <p className="whitespace-pre-line text-center text-xs text-(--muted)">
                    {texts?.hint[choice] ?? t(`tags:cloneReview.choiceHint.${choice}`)}
                </p>
            </div>
        </div>
    );
}
