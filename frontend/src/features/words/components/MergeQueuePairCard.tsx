/**
 * One pair of the merge queue: the user's word, the result and the tag's word as three rows, in the style of
 * the rows of `/words`. A 3-dot menu holds the two "keep" decisions (no merge).
 * Plan: .context/features/word-intake.md.
 */
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
    ArrowSquareOutIcon,
    ArrowsMergeIcon,
    CheckIcon,
    DotsThreeIcon,
    InfoIcon,
    TagIcon,
    UserIcon,
    WrenchIcon,
    XIcon,
} from '@phosphor-icons/react';
import { FlagIcon } from '@/components/common/FlagIcon';
import { Button, buttonVariants } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { avatarInitials } from '@/lib/avatar';
import { languageByLabel } from '@/lib/language';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { HiddenWordForms } from '@/features/tags/types';
import type { Lang } from '@/ts/enums';
import { isMerge, resultSides, type QueueDecision } from '../merge/queueDecision';
import type { MergeQueuePair } from '../types';

interface Props {
    pair: MergeQueuePair;
    /** The languages to show as columns, in the order of the account. */
    languages: Lang[];
    userName: string;
    sourceTag: string | undefined;
    busy: boolean;
    /** What the user decided for this pair, if anything. */
    decision: QueueDecision | undefined;
    onChoose: (kind: 'mine' | 'tag') => void;
    /** "Keep only yours (no merge)": the copy is removed at "Finish merge". */
    onKeepYours: () => void;
    /** "Keep both (no merge)": not a duplicate. */
    onKeepBoth: () => void;
    /** The pair left the queue (it was merged elsewhere): the card is read-only. */
    done?: boolean;
}

interface RowProps {
    word: HiddenWordForms;
    languages: Lang[];
    /** The name that the profile badge shows. */
    badgeName: string;
    label: string;
    /** For the button names. */
    fullLabel: string;
    own: boolean;
    /** The toggle at the end of the row; none in a finished pair. */
    action?: ReactNode;
    /** A finished pair has no link: a word of it can be gone. */
    linked: boolean;
    /** The languages whose translation of this word is not in the result: shown struck through. */
    struck?: ReadonlySet<Lang>;
    /** The languages whose translation of this word is in the result: shown in italics. */
    used?: ReadonlySet<Lang>;
    /** The word stays as it is (a "keep" decision): the whole row is in bold. */
    bold?: boolean;
    /** Replaces the whole last cell (a card with one cell for two rows); `null` for no cell. */
    actionCell?: ReactNode;
    /** The row has the darker green: the word is kept. */
    highlighted?: boolean;
    /** The row is not used (a "keep" decision): the cells with no word show a cross. */
    crossed?: boolean;
}

/** The height of the arrow of the result row: it fills the gap between the words of two rows. */
const ARROW_HEIGHT = 21;

/** A thin arrow with a long stem and a small head at the bottom; `up` turns it around. */
function MergeArrow({ up }: { up: boolean }) {
    return (
        <svg
            width="10"
            height={ARROW_HEIGHT}
            viewBox="0 0 10 21"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            data-testid="merge-queue-arrow"
            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 text-(--muted) opacity-80 ${
                up ? '-bottom-[22px] rotate-180' : '-top-[22px]'
            }`}
        >
            <path d="M5 0.5 V20 M1.5 16.5 L5 20 L8.5 16.5" />
        </svg>
    );
}

/** The cell of a language that the word does not have. In a row that a "keep" decision has not chosen it is a cross: a dash cannot be struck through. */
export function Empty({ cross }: { cross: boolean }) {
    return cross ? (
        <XIcon size={12} weight="bold" aria-hidden="true" className="text-(--muted)" data-testid="merge-queue-cross" />
    ) : (
        <span className="hint">—</span>
    );
}

/** A button of the choice: a check mark and a dark fill when chosen, and a second press clears it. */
export function ChoiceToggle({
    pressed,
    label,
    icon,
    disabled,
    onClick,
}: {
    pressed: boolean;
    label: string;
    icon: ReactNode;
    disabled: boolean;
    onClick: () => void;
}) {
    return (
        <Button
            type="button"
            size="sm"
            variant={pressed ? 'default' : 'outline'}
            aria-pressed={pressed}
            disabled={disabled}
            className="w-full"
            onClick={onClick}
        >
            {pressed ? <CheckIcon size={14} weight="bold" aria-hidden="true" /> : icon}
            {label}
        </Button>
    );
}

/** A row of the card: badge and version label, type, one cell per language, and the button that opens the word. */
export function WordRow({
    word,
    languages,
    badgeName,
    label,
    fullLabel,
    own,
    action,
    linked,
    struck,
    used,
    bold,
    highlighted,
    crossed,
    actionCell,
}: RowProps) {
    const { t } = useTranslation();
    return (
        <tr className={`text-[12.5px]${highlighted ? ' bg-(--success-soft)' : ''}`}>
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
                <td
                    key={language}
                    className={`word-cell cell-word${struck?.has(language) ? ' text-(--muted) line-through' : ''}${
                        word.forms[language] && used?.has(language) ? ' italic' : ''
                    }${bold ? ' font-bold' : ''}`}
                >
                    {word.forms[language] ?? <Empty cross={!!crossed} />}
                </td>
            ))}
            <td className="shrink-col">
                {linked && (
                    <Tooltip>
                        <TooltipTrigger
                            render={
                                <Link
                                    to="/word/$wordId"
                                    params={{ wordId: word.id }}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="icon-btn"
                                    aria-label={t('wordRelated:mergeQueue.openWord', {
                                        version: fullLabel,
                                    })}
                                >
                                    <ArrowSquareOutIcon size={16} />
                                </Link>
                            }
                        />
                        <TooltipContent>{t('wordRelated:mergeQueue.openWordTab')}</TooltipContent>
                    </Tooltip>
                )}
            </td>
            {actionCell !== undefined ? actionCell : <td className="shrink-col">{action}</td>}
        </tr>
    );
}

/**
 * The row between the two words: what the pair becomes. Dashes until the user decides. A thin arrow in each
 * cell points from the row that the translation comes from. After a "keep" decision there is no merge: the
 * row is struck through.
 */
export function ResultRow({
    pair,
    languages,
    sides,
    struck,
    highlighted,
    action,
}: {
    pair: Pick<MergeQueuePair, 'word' | 'otherWord'>;
    languages: Lang[];
    sides: ReturnType<typeof resultSides> | undefined;
    struck: boolean;
    highlighted: boolean;
    action: ReactNode;
}) {
    const { t } = useTranslation();
    return (
        <tr data-testid="merge-queue-result" className={highlighted ? 'bg-(--success-soft)' : undefined}>
            <td className="shrink-col">
                <span className="flex items-center gap-2">
                    <span className="owner-dot owner-me" aria-hidden="true">
                        <ArrowsMergeIcon size={12} weight="bold" />
                    </span>
                    <span className="hint text-xs">{t('wordRelated:mergeQueue.rowResult')}</span>
                </span>
            </td>
            <td className="shrink-col">
                <span className="hint text-xs">{t(partOfSpeechLabelKey(pair.word.partOfSpeech))}</span>
            </td>
            {languages.map((language) => {
                const side = sides?.[language];
                const word =
                    side === 'a' ? pair.otherWord.forms[language] : side === 'b' ? pair.word.forms[language] : undefined;
                return (
                    <td
                        key={language}
                        className={`word-cell cell-word relative font-bold${struck ? ' text-(--muted) line-through' : ''}`}
                    >
                        {word ? (
                            // The arrow is in the middle of the word, and crosses the line between two rows:
                            // from the own word (above) or from the tag's word (below).
                            <span className="relative inline-block">
                                {side && <MergeArrow up={side === 'b'} />}
                                {word}
                            </span>
                        ) : (
                            <Empty cross={struck} />
                        )}
                    </td>
                );
            })}
            <td className="shrink-col" />
            <td className="shrink-col">{action}</td>
        </tr>
    );
}

export function MergeQueuePairCard({
    pair,
    languages,
    userName,
    sourceTag,
    busy,
    decision,
    onChoose,
    onKeepYours,
    onKeepBoth,
    done,
}: Props) {
    const { t } = useTranslation();
    const merging = isMerge(decision);
    const sides = merging ? resultSides(pair, decision) : undefined;
    // A translation that the result does not take from a word is struck through in that word; one that it takes is in italics.
    const ignored = (side: 'a' | 'b') =>
        sides ? new Set(languages.filter((language) => sides[language] !== side)) : undefined;
    const taken = (side: 'a' | 'b') =>
        sides ? new Set(languages.filter((language) => sides[language] === side)) : undefined;
    // "Keep only yours": the tag's word is not used at all. "Keep both": both words stay as they are.
    const keepYours = decision?.kind === 'keepMine';
    const keepBoth = decision?.kind === 'keepBoth';
    const cardNote = keepYours
        ? t('wordRelated:mergeQueue.badge.keepMine')
        : keepBoth
          ? t('wordRelated:mergeQueue.badge.keepBoth')
          : null;
    const view = !done;
    return (
        <div
            className="relative overflow-hidden rounded-[calc(var(--radius-lg)-1px)]"
            data-testid="merge-queue-pair"
        >
            <div className="overflow-x-auto">
                <table className="dtable flat">
                    <thead>
                        <tr>
                            <th className="shrink-col">
                                {view && cardNote && (
                                    <span
                                        className="text-xs font-semibold text-foreground"
                                        data-testid="merge-queue-note"
                                    >
                                        {cardNote}
                                    </span>
                                )}
                            </th>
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
                            <th className="shrink-col">
                                {view && (
                                    <div className="flex justify-end">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger
                                                className="icon-btn"
                                                aria-label={t('wordRelated:mergeQueue.moreActions')}
                                                disabled={busy}
                                            >
                                                <DotsThreeIcon size={18} weight="bold" />
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="w-max min-w-44 whitespace-nowrap">
                                                <DropdownMenuItem onClick={onKeepYours}>
                                                    {t('wordRelated:mergeQueue.keepYours')}
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={onKeepBoth}>
                                                    {t('wordRelated:mergeQueue.keepBoth')}
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>
                                )}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <WordRow
                            word={pair.otherWord}
                            languages={languages}
                            badgeName={userName}
                            label={t('wordRelated:mergeQueue.rowYou')}
                            fullLabel={t('wordRelated:mergeQueue.yourVersion')}
                            own
                            linked={view}
                            struck={view ? ignored('a') : undefined}
                            used={view ? taken('a') : undefined}
                            bold={keepYours || keepBoth}
                            highlighted={keepYours || keepBoth}
                            action={
                                view && (
                                    <ChoiceToggle
                                        pressed={decision?.kind === 'mine'}
                                        label={t('wordRelated:mergeQueue.useMine')}
                                        icon={<UserIcon size={14} aria-hidden="true" />}
                                        disabled={busy}
                                        onClick={() => onChoose('mine')}
                                    />
                                )
                            }
                        />
                        {view && (
                            <ResultRow
                                pair={pair}
                                languages={languages}
                                sides={sides}
                                struck={keepYours || keepBoth}
                                highlighted={merging}
                                // `a` is the own word and `b` the copy.
                                action={
                                    <Link
                                        to="/merge"
                                        search={{ a: pair.otherWord.id, b: pair.word.id, from: 'queue', sourceTag }}
                                        className={buttonVariants({
                                            size: 'sm',
                                            variant: decision?.kind === 'manual' ? 'default' : 'outline',
                                            className: 'w-full',
                                        })}
                                    >
                                        {decision?.kind === 'manual' ? (
                                            <CheckIcon size={14} weight="bold" aria-hidden="true" />
                                        ) : (
                                            <WrenchIcon size={14} aria-hidden="true" />
                                        )}
                                        {decision?.kind === 'manual'
                                            ? t('wordRelated:mergeQueue.manualMerged')
                                            : t('wordRelated:mergeQueue.manualMerge')}
                                    </Link>
                                }
                            />
                        )}
                        <WordRow
                            word={pair.word}
                            languages={languages}
                            badgeName={pair.creatorName ?? 'G'}
                            label={t('wordRelated:mergeQueue.rowTag')}
                            fullLabel={t('wordRelated:mergeQueue.tagVersion')}
                            own={false}
                            linked={view}
                            struck={view ? (keepYours ? new Set(languages) : ignored('b')) : undefined}
                            used={view ? taken('b') : undefined}
                            bold={keepBoth}
                            highlighted={keepBoth}
                            crossed={keepYours}
                            action={
                                view && (
                                    <ChoiceToggle
                                        pressed={decision?.kind === 'tag'}
                                        label={t('wordRelated:mergeQueue.useTag')}
                                        icon={<TagIcon size={14} aria-hidden="true" />}
                                        disabled={busy}
                                        onClick={() => onChoose('tag')}
                                    />
                                )
                            }
                        />
                    </tbody>
                </table>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pb-3">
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
                {done && <span className="hint text-xs font-medium">{t('wordRelated:mergeQueue.outcome.merged')}</span>}
            </div>
        </div>
    );
}
