/**
 * The pasted text, in the side panel of the text page (`/add-words-from-text`): the whole text, and each word as a
 * button that is marked by its state. The places of the words come from `extract` (`tokens`, in the text that was
 * sent). Spaces, punctuation and numbers stay plain text.
 *
 * A state is never shown by colour alone: a selected word has a marker and a bottom border, a common word is
 * grey and italic; a button also says its state with `aria-pressed`. The word buttons are not in the tab order
 * (a page has hundreds): a keyboard user changes the words with the checkboxes of the list, which do the same.
 * A screen reader and a tap still reach them.
 */
import { Fragment } from 'react';
import { cn } from '@/lib/utils';
import type { ExtractToken } from '../types';

/** `selected`: ticked; `common`: a very common word that is not ticked; `plain`: any other word. */
export type WordMark = 'selected' | 'common' | 'plain';

const MARK: Record<WordMark, string> = {
    selected: 'border-(--accent) bg-(--accent-soft2)',
    common: 'border-transparent text-(--muted) italic hover:bg-muted',
    plain: 'border-transparent hover:bg-muted',
};

export function TextPanel({
    text,
    tokens,
    lang,
    markOf,
    disabledOf,
    onWord,
}: {
    text: string;
    tokens: ExtractToken[];
    /** The language of the text, for a screen reader (an HTML `lang`). */
    lang?: string;
    markOf: (rowId: string) => WordMark;
    /** A word that cannot be selected now (the limit of words). */
    disabledOf?: (rowId: string) => boolean;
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
            {parts.map(({ key, before, token }) => (
                <Fragment key={key}>
                    {before}
                    {token && (
                        <button
                            type="button"
                            tabIndex={-1}
                            data-row={token.rowId}
                            aria-pressed={markOf(token.rowId) === 'selected'}
                            disabled={disabledOf?.(token.rowId)}
                            className={cn(
                                'cursor-pointer rounded-[3px] border-b-2 px-0.5 py-1 align-baseline disabled:cursor-not-allowed disabled:opacity-60',
                                MARK[markOf(token.rowId)],
                            )}
                            onClick={() => onWord(token.rowId)}
                        >
                            {text.slice(token.start, token.end)}
                        </button>
                    )}
                </Fragment>
            ))}
        </p>
    );
}
