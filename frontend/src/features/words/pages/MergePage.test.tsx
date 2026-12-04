import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import { server } from '@/test/msw/server';
import { makeWordHandlers, type SeedWord } from '@/test/msw/wordHandlers';
import { makeTagHandlers } from '@/test/msw/tagHandlers';
import { mockMobileViewport } from '@/test/viewport';
import { useAuthStore } from '@/stores/authStore';
import { futureToken } from '@/test/tokens';
import { Lang, NounCases, PartOfSpeech } from '@/ts/enums';

const SESSION = {
    id: 'u1',
    name: 'Kai Rebane',
    email: 'kai@example.com',
    username: 'kai',
    languages: ['English', 'German', 'Spanish'],
    uiLanguage: 'English',
    nativeLanguage: null,
    verified: true,
    token: futureToken(),
};

const english = (id: string, word: string) => ({ id, language: Lang.EN, cases: [{ caseName: NounCases.singularEN, word }] });
const german = (id: string, word: string) => ({
    id,
    language: Lang.DE,
    cases: [
        { caseName: NounCases.genderDE, word: 'der' },
        { caseName: NounCases.singularNominativDE, word },
        { caseName: NounCases.pluralNominativDE, word: `${word}e` },
    ],
});
const spanish = (id: string, word: string) => ({ id, language: Lang.ES, cases: [{ caseName: NounCases.singularES, word }] });

/** Seeded first, so it is the older word: it stays. */
const OLDER: SeedWord = {
    id: 'older',
    user: SESSION.id,
    partOfSpeech: PartOfSpeech.noun,
    translations: [english('en-old', 'dog'), german('de-old', 'Hund')],
};
const NEWER: SeedWord = {
    id: 'newer',
    user: SESSION.id,
    partOfSpeech: PartOfSpeech.noun,
    translations: [english('en-new', 'hound'), german('de-new', 'Jagdhund'), spanish('es-new', 'perro')],
};

const PRACTICE = { 'en-new': { knowledge: 40.4, lastPracticed: '2026-11-12T10:00:00.000Z', modifier: 'Mastered' as const } };

async function open(options: Partial<Parameters<typeof makeWordHandlers>[0]> = {}, initialEntry = '/merge?a=newer&b=older') {
    const fake = makeWordHandlers({ callerId: SESSION.id, seed: [OLDER, NEWER], ...options });
    server.use(...fake.handlers, ...makeTagHandlers({ callerId: SESSION.id }).handlers);
    const app = await renderApp({ initialEntry, session: SESSION });
    return { ...app, fake, user: userEvent.setup() };
}

const row = (language: string) => screen.getByRole('region', { name: language });
const keep = (language: string, name = 'Keep') => within(row(language)).getByRole('button', { name });
/** Presses a "Keep" button: on the kept translation it drops the language. */
const press = (user: ReturnType<typeof userEvent.setup>, language: string, name?: string) => user.click(keep(language, name));
const choose = (user: ReturnType<typeof userEvent.setup>, group: string, name: string) =>
    user.click(within(row(group)).getByRole('radio', { name }));
const summary = () => screen.getByTestId('merge-summary');
const mergeButton = () => screen.getByRole('button', { name: 'Merge words' });

afterEach(() => {
    useAuthStore.getState().clearSession();
});

describe('MergePage', () => {
    it('shows each language with the kept word chosen, the practice, and what the merge deletes', async () => {
        await open({ practice: PRACTICE });
        expect(await screen.findByRole('heading', { level: 1, name: 'Merge words' })).toBeInTheDocument();

        expect(keep('English', 'Keep: kept word')).toHaveAttribute('aria-pressed', 'true');
        expect(keep('English', 'Keep: merged word')).toHaveAttribute('aria-pressed', 'false');
        expect(keep('Español')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        const merged = within(row('English')).getByTestId('merge-merged');
        expect(merged).toHaveTextContent('hound');
        expect(merged).toHaveTextContent('Mastered');
        expect(merged).toHaveTextContent('40 %');
        expect(within(row('English')).getByTestId('merge-kept')).toHaveTextContent('Not practiced');
        expect(summary()).toHaveTextContent('English “hound” (Merged word) and its practice history');
        expect(summary()).toHaveTextContent('Deutsch “Jagdhund” (Merged word)');
        expect(summary()).not.toHaveTextContent('perro');
    });

    it('labels each translation that will be discarded, and moves the label with the choice', async () => {
        const { user } = await open();
        await screen.findByRole('heading', { level: 1 });
        const kept = within(row('English')).getByTestId('merge-kept');
        const merged = within(row('English')).getByTestId('merge-merged');
        expect(merged).toHaveTextContent('(will be discarded)');
        expect(kept).not.toHaveTextContent('(will be discarded)');

        await press(user, 'English', 'Keep: merged word');
        expect(keep('English', 'Keep: kept word')).toHaveAttribute('aria-pressed', 'false');
        expect(kept).toHaveTextContent('(will be discarded)');
        expect(merged).not.toHaveTextContent('(will be discarded)');
    });

    it('drops the language when the kept translation is pressed again, and says so', async () => {
        const { user, fake } = await open();
        await screen.findByRole('heading', { level: 1 });
        expect(row('English')).not.toHaveTextContent('this language will be dropped');

        await press(user, 'English', 'Keep: kept word');
        expect(within(row('English')).getByRole('heading')).toHaveTextContent('English(this language will be dropped)');
        for (const side of ['kept', 'merged']) {
            expect(keep('English', `Keep: ${side} word`)).toHaveAttribute('aria-pressed', 'false');
            expect(within(row('English')).getByTestId(`merge-${side}`)).toHaveTextContent('(will be discarded)');
        }
        await user.click(mergeButton());
        await waitFor(() => expect(fake.mergeRequests[0]?.languages).toMatchObject({ English: 'drop' }));
    });

    it('shows all forms of a translation on request', async () => {
        const { user } = await open();
        await screen.findByRole('heading', { level: 1 });
        const kept = within(row('Deutsch')).getByTestId('merge-kept');
        expect(kept).toHaveTextContent('2 forms');
        expect(screen.queryByText('Hunde')).not.toBeInTheDocument();

        await user.click(within(kept).getByRole('button', { name: 'Show all forms' }));
        expect(within(kept).getByText('Hunde')).toBeInTheDocument();
    });

    it('does not merge when fewer than 2 languages stay', async () => {
        const { user } = await open();
        await screen.findByRole('heading', { level: 1 });
        await press(user, 'English', 'Keep: kept word');
        expect(summary()).toHaveTextContent('English “dog” (Kept word)');
        expect(mergeButton()).toBeEnabled();

        await press(user, 'Español');
        expect(mergeButton()).toBeDisabled();
        expect(screen.getByRole('status')).toHaveTextContent('Add at least two translations');
    });

    it('merges at once when no practice history is deleted, and opens the kept word', async () => {
        const { user, fake, router } = await open();
        await screen.findByRole('heading', { level: 1 });
        await press(user, 'Deutsch', 'Keep: merged word');
        await user.click(mergeButton());

        await waitFor(() => expect(router.state.location.pathname).toBe('/word/older'));
        expect(fake.mergeRequests).toEqual([
            { a: 'newer', b: 'older', languages: { English: 'b', German: 'a', Spanish: 'a' } },
        ]);
        // The refresh skips the preview: one of its words is gone (.context/features/word-intake.md, "Merge").
        expect(fake.previewRequests).toHaveLength(1);
        expect(await screen.findByText('The words are merged')).toBeInTheDocument();
    });

    it('steps over the page of the removed word on the way back', async () => {
        const { user, router } = await open({}, '/words');
        await router.navigate({ to: '/word/$wordId', params: { wordId: 'newer' } });
        await screen.findByRole('heading', { level: 1, name: 'hound' });
        await router.navigate({ to: '/merge', search: { a: 'newer', b: 'older' } });
        await user.click(await screen.findByRole('button', { name: 'Merge words' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/word/older'));

        // The entry under the merge screen is the removed word: Back passes it.
        router.history.back();
        await waitFor(() => expect(router.state.location.pathname).toBe('/words'));
        expect(screen.queryByText('This word could not be found.')).not.toBeInTheDocument();
    });

    it('asks again before it deletes practice history', async () => {
        const { user, fake, router } = await open({ practice: PRACTICE });
        await screen.findByRole('heading', { level: 1 });
        await user.click(mergeButton());

        const dialog = await screen.findByRole('alertdialog');
        expect(dialog).toHaveTextContent('English “hound” (Merged word) and its practice history');
        expect(fake.mergeRequests).toHaveLength(0);

        await user.click(within(dialog).getByRole('button', { name: 'Merge words' }));
        await waitFor(() => expect(router.state.location.pathname).toBe('/word/older'));
        expect(fake.mergeRequests).toHaveLength(1);
    });

    it('asks which clue and origin stay when both words have one', async () => {
        const { user, fake } = await open({
            seed: [
                { ...OLDER, clue: 'a pet', originalCreator: 'ann' },
                { ...NEWER, clue: 'it hunts', originalCreator: 'bob' },
            ],
        });
        await screen.findByRole('heading', { level: 1 });
        await choose(user, 'Clue', 'No clue');
        await choose(user, 'Origin', 'Keep: merged word');
        expect(summary()).toHaveTextContent('Clue “a pet” (Kept word)');
        expect(summary()).toHaveTextContent('Copied from ann (Kept word)');

        await user.click(mergeButton());
        await waitFor(() => expect(fake.mergeRequests[0]).toMatchObject({ clue: 'none', origin: 'a' }));
    });

    it('stays on the screen and shows the reason when the server refuses', async () => {
        const { user, router } = await open({ mergeError: 'Invalid merge choice' });
        await screen.findByRole('heading', { level: 1 });
        await user.click(mergeButton());

        expect(await screen.findByText(/The words changed/)).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/merge');
        expect(mergeButton()).toBeEnabled();
    });

    it.each([
        ['a word that does not exist', '/merge?a=newer&b=gone', 'This word could not be found.'],
        ['a missing word in the address', '/merge?a=newer', 'These two words cannot be merged.'],
    ])('shows a message and a way to the word list for %s', async (_name, entry, message) => {
        await open({}, entry);
        expect(await screen.findByRole('alert')).toHaveTextContent(message);
        expect(screen.getByRole('button', { name: 'Go to my words' })).toBeInTheDocument();
    });

    it('phone: each card names its word and has its own "Keep"', async () => {
        mockMobileViewport();
        await open();
        await screen.findByRole('heading', { level: 1 });
        for (const side of ['kept', 'merged']) {
            const card = within(row('English')).getByTestId(`merge-${side}`);
            expect(card).toHaveTextContent(side === 'kept' ? 'Kept word' : 'Merged word');
            expect(within(card).getByRole('button', { name: `Keep: ${side} word` })).toBeInTheDocument();
        }
    });

    it('from the clone review, "Save choices" keeps them for the card and returns, and merges nothing', async () => {
        localStorage.clear();
        const preview = {
            keptId: 'older',
            words: {
                a: { ...OLDER, clue: null, tags: [], origin: null, practice: {} },
                b: { ...NEWER, clue: null, tags: [], origin: null, practice: PRACTICE },
            },
            tags: [],
        };
        server.use(http.get('*/api/tags/:id/clone-merge-preview', () => HttpResponse.json(preview)));
        const { user, router, fake } = await open({}, '/merge?a=older&b=newer&from=clone&tag=source');
        await screen.findByRole('heading', { level: 1, name: 'Merge words' });

        await press(user, 'English', 'Keep: merged word');
        await user.click(screen.getByRole('button', { name: 'Save choices' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/tag/source/clone'));
        const stored = JSON.parse(localStorage.getItem(`ladu.cloneReview.${SESSION.id}.source`)!);
        expect(stored.choices).toEqual({ newer: 'merge' });
        expect(stored.merges.newer).toMatchObject({ ownWordId: 'older', kind: 'manual', historyLost: 0 });
        expect(stored.merges.newer.merge.languages.English).toBe('b');
        expect(fake.requests.filter((request) => request.method === 'POST')).toEqual([]);
        localStorage.clear();
    });

    it('from the merge queue, returns to the queue after the merge', async () => {
        const { user, router } = await open({}, '/merge?a=older&b=newer&from=queue&sourceTag=tag-9');
        await screen.findByRole('heading', { level: 1, name: 'Merge words' });

        await user.click(mergeButton());

        await waitFor(() => expect(router.state.location.pathname).toBe('/merge-queue'));
        expect(router.state.location.search).toEqual({ sourceTag: 'tag-9' });
    });

    describe('from the merge queue, with a pair that the browser knows', () => {
        const KEY = 'ladu.mergeQueue.u1.tag-9';
        const PAIR = {
            id: 'p1',
            otherWord: { id: 'newer', partOfSpeech: PartOfSpeech.noun, forms: {} },
            word: { id: 'older', partOfSpeech: PartOfSpeech.noun, forms: {} },
            creatorName: null,
            strength: 'weak',
            historyLost: { tag: 0, mine: 0 },
        };
        const seed = (decisions: object) =>
            localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), known: { p1: PAIR }, decisions }));
        afterEach(() => localStorage.clear());

        it('saves the choices as the decision of the pair, merges nothing and returns to the queue', async () => {
            seed({});
            const { user, router, fake } = await open({}, '/merge?a=newer&b=older&from=queue&sourceTag=tag-9');
            await screen.findByRole('heading', { level: 1, name: 'Merge words' });

            await user.click(screen.getByRole('button', { name: 'Save choices' }));

            await waitFor(() => expect(router.state.location.pathname).toBe('/merge-queue'));
            expect(fake.mergeRequests).toHaveLength(0);
            const saved = JSON.parse(localStorage.getItem(KEY)!);
            expect(saved.decisions.p1).toMatchObject({
                kind: 'manual',
                merge: { languages: { English: 'b', German: 'b', Spanish: 'a' } },
            });
        });

        it('starts with the decision that was saved', async () => {
            seed({ p1: { kind: 'manual', merge: { languages: { English: 'a', German: 'drop', Spanish: 'a' } }, historyLost: 0 } });
            const { user, fake } = await open({}, '/merge?a=newer&b=older&from=queue&sourceTag=tag-9');
            await screen.findByRole('heading', { level: 1, name: 'Merge words' });

            await user.click(screen.getByRole('button', { name: 'Save choices' }));

            await waitFor(() => expect(JSON.parse(localStorage.getItem(KEY)!).decisions.p1.merge.languages).toEqual({
                English: 'a',
                German: 'drop',
                Spanish: 'a',
            }));
            expect(fake.mergeRequests).toHaveLength(0);
        });
    });
});
