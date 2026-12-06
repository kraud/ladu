import { afterEach, describe, expect, it, vi } from 'vitest';
import { showCard } from './showCard';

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
