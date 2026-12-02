/**
 * One word of a tag that the user already has, on the clone review page: the user's own word and the tag's word
 * as two rows, in the style of the merge queue card (`MergeQueuePairCard`), and one button for each choice
 * (Skip, Clone anyway, Clone and merge) in a cell as high as the two rows. The buttons are a radio group.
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
    return (
        <div className="relative overflow-hidden rounded-[calc(var(--radius-lg)-1px)]">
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
                            actionCell={
                                // One cell for the two rows: the buttons fill its height.
                                <td rowSpan={2} className="relative w-[272px] min-w-[272px] p-1.5">
                                    <RadioGroup
                                        aria-label={label}
                                        className="absolute inset-1.5 flex-nowrap gap-2"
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
                                </td>
                            }
                        />
                        <WordRow
                            word={match.word}
                            languages={languages}
                            badgeName={authorName}
                            label={t('wordRelated:mergeQueue.rowTag')}
                            fullLabel={t('wordRelated:mergeQueue.tagVersion')}
                            own={false}
                            linked
                            actionCell={null}
                        />
                    </tbody>
                </table>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pb-3">
                <span className="flex items-center gap-1.5 text-[13px] text-(--muted)">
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
                </span>
            </div>
        </div>
    );
}
