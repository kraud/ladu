import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import type { SenseGroup } from '../types';
import { ConfirmMark } from './ConfirmMark';
import { MeaningCard } from './MeaningCard';

const GROUP: SenseGroup = {
    id: 'Noun|bank|institution', partOfSpeech: 'Noun', lemma: 'bank', sense: 'institution', senseCount: 1,
    source: { word: 'Bank', gender: 'die' }, words: { English: [{ word: 'bank' }], Spanish: [{ word: 'banca', gender: 'la' }] },
};
const LANGUAGES = ['German', 'English', 'Spanish'];

/** The width that the card measures (jsdom has no layout). */
function cardWidth(width: number) {
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => width });
}
afterEach(() => {
    // @ts-expect-error: back to the jsdom default.
    delete HTMLElement.prototype.offsetWidth;
});

function renderCard() {
    renderWithProviders(
        <MeaningCard
            word="bank"
            partOfSpeech="Noun"
            groups={[GROUP]}
            chosen={GROUP}
            language="German"
            languages={LANGUAGES}
            badge={(compact) => <ConfirmMark word="bank" confirmed={false} compact={compact} onChange={() => {}} />}
            menu={<button type="button">Actions for bank</button>}
            onChoose={() => {}}
        />,
    );
    const headers = screen.getAllByRole('columnheader');
    return { first: within(headers[0]!), last: within(headers.at(-1)!) };
}

describe('MeaningCard header', () => {
    it('has the mark at the left and the menu at the right of the header row, with the flags, and no row of their own above the table', () => {
        cardWidth(1000);
        const { first, last } = renderCard();

        expect(first.getByRole('button', { name: 'Unconfirmed: bank' })).toBeInTheDocument();
        expect(last.getByRole('button', { name: 'Actions for bank' })).toBeInTheDocument();
        // The table is the first element: nothing sits above it.
        expect(screen.getByRole('table').closest('.overflow-x-auto')!.parentElement!.firstElementChild).toBe(screen.getByRole('table').closest('.overflow-x-auto'));
    });

    it('shows the full mark when the card has room, and the icon only when it is narrower than the table needs', () => {
        cardWidth(1000);
        const { first } = renderCard();
        expect(first.getByRole('button', { name: 'Unconfirmed: bank' })).toHaveTextContent('Unconfirmed');
        expect(screen.getByRole('table').querySelector('col:first-child')).toHaveStyle({ width: '144px' });
        expect(screen.getByRole('table').querySelector('col:last-child')).toHaveStyle({ width: '48px' });
    });

    it('is compact on a narrow card: the icon with a title, and a narrower first column', () => {
        cardWidth(500);
        const { first } = renderCard();

        const mark = first.getByRole('button', { name: 'Unconfirmed: bank' });
        expect(mark).not.toHaveTextContent('Unconfirmed');
        expect(mark).toHaveAttribute('title', 'Unconfirmed');
        expect(screen.getByRole('table').querySelector('col:first-child')).toHaveStyle({ width: '104px' });
    });
});
