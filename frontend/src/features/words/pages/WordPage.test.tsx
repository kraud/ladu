import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '@/test/render';
import { server } from '@/test/msw/server';
import { makeWordHandlers } from '@/test/msw/wordHandlers';
import { makeTagHandlers } from '@/test/msw/tagHandlers';
import { useAuthStore } from '@/stores/authStore';
import { futureToken } from '@/test/tokens';
import { http, HttpResponse } from 'msw';
import { mockMobileViewport } from '@/test/viewport';
import { Lang, NounCases, PartOfSpeech } from '@/ts/enums';
import type { WordBE, WordMatch } from '@/features/words/types';

const SESSION = {
    id: 'u1',
    name: 'Kai Rebane',
    email: 'kai@example.com',
    username: 'kai',
    languages: ['English', 'Spanish'],
    uiLanguage: 'English',
    nativeLanguage: null,
    verified: true,
    token: futureToken(),
};

const SEED = {
    id: 'word-1',
    user: SESSION.id,
    partOfSpeech: PartOfSpeech.noun,
    clue: 'a small building',
    translations: [
        { language: Lang.EN, cases: [{ caseName: NounCases.singularEN, word: 'house' }] },
        {
            language: Lang.ES,
            cases: [
                { caseName: NounCases.genderES, word: 'el' },
                { caseName: NounCases.singularES, word: 'casa' },
            ],
        },
    ],
};

afterEach(() => {
    useAuthStore.getState().clearSession();
});

describe('WordPage — view', () => {
    it('renders a read-only summary with Edit/Delete/Return controls', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [SEED] }).handlers);
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        expect(await screen.findByRole('heading', { level: 1, name: 'house' })).toBeInTheDocument();
        expect(screen.getByText('Detailed view: Noun')).toBeInTheDocument();
        expect(screen.getByText('a small building')).toBeInTheDocument();

        // Read-only: the case values render as text, not editable inputs.
        expect(screen.getByText('casa')).toBeInTheDocument();
        expect(screen.queryAllByRole('textbox')).toHaveLength(0);
        expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();

        // All three live in the bottom bar; the sidebar keeps only clue + tags.
        const bar = screen.getByTestId('word-editor-bar');
        expect(within(bar).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
        expect(within(bar).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
        expect(within(bar).getByRole('button', { name: 'Return' })).toBeInTheDocument();
        expect(within(bar).queryByRole('status')).not.toBeInTheDocument();
    });

    it('shows a picked meaning in the sidebar, with no "inferred" mark', async () => {
        const meaning = { lemma: 'house', sense: 'human abode', status: 'chosen' as const };
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [{ ...SEED, meaning }] }).handlers);
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        expect(await screen.findByTestId('word-meaning')).toHaveTextContent('house (human abode)');
        expect(screen.queryByText('inferred')).not.toBeInTheDocument();
    });

    it('marks an inferred meaning, and keeps showing it in edit mode', async () => {
        const meaning = { lemma: 'house', sense: '', status: 'inferred_tie' as const };
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [{ ...SEED, meaning }] }).handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        expect(await screen.findByTestId('word-meaning')).toHaveTextContent(/^house$/);
        expect(screen.getByText('inferred')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Edit' }));
        expect(await screen.findByRole('button', { name: 'Save word' })).toBeInTheDocument();
        expect(screen.getByTestId('word-meaning')).toHaveTextContent(/^house$/);
    });

    it('runs no duplicate check in edit mode', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [SEED] });
        server.use(...fake.handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Edit' }));
        await user.type(screen.getAllByLabelText('Singular')[0]!, 's');
        // Longer than the wait of the check (600 ms).
        await new Promise((resolve) => setTimeout(resolve, 900));

        expect(fake.matchRequests).toHaveLength(0);
    });

    it('phone: the "Detailed view" line goes under the word, the subtitle is gone, and the menu button shares the word\'s row', async () => {
        mockMobileViewport();
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [SEED] }).handlers);
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        const heading = await screen.findByRole('heading', { level: 1, name: 'house' });
        const line = screen.getByText('Detailed view: Noun');
        expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.queryByText('All the currently stored translations for this word')).not.toBeInTheDocument();

        const trigger = screen.getByRole('button', { name: 'Open menu' });
        expect(trigger.parentElement?.contains(heading)).toBe(true);
    });

    it('phone: view mode shows only the icons of what the word has; Edit shows all three', async () => {
        mockMobileViewport();
        const user = userEvent.setup();
        // A clue, no tags, and links never hold anything yet.
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [SEED] }).handlers);
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        const trigger = await screen.findByRole('button', { name: 'Open menu' });
        expect(within(trigger).getByTestId('trigger-clue')).toBeInTheDocument();
        expect(within(trigger).queryByTestId('trigger-tags')).not.toBeInTheDocument();
        expect(within(trigger).queryByTestId('trigger-linked-words')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Edit' }));
        const editTrigger = await screen.findByRole('button', { name: 'Open menu' });
        expect(within(editTrigger).getByTestId('trigger-clue')).toBeInTheDocument();
        expect(within(editTrigger).getByTestId('trigger-tags')).toBeInTheDocument();
        expect(within(editTrigger).getByTestId('trigger-linked-words')).toBeInTheDocument();
    });

    // `renderApp` always boots a single-entry memory history, so `useCanGoBack()`
    // is false in every one of these — `goBack()` takes the `navigate({ to: '/' })`
    // fallback throughout, not `router.history.back()` (see `WordPage.tsx`).

    it('Return navigates Home when there is no client-side history to pop into', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [SEED] }).handlers);
        const { router } = await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await screen.findByRole('button', { name: 'Return' });
        await userEvent.setup().click(screen.getByRole('button', { name: 'Return' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    });

    it('has a back arrow next to the title that goes back like Return, but only outside edit mode', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [SEED] }).handlers);
        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Edit' }));
        expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Cancel' }));

        await user.click(await screen.findByRole('button', { name: 'Back' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    });

    it('shows a toast and navigates Home for a not-found word', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id }).handlers);
        const { router } = await renderApp({ initialEntry: '/word/missing-id', session: SESSION });

        expect(await screen.findByText('This word could not be found.')).toBeInTheDocument();
        await waitFor(() => expect(router.state.location.pathname).toBe('/'));
        expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    });

    it('shows a toast and navigates Home for another user\'s word', async () => {
        server.use(
            ...makeWordHandlers({ callerId: SESSION.id, seed: [{ ...SEED, user: 'someone-else' }] }).handlers,
        );
        const { router } = await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        expect(await screen.findByText("You don't have access to this word.")).toBeInTheDocument();
        await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    });
});

describe('WordPage — a word of someone else (a followed tag)', () => {
    const FOLLOWED = { ...SEED, user: 'someone-else' };

    /** Clone in the footer, then confirm in the dialog. */
    async function cloneFromBar(user: ReturnType<typeof userEvent.setup>) {
        await user.click(await within(await screen.findByTestId('word-editor-bar')).findByRole('button', { name: 'Clone' }));
        await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Clone' }));
    }

    function setUpFollowed() {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [FOLLOWED], followedWordIds: [FOLLOWED.id] }).handlers);
    }

    it('desktop: shows the word, and the footer has Return and Clone — no Edit, no Delete', async () => {
        setUpFollowed();
        await renderApp({ initialEntry: `/word/${FOLLOWED.id}`, session: SESSION });

        expect(await screen.findByRole('heading', { level: 1, name: 'house' })).toBeInTheDocument();
        const bar = screen.getByTestId('word-editor-bar');
        expect(within(bar).getByRole('button', { name: 'Return' })).toBeInTheDocument();
        expect(within(bar).getByRole('button', { name: 'Clone' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    });

    it('phone: the footer has Clone; neither the footer nor the side menu has Edit or Delete', async () => {
        mockMobileViewport();
        const user = userEvent.setup();
        setUpFollowed();
        await renderApp({ initialEntry: `/word/${FOLLOWED.id}`, session: SESSION });

        expect(await within(await screen.findByTestId('word-editor-bar')).findByRole('button', { name: 'Clone' })).toBeInTheDocument();
        await user.click(await screen.findByRole('button', { name: 'Open menu' }));
        expect(await screen.findByRole('button', { name: 'Return' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    });

    it('Clone first asks, and explains what is done; Cancel makes no request', async () => {
        const user = userEvent.setup();
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [FOLLOWED], followedWordIds: [FOLLOWED.id] });
        server.use(...fake.handlers);
        const { router } = await renderApp({ initialEntry: `/word/${FOLLOWED.id}`, session: SESSION });

        await user.click(await within(await screen.findByTestId('word-editor-bar')).findByRole('button', { name: 'Clone' }));

        const dialog = await screen.findByRole('alertdialog');
        expect(within(dialog).getByText('Clone this word?')).toBeInTheDocument();
        expect(within(dialog).getByText(/A copy of this word is added to your words/)).toBeInTheDocument();
        expect(within(dialog).getByText(/private and has no tags/)).toBeInTheDocument();
        expect(within(dialog).getByText(/The original does not change/)).toBeInTheDocument();
        expect(within(dialog).getByText(/the copy shows instead of the original/)).toBeInTheDocument();
        expect(fake.cloneRequests).toEqual([]);

        await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(fake.cloneRequests).toEqual([]);
        expect(router.state.location.pathname).toBe(`/word/${FOLLOWED.id}`);
    });

    it('Clone copies the word, toasts, and opens the copy — which you can edit and delete', async () => {
        const user = userEvent.setup();
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [FOLLOWED], followedWordIds: [FOLLOWED.id] });
        server.use(...fake.handlers);
        const { router } = await renderApp({ initialEntry: `/word/${FOLLOWED.id}`, session: SESSION });

        await cloneFromBar(user);

        await waitFor(() => expect(fake.cloneRequests).toEqual([FOLLOWED.id]));
        await waitFor(() => expect(router.state.location.pathname).not.toBe(`/word/${FOLLOWED.id}`));
        expect(router.state.location.pathname).toMatch(/^\/word\/word-/);
        expect(await screen.findByText('Word copied to your words')).toBeInTheDocument();
        const bar = await screen.findByTestId('word-editor-bar');
        expect(await within(bar).findByRole('button', { name: 'Edit' })).toBeInTheDocument();
        expect(within(bar).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
        expect(within(bar).queryByRole('button', { name: 'Clone' })).not.toBeInTheDocument();
    });

    it('once you have a copy, the original shows "Open your copy" (no second Clone), and it opens the copy', async () => {
        const user = userEvent.setup();
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [FOLLOWED], followedWordIds: [FOLLOWED.id] });
        server.use(...fake.handlers);
        const { router } = await renderApp({ initialEntry: `/word/${FOLLOWED.id}`, session: SESSION });
        await cloneFromBar(user);
        await waitFor(() => expect(router.state.location.pathname).not.toBe(`/word/${FOLLOWED.id}`));
        const copyPath = router.state.location.pathname;

        await router.navigate({ to: '/word/$wordId', params: { wordId: FOLLOWED.id } });
        const bar = await screen.findByTestId('word-editor-bar');
        const open = await within(bar).findByRole('button', { name: 'Open your copy' });
        expect(within(bar).queryByRole('button', { name: 'Clone' })).not.toBeInTheDocument();

        await user.click(open);
        await waitFor(() => expect(router.state.location.pathname).toBe(copyPath));
        expect(fake.cloneRequests).toHaveLength(1);
    });

    it('the clone dialog shows the own word that matches; "Open my word" asks first, and Clone still works', async () => {
        const user = userEvent.setup();
        const opened = vi.spyOn(window, 'open').mockReturnValue(null);
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [FOLLOWED],
            followedWordIds: [FOLLOWED.id],
            matches: () => [
                {
                    word: { id: 'own-house', partOfSpeech: PartOfSpeech.noun, forms: { [Lang.EN]: 'home' }, meaning: null },
                    strength: 'strong',
                    matchedLanguages: [Lang.EN],
                },
            ],
        });
        server.use(...fake.handlers);
        await renderApp({ initialEntry: `/word/${FOLLOWED.id}`, session: SESSION });
        await user.click(await within(await screen.findByTestId('word-editor-bar')).findByRole('button', { name: 'Clone' }));
        const dialog = await screen.findByRole('alertdialog');

        expect(await within(dialog).findByText('You already have this word: home')).toBeInTheDocument();
        expect(within(dialog).queryByRole('button', { name: 'Save and merge' })).not.toBeInTheDocument();
        expect(fake.matchRequests.at(-1)?.excludeWordId).toBe(FOLLOWED.id);

        await user.click(within(dialog).getByRole('button', { name: 'Open my word' }));
        await user.click(await screen.findByRole('button', { name: 'Open' }));
        expect(opened).toHaveBeenCalledWith('/word/own-house', '_blank', 'noopener');

        await user.click(await screen.findByRole('button', { name: 'Clone' }));
        await waitFor(() => expect(fake.cloneRequests).toEqual([FOLLOWED.id]));
        opened.mockRestore();
    });

    it('a failed duplicate check shows no note, and Clone still works', async () => {
        const user = userEvent.setup();
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [FOLLOWED], followedWordIds: [FOLLOWED.id] });
        let checks = 0;
        server.use(
            http.post('*/api/words/matches', () => {
                checks += 1;
                return HttpResponse.json({ message: 'boom' }, { status: 500 });
            }),
            ...fake.handlers,
        );
        await renderApp({ initialEntry: `/word/${FOLLOWED.id}`, session: SESSION });
        await user.click(await within(await screen.findByTestId('word-editor-bar')).findByRole('button', { name: 'Clone' }));
        await waitFor(() => expect(checks).toBe(1));
        const dialog = screen.getByRole('alertdialog');
        expect(within(dialog).queryByTestId('duplicate-note')).not.toBeInTheDocument();

        await user.click(within(dialog).getByRole('button', { name: 'Clone' }));

        await waitFor(() => expect(fake.cloneRequests).toEqual([FOLLOWED.id]));
    });

    it('shows an error toast and stays when the clone fails', async () => {
        const user = userEvent.setup();
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [FOLLOWED], followedWordIds: [FOLLOWED.id] });
        // The failing handler goes first: MSW takes the first handler that matches.
        server.use(
            http.post('*/api/words/:id/clone', () =>
                HttpResponse.json({ message: 'You already have a copy of this word' }, { status: 409 }),
            ),
            ...fake.handlers,
        );
        const { router } = await renderApp({ initialEntry: `/word/${FOLLOWED.id}`, session: SESSION });

        await cloneFromBar(user);

        expect(await screen.findByText('You already have a copy of this word.')).toBeInTheDocument();
        expect(router.state.location.pathname).toBe(`/word/${FOLLOWED.id}`);
    });

    it('your own word still has Edit and Delete', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [SEED] }).handlers);
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        const bar = await screen.findByTestId('word-editor-bar');
        expect(within(bar).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
        expect(within(bar).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    });
});

describe('WordPage — edit', () => {
    it('edits a case, saves, and drops back to the (now updated) read-only view', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [SEED] });
        // `WordForm`'s sidebar always mounts the live `TagCombobox` now (D4a).
        server.use(...fake.handlers, ...makeTagHandlers({ callerId: SESSION.id }).handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Edit' }));

        // Both EN and ES noun configs label this field "Singular" — EN is first (seed order).
        const singularEN = (await screen.findAllByLabelText('Singular'))[0]!;
        expect(singularEN).toHaveValue('house');
        await user.clear(singularEN);
        await user.type(singularEN, 'Cottage');

        await user.click(screen.getByRole('button', { name: 'Save word' }));

        expect(await screen.findByText('Word was updated successfully')).toBeInTheDocument();
        expect(fake.requests).toHaveLength(1);
        expect(fake.requests[0]?.body).toMatchObject({
            id: SEED.id,
            partOfSpeech: 'Noun',
            // The save covers the account's languages only.
            languages: SESSION.languages,
            translations: [
                { language: 'English', cases: [{ caseName: NounCases.singularEN, word: 'cottage' }] },
                {
                    language: 'Spanish',
                    cases: [
                        { caseName: NounCases.genderES, word: 'el' },
                        { caseName: NounCases.singularES, word: 'casa' },
                    ],
                },
            ],
        });

        // Back to the read-only view, showing the persisted change.
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Save word' })).not.toBeInTheDocument());
        expect(screen.getByRole('heading', { level: 1, name: 'cottage' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    });

    it('Cancel discards the in-progress edit and returns to the unchanged view', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [SEED] });
        server.use(...fake.handlers, ...makeTagHandlers({ callerId: SESSION.id }).handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Edit' }));
        const singularEN = (await screen.findAllByLabelText('Singular'))[0]!;
        await user.clear(singularEN);
        await user.type(singularEN, 'Cottage');

        await user.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(screen.queryAllByLabelText('Singular')).toHaveLength(0);
        expect(screen.getByRole('heading', { level: 1, name: 'house' })).toBeInTheDocument();
        expect(fake.requests).toHaveLength(0);
    });
});

describe('WordPage — the meaning after an edit', () => {
    const current = { lemma: 'house', sense: 'human abode', status: 'chosen' as const };
    const proposed = { lemma: 'house', sense: 'a family or dynasty', status: 'inferred' as const };

    /** Opens the word, changes its clue and saves; the save answers with the proposal. */
    async function saveWithProposal(next: typeof proposed | null = proposed) {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [{ ...SEED, meaning: current }],
            meaningProposal: { current, proposed: next },
        });
        server.use(...fake.handlers, ...makeTagHandlers({ callerId: SESSION.id }).handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Edit' }));
        await user.type(await screen.findByRole('textbox', { name: 'Clue' }), ' with a roof');
        await user.click(screen.getByRole('button', { name: 'Save word' }));
        const dialog = await screen.findByRole('dialog', { name: 'The meaning of this word seems to have changed.' });
        return { fake, user, dialog };
    }

    const dialogGone = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    it('shows the meaning before and now; "Keep the old meaning" sends keep, and the sidebar line stays', async () => {
        const { fake, user, dialog } = await saveWithProposal();
        expect(within(dialog).getByTestId('meaning-before')).toHaveTextContent('house (human abode)');
        expect(within(dialog).getByTestId('meaning-now')).toHaveTextContent('house (a family or dynasty)');

        await user.click(within(dialog).getByRole('button', { name: 'Keep the old meaning' }));

        await dialogGone();
        expect(fake.meaningRequests).toEqual([{ action: 'keep', lock: false }]);
        expect(screen.getByTestId('word-meaning')).toHaveTextContent('house (human abode)');
    });

    it('with "Do not ask again" ticked, "Use the new meaning" sends accept with the lock and the sidebar shows it', async () => {
        const { fake, user, dialog } = await saveWithProposal();

        await user.click(within(dialog).getByRole('checkbox', { name: 'Do not ask again for this word' }));
        await user.click(within(dialog).getByRole('button', { name: 'Use the new meaning' }));

        await dialogGone();
        expect(fake.meaningRequests).toEqual([{ action: 'accept', lock: true }]);
        await waitFor(() => expect(screen.getByTestId('word-meaning')).toHaveTextContent('house (a family or dynasty)'));
    });

    it('sends nothing when the dialog is closed with no answer', async () => {
        const { fake, user } = await saveWithProposal();

        await user.keyboard('{Escape}');

        await dialogGone();
        expect(fake.meaningRequests).toEqual([]);
    });

    it('says that no dictionary meaning was found when there is no new one', async () => {
        const { dialog } = await saveWithProposal(null);

        expect(within(dialog).getByText('no dictionary meaning was found.')).toBeInTheDocument();
        expect(within(dialog).queryByTestId('meaning-now')).not.toBeInTheDocument();
    });
});

describe('WordPage — delete', () => {
    it('Delete opens a confirm dialog; Cancel there makes no request', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [SEED] });
        server.use(...fake.handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Delete' }));
        const dialog = await screen.findByRole('alertdialog');
        expect(within(dialog).getByText('Confirm delete Noun')).toBeInTheDocument();

        await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(fake.store.has(SEED.id)).toBe(true);
    });

    it('confirming delete removes the word, toasts, and navigates to /', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [SEED] });
        server.use(...fake.handlers);
        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Delete' }));
        const dialog = await screen.findByRole('alertdialog');
        await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

        expect(await screen.findByText('Word deleted successfully')).toBeInTheDocument();
        expect(fake.store.has(SEED.id)).toBe(false);
        await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    });
});

describe('WordPage — tags (view state is read-only; 2026-09-28 reversal)', () => {
    it("shows the word's existing tags as plain, non-removable chips, with a hint to edit the word", async () => {
        server.use(
            ...makeWordHandlers({
                callerId: SESSION.id,
                seed: [{ ...SEED, tags: [{ id: 'tag-1', label: 'Kitchen', visibility: 'Private', authorId: SESSION.id }] }],
            }).handlers,
        );
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        expect(await screen.findByText('Kitchen')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remove Kitchen' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Add tag' })).not.toBeInTheDocument();
        expect(screen.queryByPlaceholderText('Search tags to add…')).not.toBeInTheDocument();
        expect(screen.getByText('Edit the word to add or remove tags.')).toBeInTheDocument();
    });

    it('changing tags is only possible after entering Edit — the combobox appears there, but nothing is sent until Save is pressed', async () => {
        const wordsFake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [{ ...SEED, tags: [{ id: 'tag-1', label: 'Kitchen', visibility: 'Private', authorId: SESSION.id }] }],
        });
        const tagsFake = makeTagHandlers({
            callerId: SESSION.id,
            seedTags: [{ id: 'tag-1', authorId: SESSION.id, label: 'Kitchen', visibility: 'Private', wordIds: [SEED.id] }],
            wordOwners: { [SEED.id]: SESSION.id },
        });
        server.use(...wordsFake.handlers, ...tagsFake.handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        expect(await screen.findByText('Kitchen')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remove Kitchen' })).not.toBeInTheDocument();

        await user.click(await screen.findByRole('button', { name: 'Edit' }));
        await user.click(await screen.findByRole('button', { name: 'Remove Kitchen' }));

        // Staged only — removing the chip alone must not call the API yet.
        expect(tagsFake.requests).toHaveLength(0);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Save word' })).toBeEnabled());

        await user.click(screen.getByRole('button', { name: 'Save word' }));
        await waitFor(() =>
            expect(tagsFake.requests).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ path: '/tags/links/remove', body: { tagIds: ['tag-1'], wordIds: [SEED.id] } }),
                ]),
            ),
        );
        expect(wordsFake.requests).toHaveLength(1);
    });

    it('Cancel after removing a tag in Edit discards the change — the view still shows it', async () => {
        server.use(
            ...makeWordHandlers({
                callerId: SESSION.id,
                seed: [{ ...SEED, tags: [{ id: 'tag-1', label: 'Kitchen', visibility: 'Private', authorId: SESSION.id }] }],
            }).handlers,
            ...makeTagHandlers({
                callerId: SESSION.id,
                seedTags: [{ id: 'tag-1', authorId: SESSION.id, label: 'Kitchen', visibility: 'Private', wordIds: [SEED.id] }],
                wordOwners: { [SEED.id]: SESSION.id },
            }).handlers,
        );
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Edit' }));
        await user.click(await screen.findByRole('button', { name: 'Remove Kitchen' }));
        await user.click(screen.getByRole('button', { name: 'Cancel' }));

        // Back to the read-only view — the discarded removal never went out.
        expect(await screen.findByText('Kitchen')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remove Kitchen' })).not.toBeInTheDocument();
    });

    it('on desktop, Cancel renders immediately next to (left of) Save word, not grouped with Delete', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id, seed: [SEED] }).handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });

        await user.click(await screen.findByRole('button', { name: 'Edit' }));
        const bar = screen.getByTestId('word-editor-bar');
        const buttons = within(bar).getAllByRole('button');
        const names = buttons.map((button) => button.textContent);
        const cancelIndex = names.findIndex((name) => name?.includes('Cancel'));
        const saveIndex = names.findIndex((name) => name?.includes('Save word'));
        const deleteIndex = names.findIndex((name) => name?.includes('Delete'));

        expect(cancelIndex).toBeGreaterThan(-1);
        expect(saveIndex).toBe(cancelIndex + 1);
        expect(deleteIndex).toBeLessThan(cancelIndex);
    });
});

describe('WordPage — "Merge with…"', () => {
    const house = (id: string, word: string, user = SESSION.id) => ({
        ...SEED,
        id,
        user,
        translations: [{ language: Lang.EN, cases: [{ caseName: NounCases.singularEN, word }] }],
    });
    const match: WordMatch = {
        word: { id: 'word-2', partOfSpeech: PartOfSpeech.noun, forms: { English: 'home' }, meaning: null },
        strength: 'weak',
        matchedLanguages: [Lang.EN],
    };

    async function openDialog(options: { matches?: WordMatch[]; meaning?: WordBE['meaning'] } = {}) {
        const fake = makeWordHandlers({
            callerId: SESSION.id,
            seed: [{ ...SEED, meaning: options.meaning }, house('word-2', 'home'), house('word-3', 'hut')],
            matches: () => options.matches ?? [],
        });
        server.use(...fake.handlers);
        const user = userEvent.setup();
        const app = await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });
        await user.click(await screen.findByRole('button', { name: 'Merge with…' }));
        const dialog = await screen.findByRole('dialog');
        return { ...app, fake, user, dialog };
    }

    it('lists the matches first, then the other own words, and opens the merge with the picked one', async () => {
        const { dialog, fake, user, router } = await openDialog({ matches: [match] });
        const matches = within(dialog).getByTestId('merge-with-matches');
        const search = within(dialog).getByTestId('merge-with-search');

        expect(await within(matches).findByRole('button', { name: 'home' })).toBeInTheDocument();
        expect(await within(search).findByRole('button', { name: 'hut' })).toBeInTheDocument();
        // The word itself is not an answer, in either list.
        expect(within(search).queryByRole('button', { name: /house/ })).not.toBeInTheDocument();
        expect(fake.matchRequests[0]).toMatchObject({ excludeWordId: SEED.id });

        await user.click(within(search).getByRole('button', { name: 'hut' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/merge'));
        expect(router.state.location.search).toEqual({ a: SEED.id, b: 'word-3' });
    });

    it('searches the own words of the same type', async () => {
        const { dialog, fake, user } = await openDialog();
        expect(await within(dialog).findByText('No duplicate found.')).toBeInTheDocument();

        await user.type(within(dialog).getByRole('searchbox', { name: 'Search your words' }), 'hu');

        await waitFor(() => expect(within(dialog).queryByRole('button', { name: 'home' })).not.toBeInTheDocument());
        expect(await within(dialog).findByRole('button', { name: 'hut' })).toBeInTheDocument();
        expect(fake.simpleQueries.at(-1)).toContain('owner=me');
        expect(fake.simpleQueries.at(-1)).toContain('pos=Noun');
    });

    it('shows the reason when the matcher fails, and a search pick still merges', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, seed: [SEED, house('word-3', 'hut')] });
        server.use(
            http.post('*/api/words/matches', () => HttpResponse.json({ message: 'Matcher down' }, { status: 500 })),
            ...fake.handlers,
        );
        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: `/word/${SEED.id}`, session: SESSION });
        await user.click(await screen.findByRole('button', { name: 'Merge with…' }));
        const dialog = await screen.findByRole('dialog');

        expect(within(dialog).getByTestId('merge-with-matches')).toHaveTextContent('The words could not be loaded.');
        await user.click(await within(dialog).findByRole('button', { name: 'hut' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/merge'));
        expect(router.state.location.search).toEqual({ a: SEED.id, b: 'word-3' });
    });

    // The server trusts a meaning that it gets as a choice, and a tie must not be trusted.
    it.each([
        ['chosen', true],
        ['inferred_tie', false],
    ] as const)('sends a %s meaning to the matcher: %s', async (status, sent) => {
        const { fake } = await openDialog({ meaning: { lemma: 'house', sense: 'abode', status } });
        await waitFor(() => expect(fake.matchRequests).toHaveLength(1));
        expect('meaning' in fake.matchRequests[0]!).toBe(sent);
    });

    it('is not offered on a word of someone else', async () => {
        server.use(
            ...makeWordHandlers({ callerId: SESSION.id, seed: [house('theirs', 'house', 'u2')], followedWordIds: ['theirs'] }).handlers,
        );
        await renderApp({ initialEntry: '/word/theirs', session: SESSION });

        expect(await screen.findByRole('heading', { level: 1, name: 'house' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Merge with…' })).not.toBeInTheDocument();
    });
});
