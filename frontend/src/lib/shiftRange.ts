import { useMemo, useRef } from 'react';

/**
 * Shift+click selects a range of rows (plan `qol-improvements-1.md`, QOL-1). Shared by the word tables
 * (`/words`, `/tag/:id`) and the "Choose words" step of `/add-words`, so the rule lives in one place.
 *
 * The anchor is the row of the last click. A Shift+click changes every row from the anchor to the
 * clicked row, both included, in the order on screen. The range gets the new state of the clicked row
 * (the caller applies it). With no anchor, or an anchor that is not on screen any more (another page,
 * tab or filter), a Shift+click changes only the clicked row. Every click sets a new anchor.
 */

/** The ids from `anchor` to `target`, both included, in the order of `ids`; `undefined` when one of them is not in `ids`. */
export function idsBetween<T>(ids: readonly T[], anchor: T, target: T): T[] | undefined {
    const from = ids.indexOf(anchor);
    const to = ids.indexOf(target);
    if (from === -1 || to === -1) return undefined;
    return ids.slice(Math.min(from, to), Math.max(from, to) + 1);
}

export interface ShiftRange<T> {
    /**
     * The ids that a click on `target` changes: the range from the anchor with `shift`, else only
     * `target`. `ids` are the rows on screen, in their order. The click makes `target` the next anchor.
     */
    pick: (ids: readonly T[], target: T, shift: boolean) => T[];
}

/** Keeps the anchor between clicks. The returned object is stable (safe in `useMemo` deps). */
export function useShiftRange<T = string>(): ShiftRange<T> {
    const anchor = useRef<{ id: T } | null>(null);
    return useMemo(
        () => ({
            pick(ids, target, shift) {
                const range = shift && anchor.current ? idsBetween(ids, anchor.current.id, target) : undefined;
                anchor.current = { id: target };
                return range ?? [target];
            },
        }),
        [],
    );
}

/** True for a click with Shift down. The event of a checkbox change is the click, with its keys. */
export function isShiftEvent(event: Event | { shiftKey?: boolean } | undefined): boolean {
    return Boolean(event && 'shiftKey' in event && event.shiftKey);
}

/**
 * A mousedown with Shift down: stop the browser from selecting the text between two clicks.
 * Use it as `onMouseDown` of the row or the card that takes a Shift+click.
 */
export function preventShiftTextSelection(event: { shiftKey: boolean; preventDefault: () => void }): void {
    if (event.shiftKey) event.preventDefault();
}
