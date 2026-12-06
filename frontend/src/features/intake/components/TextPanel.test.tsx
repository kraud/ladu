import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TextPanel, type WordMark } from './TextPanel';

const TEXT = 'She wrote, then wrote 2026 again.';
const TOKENS = [
    { start: 4, end: 9, rowId: 'lemma:write' },
    { start: 16, end: 21, rowId: 'lemma:write' },
    { start: 27, end: 32, rowId: 'form:again' },
];

function panel(marks: Record<string, WordMark> = {}, extra: Partial<React.ComponentProps<typeof TextPanel>> = {}) {
    const onWord = vi.fn();
    render(<TextPanel text={TEXT} tokens={TOKENS} markOf={(id) => marks[id] ?? 'plain'} onWord={onWord} {...extra} />);
    return onWord;
}

describe('TextPanel', () => {
    it('shows the whole text unchanged, with a button for each place of a word', () => {
        panel();

        expect(screen.getByTestId('text-panel')).toHaveTextContent(TEXT);
        expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['wrote', 'wrote', 'again']);
    });

    it('marks a word by its row, and says it with aria-pressed; the buttons are not tab stops', () => {
        panel({ 'lemma:write': 'selected', 'form:again': 'common' });

        const [first, second, third] = screen.getAllByRole('button');
        expect(first).toHaveAttribute('aria-pressed', 'true');
        expect(second).toHaveAttribute('aria-pressed', 'true');
        expect(third).toHaveAttribute('aria-pressed', 'false');
        expect(first).toHaveClass('border-(--accent)');
        expect(third).toHaveClass('italic');
        expect(first).toHaveAttribute('tabindex', '-1');
    });

    it('gives the row of the tapped word to onWord', async () => {
        const onWord = panel();

        await userEvent.setup().click(screen.getAllByRole('button')[2]);

        expect(onWord).toHaveBeenCalledWith('form:again');
    });

    it('turns off the words that disabledOf names', async () => {
        const onWord = panel({}, { disabledOf: (id) => id === 'form:again' });

        expect(screen.getAllByRole('button')[2]).toBeDisabled();
        await userEvent.setup().click(screen.getAllByRole('button')[2]);
        expect(onWord).not.toHaveBeenCalled();
    });

    it('skips a place that overlaps another, runs past the text, or is empty; the text stays whole', () => {
        render(
            <TextPanel
                text={TEXT}
                tokens={[
                    { start: 4, end: 9, rowId: 'a' },
                    { start: 6, end: 12, rowId: 'b' },
                    { start: 20, end: 99, rowId: 'c' },
                    { start: 10, end: 10, rowId: 'd' },
                ]}
                markOf={() => 'plain'}
                onWord={() => {}}
            />,
        );

        expect(screen.getAllByRole('button').map((button) => button.getAttribute('data-row'))).toEqual(['a']);
        expect(screen.getByTestId('text-panel')).toHaveTextContent(TEXT);
    });

    it('draws a coloured mark with the colour, and says its name as the title and the accessible name', () => {
        panel({ 'lemma:write': { color: 'var(--pos-verb)', label: 'Verb' }, 'form:again': { label: 'No part of speech' } });

        const [first, , third] = screen.getAllByRole('button');
        expect(first).toHaveAccessibleName('wrote, Verb');
        expect(first).toHaveAttribute('title', 'Verb');
        expect(first.style.borderColor).toBe('var(--pos-verb)');
        expect(first.style.backgroundColor).toContain('color-mix');
        // A state of a later stage is not a toggle.
        expect(first).not.toHaveAttribute('aria-pressed');
        // No colour: the neutral, dashed mark.
        expect(third).toHaveClass('border-dashed');
    });

    it('strikes a dropped word through', () => {
        panel({ 'lemma:write': { color: 'var(--pos-verb)', label: 'Verb, Dropped', struck: true } });

        expect(screen.getAllByRole('button')[0]).toHaveClass('line-through');
    });

    it('draws a word with nothing to lead to as text with its mark, not as a button', () => {
        panel({ 'form:again': { color: 'var(--pos-adverb)', label: 'Adverb' } }, { interactiveOf: (id) => id !== 'form:again' });

        expect(screen.getAllByRole('button')).toHaveLength(2);
        const word = screen.getByText('again');
        expect(word.tagName).toBe('SPAN');
        expect(word).toHaveTextContent('again, Adverb');
        expect(word.querySelector('.sr-only')).not.toBeNull();
    });
});
