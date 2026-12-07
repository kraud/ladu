/**
 * The pasted text, in the side panel of the text page (`/add-words-from-text`): the whole text, and each word as a
 * button that is marked by its state. The places of the words come from `extract` (`tokens`, in the text that was
 * sent). Spaces, punctuation and numbers stay plain text.
 *
 * A mark is `selected` (a toggle: marker and bottom border, `aria-pressed`), `common` (grey, italic) or `plain`, or
 * a `ColoredMark` (a state of a later stage: a marker and bottom border in the colour, and the name of the state
 * as the title and the accessible name). A colour never stands alone: six colours cannot all be told apart by
 * every reader (see `--pos-*` in `styles/tokens.css`), so the name is always there. The word buttons are not in the
 * tab order (a page has hundreds): a keyboard user works with the list or the cards, which do the same. A screen
 * reader and a tap still reach them. A word that has no card (`interactiveOf` false) is plain text with its mark.
 */
import { Fragment, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import type { ExtractToken } from '../types';

/**
 * A state of a later stage. `color`: a CSS colour (none: the neutral, dashed mark of "no part of speech");
 * `border`: the line style; `label`: its name, for the title and the accessible name; `struck`: a dropped word.
 */
export interface ColoredMark {
    color?: string;
    /** The line under the word: a second signal besides the colour. `dashed` when there is no colour. */
    border?: 'solid' | 'dashed' | 'dotted' | 'double';
    label: string;
    struck?: boolean;
    /** The word is a toggle (the stage "Choose words"): `aria-pressed` has this value. */
    pressed?: boolean;
}

/** `selected`: ticked; `common`: a very common word that is not ticked; `plain`: any other word. */
export type WordMark = 'selected' | 'common' | 'plain' | ColoredMark;

const MARK = {
    selected: 'border-(--accent) bg-(--accent-soft2)',
    common: 'border-transparent text-(--muted) italic hover:bg-muted',
    plain: 'border-transparent hover:bg-muted',
};

/** The class and style of a mark. A colour is mixed with the surface, so the text keeps its own ink in both themes. */
function look(mark: WordMark): { className: string; style?: CSSProperties } {
    if (typeof mark === 'string') return { className: MARK[mark] };
    const color = mark.color;
    const border = mark.border ?? (color ? 'solid' : 'dashed');
    return {
        className: cn(
            'hover:brightness-95',
            mark.struck && 'text-(--muted) line-through',
            border === 'dashed' && 'border-dashed',
            border === 'dotted' && 'border-dotted',
            border === 'double' && 'border-double border-b-[3px]',
            !color && 'border-(--muted)',
        ),
        style: color
            ? { backgroundColor: `color-mix(in oklch, ${color} 26%, transparent)`, borderColor: color }
            : { backgroundColor: 'var(--fg-soft2)' },
    };
}

export function TextPanel({
    text,
    tokens,
    lang,
    markOf,
    disabledOf,
    interactiveOf,
    cardOf,
    onWord,
}: {
    text: string;
    tokens: ExtractToken[];
    /** The language of the text, for a screen reader (an HTML `lang`). */
    lang?: string;
    markOf: (rowId: string) => WordMark;
    /** A word that cannot be selected now (the limit of words). */
    disabledOf?: (rowId: string) => boolean;
    /** false: the word has nothing to lead to; it is plain text with its mark. */
    interactiveOf?: (rowId: string) => boolean;
    /** The id of the card that the word stands for (a stage with cards); it is `data-card`, for the way back. */
    cardOf?: (rowId: string) => string | undefined;
    onWord: (rowId: string) => void;
}) {
    const parts: { key: string; before: string; token?: ExtractToken }[] = [];
    let at = 0;
    for (const token of tokens) {
        // Places that overlap or run past the text are not drawn: the text itself is never changed.
        if (token.start < at || token.end > text.length || token.end <= token.start) continue;
        parts.push({ key: String(token.start), before: text.slice(at, token.start), token });
        at = token.end;
    }
    parts.push({ key: 'end', before: text.slice(at) });

    return (
        <p lang={lang} data-testid="text-panel" className="text-[15px] leading-8 break-words whitespace-pre-wrap">
            {parts.map(({ key, before, token }) => {
                if (!token) return <Fragment key={key}>{before}</Fragment>;
                const mark = markOf(token.rowId);
                const { className, style } = look(mark);
                const word = text.slice(token.start, token.end);
                const label = typeof mark === 'string' ? undefined : mark.label;
                const shared = {
                    'data-row': token.rowId,
                    'data-card': cardOf?.(token.rowId),
                    title: label,
                    style,
                    className: cn('rounded-[3px] border-b-2 px-0.5 py-1 align-baseline', className),
                };
                return (
                    <Fragment key={key}>
                        {before}
                        {interactiveOf && !interactiveOf(token.rowId) ? (
                            <span {...shared}>
                                {word}
                                {label && <span className="sr-only">, {label}</span>}
                            </span>
                        ) : (
                            <button
                                type="button"
                                tabIndex={-1}
                                aria-pressed={typeof mark === 'string' ? mark === 'selected' : mark.pressed}
                                aria-label={label && `${word}, ${label}`}
                                disabled={disabledOf?.(token.rowId)}
                                {...shared}
                                className={cn(shared.className, 'cursor-pointer disabled:cursor-not-allowed disabled:opacity-60')}
                                onClick={() => onWord(token.rowId)}
                            >
                                {word}
                            </button>
                        )}
                    </Fragment>
                );
            })}
        </p>
    );
}
