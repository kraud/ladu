/**
 * The rows that compare the user's own word with a word that comes in, and what a merge of the two makes
 * (clone review and list summary, `CloneMatchCard`).
 */
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowSquareOutIcon, ArrowsMergeIcon, CheckIcon, XIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { avatarInitials } from '@/lib/avatar';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { HiddenWordForms } from '@/features/tags/types';
import type { Lang } from '@/ts/enums';
import type { LanguageSide } from '../merge/mergeChoices';

interface RowProps {
    word: HiddenWordForms;
    languages: Lang[];
    /** The name that the profile badge shows. */
    badgeName: string;
    label: string;
    /** For the button names. */
    fullLabel: string;
    own: boolean;
    /** The button at the end of the row. */
    action?: ReactNode;
    /** A word that is not saved yet has no link. */
    linked: boolean;
    /** No column of the part of speech: the card shows it in its header. */
    hidePartOfSpeech?: boolean;
    /** A mark after the word of a language. */
    marks?: Partial<Record<Lang, ReactNode>>;
    /** Wraps the word of a language (the intake summary makes one a button that leads to the text panel). */
    renderWord?: (language: Lang, word: string) => ReactNode;
    /** The languages whose translation of this word is not in the result: shown struck through. */
    struck?: ReadonlySet<Lang>;
    /** The languages whose translation of this word is in the result: shown in italics. */
    used?: ReadonlySet<Lang>;
    /** The word stays as it is (the clone review and the list summary): the whole row is in bold. */
    bold?: boolean;
    /** Replaces the whole last cell (a card with one cell for two rows); `null` for no cell. */
    actionCell?: ReactNode;
    /** The row has the darker green: the word is kept. */
    highlighted?: boolean;
    /** The row is not used (the clone review and the list summary): the cells with no word show a cross. */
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
            data-testid="merge-arrow"
            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 text-(--muted) opacity-80 ${
                up ? '-bottom-[22px] rotate-180' : '-top-[22px]'
            }`}
        >
            <path d="M5 0.5 V20 M1.5 16.5 L5 20 L8.5 16.5" />
        </svg>
    );
}

/** The cell of a language that the word does not have. In a row that a "keep" decision has not chosen it is a cross: a dash cannot be struck through. */
function Empty({ cross }: { cross: boolean }) {
    return cross ? (
        <XIcon size={12} weight="bold" aria-hidden="true" className="text-(--muted)" data-testid="merge-cross" />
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
    marks,
    renderWord,
    hidePartOfSpeech,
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
            {!hidePartOfSpeech && (
                <td className="shrink-col">
                    <span className="hint text-xs">{t(partOfSpeechLabelKey(word.partOfSpeech))}</span>
                </td>
            )}
            {languages.map((language) => (
                <td
                    key={language}
                    className={`word-cell cell-word${struck?.has(language) ? ' text-(--muted) line-through' : ''}${
                        word.forms[language] && used?.has(language) ? ' italic' : ''
                    }${bold ? ' font-bold' : ''}`}
                >
                    {word.forms[language] == null ? <Empty cross={!!crossed} /> : (renderWord?.(language, word.forms[language]) ?? word.forms[language])}
                    {marks?.[language]}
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
                                    aria-label={t('wordRelated:compare.openWord', {
                                        version: fullLabel,
                                    })}
                                >
                                    <ArrowSquareOutIcon size={16} />
                                </Link>
                            }
                        />
                        <TooltipContent>{t('wordRelated:compare.openWordTab')}</TooltipContent>
                    </Tooltip>
                )}
            </td>
            {actionCell !== undefined ? actionCell : <td className="shrink-col">{action}</td>}
        </tr>
    );
}

/**
 * The row between the two words: what the pair becomes. Dashes until the user decides. A thin arrow in each
 * cell points from the row that the translation comes from.
 */
export function ResultRow({
    pair,
    languages,
    sides,
    struck,
    highlighted,
    action,
    hidePartOfSpeech,
}: {
    hidePartOfSpeech?: boolean;
    /** `otherWord` is the user's own word (side `a`), `word` the one that comes in (side `b`). */
    pair: { word: HiddenWordForms; otherWord: HiddenWordForms };
    languages: Lang[];
    sides: Partial<Record<Lang, LanguageSide>> | undefined;
    struck: boolean;
    highlighted: boolean;
    /** The button of the last cell; no cell without it. */
    action?: ReactNode;
}) {
    const { t } = useTranslation();
    return (
        <tr data-testid="merge-result" className={highlighted ? 'bg-(--success-soft)' : undefined}>
            <td className="shrink-col">
                <span className="flex items-center gap-2">
                    <span className="owner-dot owner-me" aria-hidden="true">
                        <ArrowsMergeIcon size={12} weight="bold" />
                    </span>
                    <span className="hint text-xs">{t('wordRelated:compare.rowResult')}</span>
                </span>
            </td>
            {!hidePartOfSpeech && (
                <td className="shrink-col">
                    <span className="hint text-xs">{t(partOfSpeechLabelKey(pair.word.partOfSpeech))}</span>
                </td>
            )}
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
            {action !== undefined && <td className="shrink-col">{action}</td>}
        </tr>
    );
}

