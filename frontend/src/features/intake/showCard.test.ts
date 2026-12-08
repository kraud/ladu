import { afterEach, describe, expect, it, vi } from 'vitest';
import { showCard, showWordInText } from './showCard';

function card(id: string) {
    const element = document.createElement('li');
    element.dataset.intakeRow = id;
    element.tabIndex = -1;
    document.body.append(element);
    return element;
}

afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('showCard', () => {
    it('scrolls to the card of the row, focuses it and blinks it for a moment', () => {
        vi.useFakeTimers();
        const target = card("l'homme");
        card('other');
        target.scrollIntoView = vi.fn();

        expect(showCard("l'homme")).toBe(true);

        expect(target.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
        expect(target).toHaveFocus();
        expect(target).toHaveAttribute('data-flash');
        vi.advanceTimersByTime(1500);
        expect(target).not.toHaveAttribute('data-flash');
    });

    it('scrolls at once and blinks for longer when the user wants less motion', () => {
        vi.useFakeTimers();
        vi.stubGlobal('matchMedia', () => ({ matches: true }));
        const target = card('write');
        target.scrollIntoView = vi.fn();

        showCard('write');

        expect(target.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
        vi.advanceTimersByTime(1500);
        expect(target).toHaveAttribute('data-flash');
        vi.advanceTimersByTime(500);
        expect(target).not.toHaveAttribute('data-flash');
        vi.unstubAllGlobals();
    });

    it('does nothing for a row that has no card', () => {
        card('write');

        expect(showCard('missing')).toBe(false);
    });
});

describe('showWordInText', () => {
    function panel(...places: { row: string; card?: string }[]) {
        const root = document.createElement('p');
        root.dataset.testid = 'text-panel';
        const words = places.map(({ row, card }) => {
            const word = document.createElement('button');
            word.dataset.row = row;
            if (card) word.dataset.card = card;
            word.scrollIntoView = vi.fn();
            root.append(word);
            return word;
        });
        document.body.append(root);
        return words;
    }

    it('scrolls to the first place of the card and blinks all its places, and keeps the focus', () => {
        vi.useFakeTimers();
        const [first, second, other] = panel({ row: 'form:wrote', card: 'write' }, { row: 'lemma:write', card: 'write' }, { row: 'lemma:run', card: 'run' });

        expect(showWordInText({ cardId: 'write' })).toBe(true);

        expect(first.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
        expect(first).toHaveAttribute('data-flash');
        expect(second).toHaveAttribute('data-flash');
        expect(other).not.toHaveAttribute('data-flash');
        expect(document.body).toHaveFocus();
        vi.advanceTimersByTime(1500);
        expect(first).not.toHaveAttribute('data-flash');
    });

    it('finds the places of an extract row by its id', () => {
        const [first, second] = panel({ row: 'lemma:run' }, { row: 'lemma:write' });

        expect(showWordInText({ rowId: 'lemma:write' })).toBe(true);

        expect(first).not.toHaveAttribute('data-flash');
        expect(second).toHaveAttribute('data-flash');
    });

    it('does nothing when the text has no such word', () => {
        panel({ row: 'lemma:run', card: 'run' });

        expect(showWordInText({ cardId: 'missing' })).toBe(false);
    });
});
