import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import { server } from '@/test/msw/server';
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
        { word: word('w-dog', 'dog', 'Hund'), ownWord: word('own-dog', 'Dog', 'hund'), reason: 'match', strength: 'strong' },
        { word: word('w-tree', 'tree', 'Baum'), ownWord: word('own-tree', 'oak', 'Baum'), reason: 'match', strength: 'weak' },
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
        expect(screen.getAllByText('Select what you want to keep from each (additional step)')).toHaveLength(1);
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

        await user.click(dog.getByRole('radio', { name: 'Merge' }));
        for (const cell of [...cells(own), ...cells(tag)]) {
            expect(cell).toHaveClass('italic');
            expect(cell).not.toHaveClass('font-bold');
        }
    });

    it('after a clone with a pair to merge, opens the merge queue of the new tag', async () => {
        const { user, router } = await open();

        await user.click(row('tree / Baum').getByRole('radio', { name: 'Merge' }));
        await user.click(screen.getByRole('button', { name: 'Clone 3 words' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/merge-queue'));
        expect(router.state.location.search).toEqual({ sourceTag: expect.stringMatching(/^tag-\d+$/) });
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
        expect(screen.getByText('Only you can see this tag and its words.')).toBeInTheDocument();
        await user.click(visibility.getByRole('radio', { name: 'Public' }));
        expect(screen.getByText('Other users can find this tag, follow it and clone its words.')).toBeInTheDocument();
        expect(screen.queryByText('Only you can see this tag and its words.')).not.toBeInTheDocument();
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
        expect(screen.getByRole('button', { name: 'Clone 2 words' })).toBeEnabled();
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
