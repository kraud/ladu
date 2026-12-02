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
    localStorage.clear();
    useAuthStore.getState().clearSession();
});

describe('MergeQueuePage', () => {
    it('lists the pairs of the tag in the address, as two rows each, with the match explained on hover', async () => {
        const { fake, user } = await open();

        await screen.findByTestId('merge-queue');
        expect(rows()).toHaveLength(2);
        const [, mine, , tag] = within(rows()[0]).getAllByRole('row');
        expect(within(mine).getByText('(You)')).toBeInTheDocument();
        expect(within(mine).getByText('KR')).toBeInTheDocument();
        expect(within(mine).getByText('Noun')).toBeInTheDocument();
        expect(within(mine).getByText('Alt')).toBeInTheDocument();
        expect(within(tag).getByText('(Tag)')).toBeInTheDocument();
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

    it('a toggle sets the choice of one pair, and a second press clears it', async () => {
        const { user } = await open();
        await screen.findByTestId('merge-queue');
        const mine = within(rows()[0]).getByRole('button', { name: 'Use mine' });
        const tag = within(rows()[0]).getByRole('button', { name: "Use tag's" });

        await user.click(mine);
        expect(mine).toHaveAttribute('aria-pressed', 'true');
        await user.click(tag);
        expect(mine).toHaveAttribute('aria-pressed', 'false');
        expect(tag).toHaveAttribute('aria-pressed', 'true');
        await user.click(tag);
        expect(tag).toHaveAttribute('aria-pressed', 'false');
    });

    it('"Finish merge" waits until every pair has a choice, then sends each choice', async () => {
        const { user, fake, router } = await open([pair('p1', 'dog'), pair('p2', 'cat')]);
        await screen.findByTestId('merge-queue');
        const finish = screen.getByRole('button', { name: 'Finish merge' });
        expect(finish).toBeDisabled();

        await user.click(within(rows()[0]).getByRole('button', { name: 'Use mine' }));
        expect(finish).toBeDisabled();
        await user.click(within(rows()[1]).getByRole('button', { name: "Use tag's" }));
        expect(finish).toBeEnabled();
        await user.click(finish);

        expect(await screen.findByText('2 pairs merged')).toBeInTheDocument();
        expect(fake.bulkMergeRequests).toEqual([{ items: [{ id: 'p1', prefer: 'mine' }, { id: 'p2', prefer: 'tag' }] }]);
        // The page does not show an empty queue: it goes to the tag.
        await waitFor(() => expect(router.state.location.pathname).toBe('/tag/tag-9'));
        expect(screen.queryByText('No words to merge.')).not.toBeInTheDocument();
    });

    it('the top buttons only set the choices; "Finish merge" asks first when practice history would be deleted', async () => {
        const { user, fake, router } = await open();

        await user.click(await screen.findByRole('button', { name: "Set all: tag's version" }));
        expect(fake.bulkMergeRequests).toEqual([]);
        for (const row of rows()) expect(within(row).getByRole('button', { name: "Use tag's" })).toHaveAttribute('aria-pressed', 'true');

        await user.click(screen.getByRole('button', { name: 'Finish merge' }));
        expect(screen.getByText('Your practice history of 3 translations will be deleted.')).toBeInTheDocument();
        expect(fake.bulkMergeRequests).toEqual([]);
        await user.click(screen.getByRole('button', { name: 'Merge all' }));

        expect(await screen.findByText('2 pairs merged')).toBeInTheDocument();
        expect(fake.bulkMergeRequests).toEqual([{ items: [{ id: 'p1', prefer: 'tag' }, { id: 'p2', prefer: 'tag' }] }]);
        await waitFor(() => expect(router.state.location.pathname).toBe('/tag/tag-9'));
    });

    it('"Set all: my version" does not ask, because no history is lost', async () => {
        const { user, fake } = await open();

        await user.click(await screen.findByRole('button', { name: 'Set all: my version' }));
        await user.click(screen.getByRole('button', { name: 'Finish merge' }));

        await waitFor(() =>
            expect(fake.bulkMergeRequests).toEqual([{ items: [{ id: 'p1', prefer: 'mine' }, { id: 'p2', prefer: 'mine' }] }]),
        );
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
                const { items } = (await request.json()) as { items: { id: string }[] };
                const ids = items.map((item) => item.id);
                sizes.push(ids.length);
                if (sizes.length > 1) return HttpResponse.json({ message: 'Merge pair not found' }, { status: 404 });
                waiting = waiting.filter((p) => !ids.includes(p.id));
                return HttpResponse.json({ mergedCount: ids.length });
            }),
        );

        await user.click(await screen.findByRole('button', { name: 'Set all: my version' }));
        await user.click(screen.getByRole('button', { name: 'Finish merge' }));

        expect(await screen.findByText('200 pairs merged')).toBeInTheDocument();
        expect(await screen.findByText('This pair is no longer in the list.')).toBeInTheDocument();
        expect(sizes).toEqual([200, 1]);
        // The 200 merged pairs stay in the list, as done.
        // Every pair has a decision, so none is to do. The 200 merged pairs left the queue.
        expect(await screen.findByRole('tab', { name: 'To do (0)' })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'Done (201)' })).toBeInTheDocument();
        // 201 cards render here, so a slow CI runner needs more than the default 5 s.
    }, 20_000);

    it('"Keep both (no merge)" is a decision that the user can change, and it is sent at "Finish merge"', async () => {
        const { user, fake, router } = await open();
        await screen.findByTestId('merge-queue');
        const card = within(rows()[0]);

        await user.click(card.getByRole('button', { name: 'More actions' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Keep both (no merge)' }));

        // Nothing is sent yet. The pair is decided, with a note, the result row struck and both words in bold.
        expect(fake.bulkMergeRequests).toEqual([]);
        expect(card.getByTestId('merge-queue-note')).toHaveTextContent('Keep both');
        expect(rows()[0]).toHaveClass('card-decided');
        // Both word rows are in the darker green; the result row has crosses, not dashes.
        const [you, , tag] = card.getAllByRole('row').slice(1);
        expect(you).toHaveClass('bg-(--success-soft)');
        expect(tag).toHaveClass('bg-(--success-soft)');
        expect(within(card.getByTestId('merge-queue-result')).getAllByTestId('merge-queue-cross')).toHaveLength(2);
        expect(within(card.getByTestId('merge-queue-result')).queryByText('—')).not.toBeInTheDocument();
        for (const word of card.getAllByText('Alt').concat(card.getAllByText('Neu'))) expect(word).toHaveClass('font-bold');

        // A toggle replaces it.
        await user.click(card.getByRole('button', { name: 'Use mine' }));
        expect(card.queryByTestId('merge-queue-note')).not.toBeInTheDocument();
        await user.click(card.getByRole('button', { name: 'More actions' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Keep both (no merge)' }));
        await user.click(within(rows()[1]).getByRole('button', { name: 'Use mine' }));
        await user.click(screen.getByRole('button', { name: 'Finish merge' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/tag/tag-9'));
        expect(fake.bulkMergeRequests).toEqual([{ items: [{ id: 'p1', keep: 'both' }, { id: 'p2', prefer: 'mine' }] }]);
    });

    it('"Keep only yours (no merge)" strikes the whole tag row and the result, with the own row in bold', async () => {
        const { user, fake } = await open();
        await screen.findByTestId('merge-queue');
        const card = within(rows()[0]);

        await user.click(card.getByRole('button', { name: 'More actions' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Keep only yours (no merge)' }));

        expect(card.getByTestId('merge-queue-note')).toHaveTextContent('Skipped');
        expect(card.getByText('Neu')).toHaveClass('line-through');
        expect(card.getByText('Alt')).toHaveClass('font-bold');
        expect(card.getByText('Alt')).not.toHaveClass('line-through');
        const [you, result, tag] = card.getAllByRole('row').slice(1);
        expect(you).toHaveClass('bg-(--success-soft)');
        expect(tag).not.toHaveClass('bg-(--success-soft)');
        expect(result).not.toHaveClass('bg-(--success-soft)');
        expect(within(result).getAllByTestId('merge-queue-cross')).toHaveLength(2);
        await user.click(within(rows()[1]).getByRole('button', { name: 'Use mine' }));
        await user.click(screen.getByRole('button', { name: 'Finish merge' }));
        await waitFor(() => expect(fake.bulkMergeRequests).toEqual([{ items: [{ id: 'p1', keep: 'mine' }, { id: 'p2', prefer: 'mine' }] }]));
    });

    it('a pair that left the queue, for example by a merge on the merge screen, is Done; the choices stay', async () => {
        const first = await open();
        await screen.findByTestId('merge-queue');
        await first.user.click(within(rows()[1]).getByRole('button', { name: "Use tag's" }));
        first.unmount();
        // The user merged p1 by hand: the server no longer has it. The browser still has the progress.
        const { user } = await open([PAIRS[1]]);
        await screen.findByTestId('merge-queue');

        // p2 has the decision "use tag's": it is done. p1 left the queue.
        expect(screen.getByRole('tab', { name: 'To do (0)' })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'Done (2)' })).toBeInTheDocument();
        expect(within(rows()[0]).getByText('Merged')).toBeInTheDocument();
        expect(within(rows()[1]).getByRole('button', { name: "Use tag's" })).toHaveAttribute('aria-pressed', 'true');
        await user.click(screen.getByRole('tab', { name: 'Done (2)' }));
        expect(rows()).toHaveLength(2);
    });

    it('a decision fills the result row, strikes the ignored words and tints the card', async () => {
        const { user } = await open();
        await screen.findByTestId('merge-queue');
        const card = within(rows()[0]);
        const result = () => within(card.getByTestId('merge-queue-result'));
        expect(result().getAllByText('—')).toHaveLength(2);
        expect(rows()[0]).not.toHaveClass('card-decided');

        await user.click(card.getByRole('button', { name: "Use tag's" }));

        expect(result().getByText('Neu')).toBeInTheDocument();
        expect(result().getByText('dog')).toBeInTheDocument();
        // "Alt" is the own German word, which the result does not use; "dog" of the own word is also not used (the tag has it).
        expect(card.getByText('Alt')).toHaveClass('line-through');
        expect(rows()[0]).toHaveClass('card-decided');

        await user.click(card.getByRole('button', { name: 'Use mine' }));

        expect(card.getByText('Neu', { selector: 'td' })).toHaveClass('line-through');
        // The first "Alt" is the own row; the result row also shows it now.
        expect(card.getAllByText('Alt')[0]).not.toHaveClass('line-through');
        // The words that the result takes are in italics, and the result row is in bold.
        expect(card.getAllByText('Alt')[0]).toHaveClass('italic');
        expect(card.getAllByText('Alt')[1].closest('td')).toHaveClass('font-bold');
    });

    it('a manual merge that was saved shows in the result row, and a toggle replaces it', async () => {
        localStorage.setItem(
            'ladu.mergeQueue.u1.tag-9',
            JSON.stringify({
                savedAt: Date.now(),
                known: { p1: PAIRS[0], p2: PAIRS[1] },
                decisions: { p1: { kind: 'manual', merge: { languages: { English: 'a', German: 'b' } }, historyLost: 1 } },
            }),
        );
        const { user, fake } = await open();
        await screen.findByTestId('merge-queue');
        const card = within(rows()[0]);

        expect(within(card.getByTestId('merge-queue-result')).getByText('Neu')).toBeInTheDocument();
        expect(card.getByRole('link', { name: 'Merged manually' })).toBeInTheDocument();
        expect(card.getByRole('button', { name: 'Use mine' })).toHaveAttribute('aria-pressed', 'false');
        // The decision counts as chosen, with its own count of lost history.
        await user.click(within(rows()[1]).getByRole('button', { name: 'Use mine' }));
        await user.click(screen.getByRole('button', { name: 'Finish merge' }));
        expect(screen.getByText('Your practice history of 1 translation will be deleted.')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Merge all' }));

        await waitFor(() =>
            expect(fake.bulkMergeRequests).toEqual([
                { items: [{ id: 'p1', merge: { languages: { English: 'a', German: 'b' } } }, { id: 'p2', prefer: 'mine' }] },
            ]),
        );
    });

    it('"Select all" keeps a saved manual merge', async () => {
        localStorage.setItem(
            'ladu.mergeQueue.u1.tag-9',
            JSON.stringify({
                savedAt: Date.now(),
                known: { p1: PAIRS[0], p2: PAIRS[1] },
                decisions: { p1: { kind: 'manual', merge: { languages: { English: 'a', German: 'b' } }, historyLost: 0 } },
            }),
        );
        const { user } = await open();
        await screen.findByTestId('merge-queue');

        await user.click(screen.getByRole('button', { name: 'Set all: my version' }));

        expect(within(rows()[0]).getByRole('button', { name: 'Use mine' })).toHaveAttribute('aria-pressed', 'false');
        expect(within(rows()[1]).getByRole('button', { name: 'Use mine' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('the footer says how many pairs have no choice, and keeps "Finish merge" disabled', async () => {
        const { user } = await open();
        await screen.findByTestId('merge-queue');

        expect(screen.getByText('2 pairs have no choice yet')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Set all: my version' }));
        expect(screen.queryByText(/have no choice yet/)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Finish merge' })).toBeEnabled();
    });

    it('"Manual merge" opens the merge screen with the own word first, and says where to return', async () => {
        await open();
        await screen.findByTestId('merge-queue');

        const href = within(rows()[0]).getByRole('link', { name: 'Manual merge' }).getAttribute('href')!;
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
