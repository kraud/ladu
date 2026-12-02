import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';
import { server } from '@/test/msw/server';
import { makeTagHandlers } from '@/test/msw/tagHandlers';
import { makeWordHandlers } from '@/test/msw/wordHandlers';
import { useAuthStore } from '@/stores/authStore';
import { futureToken } from '@/test/tokens';
import { Lang, PartOfSpeech } from '@/ts/enums';
import type { MergeQueuePair } from '../types';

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

const word = (id: string, english: string, german: string) => ({
    id,
    partOfSpeech: PartOfSpeech.noun,
    forms: { [Lang.EN]: english, [Lang.DE]: german },
});

const pair = (id: string, english: string, historyLost = { tag: 0, mine: 0 }): MergeQueuePair => ({
    id,
    word: word(`copy-${id}`, english, 'Neu'),
    otherWord: word(`own-${id}`, english, 'Alt'),
    creatorName: 'Mari Tamm',
    strength: 'weak',
    historyLost,
});

// With the tag's version 3 translations lose their history; with "my version" none.
const PAIRS = [pair('p1', 'dog', { tag: 2, mine: 0 }), pair('p2', 'cat', { tag: 1, mine: 0 })];

async function open(mergeQueue: MergeQueuePair[] = PAIRS, initialEntry = '/merge-queue?sourceTag=tag-9') {
    const fake = makeWordHandlers({ callerId: SESSION.id, mergeQueue });
    server.use(...fake.handlers, ...makeTagHandlers({ callerId: SESSION.id }).handlers);
    const app = await renderApp({ initialEntry, session: SESSION });
    await screen.findByRole('heading', { level: 1, name: 'Words to merge' });
    return { ...app, fake, user: userEvent.setup() };
}

const rows = () => within(screen.getByTestId('merge-queue')).getAllByRole('listitem');

afterEach(() => {
    useAuthStore.getState().clearSession();
});

describe('MergeQueuePage', () => {
    it('lists the pairs of the tag in the address, as two rows each, with the match explained on hover', async () => {
        const { fake, user } = await open();

        await screen.findByTestId('merge-queue');
        expect(rows()).toHaveLength(2);
        const [mine, tag] = within(rows()[0]).getAllByRole('row').slice(1);
        expect(within(mine).getByText('Your version')).toBeInTheDocument();
        expect(within(mine).getByText('KR')).toBeInTheDocument();
        expect(within(mine).getByText('Noun')).toBeInTheDocument();
        expect(within(mine).getByText('Alt')).toBeInTheDocument();
        expect(within(tag).getByText("Tag's version")).toBeInTheDocument();
        expect(within(tag).getByText('MT')).toBeInTheDocument();
        expect(within(tag).getByText('Neu')).toBeInTheDocument();
        expect(within(rows()[0]).getByText('Same word in 1 language')).toBeInTheDocument();
        expect(fake.queueQueries[0]).toBe('?sourceTag=tag-9');

        await user.hover(within(rows()[0]).getByRole('button', { name: 'What does this mean?' }));
        expect(await screen.findByText(/same spelling in 1 language only/)).toBeInTheDocument();
    });

    it('each row has a button that opens its word in a new tab', async () => {
        await open();
        await screen.findByTestId('merge-queue');

        const own = within(rows()[0]).getByRole('link', { name: 'Open Your version in a new tab' });
        const copy = within(rows()[0]).getByRole('link', { name: "Open Tag's version in a new tab" });
        expect(own).toHaveAttribute('href', '/word/own-p1');
        expect(own).toHaveAttribute('target', '_blank');
        expect(copy).toHaveAttribute('href', '/word/copy-p1');
    });

    it('"Merge all" asks first when practice history would be deleted, then sends every pair', async () => {
        const { user, fake } = await open();

        await user.click(await screen.findByRole('button', { name: "Merge all, keep the tag's version" }));
        expect(screen.getByText('Your practice history of 3 translations will be deleted.')).toBeInTheDocument();
        expect(fake.bulkMergeRequests).toEqual([]);
        await user.click(screen.getByRole('button', { name: 'Merge all' }));

        expect(await screen.findByText('2 pairs merged')).toBeInTheDocument();
        expect(fake.bulkMergeRequests).toEqual([{ ids: ['p1', 'p2'], prefer: 'tag' }]);
        expect(await screen.findByText('No words to merge.')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Return to the tag' })).toHaveAttribute('href', '/tag/tag-9');
    });

    it('"Merge all" with no history to lose does not ask', async () => {
        const { user, fake } = await open();

        await user.click(await screen.findByRole('button', { name: 'Merge all, keep my version' }));

        await waitFor(() => expect(fake.bulkMergeRequests).toEqual([{ ids: ['p1', 'p2'], prefer: 'mine' }]));
        expect(screen.queryByText('Merge all the pairs?')).not.toBeInTheDocument();
    });

    it('sends more than 200 pairs in batches, and says what was merged when a later one fails', async () => {
        const many = Array.from({ length: 201 }, (_, i) => pair(`p${i}`, `word${i}`));
        const sizes: number[] = [];
        const { user } = await open(many);
        let waiting = many;
        server.use(
            http.get('*/api/words/merge-queue', () => HttpResponse.json({ pairs: waiting })),
            http.post('*/api/words/merge-queue/merge', async ({ request }) => {
                const { ids } = (await request.json()) as { ids: string[] };
                sizes.push(ids.length);
                if (sizes.length > 1) return HttpResponse.json({ message: 'Merge pair not found' }, { status: 404 });
                waiting = waiting.filter((p) => !ids.includes(p.id));
                return HttpResponse.json({ mergedCount: ids.length });
            }),
        );

        await user.click(await screen.findByRole('button', { name: 'Merge all, keep my version' }));

        expect(await screen.findByText('200 pairs merged')).toBeInTheDocument();
        expect(await screen.findByText('This pair is no longer in the list.')).toBeInTheDocument();
        expect(sizes).toEqual([200, 1]);
        await waitFor(() => expect(rows()).toHaveLength(1));
    });

    it('"Not a duplicate" removes the pair', async () => {
        const { user, fake } = await open();
        await screen.findByTestId('merge-queue');

        await user.click(within(rows()[0]).getByRole('button', { name: 'More actions' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Not a duplicate' }));

        await waitFor(() => expect(rows()).toHaveLength(1));
        expect(fake.dismissedPairs).toEqual(['p1']);
    });

    it('"Merge" opens the merge screen with the own word first, and says where to return', async () => {
        await open();
        await screen.findByTestId('merge-queue');

        const href = within(rows()[0]).getByRole('link', { name: 'Merge' }).getAttribute('href')!;
        const search = new URL(href, 'http://app').searchParams;
        expect(Object.fromEntries(search)).toEqual({ a: 'own-p1', b: 'copy-p1', from: 'queue', sourceTag: 'tag-9' });
    });

    it('the word list shows the pairs with no tag', async () => {
        const fake = makeWordHandlers({ callerId: SESSION.id, mergeQueue: [pair('p1', 'dog')] });
        server.use(...fake.handlers, ...makeTagHandlers({ callerId: SESSION.id }).handlers);
        await renderApp({ initialEntry: '/words', session: SESSION });

        expect(await screen.findByText('1 word to merge')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute('href', '/merge-queue?sourceTag=none');
        expect(fake.queueQueries[0]).toBe('?sourceTag=none');
    });
});
