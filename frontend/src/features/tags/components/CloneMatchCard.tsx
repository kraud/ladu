/**
 * One word of a tag that the user already has, on the clone review page: the user's own word and the tag's word
 * as two rows, in the style of the merge queue card (`MergeQueuePairCard`), and one button for each choice
 * (Skip, Clone, Merge) in a cell as high as the two rows. The buttons are a radio group. The style of the words
 * follows the choice, as in the merge queue: struck through, bold or italics.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowsMergeIcon, CopyIcon, InfoIcon, ProhibitIcon } from '@phosphor-icons/react';
import { FlagIcon } from '@/components/common/FlagIcon';
import { RadioButton } from '@/components/common/RadioButton';
import { RadioGroup } from '@/components/ui/radio-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { languageByLabel } from '@/lib/language';
import { WordRow } from '@/features/words/components/MergeQueuePairCard';
import type { Lang } from '@/ts/enums';
import { CLONE_CHOICES } from '../cloneReview';
import type { CloneChoice, ClonePreviewMatch } from '../types';

/** The icon of each choice; the footer buttons use the same ones, smaller. */
export const choiceIcon = (choice: CloneChoice, size = 18): ReactNode => {
    const Icon = { skip: ProhibitIcon, clone: CopyIcon, merge: ArrowsMergeIcon }[choice];
    return <Icon size={size} aria-hidden="true" />;
};

interface Props {
    match: ClonePreviewMatch;
    /** The languages to show as columns, in the order of the account. */
    languages: Lang[];
    userName: string;
    /** The name of the author of the tag: the badge of the tag's word. */
    authorName: string;
    /** The name of the group of radios. */
    label: string;
    choice: CloneChoice;
    onChoose: (choice: CloneChoice) => void;
}

export function CloneMatchCard({ match, languages, userName, authorName, label, choice, onChoose }: Props) {
    const { t } = useTranslation();
    const reason = t(`tags:cloneReview.reason.${match.strength ?? 'copy'}`);
    // Skip: the tag's word is not copied (struck through, crosses in its empty cells) and your word stays (bold).
    // Clone: both words stay (bold). Merge: the two words will become one (all in italics).
    const all = new Set(languages);
    return (
        <div className="flex overflow-hidden rounded-[calc(var(--radius-lg)-1px)]">
            <div className="flex min-w-0 flex-1 flex-col">
                <div className="overflow-x-auto">
                    <table className="dtable flat">
                        <thead>
                            <tr>
                                <th className="shrink-col" />
                                <th className="shrink-col" />
                                {languages.map((language) => (
                                    <th key={language} className="lang-col">
                                        <span className="flex items-center gap-1.5">
                                            <FlagIcon lang={languageByLabel(language)?.key ?? language} />
                                            {languageByLabel(language)?.key}
                                        </span>
                                    </th>
                                ))}
                                <th className="shrink-col" />
                            </tr>
                        </thead>
                        <tbody>
                            <WordRow
                                word={match.ownWord}
                                languages={languages}
                                badgeName={userName}
                                label={t('wordRelated:mergeQueue.rowYou')}
                                fullLabel={t('wordRelated:mergeQueue.yourVersion')}
                                own
                                linked
                                bold={choice === 'skip' || choice === 'clone'}
                                used={choice === 'merge' ? all : undefined}
                                actionCell={null}
                            />
                            <WordRow
                                word={match.word}
                                languages={languages}
                                badgeName={authorName}
                                label={t('wordRelated:mergeQueue.rowTag')}
                                fullLabel={t('wordRelated:mergeQueue.tagVersion')}
                                own={false}
                                linked
                                bold={choice === 'clone'}
                                struck={choice === 'skip' ? all : undefined}
                                crossed={choice === 'skip'}
                                used={choice === 'merge' ? all : undefined}
                                actionCell={null}
                            />
                        </tbody>
                    </table>
                </div>

                <div className="mt-auto flex items-center justify-center gap-1.5 border-t border-(--border) px-4 py-2.5 text-[13px] text-(--muted)">
                    {reason}
                    {match.strength && (
                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <button
                                        type="button"
                                        className="inline-grid cursor-help place-items-center text-(--muted) hover:text-foreground"
                                        aria-label={t('wordRelated:mergeQueue.strengthHelpLabel')}
                                    >
                                        <InfoIcon size={16} />
                                    </button>
                                }
                            />
                            <TooltipContent className="max-w-64">
                                {t(`wordRelated:mergeQueue.strengthHelp.${match.strength}`)}
                            </TooltipContent>
                        </Tooltip>
                    )}
                </div>
            </div>

            {/* The choice: a column of its own, with a line on its left. The hint follows the chosen button. */}
            <div className="flex w-[272px] shrink-0 flex-col gap-2 border-l border-(--border) p-3">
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
                            label={t(`tags:cloneReview.choice.${value}`)}
                            icon={choiceIcon(value)}
                            className="flex-1"
                        />
                    ))}
                </RadioGroup>
                {/* Always two lines: the text, then the part in parentheses (the string has the line break). */}
                <p className="whitespace-pre-line text-center text-xs text-(--muted)">
                    {t(`tags:cloneReview.choiceHint.${choice}`)}
                </p>
            </div>
        </div>
    );
}
