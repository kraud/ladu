/**
 * One pair of the merge queue: the user's word and the tag's word as two rows, in the style of the rows
 * of `/words`. A 3-dot menu holds the secondary actions. Plan: .context/plans/word-intake-2-follow-clone.md.
 */
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowSquareOutIcon, DotsThreeIcon, InfoIcon } from '@phosphor-icons/react';
import { FlagIcon } from '@/components/common/FlagIcon';
import { buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { avatarInitials } from '@/lib/avatar';
import { languageByLabel } from '@/lib/language';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { HiddenWordForms } from '@/features/tags/types';
import type { Lang } from '@/ts/enums';
import type { MergeQueuePair } from '../types';

interface Props {
    pair: MergeQueuePair;
    /** The languages to show as columns, in the order of the account. */
    languages: Lang[];
    userName: string;
    sourceTag: string | undefined;
    busy: boolean;
    onDismiss: () => void;
}

interface RowProps {
    word: HiddenWordForms;
    languages: Lang[];
    /** The name that the profile badge shows. */
    badgeName: string;
    label: string;
    own: boolean;
}

/** A row of the card: badge and version label, type, one cell per language, and the button that opens the word. */
function WordRow({ word, languages, badgeName, label, own }: RowProps) {
    const { t } = useTranslation();
    return (
        <tr>
            <td className="shrink-col">
                <span className="flex items-center gap-2">
                    <span className={`owner-dot ${own ? 'owner-me' : 'owner-group'}`} aria-hidden="true">
                        {avatarInitials(badgeName)}
                    </span>
                    <span className="hint text-xs">{label}</span>
                </span>
            </td>
            <td className="shrink-col">
                <span className="hint text-xs">{t(partOfSpeechLabelKey(word.partOfSpeech))}</span>
            </td>
            {languages.map((language) => (
                <td key={language} className="word-cell cell-word">
                    {word.forms[language] ?? <span className="hint">—</span>}
                </td>
            ))}
            <td className="shrink-col">
                <Tooltip>
                    <TooltipTrigger
                        render={
                            <Link
                                to="/word/$wordId"
                                params={{ wordId: word.id }}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="icon-btn"
                                aria-label={t('wordRelated:mergeQueue.openWord', { version: label })}
                            >
                                <ArrowSquareOutIcon size={16} />
                            </Link>
                        }
                    />
                    <TooltipContent>{t('wordRelated:mergeQueue.openWordTab')}</TooltipContent>
                </Tooltip>
            </td>
        </tr>
    );
}

export function MergeQueuePairCard({ pair, languages, userName, sourceTag, busy, onDismiss }: Props) {
    const { t } = useTranslation();
    return (
        <div className="relative" data-testid="merge-queue-pair">
            <div className="absolute top-1.5 right-1.5">
                <DropdownMenu>
                    <DropdownMenuTrigger
                        className="icon-btn"
                        aria-label={t('wordRelated:mergeQueue.moreActions')}
                        disabled={busy}
                    >
                        <DotsThreeIcon size={18} weight="bold" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-44">
                        <DropdownMenuItem onClick={onDismiss}>{t('wordRelated:mergeQueue.dismiss')}</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <div className="overflow-x-auto pr-10">
                <table className="dtable">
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
                            word={pair.otherWord}
                            languages={languages}
                            badgeName={userName}
                            label={t('wordRelated:mergeQueue.yourVersion')}
                            own
                        />
                        <WordRow
                            word={pair.word}
                            languages={languages}
                            badgeName={pair.creatorName ?? 'G'}
                            label={t('wordRelated:mergeQueue.tagVersion')}
                            own={false}
                        />
                    </tbody>
                </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3">
                <span className="flex items-center gap-1.5 text-[13px] text-(--muted)">
                    {t(`wordRelated:mergeQueue.strength.${pair.strength}`)}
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
                            {t(`wordRelated:mergeQueue.strengthHelp.${pair.strength}`)}
                        </TooltipContent>
                    </Tooltip>
                </span>
                {/* `a` is the own word and `b` the copy, as in a bulk merge. */}
                <Link
                    to="/merge"
                    search={{ a: pair.otherWord.id, b: pair.word.id, from: 'queue', sourceTag }}
                    className={buttonVariants({ size: 'sm', variant: 'outline' })}
                >
                    {t('wordRelated:mergeQueue.merge')}
                </Link>
            </div>
        </div>
    );
}
