/**
 * The look of a colour mark: a marker and a bottom line. The words of the text panel and its legend use it, so that the
 * same mark looks the same everywhere. The open tab of a stage takes only the colour and the line style.
 */
import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

export type MarkBorder = 'solid' | 'dashed' | 'dotted' | 'double';

export interface MarkShape {
    /** A CSS colour; none: the neutral, dashed mark of "no part of speech". */
    color?: string;
    /** The line under the word: a second signal besides the colour. `dashed` when there is no colour. */
    border?: MarkBorder;
    /** A lighter marker, so that it does not look like a marker of the same colour. */
    faint?: boolean;
    /** The background itself, in place of the mix of `color` (the marker of a selected word). */
    background?: string;
}

/** The colour is mixed with the surface, so the text keeps its own ink in both themes. */
export function markLook({ color, border = color ? 'solid' : 'dashed', faint, background }: MarkShape): { className: string; style: CSSProperties } {
    return {
        className: cn(
            'rounded-[3px] border-b-2',
            border === 'dashed' && 'border-dashed',
            border === 'dotted' && 'border-dotted',
            border === 'double' && 'border-double border-b-[3px]',
            !color && 'border-(--muted)',
        ),
        style: {
            backgroundColor: background ?? (color ? `color-mix(in oklch, ${color} ${faint ? 10 : 26}%, transparent)` : 'var(--fg-soft2)'),
            borderColor: color,
        },
    };
}

/**
 * The marks of the automatic result besides the parts of speech (`existing` only while "Show existing words" is on). Both are neutral: the colours are for the new words.
 * `existing`: a light grey marker. `discarded`: a dotted line only.
 */
export const RESULT_MARKS = {
    existing: { color: 'transparent', background: 'var(--fg-soft2)' },
    discarded: { border: 'dotted', background: 'transparent' },
} satisfies Record<string, MarkShape>;

/** The marks of the groups of "Choose words", by tab. "New" has the mark of a selected word: its words start so. */
export const CHOOSE_MARKS = {
    new: { color: 'var(--accent)' },
    owned: { color: 'var(--accent)', border: 'dotted', faint: true },
    common: { color: 'var(--muted)', border: 'dotted' },
    'not-found': { color: 'var(--warning)', border: 'dashed' },
} satisfies Record<string, MarkShape>;

/** The marks of the statuses of the "Meaning" stage, by tab. */
export const MEANING_MARKS = {
    ready: { color: 'var(--success)' },
    check: { color: 'var(--warning)', border: 'dashed' },
    notFound: { color: 'var(--danger)', border: 'dotted' },
} satisfies Record<string, MarkShape>;

/** The marks of the groups of the summary, by tab. */
export const SUMMARY_MARKS = {
    new: { color: 'var(--success)' },
    have: { color: 'var(--accent)', border: 'double' },
    incomplete: { color: 'var(--warning)', border: 'dashed' },
    notFound: { color: 'var(--danger)', border: 'dotted' },
} satisfies Record<string, MarkShape>;
