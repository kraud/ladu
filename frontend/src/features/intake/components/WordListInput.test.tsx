import { useState } from 'react';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { WordListInput } from './WordListInput';

let stored = '';

function Host({ initial }: { initial: string }) {
    const [value, setValue] = useState(initial);
    stored = value;
    return (
        <>
            <label htmlFor="words">Words</label>
            <WordListInput id="words" value={value} placeholder="Type" onChange={setValue} />
        </>
    );
}

function setup(initial = '') {
    stored = initial;
    renderWithProviders(<Host initial={initial} />);
    return userEvent.setup();
}

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Words' });
const boxes = () => screen.queryAllByRole('button', { name: /^Edit: / }).map((box) => box.textContent);

describe('WordListInput', () => {
    it('makes a box for each word at a comma or Enter, and keeps spaces and capital letters', async () => {
        const user = setup();

        await user.type(field(), 'Haus, zum Beispiel{Enter}laufen');

        expect(boxes()).toEqual(['Haus', 'zum Beispiel']);
        expect(field()).toHaveValue('laufen');
        expect(stored).toBe('Haus, zum Beispiel, laufen');
    });

    it('moves back and forward through the words with the arrows, and a corrected word keeps its place', async () => {
        const user = setup('Haus, Bnak, laufen');
        await user.click(field());

        // One press opens "laufen" with the cursor at its end; 7 more go through it into "Bnak".
        await user.keyboard('{ArrowLeft}');
        expect(field()).toHaveValue('laufen');
        expect(field().selectionStart).toBe(6);
        await user.keyboard('{ArrowLeft>7/}');
        expect(field()).toHaveValue('Bnak');
        expect(boxes()).toEqual(['Haus', 'laufen']);

        await user.keyboard('{Backspace>3/}ank{Enter}');
        expect(stored).toBe('Haus, Bank, laufen');
        expect(boxes()).toEqual(['Haus', 'Bank', 'laufen']);
        expect(field()).toHaveValue('');

        // Into "laufen", through it into "Bank", and with → at the end of "Bank" back to "laufen".
        await user.keyboard('{ArrowLeft>8/}');
        expect(field()).toHaveValue('Bank');
        await user.keyboard('{ArrowRight}');
        expect(field()).toHaveValue('laufen');
        expect(field().selectionStart).toBe(0);
    });

    it('opens the word before with Backspace on an empty field', async () => {
        const user = setup('Haus, Bank');
        await user.click(field());

        await user.keyboard('{Backspace}');

        expect(field()).toHaveValue('Bank');
        expect(stored).toBe('Haus, Bank');
    });

    it('opens a word on a click, and a comma there starts a new word at that place', async () => {
        const user = setup('Haus, laufen');

        await user.click(screen.getByRole('button', { name: 'Edit: Haus' }));
        expect(field()).toHaveFocus();
        await user.keyboard(', Bank{Enter}');

        expect(stored).toBe('Haus, Bank, laufen');
    });

    it('removes a word with its ×', async () => {
        const user = setup('Haus, Bank, laufen');

        await user.click(screen.getByRole('button', { name: 'Remove: Bank' }));

        expect(stored).toBe('Haus, laufen');
    });

    it('reads a pasted list with commas and new lines', async () => {
        const user = setup();
        await user.click(field());

        await user.paste('Haus\nBank, laufen\r\n');

        expect(boxes()).toEqual(['Haus', 'Bank', 'laufen']);
        expect(field()).toHaveValue('');
    });

    it('splits new lines that come with no paste event, as from a phone keyboard', () => {
        setup();

        fireEvent.change(field(), { target: { value: 'Haus\nBank' } });

        expect(boxes()).toEqual(['Haus']);
        expect(stored).toBe('Haus, Bank');
    });

    it('marks a repeated word and keeps it', async () => {
        const user = setup('Haus, haus');

        expect(boxes()).toEqual(['Haus', 'haus']);
        await user.click(screen.getByRole('button', { name: 'haus: Repeated: looked up one time only' }));
        expect(await screen.findByText('Repeated: looked up one time only')).toBeInTheDocument();
    });
});
