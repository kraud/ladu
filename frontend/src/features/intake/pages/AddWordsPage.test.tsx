import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { foundWord, makeIntakeHandlers, type IntakeFakeOptions } from '@/test/msw/intakeHandlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { futureToken } from '@/test/tokens';

const SESSION = {
    id: 'user-me', name: 'Kai Rebane', email: 'kai@example.com', username: 'kai',
    languages: ['German', 'English', 'Spanish'], uiLanguage: 'English', nativeLanguage: null, verified: true, token: futureToken(),
};

const RESOLVED: IntakeFakeOptions['resolved'] = { haus: foundWord('Noun'), schnell: foundWord('Adjective', 'Adverb') };

async function open(options: IntakeFakeOptions = {}) {
    const fake = makeIntakeHandlers({ resolved: RESOLVED, ...options });
    server.use(...fake.handlers);
    const app = await renderApp({ initialEntry: '/add-words', session: SESSION });
    await screen.findByRole('heading', { name: 'Add all words from a list' });
    return { ...app, fake, user: userEvent.setup() };
}

const textBox = () => screen.getByRole('textbox', { name: 'Words' });
const findButton = () => screen.getByRole('button', { name: 'Find words' });
const rows = () => screen.getAllByTestId('intake-row');
const currentStep = () => within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')
    .find((step) => step.getAttribute('aria-current') === 'step');

async function choose(user: ReturnType<typeof userEvent.setup>, select: string, option: string) {
    await user.click(screen.getByRole('combobox', { name: select }));
    await user.click(await screen.findByRole('option', { name: option }));
}

describe('AddWordsPage — the input stage', () => {
    it('sends the list with the ticked languages', async () => {
        const { user, fake } = await open();
        expect(findButton()).toBeDisabled();

        await user.type(textBox(), 'Haus, schnell{Enter}zorplate, haus');
        expect(screen.getByText('3 words')).toBeInTheDocument();
        await user.click(screen.getByRole('checkbox', { name: 'Español' }));
        await user.click(findButton());

        await screen.findByRole('heading', { name: 'Check the part of speech' });
        expect(fake.resolveRequests).toEqual([{
            language: 'German',
            targetLanguages: ['English'],
            items: [{ text: 'Haus' }, { text: 'schnell' }, { text: 'zorplate' }],
        }]);
    });

    it('needs one target language, and warns about words over the limit', async () => {
        const { user } = await open();
        await user.click(textBox());
        await user.paste(Array.from({ length: 52 }, (_, i) => `w${i}`).join(','));
        expect(screen.getByText('Only the first 50 words are used. Remove 2 words.')).toBeInTheDocument();

        await user.click(screen.getByRole('checkbox', { name: 'English' }));
        await user.click(screen.getByRole('checkbox', { name: 'Español' }));

        expect(screen.getByText('Keep at least one language.')).toBeInTheDocument();
        expect(findButton()).toBeDisabled();
    });

    it('names an entry of more than 100 characters and does not send the list', async () => {
        const { user } = await open();
        await user.click(textBox());
        await user.paste(`Haus\nIch habe ${'sehr '.repeat(20)}viel`);

        expect(screen.getByText('This entry is too long (100 characters at most): “Ich habe sehr sehr s…”')).toBeInTheDocument();
        expect(findButton()).toBeDisabled();
    });

    it('keeps the text and offers Retry when the lookup fails', async () => {
        const { user, fake } = await open({ resolveFailures: 1 });
        await user.type(textBox(), 'Haus');
        await user.click(findButton());

        expect(await screen.findByRole('alert')).toHaveTextContent('Could not look up your words.');
        expect(textBox()).toHaveValue('Haus');
        await user.click(screen.getByRole('button', { name: 'Retry' }));

        await screen.findByRole('heading', { name: 'Check the part of speech' });
        expect(fake.resolveRequests).toHaveLength(2);
    });

    it('skips the part-of-speech stage for a list with one part of speech, and sends it with each word', async () => {
        const { user, fake } = await open();
        await choose(user, 'Part of speech', 'Noun');
        await user.type(textBox(), 'Haus');
        await user.click(findButton());

        await waitFor(() => expect(currentStep()).toHaveTextContent('Meaning'));
        expect(screen.queryByText('Check the part of speech')).not.toBeInTheDocument();
        expect(within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')).toHaveLength(3);
        expect(fake.resolveRequests[0].items).toEqual([{ text: 'Haus', partOfSpeech: 'Noun' }]);
    });
});

describe('AddWordsPage — the part-of-speech stage', () => {
    async function openStage() {
        const opened = await open();
        await opened.user.type(textBox(), 'Haus, schnell, zorplate');
        await opened.user.click(findButton());
        await screen.findByRole('heading', { name: 'Check the part of speech' });
        return opened;
    }

    it('shows the not-found word on top, and changes a part of speech to one that the dictionary has', async () => {
        const { user } = await openStage();
        expect(rows().map((row) => row.textContent)).toEqual([
            expect.stringContaining('zorplate'), expect.stringContaining('Haus'), expect.stringContaining('schnell'),
        ]);
        expect(within(rows()[0]).getByText('Not found')).toBeInTheDocument();
        expect(screen.getByRole('combobox', { name: 'Part of speech of zorplate' })).toHaveTextContent('Choose');

        await user.click(screen.getByRole('combobox', { name: 'Part of speech of schnell' }));
        expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual(['Adjective', 'Adverb']);
        await user.click(screen.getByRole('option', { name: 'Adverb' }));
        expect(screen.getByRole('combobox', { name: 'Part of speech of schnell' })).toHaveTextContent('Adverb');
    });

    it('drops a word and takes it back', async () => {
        const { user } = await openStage();

        await user.click(screen.getByRole('button', { name: 'Drop Haus' }));
        expect(screen.getByText('Dropped')).toBeInTheDocument();
        expect(screen.queryByRole('combobox', { name: 'Part of speech of Haus' })).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Undo dropping Haus' }));
        expect(screen.getByRole('combobox', { name: 'Part of speech of Haus' })).toBeInTheDocument();
    });

    it('is still there after a reload, and Next and Back move between the stages', async () => {
        const first = await openStage();
        await choose(first.user, 'Part of speech of schnell', 'Adverb');
        cleanup();

        const { user } = await open();
        expect(screen.getByRole('combobox', { name: 'Part of speech of schnell' })).toHaveTextContent('Adverb');
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(currentStep()).toHaveTextContent('Meaning');
        await user.click(screen.getByRole('button', { name: 'Back' }));
        await user.click(screen.getByRole('button', { name: 'Back' }));
        expect(textBox()).toHaveValue('Haus, schnell, zorplate');
    });

    it('clears the list with "Start over", after a confirm', async () => {
        const { user } = await openStage();

        await user.click(screen.getByRole('button', { name: 'Start over' }));
        await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Clear the list' }));

        await waitFor(() => expect(textBox()).toHaveValue(''));
        expect(localStorage.getItem('ladu.intake.user-me')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Start over' })).not.toBeInTheDocument();
    });
});
