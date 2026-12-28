import { useState } from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { RowSelectionState } from '@tanstack/react-table';
import { renderWithProviders } from '@/test/render';
import { PartOfSpeech } from '@/ts/enums';
import type { LangKey, WordSimpleBE } from '@/features/words/types';
import { ReviewTable, type ReviewTableProps } from './ReviewTable';

function makeRow(overrides: Partial<WordSimpleBE> = {}): WordSimpleBE {
    return {
        id: 'word-1',
        user: 'me',
        partOfSpeech: PartOfSpeech.verb,
        tags: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        storedLanguages: [],
        ...overrides,
    };
}

const baseProps: ReviewTableProps = {
    rows: [],
    languages: ['EN', 'DE'],
    userId: 'me',
    userName: 'Kai Rebane',
    showGender: true,
    showProgress: true,
    showOwner: true,
    showPos: true,
    isPending: false,
    isFetching: false,
    isError: false,
    error: undefined,
    total: 0,
    page: 1,
    pageSize: 50,
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    onRetry: vi.fn(),
    rowSelection: {},
    onRowSelectionChange: vi.fn(),
    hasActiveFilters: false,
    onClearFilters: vi.fn(),
    onAddWord: vi.fn(),
};

/** Wraps ReviewTable with locally-owned selection state, for the "survives a data replace" test. */
function ControlledTable(props: Omit<ReviewTableProps, 'rowSelection' | 'onRowSelectionChange'>) {
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    return <ReviewTable {...props} rowSelection={rowSelection} onRowSelectionChange={setRowSelection} />;
}

describe('ReviewTable — headers', () => {
    it('renders one language column per entry, in order', () => {
        renderWithProviders(
            <ReviewTable {...baseProps} rows={[makeRow()]} languages={['DE', 'EN'] as LangKey[]} />,
        );
        const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
        // select, owner, type, DE, EN
        expect(headers[3]).toContain('DE');
        expect(headers[4]).toContain('EN');
    });

    it('marks the select, owner and Type columns `.shrink-col` so none takes width the language columns need', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[makeRow()]} />);
        const headers = screen.getAllByRole('columnheader');
        for (const index of [0, 1, 2]) {
            expect(headers[index]).toHaveClass('shrink-col');
            expect(document.querySelector(`tbody tr td:nth-child(${index + 1})`)).toHaveClass('shrink-col');
        }
    });

    it('leaves out the owner and Type columns when their switches are off', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[makeRow()]} showOwner={false} showPos={false} />);
        // select, EN, DE, Tags
        expect(screen.getAllByRole('columnheader')).toHaveLength(4);
        expect(document.querySelector('.owner-dot')).not.toBeInTheDocument();
        expect(document.querySelector('.pos-abbr')).not.toBeInTheDocument();
    });
});

describe('ReviewTable — sortable language headers', () => {
    it('calls onSort with the language of the clicked header, and shows the direction', async () => {
        const onSort = vi.fn();
        const user = userEvent.setup();
        const { rerender } = renderWithProviders(
            <ReviewTable {...baseProps} rows={[makeRow()]} sort={null} onSort={onSort} />,
        );

        await user.click(screen.getByRole('button', { name: 'Sort DE from A to Z' }));
        expect(onSort).toHaveBeenCalledWith('DE');

        rerender(<ReviewTable {...baseProps} rows={[makeRow()]} sort={{ lang: 'DE', dir: 'asc' }} onSort={onSort} />);
        expect(screen.getByRole('button', { name: 'Sorted DE from A to Z. Sort from Z to A' })).toHaveAttribute(
            'data-sorted',
            'asc',
        );
        // The other column is not marked.
        expect(screen.getByRole('button', { name: 'Sort EN from A to Z' })).not.toHaveAttribute('data-sorted');
    });

    it('leaves the headers as plain text when there is no onSort', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[makeRow()]} />);
        expect(screen.queryByRole('button', { name: /Sort/ })).not.toBeInTheDocument();
    });
});

describe('ReviewTable — selection', () => {
    it('survives a data replace (stable-id selection via getRowId)', async () => {
        const user = userEvent.setup();
        const row = makeRow({ id: 'word-a', dataEN: 'a' });
        const { rerender } = renderWithProviders(<ControlledTable {...baseProps} rows={[row]} />);

        const checkboxes = screen.getAllByRole('checkbox');
        await user.click(checkboxes[1]); // row checkbox (index 0 is select-all)
        expect(checkboxes[1]).toBeChecked();

        // A fresh array/object instance for the same word id (e.g. a refetch).
        const replacedRow = { ...row, dataEN: 'a' };
        rerender(<ControlledTable {...baseProps} rows={[replacedRow]} />);

        const afterCheckboxes = screen.getAllByRole('checkbox');
        expect(afterCheckboxes[1]).toBeChecked();
    });

    it('lets the caller select a row they do not own (a word from a followed tag)', async () => {
        const user = userEvent.setup();
        const row = makeRow({ id: 'word-b', user: 'someone-else', dataEN: 'b' });
        renderWithProviders(<ControlledTable {...baseProps} rows={[row]} userId="me" />);

        const checkboxes = screen.getAllByRole('checkbox');
        expect(checkboxes[1]).not.toHaveAttribute('aria-disabled', 'true');
        await user.click(checkboxes[1]);
        expect(checkboxes[1]).toBeChecked();
    });
});

describe('ReviewTable — the "Select all" checkbox shows the page on screen', () => {
    const rows = [makeRow({ id: 'word-a' }), makeRow({ id: 'word-b' })];
    const selected = (...ids: string[]): RowSelectionState => Object.fromEntries(ids.map((id) => [id, true as const]));

    it.each([
        { name: 'nothing is selected', ids: [], state: 'false' },
        { name: 'one row of the page is selected', ids: ['word-a'], state: 'mixed' },
        { name: 'one row of the page and a word of another page are selected', ids: ['word-a', 'other-1'], state: 'mixed' },
        { name: 'only words of other pages are selected', ids: ['other-1'], state: 'false' },
        { name: 'every row of the page is selected', ids: ['word-a', 'word-b'], state: 'true' },
        { name: 'every row of the page and a word of another page are selected', ids: ['word-a', 'word-b', 'other-1'], state: 'true' },
    ])('is "$state" when $name', ({ ids, state }) => {
        renderWithProviders(<ReviewTable {...baseProps} rows={rows} rowSelection={selected(...ids)} />);
        expect(screen.getByRole('checkbox', { name: 'Select all rows' })).toHaveAttribute('aria-checked', state);
    });

    it('selects and unselects the rows of the page, and keeps a word of another page selected', async () => {
        const user = userEvent.setup();
        function Table() {
            const [rowSelection, setRowSelection] = useState<RowSelectionState>(selected('other-1'));
            return (
                <>
                    <output>{Object.keys(rowSelection).sort().join(' ')}</output>
                    <ReviewTable {...baseProps} rows={rows} rowSelection={rowSelection} onRowSelectionChange={setRowSelection} />
                </>
            );
        }
        renderWithProviders(<Table />);
        const selectAll = screen.getByRole('checkbox', { name: 'Select all rows' });

        await user.click(selectAll);
        expect(screen.getByRole('status')).toHaveTextContent('other-1 word-a word-b');
        expect(selectAll).toHaveAttribute('aria-checked', 'true');

        await user.click(selectAll);
        expect(screen.getByRole('status')).toHaveTextContent(/^other-1$/);
        expect(selectAll).toHaveAttribute('aria-checked', 'false');
    });
});

describe('ReviewTable — a click on the row opens the word', () => {
    const row = makeRow({ id: 'word-a', dataEN: 'apple', storedLanguages: ['English'] });

    it('a click on the row (not on a button) calls onOpenWord', async () => {
        const onOpenWord = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={[row]} onOpenWord={onOpenWord} />);

        await user.click(document.querySelector('tbody tr .owner-dot')!);
        expect(onOpenWord).toHaveBeenCalledWith('word-a');
    });

    it('a click on a cell label opens the cell, not the word', async () => {
        const onOpenWord = vi.fn();
        const onOpenCell = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(
            <ControlledTable {...baseProps} rows={[row]} onOpenWord={onOpenWord} onOpenCell={onOpenCell} />,
        );

        await user.click(screen.getByRole('button', { name: /apple/ }));
        expect(onOpenCell).toHaveBeenCalled();
        expect(onOpenWord).not.toHaveBeenCalled();
    });

    it('a click on the checkbox or its cell selects and does not open', async () => {
        const onOpenWord = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={[row]} onOpenWord={onOpenWord} />);

        await user.click(screen.getAllByRole('checkbox')[1]!);
        await user.click(document.querySelector('tbody tr .select-cell')!);
        expect(onOpenWord).not.toHaveBeenCalled();
    });

    it('marks the rows as links only when there is an onOpenWord', () => {
        const { rerender } = renderWithProviders(<ControlledTable {...baseProps} rows={[row]} />);
        expect(document.querySelector('tbody tr')).not.toHaveClass('row-link');
        rerender(<ControlledTable {...baseProps} rows={[row]} onOpenWord={vi.fn()} />);
        expect(document.querySelector('tbody tr')).toHaveClass('row-link');
    });
});

describe('ReviewTable — Shift+click selects a range (QOL-1)', () => {
    const rows = ['a', 'b', 'c', 'd'].map((id) => makeRow({ id, dataEN: id, storedLanguages: ['English'] }));
    /** The row checkboxes (the first checkbox is the header). */
    const rowBoxes = () => screen.getAllByRole('checkbox').slice(1);
    const checked = () => rowBoxes().map((box) => box.getAttribute('aria-checked') === 'true');

    async function shiftClick(user: ReturnType<typeof userEvent.setup>, target: Element) {
        await user.keyboard('{Shift>}');
        await user.click(target);
        await user.keyboard('{/Shift}');
    }

    it('a Shift+click on a checkbox selects every row from the last clicked one', async () => {
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={rows} total={4} />);

        await user.click(rowBoxes()[3]!);
        await shiftClick(user, rowBoxes()[1]!);

        expect(checked()).toEqual([false, true, true, true]);
    });

    it('a Shift+click on the row selects the range and does not open the word', async () => {
        const onOpenWord = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={rows} total={4} onOpenWord={onOpenWord} />);

        await user.click(rowBoxes()[0]!);
        await shiftClick(user, document.querySelectorAll('tbody tr')[2]!.querySelectorAll('td')[1]!);

        expect(checked()).toEqual([true, true, true, false]);
        expect(onOpenWord).not.toHaveBeenCalled();
    });

    it('a Shift+click that clears a row clears the range', async () => {
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={rows} total={4} />);

        await user.click(screen.getAllByRole('checkbox')[0]!);
        await user.click(rowBoxes()[1]!);
        await shiftClick(user, rowBoxes()[3]!);

        expect(checked()).toEqual([true, false, false, false]);
    });
});

describe('ReviewTable — phone selection (compact)', () => {
    const rows = [makeRow({ id: 'a', dataEN: 'apple', storedLanguages: ['English'] }), makeRow({ id: 'b', dataEN: 'bread', storedLanguages: ['English'] })];

    async function longPress(user: ReturnType<typeof userEvent.setup>, target: Element) {
        await user.pointer({ keys: '[MouseLeft>]', target });
        await new Promise((resolve) => setTimeout(resolve, 600));
        await user.pointer({ keys: '[/MouseLeft]', target });
    }

    it('has no checkboxes', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={rows} compact />);
        expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });

    it('a long press selects the first row, then a tap selects another and a tap on a selected one unselects it', async () => {
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={rows} compact />);
        const [first, second] = Array.from(document.querySelectorAll('tbody tr'));

        await longPress(user, first!);
        expect(first).toHaveClass('selected');
        expect(second).not.toHaveClass('selected');

        await user.click(second!);
        expect(second).toHaveClass('selected');

        await user.click(second!);
        expect(second).not.toHaveClass('selected');
        expect(first).toHaveClass('selected');
    });

    it('a short tap with nothing selected does not select', async () => {
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={rows} compact />);
        const [first] = Array.from(document.querySelectorAll('tbody tr'));

        await user.click(first!);
        expect(first).not.toHaveClass('selected');
    });

    it('a tap on a row with nothing selected calls onOpenWord; a tap on a cell label does not', async () => {
        const onOpenWord = vi.fn();
        const onOpenCell = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(
            <ControlledTable {...baseProps} rows={rows} compact onOpenWord={onOpenWord} onOpenCell={onOpenCell} />,
        );
        const [first, second] = Array.from(document.querySelectorAll('tbody tr'));

        await user.click(first!.querySelector('.owner-dot')!);
        expect(onOpenWord).toHaveBeenCalledWith('a');
        expect(first).not.toHaveClass('selected');

        onOpenWord.mockClear();
        await user.click(within(second as HTMLElement).getByRole('button', { name: /bread/ }));
        expect(onOpenCell).toHaveBeenCalled();
        expect(onOpenWord).not.toHaveBeenCalled();
    });

    it('a tap while selecting selects instead of opening the word, and a long press still selects', async () => {
        const onOpenWord = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={rows} compact onOpenWord={onOpenWord} />);
        const [first, second] = Array.from(document.querySelectorAll('tbody tr'));

        await longPress(user, first!);
        expect(first).toHaveClass('selected');
        expect(onOpenWord).not.toHaveBeenCalled();

        await user.click(second!.querySelector('.owner-dot')!);
        expect(second).toHaveClass('selected');
        expect(onOpenWord).not.toHaveBeenCalled();
    });

    it('a tap while selecting does not open the cell', async () => {
        const onOpenCell = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(<ControlledTable {...baseProps} rows={rows} compact onOpenCell={onOpenCell} />);
        const [first, second] = Array.from(document.querySelectorAll('tbody tr'));

        await longPress(user, first!);
        await user.click(within(second as HTMLElement).getByRole('button', { name: /bread/ }));

        expect(onOpenCell).not.toHaveBeenCalled();
        expect(second).toHaveClass('selected');
    });
});

describe('ReviewTable — loading state', () => {
    it('renders skeleton rows matching the column count while pending', () => {
        renderWithProviders(<ReviewTable {...baseProps} isPending rows={[]} languages={['EN', 'DE']} />);
        // 8 skeleton rows x 6 columns (select, owner, type, EN, DE, Tags).
        expect(document.querySelectorAll('tbody tr').length).toBe(8);
        expect(document.querySelectorAll('tbody tr:first-child td').length).toBe(6);
    });
});

describe('ReviewTable — empty states', () => {
    it('shows the "no words yet" state with no active filters', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[]} hasActiveFilters={false} />);
        expect(screen.getByText('No words yet')).toBeInTheDocument();
        expect(screen.getByText('Add a word')).toBeInTheDocument();
    });

    it('shows the "no matches" state with active filters, and Clear filters calls back', async () => {
        const onClearFilters = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(
            <ReviewTable {...baseProps} rows={[]} hasActiveFilters onClearFilters={onClearFilters} />,
        );

        expect(screen.getByText('No words match your filters')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Clear filters' }));
        expect(onClearFilters).toHaveBeenCalled();
    });

    it('shows the error state and Try again calls onRetry', async () => {
        const onRetry = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(<ReviewTable {...baseProps} isError error={new Error('boom')} onRetry={onRetry} />);

        await user.click(screen.getByRole('button', { name: 'Try again' }));
        expect(onRetry).toHaveBeenCalled();
    });
});

describe('ReviewTable — Tags column (D1/D7/D14)', () => {
    const tag = (id: string, label: string, visibility: 'Public' | 'Private' = 'Public') => ({
        id,
        label,
        visibility,
        authorId: 'me',
    });

    it('is the last column, marked shrink-col', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[makeRow()]} languages={['EN']} />);
        const headers = screen.getAllByRole('columnheader');
        expect(headers.at(-1)).toHaveTextContent('Tags');
        expect(headers.at(-1)).toHaveClass('shrink-col');
    });

    it('shows nothing for a word of someone else without tags, and an add button for an own word', () => {
        renderWithProviders(
            <ReviewTable
                {...baseProps}
                rows={[makeRow({ id: 'a', user: 'me', tags: [] }), makeRow({ id: 'b', user: 'other', tags: [] })]}
            />,
        );
        const cells = document.querySelectorAll<HTMLElement>('tbody tr td:last-child');
        expect(within(cells[0]!).getByRole('button', { name: 'Add tags to this word' })).toBeInTheDocument();
        expect(cells[1]).toBeEmptyDOMElement();
    });

    it('shows only the newest tag (the first) and a "+N" badge in one row', () => {
        renderWithProviders(
            <ReviewTable
                {...baseProps}
                rows={[makeRow({ tags: [tag('t1', 'Kitchen'), tag('t2', 'Exam prep'), tag('t3', 'Chapter 1')] })]}
            />,
        );
        expect(screen.getByText('Kitchen')).toBeInTheDocument();
        expect(screen.queryByText('Exam prep')).not.toBeInTheDocument();
        expect(screen.queryByText('Chapter 1')).not.toBeInTheDocument();
        expect(screen.getByText('+2')).toBeInTheDocument();
    });

    it('shows no "+N" with a single tag', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[makeRow({ tags: [tag('t1', 'Kitchen')] })]} />);
        expect(screen.queryByText(/^\+/)).not.toBeInTheDocument();
    });

    it('shows a lock icon on a Private tag chip', () => {
        renderWithProviders(
            <ReviewTable {...baseProps} rows={[makeRow({ tags: [tag('t1', 'Medical', 'Private')] })]} />,
        );
        const chip = screen.getByText('Medical').closest('.tagchip') as HTMLElement;
        expect(chip.querySelector('svg')).toBeInTheDocument();
    });

    it('a click anywhere on the cell opens the tags dialog of that word', async () => {
        const onOpenTags = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(
            <ReviewTable
                {...baseProps}
                rows={[makeRow({ id: 'w9', tags: [tag('t1', 'Kitchen'), tag('t2', 'Garage')] })]}
                onOpenTags={onOpenTags}
            />,
        );
        await user.click(screen.getByText('+1'));
        expect(onOpenTags).toHaveBeenCalledWith('w9');
    });
});

describe('ReviewTable — numbered pages', () => {
    it('shows the range of the page and the page buttons', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[makeRow()]} total={120} page={2} pageSize={50} />);
        expect(screen.getByTestId('pagination-range')).toHaveTextContent('Showing 51–100 of 120');
        expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
        expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    });

    it('calls onPageChange for Next and for a page number', async () => {
        const onPageChange = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(
            <ReviewTable {...baseProps} rows={[makeRow()]} total={120} page={1} onPageChange={onPageChange} />,
        );

        await user.click(screen.getByRole('button', { name: 'Next page' }));
        expect(onPageChange).toHaveBeenLastCalledWith(2);
        await user.click(screen.getByRole('button', { name: 'Page 3' }));
        expect(onPageChange).toHaveBeenLastCalledWith(3);
    });

    it('calls onPageSizeChange from the Rows per page menu', async () => {
        const onPageSizeChange = vi.fn();
        const user = userEvent.setup();
        renderWithProviders(
            <ReviewTable {...baseProps} rows={[makeRow()]} total={120} onPageSizeChange={onPageSizeChange} />,
        );

        await user.click(screen.getByRole('combobox', { name: 'Rows per page' }));
        await user.click(await screen.findByRole('option', { name: '200' }));
        expect(onPageSizeChange).toHaveBeenCalledWith(200);
    });

    it('does not show the pagination while the first page loads', () => {
        renderWithProviders(<ReviewTable {...baseProps} isPending />);
        expect(screen.queryByTestId('pagination-range')).not.toBeInTheDocument();
    });

    it('dims the rows while the next page loads', () => {
        const { container } = renderWithProviders(<ReviewTable {...baseProps} rows={[makeRow()]} total={5} isFetching />);
        expect(container.querySelector('.tablewrap')).toHaveAttribute('aria-busy', 'true');
    });

    it('is not the empty state for a page past the last one', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[]} total={120} page={9} />);
        expect(screen.queryByText('No words yet')).not.toBeInTheDocument();
        expect(screen.getByTestId('pagination-range')).toBeInTheDocument();
    });

    it('keeps only the page controls on a phone', () => {
        renderWithProviders(<ReviewTable {...baseProps} rows={[makeRow()]} total={120} compact />);
        expect(screen.queryByTestId('pagination-range')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Next page' })).toBeInTheDocument();
    });
});
