import { rowSelectionFeature, tableFeatures, type ColumnDef, type RowSelectionState } from '@tanstack/react-table';
import type { ShiftRange } from '@/lib/shiftRange';
import type { WordSimpleBE } from '@/features/words/types';

/**
 * The TanStack Table features of the word tables (`/words` and `/tag/:id`). Row selection is the only
 * one: the server does the sorting, the filtering and the pages. A table method of another feature
 * exists only after that feature is added here.
 */
export const wordTableFeatures = tableFeatures({ rowSelectionFeature });

export type WordColumnDef = ColumnDef<typeof wordTableFeatures, WordSimpleBE>;

/** The part of a word table that `selectRows` needs. */
interface SelectableTable {
    getRowModel: () => { rows: { id: string }[] };
    setRowSelection: (updater: (old: RowSelectionState) => RowSelectionState) => void;
}

/**
 * A click that selects (`on`) or clears the row `rowId` of a word table. With `shift`, every row from the
 * anchor to `rowId` gets the same state (QOL-1, `lib/shiftRange.ts`). Shared by the checkbox column and
 * the row click of `/words` and `/tag/:id`. A cleared row leaves the state, as `row.toggleSelected` does.
 */
export function selectRows(table: SelectableTable, range: ShiftRange<string>, rowId: string, on: boolean, shift: boolean): void {
    const ids = range.pick(
        table.getRowModel().rows.map((row) => row.id),
        rowId,
        shift,
    );
    table.setRowSelection((old) => {
        const next = { ...old };
        for (const id of ids) {
            if (on) next[id] = true;
            else delete next[id];
        }
        return next;
    });
}
