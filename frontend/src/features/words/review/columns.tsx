import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from '@phosphor-icons/react';
import type { TFunction } from 'i18next';
import { Checkbox } from '@/components/ui/checkbox';
import { FlagIcon } from '@/components/common/FlagIcon';
import { TagChip } from '@/components/common/TagChip';
import { avatarInitials } from '@/lib/avatar';
import { isShiftEvent, type ShiftRange } from '@/lib/shiftRange';
import { partOfSpeechLabelKey } from '@/lib/words';
import { PartOfSpeech } from '@/ts/enums';
import type { LangKey } from '@/features/words/types';
import { WordCell } from './WordCell';
import type { LanguageSort } from './useLanguageSort';
import { selectRows, type WordColumnDef } from './wordTable';

/** `Noun` -> `"review:table.posAbbr.noun"`, mirroring `lib/words.ts`'s `partOfSpeechLabelKey`. Exported for `FilterBar`'s PoS chips (Slice 7), same abbreviations as the Type column. */
export function posAbbrKey(pos: PartOfSpeech): string {
    const key = (Object.keys(PartOfSpeech) as (keyof typeof PartOfSpeech)[]).find(
        (candidate) => PartOfSpeech[candidate] === pos,
    );
    return `review:table.posAbbr.${key ?? 'noun'}`;
}

export interface BuildColumnsOptions {
    /** Column order and set — `resolveLanguageOrder(search.lang, user.languages)` (D6). */
    languages: LangKey[];
    /** Session user id — decides the owner dot and which rows a cell's Add button appears on. */
    userId: string;
    userName: string;
    /** Toolbar "Display gender" switch (Slice 7). Defaults to visible until that switch exists. */
    showGender: boolean;
    /** Toolbar "Display progress" switch — gates the completion ring per cell. */
    showProgress: boolean;
    /** Desktop: a checkbox column selects rows. Phone: rows are selected by a long press, so no column. */
    selectable: boolean;
    /** The anchor of Shift+click (`useShiftRange`), shared by the checkbox column and the row click. */
    range: ShiftRange<string>;
    /** Toolbar "Display owner" switch — gates the owner column. */
    showOwner: boolean;
    /** Toolbar "Display word type" switch — gates the word-type column. */
    showPos: boolean;
    t: TFunction;
    onOpenCell?: (wordId: string, langKey: LangKey) => void;
    /** Opens the tags dialog of a word (a click anywhere on its Tags cell). */
    onOpenTags?: (wordId: string) => void;
    /** The active column sort, and the click on a language header. Without `onSort` the headers are plain text. */
    sort?: LanguageSort | null;
    onSort?: (lang: LangKey) => void;
}

export interface BuildLanguageColumnsOptions {
    languages: LangKey[];
    userId: string;
    showGender: boolean;
    showProgress: boolean;
    /** Threaded straight through to `WordCell` — see its own doc comment. */
    editable?: boolean;
    onOpenCell?: (wordId: string, langKey: LangKey) => void;
    /** The active column sort, and the click on a language header. Without `onSort` the headers are plain text. */
    sort?: LanguageSort | null;
    onSort?: (lang: LangKey) => void;
    t?: TFunction;
}

/** A language header that sorts its column: A to Z, Z to A, then the default order (`useLanguageSort`). */
function SortHeader({
    langKey,
    sort,
    onSort,
    t,
}: {
    langKey: LangKey;
    sort: LanguageSort | null | undefined;
    onSort: (lang: LangKey) => void;
    t: TFunction;
}) {
    const dir = sort?.lang === langKey ? sort.dir : null;
    const labelKey = dir === 'asc' ? 'review:table.sort.asc' : dir === 'desc' ? 'review:table.sort.desc' : 'review:table.sort.off';
    return (
        <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1.5 hover:text-foreground data-[sorted]:text-(--accent-strong)"
            data-sorted={dir ?? undefined}
            aria-label={t(labelKey, { lang: langKey })}
            title={t(labelKey, { lang: langKey })}
            onClick={() => onSort(langKey)}
        >
            <FlagIcon lang={langKey} /> {langKey}
            {dir === 'asc' && <ArrowUpIcon size={12} weight="bold" aria-hidden="true" />}
            {dir === 'desc' && <ArrowDownIcon size={12} weight="bold" aria-hidden="true" />}
        </button>
    );
}

/**
 * The Type/part-of-speech column, alone — extracted out of `buildWordColumns`
 * for the same reason as `buildLanguageColumns` below: `WordPicker` and
 * `TagWordsTable` (`features/tags/components/`, .context/features/tags.md D18/Slice 6)
 * each need this exact abbreviation column without Review's own select/owner
 * column alongside it.
 */
export function buildPartOfSpeechColumn(t: TFunction): WordColumnDef {
    return {
        id: 'partOfSpeech',
        accessorKey: 'partOfSpeech',
        header: '',
        cell: ({ row }) => (
            <span className="pos-abbr" title={t(partOfSpeechLabelKey(row.original.partOfSpeech))}>
                {t(posAbbrKey(row.original.partOfSpeech))}
            </span>
        ),
    };
}

/**
 * Just the per-language `WordCell` columns — extracted out of
 * `buildWordColumns` so a second table (`features/tags/components/
 * TagWordsTable.tsx`, .context/features/tags.md Slice 6) can reuse the exact same
 * language rendering without also inheriting Review's own select/owner
 * column, which is shaped around `RowSelectionState` + a bulk-action bar,
 * not that table's own row shape.
 */
export function buildLanguageColumns(options: BuildLanguageColumnsOptions): WordColumnDef[] {
    const { languages, userId, showGender, showProgress, editable, onOpenCell, sort, onSort, t } = options;

    return languages.map((langKey) => ({
        id: `lang_${langKey}`,
        accessorFn: (row) => row[`data${langKey}`] ?? '',
        header: () =>
            onSort && t ? (
                <SortHeader langKey={langKey} sort={sort} onSort={onSort} t={t} />
            ) : (
                <span className="flex items-center gap-1.5">
                    <FlagIcon lang={langKey} /> {langKey}
                </span>
            ),
        cell: ({ row }) => (
            <WordCell
                row={row.original}
                langKey={langKey}
                isOwn={row.original.user === userId}
                showGender={showGender}
                showProgress={showProgress}
                editable={editable}
                onOpenCell={onOpenCell}
            />
        ),
    }));
}

/**
 * The Tags column: the tag added to the word most recently (the API sends the newest first) and a "+N"
 * for the rest, always in one row so every row has the same height. A click anywhere on the cell opens
 * the word's tags dialog (`onOpenTags`). An own word without tags shows an add button instead; a
 * word without tags that is not the user's own shows nothing.
 */
export function buildTagsColumn(
    t: TFunction,
    userId: string,
    onOpenTags?: (wordId: string) => void,
): WordColumnDef {
    return {
        id: 'tags',
        header: () => t('review:table.tags'),
        cell: ({ row }) => {
            const tags = row.original.tags;
            const [latest] = tags;
            if (!latest) {
                if (row.original.user !== userId) return null;
                return (
                    <button
                        type="button"
                        className="cell-add"
                        aria-label={t('review:table.tagsOpenAdd')}
                        onClick={() => onOpenTags?.(row.original.id)}
                    >
                        <PlusIcon size={14} weight="bold" />
                    </button>
                );
            }
            const overflow = tags.length - 1;
            return (
                <button
                    type="button"
                    className="cell-tags"
                    aria-label={t('review:table.tagsOpen')}
                    onClick={() => onOpenTags?.(row.original.id)}
                >
                    <TagChip label={latest.label} locked={latest.visibility === 'Private'} />
                    {overflow > 0 && <span className="hint text-xs">+{overflow}</span>}
                </button>
            );
        },
    };
}

/** The owner dot: the user's initials on their own words, "G" on a word that belongs to someone else. */
export function buildOwnerColumn(t: TFunction, userId: string, userName: string): WordColumnDef {
    return {
        id: 'owner',
        header: '',
        cell: ({ row }) => {
            const isOwn = row.original.user === userId;
            return (
                <span
                    className={`owner-dot ${isOwn ? 'owner-me' : 'owner-group'}`}
                    title={isOwn ? t('review:table.ownerMe') : t('review:table.ownerGroup')}
                >
                    {isOwn ? avatarInitials(userName) : 'G'}
                </span>
            );
        },
    };
}

/**
 * The checkbox column: a header checkbox (select the page) and one checkbox per row. Desktop only —
 * on a phone rows are selected by a long press (`useRowPress`). Shared by `/words` and `/tag/:id`.
 *
 * The header checkbox shows the page on screen only: words selected on other pages do not change it.
 *
 * A Shift+click on a row checkbox gives every row from the anchor (the last clicked row) the new state
 * of the clicked one (QOL-1, `lib/shiftRange.ts`). `range` must be stable, so the checkboxes keep focus.
 */
export function buildSelectColumn(t: TFunction, range: ShiftRange<string>): WordColumnDef {
    return {
        id: 'select',
        header: ({ table }) => (
            <Checkbox
                checked={table.getIsAllPageRowsSelected()}
                indeterminate={table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected()}
                onCheckedChange={(checked) => table.toggleAllPageRowsSelected(Boolean(checked))}
                aria-label={t('review:table.selectAll')}
            />
        ),
        cell: ({ row, table }) => (
            <Checkbox
                checked={row.getIsSelected()}
                disabled={!row.getCanSelect()}
                onCheckedChange={(checked, details) =>
                    selectRows(table, range, row.id, Boolean(checked), isShiftEvent(details.event))
                }
                aria-label={t('review:table.selectRow')}
            />
        ),
    };
}

/**
 * select (desktop) -> owner -> Type -> one column per language -> Tags (D1), in that order. The owner
 * and Type columns come and go with their display switches.
 */
export function buildWordColumns(options: BuildColumnsOptions): WordColumnDef[] {
    const { languages, userId, userName, showGender, showProgress, selectable, range, showOwner, showPos, t, onOpenCell, onOpenTags, sort, onSort } =
        options;

    const languageColumns = buildLanguageColumns({ languages, userId, showGender, showProgress, onOpenCell, sort, onSort, t });

    return [
        ...(selectable ? [buildSelectColumn(t, range)] : []),
        ...(showOwner ? [buildOwnerColumn(t, userId, userName)] : []),
        ...(showPos ? [buildPartOfSpeechColumn(t)] : []),
        ...languageColumns,
        buildTagsColumn(t, userId, onOpenTags),
    ];
}
