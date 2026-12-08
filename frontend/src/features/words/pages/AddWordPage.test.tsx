import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '@/test/render';
import { server } from '@/test/msw/server';
import { makeWordHandlers } from '@/test/msw/wordHandlers';
import { makeStartFromWordHandlers } from '@/test/msw/startFromWordHandlers';
import { useAuthStore } from '@/stores/authStore';
import { futureToken } from '@/test/tokens';
import { Lang, PartOfSpeech } from '@/ts/enums';
import type { WordMatch } from '@/features/words/types';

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

afterEach(() => {
    useAuthStore.getState().clearSession();
});

async function fillEnEs(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'English' }));
    await user.click(screen.getByRole('button', { name: 'Español' }));

    const [singularEN, singularES] = screen.getAllByLabelText('Singular');
    await user.type(singularEN!, 'House');
    await user.type(singularES!, 'Casa');
    await user.click(screen.getByRole('radio', { name: 'el' }));
}

const duplicate = (id: string, strength: WordMatch['strength'], forms: WordMatch['word']['forms']): WordMatch => ({
    word: { id, partOfSpeech: PartOfSpeech.noun, forms, meaning: null },
    strength,
    matchedLanguages: strength === 'weak' ? [Lang.ES] : [Lang.EN, Lang.ES],
});
// The check waits 600 ms after the last key.
const AFTER_THE_CHECK = { timeout: 3000 };

/** Opens the noun form with the given duplicates behind `POST /words/matches`, and types "House / Casa". */
async function typeHouseCasa(matches: WordMatch[]) {
    const fake = makeWordHandlers({ callerId: SESSION.id, matches: () => matches });
    server.use(...fake.handlers);
    const user = userEvent.setup();
    const { router } = await renderApp({ initialEntry: '/addWord', session: SESSION });
    await user.click(screen.getByRole('radio', { name: /Noun/ }));
    await fillEnEs(user);
    return { fake, user, router };
}

describe('AddWordPage', () => {
    it('links to "Start from a list of words"', async () => {
        const { router } = await renderApp({ initialEntry: '/addWord', session: SESSION });

        await userEvent.setup().click(await screen.findByRole('link', { name: 'Start from a list of words' }));

        expect(await screen.findByRole('heading', { name: 'Add all words from a list' })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/add-words');
    });

    it('has the card "Start from a text" next to "Start from a word", with a link to the text page', async () => {
        const { router } = await renderApp({ initialEntry: '/addWord', session: SESSION });

        const card = await screen.findByTestId('start-from-text');
        expect(within(card).getByRole('heading', { name: 'Start from a text' })).toBeInTheDocument();
        expect(within(card).getByText(/^Paste a page of text in one language/)).toBeInTheDocument();
        expect(screen.getByTestId('start-from-word')).toBeInTheDocument();

        await userEvent.setup().click(within(card).getByRole('link', { name: 'Paste a text' }));

        expect(await screen.findByRole('heading', { name: 'Add all words from a text' })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/add-words-from-text');
    });

    it('is the normal page when "intake" names no word of a stored list', async () => {
        await renderApp({ initialEntry: '/addWord/noun?intake=gone', session: SESSION });

        expect(await screen.findByRole('button', { name: 'Save word' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Add to list' })).not.toBeInTheDocument();
    });

    it('shows "Start from a word" above the part-of-speech list; a draft opens the form with one filled card per language, ready to save', async () => {
        const fake = makeStartFromWordHandlers({
            suggestions: {
                English: [{ word: 'bank', partOfSpeech: 'Noun', english: 'bank', sense: 'financial institution', key: { englishLemma: 'bank', entryOrder: 0, senseOrder: 0 }, languages: ['English', 'Spanish'] }],
            },
            senses: {
                'bank|0|0': { sense: { english: 'bank', sense: 'financial institution', words: { English: [{ word: 'bank' }], Spanish: [{ word: 'banco', gender: 'el' }] } } },
            },
            drafts: {
                'English|bank': { status: 'found', cases: [
                    { caseName: 'regularityEN', word: 'regular' }, { caseName: 'singularEN', word: 'bank' }, { caseName: 'pluralEN', word: 'banks' },
                ] },
                'Spanish|banco': { status: 'found', cases: [
                    { caseName: 'genderES', word: 'el' }, { caseName: 'regularityES', word: 'regular' },
                    { caseName: 'singularES', word: 'banco' }, { caseName: 'pluralES', word: 'bancos' },
                ] },
            },
        });
        const words = makeWordHandlers({ callerId: SESSION.id });
        server.use(...words.handlers, ...fake.handlers);

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/addWord', session: SESSION });

        // The section, the "or" line, then the part-of-speech list.
        expect(screen.getByTestId('start-from-word')).toBeInTheDocument();
        expect(screen.getByText('or create manually')).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: /Verb/ })).toBeInTheDocument();

        await user.type(screen.getByTestId('start-word-input'), 'ban');
        await user.click(await screen.findByRole('option', { name: /bank/ }));
        await user.click(await screen.findByRole('button', { name: 'Create draft' }));

        // The form of the draft's part of speech, with both cards filled; the section is gone.
        expect(await screen.findByRole('heading', { name: 'New Noun' })).toBeInTheDocument();
        expect(screen.queryByTestId('start-from-word')).not.toBeInTheDocument();
        await waitFor(() => expect(screen.getAllByLabelText('Singular').map((input) => (input as HTMLInputElement).value)).toEqual(['bank', 'banco']));
        expect(screen.getAllByLabelText('Plural').map((input) => (input as HTMLInputElement).value)).toEqual(['banks', 'bancos']);
        expect(screen.getByRole('radio', { name: 'el' })).toBeChecked();

        // Two languages, all required fields filled: Save is on.
        await waitFor(() => expect(screen.getByRole('button', { name: 'Save word' })).toBeEnabled());

        // The sidebar shows the picked sense before the save.
        expect(screen.getByTestId('word-meaning')).toHaveTextContent('bank (financial institution)');
        expect(screen.queryByText('inferred')).not.toBeInTheDocument();

        // The picked sense goes with the save.
        await user.click(screen.getByRole('button', { name: 'Save word' }));
        await waitFor(() => expect(words.requests).toHaveLength(1));
        expect(words.requests[0]?.body).toMatchObject({ meaning: { lemma: 'bank', sense: 'financial institution' } });
    });

    it('has a back arrow that returns to Words', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id }).handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/addWord', session: SESSION });

        await user.click(screen.getByRole('link', { name: 'Back to Words' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/words'));
    });

    it('sends the back arrow to the type gate once a type is picked', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id }).handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/addWord', session: SESSION });

        await user.click(screen.getByRole('radio', { name: /Noun/ }));
        expect(screen.getByRole('heading', { name: 'New Noun' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Back to word type' }));
        expect(screen.getByRole('heading', { name: 'New word' })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/addWord');
    });

    it('creates a noun, morphs the toast into success, and navigates on "See details"', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id });
        server.use(...fake.handlers);

        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/addWord', session: SESSION });

        // D37: one heading pair before a PoS is picked.
        expect(screen.getByRole('heading', { name: 'New word' })).toBeInTheDocument();
        expect(screen.queryByText('What kind of word is it?')).not.toBeInTheDocument();
        await user.click(screen.getByRole('radio', { name: /Noun/ }));

        // D38: the title tracks the picked type. No subtitle, like Tags and Review.
        expect(await screen.findByRole('heading', { name: 'New Noun' })).toBeInTheDocument();
        expect(screen.queryByText('All the required fields must be completed before saving')).not.toBeInTheDocument();

        await fillEnEs(user);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Save word' })).toBeEnabled());
        // A word typed by hand has no meaning before the save.
        expect(screen.queryByTestId('word-meaning')).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Save word' }));

        expect(await screen.findByText('Word was created successfully')).toBeInTheDocument();
        expect(fake.requests).toHaveLength(1);
        expect(fake.requests[0]?.body).toEqual({
            partOfSpeech: 'Noun',
            clue: undefined,
            translations: [
                { language: 'English', cases: [{ caseName: 'singularEN', word: 'house' }] },
                {
                    language: 'Spanish',
                    cases: [
                        { caseName: 'genderES', word: 'el' },
                        { caseName: 'singularES', word: 'casa' },
                    ],
                },
            ],
        });

        // The form reset and the PoS gate is back — still on /addWord.
        expect(router.state.location.pathname).toBe('/addWord');
        expect(await screen.findByRole('heading', { name: 'New word' })).toBeInTheDocument();
        expect(screen.queryByText('What kind of word is it?')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Click here to see the new word' }));
        const createdId = fake.store.values().next().value?.id;
        await waitFor(() => expect(router.state.location.pathname).toBe(`/word/${createdId}`));
    });

    it('skips the PoS gate when the route carries a part-of-speech param', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id }).handlers);
        await renderApp({ initialEntry: '/addWord/noun', session: SESSION });

        expect(screen.queryByText('What kind of word is it?')).not.toBeInTheDocument();
        expect(await screen.findByRole('heading', { name: 'New Noun' })).toBeInTheDocument();
        expect(screen.queryByText('All the required fields must be completed before saving')).not.toBeInTheDocument();
    });

    it('Change word type returns to the gate and resets the title', async () => {
        server.use(...makeWordHandlers({ callerId: SESSION.id }).handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: '/addWord/noun', session: SESSION });

        expect(await screen.findByRole('heading', { name: 'New Noun' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Change word type' }));

        expect(screen.getByRole('heading', { name: 'New word' })).toBeInTheDocument();
        expect(screen.queryByText('What kind of word is it?')).not.toBeInTheDocument();
    });

    it('shows the generic error toast for an unmapped backend failure and preserves form state', async () => {
        server.use(
            http.post('*/api/words', () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
        );

        const user = userEvent.setup();
        await renderApp({ initialEntry: '/addWord/noun', session: SESSION });

        await fillEnEs(user);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Save word' })).toBeEnabled());
        await user.click(screen.getByRole('button', { name: 'Save word' }));

        expect(await screen.findByText('Something went wrong, try again.')).toBeInTheDocument();
        // Nothing was reset — the filled fields are still there (lowercasing
        // only happens to the persisted case value on push-up, not the input).
        expect(screen.getAllByLabelText('Singular')[0]).toHaveValue('House');
    });

    it('tells the user that the typed word exists already', async () => {
        // The forms are shown in the order of the account languages, whatever the order of the answer.
        const { fake } = await typeHouseCasa([duplicate('w1', 'strong', { German: 'Haus', Spanish: 'casa', English: 'house' })]);

        expect(await screen.findByTestId('duplicate-note', {}, AFTER_THE_CHECK))
            .toHaveTextContent('You already have this word: house / casa / Haus');
        expect(fake.matchRequests.at(-1)).toMatchObject({
            partOfSpeech: 'Noun',
            translations: [
                // As the form writes them (a noun field is in lower case).
                { language: 'English', cases: expect.arrayContaining([{ caseName: 'singularEN', word: 'house' }]) },
                { language: 'Spanish', cases: expect.arrayContaining([{ caseName: 'singularES', word: 'casa' }]) },
            ],
        });
    });

    it('names the matching language of a weak match', async () => {
        await typeHouseCasa([duplicate('w1', 'weak', { German: 'Haus', Spanish: 'casa' })]);

        expect(await screen.findByTestId('duplicate-note', {}, AFTER_THE_CHECK))
            .toHaveTextContent('Possible duplicate: you have casa / Haus (same in Español)');
    });

    it('hides the note at a key press and shows it again after the next check', async () => {
        const { user } = await typeHouseCasa([duplicate('w1', 'strong', { English: 'house' })]);
        await screen.findByTestId('duplicate-note', {}, AFTER_THE_CHECK);

        await user.type(screen.getAllByLabelText('Singular')[0]!, 's');

        expect(screen.queryByTestId('duplicate-note')).not.toBeInTheDocument();
        expect(await screen.findByTestId('duplicate-note', {}, AFTER_THE_CHECK)).toBeInTheDocument();
    });

    it('shows the other duplicates on "+N more"', async () => {
        const { user } = await typeHouseCasa([
            duplicate('w1', 'strong', { English: 'house' }),
            duplicate('w2', 'weak', { Spanish: 'casa' }),
            duplicate('w3', 'weak', { Spanish: 'casona' }),
        ]);
        const note = await screen.findByTestId('duplicate-note', {}, AFTER_THE_CHECK);
        expect(note).not.toHaveTextContent('casona');

        await user.click(screen.getByRole('button', { name: '+2 more' }));

        expect(note).toHaveTextContent('casona');
        expect(screen.getAllByRole('button', { name: 'Open my word' })).toHaveLength(3);
    });

    it('opens the existing word in a new tab after a confirm, and keeps the draft', async () => {
        const open = vi.spyOn(window, 'open').mockImplementation(() => null);
        const { user } = await typeHouseCasa([duplicate('w1', 'strong', { English: 'house' })]);

        await user.click(await screen.findByRole('button', { name: 'Open my word' }, AFTER_THE_CHECK));
        expect(open).not.toHaveBeenCalled();
        await user.click(await screen.findByRole('button', { name: 'Open' }));

        expect(open).toHaveBeenCalledWith('/word/w1', '_blank', 'noopener');
        expect(screen.getAllByLabelText('Singular')[0]).toHaveValue('House');
        open.mockRestore();
    });

    it('"Save and merge" saves the draft and opens the merge with the existing word', async () => {
        const { fake, user, router } = await typeHouseCasa([duplicate('w1', 'weak', { English: 'house' })]);

        await user.click(await screen.findByRole('button', { name: 'Save and merge' }, AFTER_THE_CHECK));

        await waitFor(() => expect(router.state.location.pathname).toBe('/merge'));
        expect(fake.requests.map((request) => request.method)).toEqual(['POST']);
        const [saved] = [...fake.store.values()];
        expect(router.state.location.search).toEqual({ a: 'w1', b: saved!.id });

        // Back (also "Cancel" on the merge screen) shows the saved word, not an empty form.
        router.history.back();
        await waitFor(() => expect(router.state.location.pathname).toBe(`/word/${saved!.id}`));
    });

    it('"Save and merge" saves a draft with its picked sense, as "Save word" does', async () => {
        const fake = makeStartFromWordHandlers({
            suggestions: {
                English: [{ word: 'bank', partOfSpeech: 'Noun', english: 'bank', sense: 'financial institution', key: { englishLemma: 'bank', entryOrder: 0, senseOrder: 0 }, languages: ['English', 'Spanish'] }],
            },
            senses: {
                'bank|0|0': { sense: { english: 'bank', sense: 'financial institution', words: { English: [{ word: 'bank' }], Spanish: [{ word: 'banco', gender: 'el' }] } } },
            },
            drafts: {
                'English|bank': { status: 'found', cases: [
                    { caseName: 'regularityEN', word: 'regular' }, { caseName: 'singularEN', word: 'bank' }, { caseName: 'pluralEN', word: 'banks' },
                ] },
                'Spanish|banco': { status: 'found', cases: [
                    { caseName: 'genderES', word: 'el' }, { caseName: 'regularityES', word: 'regular' },
                    { caseName: 'singularES', word: 'banco' }, { caseName: 'pluralES', word: 'bancos' },
                ] },
            },
        });
        const words = makeWordHandlers({ callerId: SESSION.id, matches: () => [duplicate('w1', 'weak', { English: 'bank' })] });
        server.use(...words.handlers, ...fake.handlers);
        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/addWord', session: SESSION });

        await user.type(screen.getByTestId('start-word-input'), 'ban');
        await user.click(await screen.findByRole('option', { name: /bank/ }));
        await user.click(await screen.findByRole('button', { name: 'Create draft' }));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Save word' })).toBeEnabled());

        await user.click(await screen.findByRole('button', { name: 'Save and merge' }, AFTER_THE_CHECK));

        // The picked sense goes with the save, as with "Save word" (plan 1b-4: same body).
        expect(words.requests).toHaveLength(1);
        expect(words.requests[0]?.body).toMatchObject({ meaning: { lemma: 'bank', sense: 'financial institution' } });
        await waitFor(() => expect(router.state.location.pathname).toBe('/merge'));
        const [saved] = [...words.store.values()];
        expect(router.state.location.search).toEqual({ a: 'w1', b: saved!.id });
    });

    it('"Save and merge" waits, as "Save word" does, until the draft can be saved', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, matches: () => [duplicate('w1', 'weak', { English: 'house' })] });
        server.use(...fake.handlers);
        const user = userEvent.setup();
        await renderApp({ initialEntry: '/addWord', session: SESSION });
        await user.click(screen.getByRole('radio', { name: /Noun/ }));
        await user.click(screen.getByRole('button', { name: 'English' }));
        await user.type(screen.getByLabelText('Singular'), 'House');

        expect(await screen.findByRole('button', { name: 'Save and merge' }, AFTER_THE_CHECK)).toBeDisabled();
    });

    it('stays on the form when "Save and merge" cannot save', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, matches: () => [duplicate('w1', 'strong', { English: 'house' })] });
        server.use(
            http.post('*/api/words', () => HttpResponse.json({ message: 'Please add part of speech' }, { status: 400 })),
            ...fake.handlers,
        );
        const user = userEvent.setup();
        const { router } = await renderApp({ initialEntry: '/addWord', session: SESSION });
        await user.click(screen.getByRole('radio', { name: /Noun/ }));
        await fillEnEs(user);

        await user.click(await screen.findByRole('button', { name: 'Save and merge' }, AFTER_THE_CHECK));

        expect(await screen.findByText('Please choose a part of speech.')).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/addWord');
        expect(screen.getAllByLabelText('Singular')[0]).toHaveValue('House');
    });

    it('shows no note when the check fails, and saves the word', async () => {
        let checks = 0;
        const fake = makeWordHandlers({ callerId: SESSION.id });
        server.use(
            http.post('*/api/words/matches', () => {
                checks += 1;
                return HttpResponse.json({ message: 'Internal server error' }, { status: 500 });
            }),
            ...fake.handlers,
        );
        const user = userEvent.setup();
        await renderApp({ initialEntry: '/addWord', session: SESSION });
        await user.click(screen.getByRole('radio', { name: /Noun/ }));
        await fillEnEs(user);
        await waitFor(() => expect(checks).toBeGreaterThan(0), AFTER_THE_CHECK);

        await user.click(screen.getByRole('button', { name: 'Save word' }));

        expect(await screen.findByText('Word was created successfully')).toBeInTheDocument();
        expect(screen.queryByTestId('duplicate-note')).not.toBeInTheDocument();
    });
});
