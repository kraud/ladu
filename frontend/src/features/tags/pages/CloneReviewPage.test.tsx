import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import { server } from '@/test/msw/server';
import { mockMobileViewport } from '@/test/viewport';
import { makeTagHandlers } from '@/test/msw/tagHandlers';
import { makeWordHandlers } from '@/test/msw/wordHandlers';
import { futureToken } from '@/test/tokens';
import { Lang, PartOfSpeech } from '@/ts/enums';
import type { ClonePreview } from '../types';

const ME = 'user-me';
const OTHER = 'user-other';

const SESSION = {
    id: ME,
    name: 'Kai Rebane',
    email: 'kai@example.com',
    username: 'kai',
    languages: ['English', 'German'],
    uiLanguage: 'English',
    nativeLanguage: null,
    verified: true,
    token: futureToken(),
};

const word = (id: string, english: string, german: string) => ({
    id,
    partOfSpeech: PartOfSpeech.noun,
    forms: { [Lang.EN]: english, [Lang.DE]: german },
});

/** 4 words: 2 new, a strong match and a weak match. */
const PREVIEW: ClonePreview = {
    wordCount: 4,
    matches: [
        { word: word('w-dog', 'dog', 'Hund'), ownWord: word('own-dog', 'Dog', 'hund'), reason: 'match', strength: 'strong', historyLost: { tag: 0, mine: 0 } },
        { word: word('w-tree', 'tree', 'Baum'), ownWord: word('own-tree', 'oak', 'Baum'), reason: 'match', strength: 'weak', historyLost: { tag: 0, mine: 0 } },
    ],
};

async function open(preview: ClonePreview = PREVIEW) {
    const tagFake = makeTagHandlers({
        callerId: ME,
        usernames: { [OTHER]: 'mari' },
        seedTags: [{ id: 'source', authorId: OTHER, label: 'Travel', visibility: 'Public', wordIds: ['w-dog', 'w-tree'] }],
        clonePreviews: { source: preview },
    });
    server.use(...tagFake.handlers, ...makeWordHandlers({ callerId: ME }).handlers);
    const app = await renderApp({ initialEntry: '/tag/source/clone', session: SESSION });
    await screen.findByRole('heading', { name: 'Review possibly repeated words' });
    return { ...app, tagFake, user: userEvent.setup() };
}

const row = (label: string) => within(screen.getByRole('radiogroup', { name: label }));
const sentBody = (tagFake: Awaited<ReturnType<typeof open>>['tagFake']) => tagFake.requests.at(-1)?.body;

describe('CloneReviewPage', () => {
    // The page stores the choices in the browser.
    beforeEach(() => localStorage.clear());

    it('shows the summary and each word that the user has, with its reason and default choice', async () => {
        await open();

        expect(screen.getByText('You might already have 2 words from this tag. Decide what to do with the matches.')).toBeInTheDocument();
        expect(screen.getByText('Same words in 2 or more languages')).toBeInTheDocument();
        // Each word is a card with the own word and the tag's word as two rows.
        expect(screen.getAllByText('(You)')).toHaveLength(2);
        expect(screen.getAllByText('(Tag)')).toHaveLength(2);
        expect(screen.getByText('Dog')).toBeInTheDocument();
        expect(screen.getByText('dog')).toBeInTheDocument();
        expect(row('dog / Hund').getByRole('radio', { name: 'Skip' })).toBeChecked();
        expect(row('tree / Baum').getByRole('radio', { name: 'Clone' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Add the Tag to the 1 previously existing Word.' })).toBeChecked();
        expect(screen.getByRole('button', { name: 'Clone 3 words' })).toBeEnabled();
    });

    it('the choice buttons are a radio group: one is selected, and another replaces it; each word opens in a new tab', async () => {
        const { user } = await open();
        const dog = row('dog / Hund');

        expect(dog.getAllByRole('radio')).toHaveLength(3);
        await user.click(dog.getByRole('radio', { name: 'Merge' }));
        expect(dog.getByRole('radio', { name: 'Merge' })).toBeChecked();
        expect(dog.getByRole('radio', { name: 'Skip' })).not.toBeChecked();
        // The hint under the buttons follows the chosen button.
        expect(screen.getAllByText('Choose what to keep from each (merged when you clone)')).toHaveLength(1);
        await user.click(dog.getByRole('radio', { name: 'Skip' }));
        expect(screen.getAllByText('Ignore the word from the tag (keep only yours)')).toHaveLength(1);
        expect(screen.getAllByText('Clone the word from the tag (you might have a duplicate)')).toHaveLength(1);

        const links = screen.getAllByRole('link', { name: /^Open / });
        expect(links.length).toBeGreaterThanOrEqual(4);
        for (const link of links) expect(link).toHaveAttribute('target', '_blank');
        expect(links.map((link) => link.getAttribute('href'))).toContain('/word/own-dog');
        expect(links.map((link) => link.getAttribute('href'))).toContain('/word/w-dog');
    });

    it('the style of the words follows the choice: skip strikes the tag word, clone is bold, merge is italics', async () => {
        const { user } = await open();
        const dog = row('dog / Hund');
        const card = within(screen.getAllByTestId('clone-matches')[0].querySelector('li')!);
        const [own, tag] = card.getAllByRole('row').slice(1);
        const cells = (tr: HTMLElement) => [...tr.querySelectorAll('td.cell-word')];

        // Default of the strong match: skip.
        expect(dog.getByRole('radio', { name: 'Skip' })).toBeChecked();
        for (const cell of cells(tag)) expect(cell).toHaveClass('line-through');
        for (const cell of cells(own)) expect(cell).toHaveClass('font-bold');

        await user.click(dog.getByRole('radio', { name: 'Clone' }));
        for (const cell of [...cells(own), ...cells(tag)]) {
            expect(cell).toHaveClass('font-bold');
            expect(cell).not.toHaveClass('line-through');
        }

        // Merge: the result row comes between the two words. "Use mine" takes the own words.
        await user.click(dog.getByRole('radio', { name: 'Merge' }));
        await user.click(screen.getByRole('button', { name: 'Use mine' }));
        const [ownRow, , tagRow] = card.getAllByRole('row').slice(1);
        for (const cell of cells(ownRow)) expect(cell).toHaveClass('italic');
        for (const cell of cells(tagRow)) expect(cell).toHaveClass('line-through');
    });

    it('a Merge row shows the result row, and the clone waits for its merge, which it sends', async () => {
        const { user, tagFake, router } = await open();

        await user.click(row('tree / Baum').getByRole('radio', { name: 'Merge' }));
        expect(screen.getByRole('button', { name: 'Clone 3 words' })).toBeDisabled();
        expect(screen.getByTestId('merge-result')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Manual merge' })).toHaveAttribute(
            'href',
            expect.stringContaining('from=clone'),
        );
        await user.click(screen.getByRole('button', { name: "Use tag's" }));
        expect(screen.getByRole('button', { name: "Use tag's" })).toHaveAttribute('aria-pressed', 'true');
        await user.click(screen.getByRole('button', { name: 'Clone 3 words' }));

        await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/tag\/tag-\d+$/));
        expect(sentBody(tagFake)).toMatchObject({ choices: { 'w-tree': { ownWordId: 'own-tree', prefer: 'tag' } } });
    });

    it('phone: the buttons of a merge are below the table, not in it', async () => {
        mockMobileViewport();
        const { user } = await open();

        await user.click(row('tree / Baum').getByRole('radio', { name: 'Merge' }));

        const buttons = within(screen.getByTestId('merge-buttons'));
        expect(buttons.getByRole('link', { name: 'Manual merge' })).toBeInTheDocument();
        expect(buttons.getByRole('button', { name: "Use tag's" })).toBeInTheDocument();
        await user.click(buttons.getByRole('button', { name: 'Use mine' }));
        expect(buttons.getByRole('button', { name: 'Use mine' })).toHaveAttribute('aria-pressed', 'true');
        expect(within(screen.getByTestId('merge-result')).queryByRole('link')).not.toBeInTheDocument();
    });

    it('keeps the choices when the page is opened again, and Cancel discards them', async () => {
        const first = await open();
        await first.user.click(row('dog / Hund').getByRole('radio', { name: 'Merge' }));
        await first.user.click(screen.getByRole('button', { name: 'Use mine' }));
        first.unmount();

        const second = await open();
        expect(row('dog / Hund').getByRole('radio', { name: 'Merge' })).toBeChecked();
        expect(screen.getByRole('button', { name: 'Use mine' })).toHaveAttribute('aria-pressed', 'true');

        await second.user.click(screen.getByRole('link', { name: 'Cancel' }));
        second.unmount();
        await open();
        expect(row('dog / Hund').getByRole('radio', { name: 'Skip' })).toBeChecked();
    });

    it('the menu of the footer "Merge" sets every row to one version', async () => {
        const { user } = await open();

        await user.click(screen.getByRole('button', { name: 'More merge options' }));
        await user.click(await screen.findByRole('menuitem', { name: 'My version' }));

        expect(row('dog / Hund').getByRole('radio', { name: 'Merge' })).toBeChecked();
        expect(row('tree / Baum').getByRole('radio', { name: 'Merge' })).toBeChecked();
        for (const button of screen.getAllByRole('button', { name: 'Use mine' })) {
            expect(button).toHaveAttribute('aria-pressed', 'true');
        }
        expect(screen.getByRole('button', { name: 'Clone 4 words' })).toBeEnabled();
    });

    it('asks first when a merge deletes practice history', async () => {
        const [dog, tree] = PREVIEW.matches;
        const { user, tagFake } = await open({ ...PREVIEW, matches: [{ ...dog, historyLost: { tag: 0, mine: 2 } }, tree] });

        await user.click(row('dog / Hund').getByRole('radio', { name: 'Merge' }));
        await user.click(screen.getByRole('button', { name: 'Use mine' }));
        await user.click(screen.getByRole('button', { name: 'Clone 4 words' }));

        const dialog = await screen.findByRole('alertdialog');
        expect(dialog).toHaveTextContent('Your practice history of 2 translations will be deleted.');
        expect(tagFake.requests).toHaveLength(0);
        await user.click(within(dialog).getByRole('button', { name: 'Clone and merge' }));
        await waitFor(() => expect(tagFake.requests).toHaveLength(1));
    });

    it('a merge that the server refuses loses its choice, with a message', async () => {
        const { user } = await open();
        server.use(
            http.post('*/api/tags/:id/clone', () =>
                HttpResponse.json({ message: 'Clone merge of word w-tree: Merge choice is out of date' }, { status: 409 }),
            ),
        );

        await user.click(row('tree / Baum').getByRole('radio', { name: 'Merge' }));
        await user.click(screen.getByRole('button', { name: 'Use mine' }));
        await user.click(screen.getByRole('button', { name: 'Clone 3 words' }));

        expect(await screen.findByText('The merge of "tree / Baum" could not be done. Choose again.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Use mine' })).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByRole('button', { name: 'Clone 3 words' })).toBeDisabled();
    });

    it('sends the changed choices and the link, and opens the new tag', async () => {
        const { user, tagFake, router } = await open();

        await user.click(row('dog / Hund').getByRole('radio', { name: 'Clone' }));
        await user.click(screen.getByRole('button', { name: 'Clone 4 words' }));

        await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/tag\/tag-\d+$/));
        expect(sentBody(tagFake)).toEqual({ visibility: 'Private', choices: { 'w-dog': 'clone' }, linkMatches: true });
        expect(await screen.findByText('Copy of "Travel" created — it\'s all yours now')).toBeInTheDocument();
    });

    it('the visibility is a radio group of two buttons beside "Keep the tag", and Public is sent', async () => {
        const { user, tagFake } = await open();
        const visibility = within(screen.getByRole('radiogroup', { name: 'Visibility of your copy' }));

        expect(visibility.getByRole('radio', { name: 'Private' })).toBeChecked();
        // Each button says what it means.
        expect(visibility.getByRole('radio', { name: 'Private' })).toHaveAccessibleDescription('Only you can see this tag and its words.');
        expect(visibility.getByRole('radio', { name: 'Public' })).toHaveAccessibleDescription(
            'Other users can find this tag, follow it and clone its words.',
        );
        await user.click(visibility.getByRole('radio', { name: 'Public' }));
        expect(visibility.getByRole('radio', { name: 'Private' })).not.toBeChecked();
        await user.click(screen.getByRole('button', { name: 'Clone 3 words' }));

        await waitFor(() => expect(sentBody(tagFake)).toEqual({ visibility: 'Public', choices: {}, linkMatches: true }));
    });

    it('the tag icon is blue while "Keep the tag" is on, and grey when it is off', async () => {
        const { user } = await open();

        expect(screen.getByTestId('keep-tag-icon')).toHaveClass('text-primary');
        await user.click(screen.getByRole('checkbox', { name: 'Keep the tag' }));
        expect(screen.getByTestId('keep-tag-icon')).not.toHaveClass('text-primary');
    });

    it('without "Keep the tag", offers no link, sends none, and opens the word list', async () => {
        const { user, tagFake, router } = await open();

        await user.click(screen.getByRole('checkbox', { name: 'Keep the tag' }));
        expect(screen.queryByRole('checkbox', { name: /previously existing Word/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('radiogroup', { name: 'Visibility of your copy' })).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Clone 3 words' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/words'));
        expect(sentBody(tagFake)).toEqual({ keepTag: false, choices: {} });
    });

    it('"Set all to" changes every row; the button needs a word to copy', async () => {
        const matched = { ...PREVIEW, wordCount: 2 };
        const { user } = await open(matched);

        await user.click(screen.getByRole('button', { name: 'Skip' }));
        expect(row('tree / Baum').getByRole('radio', { name: 'Skip' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Add the Tag to the 2 previously existing Words.' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Clone 0 words' })).toBeDisabled();

        await user.click(screen.getByRole('button', { name: 'Merge' }));
        expect(screen.queryByRole('checkbox', { name: /previously existing Word/ })).not.toBeInTheDocument();
        // Each Merge row still needs its merge.
        expect(screen.getByRole('button', { name: 'Clone 2 words' })).toBeDisabled();
    });

    it('shows the error of a tag that cannot be cloned, with a way back', async () => {
        server.use(
            ...makeTagHandlers({ callerId: ME, seedTags: [{ id: 'mine', authorId: ME, label: 'Mine', visibility: 'Public' }] })
                .handlers,
            ...makeWordHandlers({ callerId: ME }).handlers,
        );
        await renderApp({ initialEntry: '/tag/mine/clone', session: SESSION });

        expect(await screen.findByText('You already own this tag.')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Return to the tag' })).toHaveAttribute('href', '/tag/mine');
    });
});
