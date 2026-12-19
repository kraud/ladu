/**
 * `/tag/:id`'s word list — a compact table reusing Review's own per-language
 * cell rendering (`buildLanguageColumns`/`WordCell`) rather than a second
 * table renderer, per .context/features/tags.md's Slice 6 architecture note.
 *
 * Deliberately router-, store- and query-free, mirroring `ReviewTable`'s own
 * convention exactly: `TagViewPage` owns the single `useWordsPage({tag:
 * [tagId], q}, {page, pageSize})` call (and the search box's local/debounced state, the
 * display-option state, and the cell-dialog target) and passes every result
 * down as a prop, so this stays testable through `renderWithProviders` alone.
 * The footer is the shared numbered-page `TablePagination` (words-pagination.md, Slice 4).
 *
 * An owned tag's toolbar holds "Add words" and "Remove words". Remove mode
 * (`removeMode`, owned by `TagViewPage`) puts a trash column on the *left* of
 * the table, so it stays in view however many language columns there are, and
 * disables "Add words". A cell's "+" (add translation) shows for an owned tag.
 *
 * A click on a row (not on a button, link or checkbox: `isPlainRowClick`) asks to open the word
 * (`onOpenWord`) — for any tag, also a Public one the user does not follow. Off in remove mode,
 * where the trash column is the only action.
 *
 * `selectable` (a tag the user owns or follows, not in remove mode): rows can be selected, for Practice
 * only — a checkbox column on desktop, a long press on a phone (`useRowPress`, shared with `/words`).
 * On desktop a Shift+click on a checkbox or a row selects a range (QOL-1, `lib/shiftRange.ts`).
 * The page owns the selection and the action bar (`bar`, shown between the toolbar and the table).
 */
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { flexRender, useTable, type OnChangeFn, type RowSelectionState } from '@tanstack/react-table';
import { MagnifyingGlassIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TablePagination } from '@/components/common/TablePagination';
import type { PageSize } from '@/lib/pagination';
import { preventShiftTextSelection, useShiftRange } from '@/lib/shiftRange';
import {
    buildLanguageColumns,
    buildOwnerColumn,
    buildPartOfSpeechColumn,
    buildSelectColumn,
} from '@/features/words/review/columns';
import type { LanguageSort } from '@/features/words/review/useLanguageSort';
import { isPlainRowClick } from '@/features/words/review/rowClick';
import { useRowPress } from '@/features/words/review/useRowPress';
import { selectRows, wordTableFeatures, type WordColumnDef } from '@/features/words/review/wordTable';
import { useIsMobile } from '@/lib/useMediaQuery';
import type { LangKey, WordSimpleBE } from '@/features/words/types';

const SKELETON_ROWS = 5;

export interface TagWordsTableProps {
    rows: WordSimpleBE[];
    languages: LangKey[];
    userId: string;
    isPending: boolean;
    /** A new page is loading while the old one stays on screen. */
    isFetching?: boolean;
    isError: boolean;
    error: unknown;
    /** Words on the tag matching the search, over all pages. */
    total: number;
    /** Current numbered page (1-based) and rows per page. */
    page: number;
    pageSize: PageSize;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: PageSize) => void;
    onRetry: () => void;
    query: string;
    debouncedQuery: string;
    onQueryChange: (query: string) => void;
    /** Owned tags can remove words at all; others never can, edit mode or not. */
    canRemove: boolean;
    /** While on, the trash column shows and "Add words" is disabled. Only has an effect when `canRemove`. */
    removeMode: boolean;
    onRemoveModeChange: (next: boolean) => void;
    onRemove?: (wordId: string, label: string) => void;
    /** The empty-state CTA for an owned tag with zero words — absent elsewhere. */
    onAddWords?: () => void;
    onOpenCell?: (wordId: string, langKey: LangKey) => void;
    /** A click on a row itself asks to open the word. Not offered in remove mode. */
    onOpenWord?: (wordId: string) => void;
    /** Rows can be selected (for Practice). Has no effect in remove mode. The page owns the selection state. */
    selectable?: boolean;
    rowSelection?: RowSelectionState;
    onRowSelectionChange?: OnChangeFn<RowSelectionState>;
    /** The selection's action bar, shown between the toolbar and the table. */
    bar?: ReactNode;
    /** The display options live in the page's side menu; the table only reads them. */
    showGender: boolean;
    showProgress: boolean;
    showOwner: boolean;
    showPos: boolean;
    userName: string;
    /** Rendered before the search box: the phone's Filters button (nothing on desktop, the panel is docked). */
    leading?: ReactNode;
    /** Whether a side-menu filter is on: the empty state then says "no match" instead of "no words". */
    hasFilters?: boolean;
    onClearFilters?: () => void;
    /** The active column sort, and the click on a language header. */
    sort?: LanguageSort | null;
    onSort?: (lang: LangKey) => void;
}

function headlineLabel(row: WordSimpleBE, languages: readonly string[]): string {
    for (const lang of languages) {
        const value = row[`data${lang}` as keyof WordSimpleBE];
        if (typeof value === 'string' && value) return value;
    }
    return row.id;
}

export function TagWordsTable({
    rows,
    languages,
    userId,
    isPending,
    isFetching = false,
    isError,
    error,
    total,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
    onRetry,
    query,
    debouncedQuery,
    onQueryChange,
    canRemove,
    removeMode,
    onRemoveModeChange,
    onRemove,
    onAddWords,
    onOpenCell,
    onOpenWord,
    selectable: selectableProp = false,
    rowSelection,
    onRowSelectionChange,
    bar,
    showGender,
    showProgress,
    showOwner,
    showPos,
    userName,
    leading,
    hasFilters = false,
    onClearFilters,
    sort,
    onSort,
}: TagWordsTableProps) {
    const { t } = useTranslation();
    const isMobile = useIsMobile();
    const showRemoveColumn = canRemove && removeMode;
    // The trash column is the only action in remove mode, so a row click does nothing then.
    const openWord = removeMode ? undefined : onOpenWord;
    const selectable = selectableProp && !removeMode && rowSelection !== undefined;
    // Equal width for every language column, so N columns always fill the
    // table instead of leaving space on the right when there are only a few.
    const langColWidth = languages.length > 0 ? `${100 / languages.length}%` : undefined;

    const languageColumns = buildLanguageColumns({
        languages,
        userId,
        showGender,
        showProgress,
        editable: canRemove,
        onOpenCell,
        sort,
        onSort,
        t,
    });
    // Stable between renders: the other columns are rebuilt on every render, which re-mounts their cells, and a
    // checkbox that re-mounts loses the keyboard focus after a Space press.
    const range = useShiftRange<string>();
    const selectColumn = useMemo(() => buildSelectColumn(t, range), [t, range]);
    const columns: WordColumnDef[] = [
        // Desktop: a checkbox column. On a phone rows are selected by a long press.
        ...(selectable && !isMobile ? [selectColumn] : []),
        ...(showRemoveColumn
            ? [
                  {
                      id: 'remove',
                      header: '',
                      cell: ({ row }: { row: { original: WordSimpleBE } }) => {
                          const label = headlineLabel(row.original, languages);
                          return (
                              <Tooltip>
                                  <TooltipTrigger
                                      render={
                                          <button
                                              type="button"
                                              aria-label={t('tags:words.removeFromTag')}
                                              className="icon-btn text-(--muted) hover:bg-(--danger-soft) hover:text-(--danger)"
                                              onClick={() => onRemove?.(row.original.id, label)}
                                          >
                                              <TrashIcon size={14} />
                                          </button>
                                      }
                                  />
                                  <TooltipContent>{t('tags:words.removeFromTag')}</TooltipContent>
                              </Tooltip>
                          );
                      },
                  } satisfies WordColumnDef,
              ]
            : []),
        ...(showOwner ? [buildOwnerColumn(t, userId, userName)] : []),
        ...(showPos ? [buildPartOfSpeechColumn(t)] : []),
        ...languageColumns,
    ];

    const table = useTable({
        features: wordTableFeatures,
        data: rows,
        columns,
        getRowId: (row) => row.id,
        state: { rowSelection: selectable ? rowSelection : {} },
        onRowSelectionChange,
    });
    const hasSelection = selectable && Object.values(rowSelection ?? {}).some(Boolean);
    const rowPress = useRowPress(hasSelection);

    // Soft colour coding (blue add, red remove), the same on desktop and phone. Desktop matches the
    // search box height (32px); on a phone the two share a row, half each.
    const sizeClass = isMobile ? 'flex-1' : 'h-8 px-3';
    const addTone =
        'bg-(--accent-soft) text-(--accent-strong) hover:bg-[color-mix(in_srgb,var(--accent-soft),var(--accent)_12%)]';
    const removeTone =
        'bg-(--danger-soft) text-(--danger) hover:bg-[color-mix(in_srgb,var(--danger-soft),var(--danger)_12%)]';
    const wordActions = (
        <>
            <Button
                size={isMobile ? 'default' : 'sm'}
                variant="secondary"
                className={`${sizeClass} ${addTone}`}
                onClick={onAddWords}
                disabled={removeMode}
            >
                <PlusIcon size={14} aria-hidden="true" />
                {t('tags:card.addWords')}
            </Button>
            <Button
                size={isMobile ? 'default' : 'sm'}
                variant={removeMode ? 'outline' : 'secondary'}
                className={`${sizeClass} ${removeMode ? '' : removeTone}`}
                onClick={() => onRemoveModeChange(!removeMode)}
                disabled={!removeMode && rows.length === 0}
            >
                {!removeMode && <TrashIcon size={14} aria-hidden="true" />}
                {removeMode ? t('common:buttons.cancel') : t('tags:words.removeWords')}
            </Button>
        </>
    );
    const countLabel = !isPending && (
        <span className="meta">
            {debouncedQuery ? (
                // With pages, "N of M" would count only the page on screen: the total says it all.
                t('tags:words.resultTotal', { count: total })
            ) : (
                <>
                    {total} {t('tags:card.wordCount', { count: total })}
                </>
            )}
        </span>
    );

    if (isError) {
        return <ErrorState error={error instanceof Error ? error : undefined} resetErrorBoundary={onRetry} />;
    }

    return (
        <section>
            <div className={isMobile ? 'flex flex-col gap-2' : 'flex flex-wrap items-center gap-3 mb-2'}>
                <div className={isMobile ? 'flex items-center gap-2' : 'flex min-w-0 items-center gap-2'}>
                    {leading}
                    <div
                        className="searchbox"
                        style={isMobile ? { flex: 1, minWidth: 0 } : { flex: '0 1 220px', minWidth: 250 }}
                    >
                        <MagnifyingGlassIcon size={14} />
                        <input
                            value={query}
                            onChange={(event) => onQueryChange(event.target.value)}
                            placeholder={t('tags:words.searchPlaceholder')}
                            aria-label={t('tags:words.searchLabel')}
                        />
                    </div>
                    {canRemove && !isMobile && wordActions}
                </div>
                {canRemove && isMobile && <div className="flex gap-2">{wordActions}</div>}
                {!isMobile && <div className="ml-auto">{countLabel}</div>}
                {isMobile && <div className="text-right">{countLabel}</div>}
            </div>
            {bar && selectable && <div className="mb-2 flex flex-col gap-2">{bar}</div>}

            {isPending ? (
                <div className="tablewrap">
                    <table className="dtable">
                        <tbody>
                            {Array.from({ length: SKELETON_ROWS }).map((_, rowIndex) => (
                                <tr key={rowIndex}>
                                    {columns.map((_, colIndex) => (
                                        <td key={colIndex}>
                                            <Skeleton className="h-4 w-24" />
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : rows.length === 0 && total === 0 ? (
                hasFilters ? (
                    <EmptyState
                        title={t('review:empty.noMatches.title')}
                        description={t('review:empty.noMatches.description')}
                        action={
                            <Button size="sm" variant="outline" onClick={onClearFilters}>
                                {t('review:empty.noMatches.action')}
                            </Button>
                        }
                    />
                ) : debouncedQuery ? (
                    <EmptyState
                        icon={<MagnifyingGlassIcon size={20} />}
                        title={t('tags:words.emptySearch.title', { query: debouncedQuery })}
                        description={t('tags:words.emptySearch.description')}
                        action={
                            <Button size="sm" variant="outline" onClick={() => onQueryChange('')}>
                                {t('tags:words.emptySearch.action')}
                            </Button>
                        }
                    />
                ) : (
                    <EmptyState
                        title={canRemove ? t('tags:words.emptyOwned.title') : t('tags:words.emptyOther.title')}
                        action={
                            canRemove && onAddWords ? (
                                <Button size="sm" onClick={onAddWords}>
                                    {t('tags:card.addWords')}
                                </Button>
                            ) : undefined
                        }
                    />
                )
            ) : (
                <>
                    <div className="tablewrap" aria-busy={isFetching} style={isFetching ? { opacity: 0.6 } : undefined}>
                        <table className="dtable">
                            <thead>
                                {table.getHeaderGroups().map((headerGroup) => (
                                    <tr key={headerGroup.id}>
                                        {headerGroup.headers.map((header) => {
                                            const isLangCol = header.column.id.startsWith('lang_');
                                            const isShrinkCol =
                                                header.column.id === 'partOfSpeech' ||
                                                header.column.id === 'remove' ||
                                                header.column.id === 'select';
                                            return (
                                                <th
                                                    key={header.id}
                                                    className={
                                                        isLangCol ? 'lang-col' : isShrinkCol ? 'shrink-col' : undefined
                                                    }
                                                    style={isLangCol ? { width: langColWidth } : undefined}
                                                >
                                                    {header.isPlaceholder
                                                        ? null
                                                        : flexRender(
                                                              header.column.columnDef.header,
                                                              header.getContext(),
                                                          )}
                                                </th>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </thead>
                            <tbody>
                                {table.getRowModel().rows.map((row) => (
                                    <tr
                                        key={row.id}
                                        className={
                                            [row.getIsSelected() && 'selected', selectable && isMobile && 'press-select', openWord && 'row-link']
                                                .filter(Boolean)
                                                .join(' ') || undefined
                                        }
                                        // Phone with selection: long press selects, a tap toggles (or opens the word with nothing selected).
                                        {...(selectable && isMobile
                                            ? rowPress({
                                                  select: () => row.toggleSelected(true),
                                                  toggle: () => row.toggleSelected(),
                                                  onTap: openWord ? () => openWord(row.id) : undefined,
                                              })
                                            : selectable
                                              ? {
                                                    // Desktop: Shift+click on the row selects a range, with the new state of this row (QOL-1).
                                                    onMouseDown: preventShiftTextSelection,
                                                    onClick: (event: React.MouseEvent) => {
                                                        if (!isPlainRowClick(event)) return;
                                                        if (event.shiftKey) selectRows(table, range, row.id, !row.getIsSelected(), true);
                                                        else openWord?.(row.id);
                                                    },
                                                }
                                              : {
                                                    onClick: openWord
                                                        ? (event: React.MouseEvent) => isPlainRowClick(event) && openWord(row.id)
                                                        : undefined,
                                                })}
                                    >
                                        {row.getAllCells().map((cell) => {
                                            const isLangCol = cell.column.id.startsWith('lang_');
                                            const isShrinkCol =
                                                cell.column.id === 'partOfSpeech' ||
                                                cell.column.id === 'remove' ||
                                                cell.column.id === 'select';
                                            return (
                                                <td
                                                    key={cell.id}
                                                    className={
                                                        isLangCol
                                                            ? 'word-cell'
                                                            : isShrinkCol
                                                              ? cell.column.id === 'select'
                                                                  ? 'shrink-col select-cell'
                                                                  : 'shrink-col'
                                                              : undefined
                                                    }
                                                >
                                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <TablePagination
                        page={page}
                        pageSize={pageSize}
                        total={total}
                        onPageChange={onPageChange}
                        onPageSizeChange={onPageSizeChange}
                        disabled={isFetching}
                        compact={isMobile}
                    />
                </>
            )}
        </section>
    );
}
