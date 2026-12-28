import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import { server } from '@/test/msw/server';
import { makeWordHandlers, type SeedWord } from '@/test/msw/wordHandlers';
import { makeTagHandlers, type SeedTag } from '@/test/msw/tagHandlers';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { futureToken } from '@/test/tokens';
import { mockMobileViewport } from '@/test/viewport';
import { PartOfSpeech, Lang } from '@/ts/enums';

const SESSION = {
    id: 'u1',
    name: 'Kai Rebane',
    email: 'kai@example.com',
    username: 'kai',
    languages: ['English', 'German'],
    uiLanguage: 'English',
    nativeLanguage: null,
    verified: true,
    token: futureToken(),
};

afterEach(() => {
    useAuthStore.getState().clearSession();
});

// The sidebar's Tags group (`TagCombobox`, D15/D17) fires a real `useTags`
// search once mounted — every test in this file renders `/review`, so every
// test needs a tag fake registered, even the ones that never touch tags.
// Tests that care about specific tags register their own handlers afterward
// (MSW matches the most recently registered handler first).
beforeEach(() => {
    server.use(...makeTagHandlers({ callerId: SESSION.id }).handlers);
});

function setUpTags(seedTags: SeedTag[] = []) {
    const fake = makeTagHandlers({ callerId: SESSION.id, seedTags });
    server.use(...fake.handlers);
    return fake;
}

function verbSeed(label: string, id: string): SeedWord {
    return {
        id,
        user: SESSION.id,
        partOfSpeech: PartOfSpeech.verb,
        translations: [{ language: Lang.EN, cases: [{ caseName: 'simplePresent1sEN', word: label }] }],
    };
}

function nounSeed(label: string, id: string): SeedWord {
    return {
        id,
        user: SESSION.id,
        partOfSpeech: PartOfSpeech.noun,
        translations: [{ language: Lang.EN, cases: [{ caseName: 'singularEN', word: label }] }],
    };
}

function germanNounSeed(label: string, gender: string, id: string): SeedWord {
    return {
        id,
        user: SESSION.id,
        partOfSpeech: PartOfSpeech.noun,
        translations: [
            {
                language: Lang.DE,
                cases: [
                    { caseName: 'genderDE', word: gender },
                    { caseName: 'singularNominativDE', word: label },
                ],
            },
        ],
    };
}

describe('ReviewPage', () => {
    it('replaces the old placeholder with the real table', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words', session: SESSION });

        expect(await screen.findByText('run')).toBeInTheDocument();
        expect(screen.queryByText('Table lands in Phase 3.')).not.toBeInTheDocument();
    });

    it('a pos filter in the URL reaches the request', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')],
        });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words?pos=Noun', session: SESSION });

        await waitFor(() => expect(fake.simpleQueries).toHaveLength(1));
        expect(fake.simpleQueries[0]).toContain('pos=Noun');
        expect(await screen.findByText('cat')).toBeInTheDocument();
        expect(screen.queryByText('run')).not.toBeInTheDocument();
    });

    it('?lang= reorders the language columns', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words?lang=DE,EN', session: SESSION });
        await screen.findByText('run');

        const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
        // select, owner, type, DE, EN
        expect(headers[3]).toContain('DE');
        expect(headers[4]).toContain('EN');
    });

    it('Next page shows the second page and writes page=2 in the URL', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words', session: SESSION });

        await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(51)); // 50 words + header row
        expect(screen.getByTestId('pagination-range')).toHaveTextContent('Showing 1–50 of 51');
        expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Next page' }));

        await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2)); // 1 word + header row
        expect(screen.getByText('word0')).toBeInTheDocument(); // the oldest word is last in the default order
        expect(screen.getByTestId('pagination-range')).toHaveTextContent('Showing 51–51 of 51');
        expect(router.state.location.search).toMatchObject({ page: 2 });
        expect(fake.simpleQueries.at(-1)).toContain('page=2');
    });

    it('keeps the page in the URL when the search box mounts twice (React StrictMode, as in dev)', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        const { router } = await renderApp({ initialEntry: '/words?page=2', session: SESSION, strictMode: true });

        expect(await screen.findByText('word0')).toBeInTheDocument();
        expect(router.state.location.search).toMatchObject({ page: 2 });
    });

    it('opens the page that is in the URL', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words?page=2', session: SESSION });

        expect(await screen.findByText('word0')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    });

    it('goes to the last page when the page in the URL is past the end', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        const { router } = await renderApp({ initialEntry: '/words?page=9', session: SESSION });

        expect(await screen.findByText('word0')).toBeInTheDocument();
        await waitFor(() => expect(router.state.location.search).toMatchObject({ page: 2 }));
    });

    it('changes the page size, keeps it for next time and goes back to page 1', async () => {
        const words = Array.from({ length: 120 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words?page=2', session: SESSION });
        await screen.findByRole('combobox', { name: 'Rows per page' });

        await user.click(screen.getByRole('combobox', { name: 'Rows per page' }));
        await user.click(await screen.findByRole('option', { name: '100' }));

        await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(101)); // 100 words + header row
        expect(fake.simpleQueries.at(-1)).toContain('limit=100');
        expect(router.state.location.search).toMatchObject({ size: 100 });
        expect(router.state.location.search).not.toHaveProperty('page');
        expect(localStorage.getItem('ladu.pageSize')).toBe('100');
    });

    it('starts with the page size the user chose last', async () => {
        localStorage.setItem('ladu.pageSize', '200');
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');

        expect(fake.simpleQueries[0]).toContain('limit=200');
    });

    it('shows the whole list for All, without page buttons', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words?size=all', session: SESSION });

        await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(52)); // 51 words + header row
        expect(fake.simpleQueries.at(-1)).toContain('limit=all');
        expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
    });

    it('goes back to page 1 when a filter changes', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [...words, nounSeed('cat', 'n1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words?page=2', session: SESSION });
        await screen.findByRole('button', { name: 'n.' });

        await user.click(screen.getByRole('button', { name: 'n.' }));

        expect(await screen.findByText('cat')).toBeInTheDocument();
        expect(router.state.location.search).toMatchObject({ pos: ['Noun'] });
        expect(router.state.location.search).not.toHaveProperty('page');
    });

    it('keeps the sort in the URL, goes back to page 1 and sends it to the server after a reload', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const first = await renderApp({ initialEntry: '/words?page=2', session: SESSION });
        await user.click(await screen.findByRole('button', { name: 'Sort EN from A to Z' }));

        await waitFor(() => expect(first.router.state.location.search).toMatchObject({ sort: 'EN', dir: 'asc' }));
        expect(first.router.state.location.search).not.toHaveProperty('page');
        const href = first.router.state.location.href;
        first.unmount();

        await renderApp({ initialEntry: href, session: SESSION });
        expect(await screen.findByRole('button', { name: 'Sorted EN from A to Z. Sort from Z to A' })).toBeInTheDocument();
        expect(fake.simpleQueries.at(-1)).toContain('sort=EN&dir=asc');
    });

    it('sorts by a language header: A to Z, Z to A, then back to the default order', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [verbSeed('banana', 'w1'), verbSeed('apple', 'w2'), verbSeed('Cherry', 'w3')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });

        const order = () =>
            screen
                .getAllByRole('row')
                .slice(1)
                .map((row) => (row.textContent ?? '').match(/apple|banana|Cherry/)?.[0]);
        await waitFor(() => expect(order()).toHaveLength(3));
        const defaultOrder = order();

        await user.click(screen.getByRole('button', { name: 'Sort EN from A to Z' }));
        await waitFor(() => expect(order()).toEqual(['apple', 'banana', 'Cherry']));
        expect(fake.simpleQueries.at(-1)).toContain('sort=EN&dir=asc');

        await user.click(screen.getByRole('button', { name: 'Sorted EN from A to Z. Sort from Z to A' }));
        await waitFor(() => expect(order()).toEqual(['Cherry', 'banana', 'apple']));
        expect(fake.simpleQueries.at(-1)).toContain('sort=EN&dir=desc');

        await user.click(screen.getByRole('button', { name: 'Sorted EN from Z to A. Remove the sort' }));
        await waitFor(() => expect(order()).toEqual(defaultOrder));
        expect(fake.simpleQueries.at(-1)).not.toContain('sort=');
    });

    it('moves the sort to another column when its header is clicked', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('apple', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Sort EN from A to Z' }));
        await user.click(await screen.findByRole('button', { name: 'Sort DE from A to Z' }));

        await waitFor(() => expect(fake.simpleQueries.at(-1)).toContain('sort=DE&dir=asc'));
        expect(screen.getByRole('button', { name: 'Sort EN from A to Z' })).not.toHaveAttribute('data-sorted');
    });

    it('shows the "no words yet" empty state for an unfiltered empty account', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [] });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words', session: SESSION });

        expect(await screen.findByText('No words yet')).toBeInTheDocument();
    });

    it('shows the "no matches" empty state when a filter empties the results', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words?pos=Noun', session: SESSION });

        expect(await screen.findByText('No words match your filters')).toBeInTheDocument();
    });
});

describe('ReviewPage — Slice 7: filter bar writes the URL', () => {
    it('a PoS chip click reaches the request and narrows the list', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('cat');
        await screen.findByText('run');

        await user.click(screen.getByRole('button', { name: 'n.' }));

        await waitFor(() => expect(fake.simpleQueries).toHaveLength(2));
        expect(fake.simpleQueries[1]).toContain('pos=Noun');
        expect(await screen.findByText('cat')).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByText('run')).not.toBeInTheDocument());
    });

    it('a gender chip click reaches the request as that single language-specific value', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [germanNounSeed('Baum', 'der', 'w1'), germanNounSeed('Katze', 'die', 'w2')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('Baum');

        await user.click(screen.getByRole('button', { name: 'der' }));

        await waitFor(() => expect(fake.simpleQueries).toHaveLength(2));
        expect(fake.simpleQueries[1]).toContain('gender=der');
        expect(await screen.findByText('Baum')).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByText('Katze')).not.toBeInTheDocument());
    });

    it('hiding a language column drops its gender chips and its pick from the request (QOL-3)', async () => {
        const session = { ...SESSION, languages: ['English', 'German', 'Spanish'] };
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [germanNounSeed('Baum', 'der', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words?gender=el', session });
        await waitFor(() => expect(fake.simpleQueries).toHaveLength(1));
        expect(fake.simpleQueries[0]).toContain('gender=el');

        await user.click(screen.getByRole('button', { name: 'Hide Español' }));

        await waitFor(() => expect(fake.simpleQueries).toHaveLength(2));
        expect(fake.simpleQueries[1]).not.toContain('gender');
        expect(screen.queryByRole('button', { name: 'el' })).not.toBeInTheDocument();
        expect(screen.queryByTestId('gender-count')).not.toBeInTheDocument();
        expect(await screen.findByText('Baum')).toBeInTheDocument();
    });

    it('a filter applied through the filter bar survives a reload', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const first = await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('cat');
        await user.click(screen.getByRole('button', { name: 'n.' }));
        await waitFor(() => expect(fake.simpleQueries).toHaveLength(2));
        const hrefAfterFilter = first.router.state.location.href;
        first.unmount();

        // A fresh mount at the same URL — a page reload, not a client-side navigation.
        await renderApp({ initialEntry: hrefAfterFilter, session: SESSION });
        expect(await screen.findByText('cat')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'n.' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('hiding a language drops its column with no extra request (D13 — lang is display-only)', async () => {
        const threeLangSession = { ...SESSION, languages: ['English', 'German', 'Spanish'] };
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: threeLangSession });
        await screen.findByText('run');
        expect(screen.getAllByRole('columnheader')).toHaveLength(7); // select, owner, type, EN, DE, ES, Tags

        await user.click(screen.getByRole('button', { name: 'Hide Deutsch' }));

        await waitFor(() => expect(screen.getAllByRole('columnheader')).toHaveLength(6));
        // No new /simple request — the language column is a display concern only.
        expect(fake.simpleQueries).toHaveLength(1);
    });
});

describe('ReviewPage — Slice 7: Display-gender switch (D14, fixed after user review)', () => {
    it('appears once a noun is loaded, even with no PoS filter applied', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')],
        });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('cat');

        expect(screen.getByRole('switch', { name: 'Gender' })).toBeInTheDocument();
    });

    it('is absent when no noun is loaded', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');

        expect(screen.queryByRole('switch', { name: 'Gender' })).not.toBeInTheDocument();
    });
});

describe('ReviewPage — Slice 7: Display-progress switch', () => {
    it('is off by default and shows every completion ring once turned on', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');
        expect(document.querySelector('.ring')).not.toBeInTheDocument();

        const toggle = screen.getByText('Progress').closest('button')!;
        expect(toggle).toHaveAttribute('aria-pressed', 'false');
        await user.click(toggle);
        expect(document.querySelector('.ring')).toBeInTheDocument();
    });
});

describe('ReviewPage — Slice 7: bulk actions', () => {
    it('selects rows, confirms delete, and the words disappear with a success toast', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [verbSeed('run', 'w1'), verbSeed('jump', 'w2')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');
        await screen.findByText('jump');

        const rowCheckboxes = screen.getAllByRole('checkbox').slice(1); // skip select-all
        await user.click(rowCheckboxes[0]);
        await user.click(rowCheckboxes[1]);

        await user.click(screen.getByRole('button', { name: 'Delete' }));
        const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
        await user.click(deleteButtons[deleteButtons.length - 1]);

        expect(await screen.findByText('2 words deleted')).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByText('run')).not.toBeInTheDocument());
        expect(screen.queryByText('jump')).not.toBeInTheDocument();
    });

    it('a click on a row asks first; Open goes to the word, Cancel stays', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [verbSeed('run', 'w1'), verbSeed('jump', 'w2')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words', session: SESSION });
        const runRow = (await screen.findByText('run')).closest('tr')!;

        // A click on the owner dot (no button, no link) opens the question, not the page.
        await user.click(runRow.querySelector('.owner-dot')!);
        expect(await screen.findByText('Open this word?')).toBeInTheDocument();
        expect(screen.getByText('Go to the page of "run"?')).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/words');

        await user.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByText('Open this word?')).not.toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/words');

        await user.click(runRow.querySelector('.owner-dot')!);
        await user.click(await screen.findByRole('button', { name: 'Open' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/word/w1'));
    });

    it('a click on the checkbox or its cell selects, and does not ask to open', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        const runRow = (await screen.findByText('run')).closest('tr')!;

        await user.click(within(runRow).getByRole('checkbox'));
        await user.click(runRow.querySelector('.select-cell')!);
        expect(screen.queryByText('Open this word?')).not.toBeInTheDocument();
    });

    it('a followed word can be opened from its row too', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [{ ...nounSeed('tree', 'f1'), user: 'someone-else' }],
            followedWordIds: ['f1'],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words', session: SESSION });
        const row = (await screen.findByText('tree')).closest('tr')!;
        await user.click(row.querySelector('.owner-dot')!);
        await user.click(await screen.findByRole('button', { name: 'Open' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/word/f1'));
    });

    it('Practice hands the selected words to the practice screen and opens it', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [verbSeed('run', 'w1'), nounSeed('cat', 'w2'), verbSeed('jump', 'w3')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');

        const rowCheckboxes = screen.getAllByRole('checkbox').slice(1);
        await user.click(rowCheckboxes[0]);
        await user.click(rowCheckboxes[2]);
        await user.click(screen.getByRole('button', { name: 'Practice' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/practice'));
        // The practice screen already read and cleared the hand-off; the words it shows prove it arrived.
        expect(await screen.findByText('Practice with 2 selected words')).toBeInTheDocument();
        // The word list is open at first.
        expect(screen.getByText('run')).toBeInTheDocument();
        expect(screen.getByText('jump')).toBeInTheDocument();
        expect(screen.queryByText('cat')).not.toBeInTheDocument();
        expect(useUiStore.getState().practicePreselection).toBeNull();
    });
});

describe('ReviewPage — Slice 7: Tags column (D1/D7/D14)', () => {
    it('renders a chip for each of a word\'s tags', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [
                {
                    ...verbSeed('run', 'w1'),
                    tags: [{ id: 'tag-1', label: 'Exam prep', visibility: 'Public', authorId: SESSION.id }],
                },
            ],
        });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');

        expect(screen.getByText('Exam prep')).toBeInTheDocument();
    });
});

describe('ReviewPage — Slice 7: Tags filter (D15 — combobox, additive/OR)', () => {
    it('picking a tag in the sidebar narrows the table and writes ?tag= to the URL', async () => {
        setUpTags([{ id: 'tag-1', authorId: SESSION.id, label: 'Kitchen', visibility: 'Private' }]);
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [
                { ...verbSeed('simmer', 'w1'), tags: [{ id: 'tag-1', label: 'Kitchen', visibility: 'Private', authorId: SESSION.id }] },
                verbSeed('run', 'w2'),
            ],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('simmer');
        await screen.findByText('run');

        const tagsGroup = screen.getByRole('heading', { name: 'Tags' }).closest('section') as HTMLElement;
        await user.click(within(tagsGroup).getByPlaceholderText('Filter by tag…'));
        await user.click(await screen.findByRole('option', { name: /Kitchen/ }));

        await waitFor(() => expect(fake.simpleQueries.at(-1)).toContain('tag=tag-1'));
        expect(router.state.location.search).toEqual({ tag: ['tag-1'] });
        expect(await screen.findByText('simmer')).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByText('run')).not.toBeInTheDocument());
    });

    it('picking a second tag is additive — the request carries both ids (D15)', async () => {
        setUpTags([
            { id: 'tag-1', authorId: SESSION.id, label: 'Kitchen', visibility: 'Private' },
            { id: 'tag-2', authorId: SESSION.id, label: 'Exam prep', visibility: 'Private' },
        ]);
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [{ ...verbSeed('run', 'w1'), tags: [{ id: 'tag-1', label: 'Kitchen', visibility: 'Private', authorId: SESSION.id }] }],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words?tag=tag-1', session: SESSION });
        await screen.findByText('run');
        await waitFor(() => expect(fake.simpleQueries.at(-1)).toContain('tag=tag-1'));

        const tagsGroup = screen.getByRole('heading', { name: 'Tags' }).closest('section') as HTMLElement;
        await user.click(within(tagsGroup).getByPlaceholderText('Filter by tag…'));
        await user.click(await screen.findByRole('option', { name: /Exam prep/ }));

        await waitFor(() => {
            const last = fake.simpleQueries.at(-1) ?? '';
            expect(last).toContain('tag=tag-1');
            expect(last).toContain('tag=tag-2');
        });
    });

    it('a ?tag= already in the URL resolves to the pill via useTagsByIds, even freshly loaded', async () => {
        setUpTags([{ id: 'tag-1', authorId: SESSION.id, label: 'Kitchen', visibility: 'Private' }]);
        server.use(
            ...makeWordHandlers({
                callerId: SESSION.id,
                seed: [{ ...verbSeed('run', 'w1'), tags: [{ id: 'tag-1', label: 'Kitchen', visibility: 'Private', authorId: SESSION.id }] }],
            }).handlers,
        );

        await renderApp({ initialEntry: '/words?tag=tag-1', session: SESSION });
        await screen.findByText('run');

        const tagsGroup = screen.getByRole('heading', { name: 'Tags' }).closest('section') as HTMLElement;
        expect(within(tagsGroup).getByText('Kitchen')).toBeInTheDocument();
    });
});

describe('ReviewPage — Slice 7: bulk Add tags', () => {
    it('Add tags links the picked tag to every selected word, and toasts', async () => {
        const tagFake = setUpTags([{ id: 'tag-1', authorId: SESSION.id, label: 'Kitchen', visibility: 'Private' }]);
        server.use(
            ...makeWordHandlers({
                callerId: SESSION.id,
                seed: [verbSeed('run', 'w1'), verbSeed('jump', 'w2')],
            }).handlers,
        );

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');
        await screen.findByText('jump');

        const rowCheckboxes = screen.getAllByRole('checkbox').slice(1);
        await user.click(rowCheckboxes[0]);
        await user.click(rowCheckboxes[1]);

        await user.click(screen.getByRole('button', { name: 'Add tags' }));
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText('Add tags to 2 words')).toBeInTheDocument();
        await user.click(within(dialog).getByPlaceholderText('Search tags to add…'));
        await user.click(await screen.findByRole('option', { name: /Kitchen/ }));
        await user.click(within(dialog).getByRole('button', { name: 'Apply' }));

        expect(await screen.findByText(/Tags? added to 2 words/)).toBeInTheDocument();
        expect(tagFake.requests).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    path: '/tags/links',
                    body: { tagIds: ['tag-1'], wordIds: expect.arrayContaining(['w1', 'w2']) },
                }),
            ]),
        );
        // The bulk bar clears once the action completes.
        expect(screen.queryByRole('button', { name: 'Add tags' })).not.toBeInTheDocument();
    });

    it('has no bulk Remove tags button', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] }).handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await user.click(within((await screen.findByText('run')).closest('tr') as HTMLElement).getByRole('checkbox'));

        expect(screen.queryByRole('button', { name: 'Remove tags' })).not.toBeInTheDocument();
    });
});

describe('ReviewPage — the Tags cell and its dialog', () => {
    const kitchen = { id: 'tag-1', label: 'Kitchen', visibility: 'Private' as const, authorId: SESSION.id };
    const garage = { id: 'tag-2', label: 'Garage', visibility: 'Private' as const, authorId: SESSION.id };
    const seedTags = [
        { id: 'tag-1', authorId: SESSION.id, label: 'Kitchen', visibility: 'Private' as const },
        { id: 'tag-2', authorId: SESSION.id, label: 'Garage', visibility: 'Private' as const },
    ];

    it('a click on the cell opens the list of tags, in display mode with an Edit button', async () => {
        setUpTags(seedTags);
        server.use(
            ...makeWordHandlers({ callerId: SESSION.id, seed: [{ ...verbSeed('run', 'w1'), tags: [kitchen, garage] }] })
                .handlers,
        );
        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');

        // Only the newest tag shows in the cell, with the rest as "+1".
        await user.click(screen.getByText('+1'));

        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('Kitchen')).toBeInTheDocument();
        expect(within(dialog).getByText('Garage')).toBeInTheDocument();
        expect(within(dialog).queryByRole('button', { name: /^Remove tag/ })).not.toBeInTheDocument();
        expect(within(dialog).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    });

    it('Edit lets the user remove a tag; Save unlinks it from the word', async () => {
        const tagFake = setUpTags(seedTags);
        server.use(
            ...makeWordHandlers({ callerId: SESSION.id, seed: [{ ...verbSeed('run', 'w1'), tags: [kitchen, garage] }] })
                .handlers,
        );
        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');
        await user.click(screen.getByText('+1'));

        const dialog = await screen.findByRole('dialog');
        await user.click(within(dialog).getByRole('button', { name: 'Edit' }));
        await user.click(within(dialog).getByRole('button', { name: 'Remove tag Garage' }));
        await user.click(within(dialog).getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(tagFake.requests).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ path: '/tags/links/remove', body: { tagIds: ['tag-2'], wordIds: ['w1'] } }),
                ]),
            ),
        );
    });
});

describe('ReviewPage — Slice 8: cell dialog', () => {
    it('clicking a filled cell opens the dialog, read-only, with that language\'s stored cases (D41)', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [nounSeed('cat', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await user.click(await screen.findByRole('button', { name: 'cat' }));

        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getAllByText('cat').length).toBeGreaterThan(0);
        expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();

        await user.click(within(dialog).getByRole('button', { name: 'Edit' }));
        expect(await screen.findByLabelText('Singular')).toHaveValue('cat');
    });

    it('saving closes the dialog and the row reflects the new headline word', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [nounSeed('cat', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await user.click(await screen.findByRole('button', { name: 'cat' }));
        await user.click(await screen.findByRole('button', { name: 'Edit' }));

        const singular = await screen.findByLabelText('Singular');
        await user.clear(singular);
        await user.type(singular, 'kitten');
        await user.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('English translation updated')).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(await screen.findByText('kitten')).toBeInTheDocument();
        expect(screen.queryByText('cat')).not.toBeInTheDocument();
    });

    it('clicking an empty cell\'s Add button opens the same dialog empty', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [nounSeed('cat', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('cat');
        await user.click(screen.getByRole('button', { name: 'Add Deutsch translation' }));

        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(await screen.findByLabelText('Singular nominative')).toHaveValue('');
    });
    it("an empty cell's dialog is titled with the word in the user's native language", async () => {
        const word: SeedWord = {
            id: 'w-native',
            user: SESSION.id,
            partOfSpeech: PartOfSpeech.noun,
            translations: [
                { language: Lang.EN, cases: [{ caseName: 'singularEN', word: 'house' }] },
                {
                    language: Lang.ES,
                    cases: [
                        { caseName: 'genderES', word: 'el' },
                        { caseName: 'singularES', word: 'casa' },
                    ],
                },
            ],
        };
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [word] }).handlers);

        const user = userEvent.setup();
        await renderApp({
            initialEntry: '/words',
            session: { ...SESSION, languages: ['English', 'Spanish', 'German'], nativeLanguage: 'Spanish' },
        });
        await screen.findByText('house');
        await user.click(screen.getByRole('button', { name: 'Add Deutsch translation' }));

        const dialog = await screen.findByRole('dialog');
        await screen.findByLabelText('Singular nominative');
        expect(dialog.querySelector('[data-slot="dialog-title"]')).toHaveTextContent(/^casa$/); // native (Spanish), not the first translation
    });

    it("without a native language the empty cell's dialog uses the first account language the word has", async () => {
        const word: SeedWord = {
            id: 'w-first',
            user: SESSION.id,
            partOfSpeech: PartOfSpeech.noun,
            translations: [
                { language: Lang.EN, cases: [{ caseName: 'singularEN', word: 'house' }] },
                {
                    language: Lang.ES,
                    cases: [
                        { caseName: 'genderES', word: 'el' },
                        { caseName: 'singularES', word: 'casa' },
                    ],
                },
            ],
        };
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [word] }).handlers);

        const user = userEvent.setup();
        await renderApp({
            initialEntry: '/words',
            session: { ...SESSION, languages: ['Spanish', 'English', 'German'], nativeLanguage: null },
        });
        await screen.findByText('house');
        await user.click(screen.getByRole('button', { name: 'Add Deutsch translation' }));

        const dialog = await screen.findByRole('dialog');
        await screen.findByLabelText('Singular nominative');
        expect(dialog.querySelector('[data-slot="dialog-title"]')).toHaveTextContent(/^casa$/); // Spanish is first in the account
    });
});

describe('ReviewPage — Merge', () => {
    const select = async (user: ReturnType<typeof userEvent.setup>, labels: string[]) => {
        for (const label of labels) {
            const row = (await screen.findByText(label)).closest('tr') as HTMLElement;
            await user.click(within(row).getByRole('checkbox'));
        }
    };

    async function openWith(seed: SeedWord[], followedWordIds: string[] = []) {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed, followedWordIds }).handlers);
        const user = userEvent.setup();
        const app = await renderApp({ initialEntry: '/words', session: SESSION });
        return { ...app, user };
    }

    it('opens the merge of two own words of the same type', async () => {
        const { user, router } = await openWith([nounSeed('cat', 'w1'), nounSeed('kitten', 'w2')]);
        await select(user, ['cat', 'kitten']);

        await user.click(screen.getByRole('button', { name: 'Merge' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/merge'));
        expect(router.state.location.search).toEqual({ a: 'w1', b: 'w2' });
    });

    it.each([
        ['one word', [nounSeed('cat', 'w1'), nounSeed('dog', 'w2')], ['cat'], []],
        ['three words', [nounSeed('cat', 'w1'), nounSeed('dog', 'w2'), nounSeed('cow', 'w3')], ['cat', 'dog', 'cow'], []],
        ['a noun and a verb', [nounSeed('cat', 'w1'), verbSeed('run', 'w2')], ['cat', 'run'], []],
        ['a word of someone else', [nounSeed('cat', 'w1'), { ...nounSeed('dog', 'w2'), user: 'u2' }], ['cat', 'dog'], ['w2']],
    ])('offers no merge for %s', async (_name, seed, labels, followed) => {
        const { user } = await openWith(seed, followed);
        await select(user, labels);

        expect(screen.getByRole('button', { name: 'Practice' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Merge' })).not.toBeInTheDocument();
    });
});

describe('ReviewPage — Slice 11: selection lifecycle (stable-id invariant, frontend-invariant #5)', () => {
    it('a real filter change clears the selection, even for a row that stays visible', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        const catRow = (await screen.findByText('cat')).closest('tr')!;
        await user.click(within(catRow).getByRole('checkbox'));
        expect(screen.getByRole('button', { name: 'Practice' })).toBeEnabled();

        // Filters to Noun — `cat` stays on screen, `run` drops off. The
        // selection is not carried across the filter change regardless: a
        // row surviving the new filter by coincidence is not evidence the
        // selection "survived", ReviewPage.tsx resets `rowSelection` on every
        // `filtersKey` change unconditionally (ReviewPage.tsx:76-78).
        await user.click(screen.getByRole('button', { name: 'n.' }));
        await waitFor(() => expect(fake.simpleQueries).toHaveLength(2));
        expect(await screen.findByText('cat')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Practice' })).not.toBeInTheDocument();
    });

    it('a selection survives a change of page, and back', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(51)); // 50 words + header row

        await user.click(within(screen.getByText('word50').closest('tr')!).getByRole('checkbox'));
        expect(screen.getByRole('button', { name: 'Practice' })).toBeEnabled();

        await user.click(screen.getByRole('button', { name: 'Next page' }));
        await screen.findByText('word0');
        // The selected word is not on this page, but it still counts.
        expect(screen.getByRole('button', { name: 'Practice' })).toBeEnabled();
        expect(within(screen.getByText('word0').closest('tr')!).getByRole('checkbox')).not.toBeChecked();

        await user.click(screen.getByRole('button', { name: 'Page 1' }));
        const backRow = (await screen.findByText('word50')).closest('tr')!;
        expect(within(backRow).getByRole('checkbox')).toBeChecked();
        expect(screen.getByRole('button', { name: 'Practice' })).toBeEnabled();
    });

    it('Practice takes the selected words from two pages', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: words });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words', session: SESSION });
        await user.click(within((await screen.findByText('word50')).closest('tr')!).getByRole('checkbox'));
        await user.click(screen.getByRole('button', { name: 'Next page' }));
        await user.click(within((await screen.findByText('word0')).closest('tr')!).getByRole('checkbox'));
        await user.click(screen.getByRole('button', { name: 'Practice' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/practice'));
        expect(await screen.findByText('Practice with 2 selected words')).toBeInTheDocument();
        expect(screen.getByText('word50')).toBeInTheDocument();
        expect(screen.getByText('word0')).toBeInTheDocument();
    });

    it('a change of filter clears a selection from another page', async () => {
        const words = Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [...words, nounSeed('cat', 'n1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await user.click(within((await screen.findByText('cat')).closest('tr')!).getByRole('checkbox'));
        expect(screen.getByRole('button', { name: 'Practice' })).toBeEnabled();

        await user.click(screen.getByRole('button', { name: 'v.' }));
        await waitFor(() => expect(fake.simpleQueries.at(-1)).toContain('pos=Verb'));
        await screen.findByText('word50');
        expect(screen.queryByRole('button', { name: 'Practice' })).not.toBeInTheDocument();
    });
});

describe('ReviewPage — words from followed tags', () => {
    const followedSeed = (): SeedWord => ({ ...nounSeed('tree', 'f1'), user: 'someone-else' });

    it('lets you select a followed word; Add tags and Delete are hidden, with a hint, and Practice stays', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), followedSeed()],
            followedWordIds: ['f1'],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        const followedCheckbox = within((await screen.findByText('tree')).closest('tr')!).getByRole('checkbox');
        await user.click(followedCheckbox);

        expect(followedCheckbox).toBeChecked();
        expect(screen.getByRole('button', { name: 'Practice' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Add tags' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
        expect(screen.getByText(/available only when all selected words are your own/)).toBeInTheDocument();
    });

    it('a filled cell of a followed word opens the dialog read-only; an empty one has no button', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [followedSeed()],
            followedWordIds: ['f1'],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        const row = (await screen.findByText('tree')).closest('tr')!;

        // The German cell is empty: no Add button (the word is not yours).
        expect(within(row).queryByRole('button', { name: /Add .* translation/ })).not.toBeInTheDocument();

        await user.click(within(row).getByRole('button', { name: /tree/ }));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(1));
        expect(within(dialog).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
        expect(within(dialog).queryByRole('button', { name: 'Delete translation' })).not.toBeInTheDocument();
    });

    it('your own word still opens with an Edit button', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [nounSeed('cat', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        const row = (await screen.findByText('cat')).closest('tr')!;
        await user.click(within(row).getByRole('button', { name: /cat/ }));
        expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    });

    it('brings Add tags and Delete back once only your own words stay selected', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), followedSeed()],
            followedWordIds: ['f1'],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        const ownCheckbox = within((await screen.findByText('cat')).closest('tr')!).getByRole('checkbox');
        const followedCheckbox = within((await screen.findByText('tree')).closest('tr')!).getByRole('checkbox');

        await user.click(ownCheckbox);
        expect(screen.getByRole('button', { name: 'Add tags' })).toBeInTheDocument();
        await user.click(followedCheckbox);
        expect(screen.queryByRole('button', { name: 'Add tags' })).not.toBeInTheDocument();
        await user.click(followedCheckbox);
        expect(screen.getByRole('button', { name: 'Add tags' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    });

    it('Select all selects every row, and the Owner filter narrows it to your own words first', async () => {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), followedSeed()],
            followedWordIds: ['f1'],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('tree');
        await user.click(screen.getByRole('checkbox', { name: 'Select all rows' }));
        expect(screen.getByText('2', { selector: '.count' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Mine' }));
        await waitFor(() => expect(screen.queryByText('tree')).not.toBeInTheDocument());
        await user.click(screen.getByRole('checkbox', { name: 'Select all rows' }));
        expect(screen.getByText('1', { selector: '.count' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    });
});

describe('ReviewPage — "(+ all pages)"', () => {
    const manyWords = () => Array.from({ length: 51 }, (_, i) => verbSeed(`word${i}`, `w${i}`));

    it('shows next to the count once the page is selected, and one click selects every matching word', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: manyWords() });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('word50');
        await user.click(screen.getByRole('checkbox', { name: 'Select all rows' }));

        expect(screen.getByText('50', { selector: '.count' })).toBeInTheDocument();
        expect(screen.queryByTestId('select-all-matching')).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Select all 51 matching words' }));

        await waitFor(() => expect(screen.getByText('51', { selector: '.count' })).toBeInTheDocument());
        expect(fake.simpleQueries.some((query) => query.includes('limit=all'))).toBe(true);
        // Everything is selected: nothing more to offer.
        expect(screen.queryByRole('button', { name: 'Select all 51 matching words' })).not.toBeInTheDocument();
    });

    it('is not shown before the whole page is selected', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: manyWords() });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        const firstRow = (await screen.findByText('word50')).closest('tr')!;
        await user.click(within(firstRow).getByRole('checkbox'));

        expect(screen.queryByRole('button', { name: /matching words/ })).not.toBeInTheDocument();
    });

    it('is not shown when everything fits on one page', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1'), verbSeed('jump', 'w2')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');
        await user.click(screen.getByRole('checkbox', { name: 'Select all rows' }));

        expect(screen.getByText('2', { selector: '.count' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /matching words/ })).not.toBeInTheDocument();
        expect(fake.simpleQueries.some((query) => query.includes('limit=all'))).toBe(false);
    });

    it('selected words from all pages can be used by Practice', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: manyWords() });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('word50');
        await user.click(screen.getByRole('checkbox', { name: 'Select all rows' }));
        await user.click(screen.getByRole('button', { name: 'Select all 51 matching words' }));
        await screen.findByText('51', { selector: '.count' });
        await user.click(screen.getByRole('button', { name: 'Practice' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/practice'));
        expect(await screen.findByText('Practice with 51 selected words')).toBeInTheDocument();
    });
});

describe('ReviewPage — desktop: filters in the docked sidebar', () => {
    it('always shows the filters as a column beside the table; search, switches and count stay in the toolbar', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')] });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('cat');

        const panel = screen.getByRole('complementary', { name: 'Filters' });
        // The panel has a title, "Filters", in its header row.
        expect(within(panel).getByRole('heading', { name: 'Filters', level: 2 })).toBeInTheDocument();
        expect(within(panel).getByRole('heading', { name: 'Part of speech' })).toBeInTheDocument();
        // The phone's trigger and the old top-bar controls do not exist on desktop.
        expect(screen.queryByRole('button', { name: 'Filters' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Move filters/ })).not.toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'Filter table' })).toBeInTheDocument();
        expect(screen.getByText('Progress')).toBeInTheDocument();
        expect(screen.getByText('2 of 2 words')).toBeInTheDocument();
    });

    it('collapsed, the rail still shows which group is filtering', async () => {
        const user = userEvent.setup();
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')] });
        server.use(...fake.handlers);

        await renderApp({ initialEntry: '/words?pos=Noun', session: SESSION });
        await screen.findByText('cat');

        await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
        expect(screen.getByTestId('pos-count')).toHaveTextContent('1');
        expect(screen.queryByTestId('gender-count')).not.toBeInTheDocument();
    });
});

describe('ReviewPage — New word', () => {
    it('has a "New word" link in the title row that opens /addWord', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [nounSeed('cat', 'w1')] }).handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('cat');

        expect(screen.getByRole('heading', { name: 'Words' })).toBeInTheDocument();
        await user.click(screen.getByRole('link', { name: 'New word' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/addWord'));
    });
});

describe('ReviewPage — phone: filters in a side menu', () => {
    it('has no inline filter bar; search stays, the count hints are hidden, the switches move into the menu', async () => {
        mockMobileViewport();
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('cat');

        // Outside the menu: search + the Filters button only (the count hints are hidden for now).
        expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
        expect(screen.queryByText('Part of speech')).not.toBeInTheDocument();
        expect(screen.queryByRole('switch', { name: 'Gender' })).not.toBeInTheDocument();
        expect(screen.queryByRole('switch', { name: 'Progress' })).not.toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'Filter table' })).toBeInTheDocument();
        expect(screen.queryByText('2 of 2 words')).not.toBeInTheDocument();
        expect(screen.queryByText('All 2 loaded')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Filters' }));
        const menu = await screen.findByRole('dialog');
        expect(within(menu).getByText('Part of speech')).toBeInTheDocument();
        expect(within(menu).getByRole('switch', { name: 'Gender' })).toBeInTheDocument();
        expect(within(menu).getByRole('switch', { name: 'Progress' })).toBeInTheDocument();
    });

    it('a filter chosen in the menu reaches the request, and the button counts it', async () => {
        mockMobileViewport();
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [nounSeed('cat', 'w1'), verbSeed('run', 'w2')],
        });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('cat');

        await user.click(screen.getByRole('button', { name: 'Filters' }));
        const menu = await screen.findByRole('dialog');
        await user.click(within(menu).getByRole('button', { name: 'n.' }));
        // The menu stays open, so several filters can be picked in a row.
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        await waitFor(() => expect(fake.simpleQueries.at(-1)).toContain('pos=Noun'));

        // Closed, the button still says how many filters are on.
        await user.click(within(menu).getByRole('button', { name: 'Close menu' }));
        await waitFor(() => expect(screen.getByRole('button', { name: /Filters/ })).toHaveTextContent('1'));
    });

    it('the Progress switch in the menu turns the completion rings on', async () => {
        mockMobileViewport();
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [verbSeed('run', 'w1')] });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/words', session: SESSION });
        await screen.findByText('run');
        expect(document.querySelector('.ring')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Filters' }));
        const menu = await screen.findByRole('dialog');
        await user.click(within(menu).getByText('Progress').closest('button')!);
        expect(document.querySelector('.ring')).toBeInTheDocument();
    });
});
