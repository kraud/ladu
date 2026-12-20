import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { makeAutocompleteHandlers } from '@/test/msw/autocompleteHandlers';
import { extractRow, foundWord, makeIntakeHandlers, type IntakeFakeOptions } from '@/test/msw/intakeHandlers';
import { makeTagHandlers } from '@/test/msw/tagHandlers';
import { makeWordHandlers } from '@/test/msw/wordHandlers';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';
import { mockMobileViewport } from '@/test/viewport';
import { futureToken } from '@/test/tokens';
import { Lang, PartOfSpeech } from '@/ts/enums';
import type { DraftMergeBody } from '@/features/words/types';
import type { BatchBody } from '../types';

const SESSION = {
    id: 'user-me', name: 'Kai Rebane', email: 'kai@example.com', username: 'kai',
    languages: ['German', 'English', 'Spanish'], uiLanguage: 'English', nativeLanguage: null, verified: true, token: futureToken(),
};

const RESOLVED: IntakeFakeOptions['resolved'] = { haus: foundWord('Noun'), schnell: foundWord('Adjective', 'Adverb') };

async function open(options: IntakeFakeOptions = {}, session = SESSION, page: 'list' | 'text' = 'list') {
    const fake = makeIntakeHandlers({ resolved: RESOLVED, ...options });
    server.use(...fake.handlers);
    const app = await renderApp({ initialEntry: page === 'text' ? '/add-words-from-text' : '/add-words', session });
    await screen.findByRole('heading', { name: page === 'text' ? 'Add all words from a text' : 'Add all words from a list' });
    return { ...app, fake, user: userEvent.setup() };
}

const textBox = () => screen.getByRole('textbox', { name: 'Words' });
/** The finished words of the input stage. */
const wordBoxes = () => screen.queryAllByRole('button', { name: /^Edit: / }).map((box) => box.textContent);
const findButton = () => screen.getByRole('button', { name: 'Find words' });
/** The main button of the text page. */
const autoButton = () => screen.getByRole('button', { name: 'Get words automatically' });
const rows = () => screen.getAllByTestId('intake-row');
const currentStep = () => within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')
    .find((step) => step.getAttribute('aria-current') === 'step');

/** Text page: the big number of the count card of the automatic result with this label. */
const countOf = (label: string) => screen.getByText(label).closest('.stat-card')?.querySelector('.s-num')?.textContent;
/** Text page: the automatic result is on the screen. */
const result = () => screen.findByText(/^new words?$/);
/** A reached stage in the step list. */
const stepButton = (name: string) => within(screen.getByRole('list', { name: 'Steps' })).getByRole('button', { name: new RegExp(name) });
/** Text page: from the automatic result to a stage, with the step list. "Go through the steps" opens "Choose words". */
async function throughSteps(user: ReturnType<typeof userEvent.setup>, stage?: string) {
    await user.click(await screen.findByRole('button', { name: 'Go through the steps' }));
    if (stage && stage !== 'Choose words') await user.click(stepButton(stage));
}

async function choose(user: ReturnType<typeof userEvent.setup>, select: string, option: string) {
    await user.click(screen.getByRole('combobox', { name: select }));
    await user.click(await screen.findByRole('option', { name: option }));
}

/** The tag of the list, from the menu of the split button in the bottom bar. */
async function chooseTag(user: ReturnType<typeof userEvent.setup>, kind: 'New tag' | 'Existing tag' | 'No tag') {
    await user.click(screen.getByRole('button', { name: 'Tag' }));
    await user.click(await screen.findByRole('menuitem', { name: kind }));
}

describe('AddWordsPage — the input stage', () => {
    it('sends the list with the ticked languages', async () => {
        const { user, fake } = await open();
        expect(findButton()).toBeDisabled();

        await user.type(textBox(), 'Haus, schnell{Enter}zorplate, haus');
        expect(screen.getByText('3 words')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Español' }));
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
        await user.paste(Array.from({ length: 252 }, (_, i) => `w${i}`).join(','));
        expect(screen.getByText('Only the first 250 words are used. Remove 2 words.')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'English' }));
        await user.click(screen.getByRole('button', { name: 'Español' }));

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

    it('warns once when the browser cannot store the list', async () => {
        const setItem = Storage.prototype.setItem;
        const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
            if (key.startsWith('ladu.intake.')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            setItem.call(this, key, value);
        });
        try {
            const { user } = await open();
            await user.type(textBox(), 'Haus, Baum, ');

            expect(await screen.findByText('Ladu could not keep this list on this device. Finish it before you close the page.')).toBeInTheDocument();
            await user.type(textBox(), 'Katze, ');
            expect(screen.getAllByText(/could not keep this list/)).toHaveLength(1);
        } finally {
            full.mockRestore();
        }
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

    it('looks up a long list in groups of 100, and Retry sends only the groups that are left', async () => {
        const { user, fake } = await open({ failCalls: { resolve: [2] } });
        await user.click(textBox());
        await user.paste(Array.from({ length: 120 }, (_, i) => `w${i}`).join(','));
        await user.click(findButton());

        expect(await screen.findByRole('alert')).toHaveTextContent('Could not look up your words.');
        await user.click(screen.getByRole('button', { name: 'Retry' }));

        await waitFor(() => expect(currentStep()).toHaveTextContent('Part of speech'));
        // Group 1 (100), group 2 (fails), then only group 2 again.
        expect(fake.resolveRequests.map((request) => request.items.length)).toEqual([100, 20, 20]);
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

describe('AddWordsPage — the first stage', () => {
    it('has its title and hint, which the later stages do not show', async () => {
        const { user } = await open();
        const hint = 'Select a language, input the words and Ladu will do the rest.';
        expect(screen.getByRole('heading', { name: 'Begin' })).toBeInTheDocument();
        expect(screen.getByText(hint)).toBeInTheDocument();

        await user.type(textBox(), 'Haus');
        await user.click(findButton());
        await screen.findByRole('heading', { name: 'Check the part of speech' });

        expect(screen.queryByText(hint)).not.toBeInTheDocument();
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

    /** The words of the open tab, by the name of the tab, such as "Adverb (1)". */
    const group = (title: string) => within(screen.getByRole('list', { name: title }));
    const caretOf = (word: string) => screen.queryByRole('combobox', { name: `Part of speech of ${word}` });

    it('groups the words by part of speech, the ones with none first, and moves a word to another group', async () => {
        const { user } = await openStage();
        expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
            'No part of speech (1)', 'Noun (1)', 'Adjective (1)',
        ]);
        // The first tab is open, with the hint for the words that the dictionary does not have.
        expect(screen.getByText(/The dictionary does not have this word/)).toBeInTheDocument();
        expect(group('No part of speech (1)').getByText('zorplate')).toBeInTheDocument();
        // An icon marks it; its name and tooltip say why.
        expect(within(rows()[0]).getByRole('button', { name: 'Not found' })).toBeInTheDocument();
        // One possible part of speech: no caret.
        await user.click(screen.getByRole('tab', { name: 'Noun (1)' }));
        expect(caretOf('Haus')).not.toBeInTheDocument();
        expect(screen.queryByText(/The dictionary does not have this word/)).not.toBeInTheDocument();
        await user.click(screen.getByRole('tab', { name: 'Adjective (1)' }));

        await user.click(caretOf('schnell')!);
        expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual(['Adjective', 'Adverb']);
        await user.click(screen.getByRole('option', { name: 'Adverb' }));

        expect(group('Adverb (1)').getByText('schnell')).toBeInTheDocument();
        expect(screen.queryByRole('list', { name: /^Adjective/ })).not.toBeInTheDocument();
        await waitFor(() => expect(caretOf('schnell')).toHaveFocus());

        // The last word of a tab takes the view with it.
        await user.click(screen.getByRole('tab', { name: 'No part of speech (1)' }));
        await choose(user, 'Part of speech of zorplate', 'Noun');
        expect(group('Noun (2)').getByText('zorplate')).toBeInTheDocument();
    });

    it('drops a word and takes it back', async () => {
        const { user } = await openStage();
        await user.click(screen.getByRole('tab', { name: 'Adjective (1)' }));

        await user.click(screen.getByRole('button', { name: 'Drop schnell' }));
        expect(screen.getByText('Dropped')).toBeInTheDocument();
        // It stays in its tab, which does not count it.
        expect(screen.getByRole('tab', { name: 'Adjective (0)' })).toBeInTheDocument();
        expect(caretOf('schnell')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Undo dropping schnell' }));
        expect(caretOf('schnell')).toBeInTheDocument();
    });

    it('is still there after a reload, and Next and Back move between the stages', async () => {
        const first = await openStage();
        await first.user.click(screen.getByRole('tab', { name: 'Adjective (1)' }));
        await choose(first.user, 'Part of speech of schnell', 'Adverb');
        cleanup();

        const { user } = await open();
        await user.click(screen.getByRole('tab', { name: 'Adverb (1)' }));
        expect(within(screen.getByRole('list', { name: 'Adverb (1)' })).getByText('schnell')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(currentStep()).toHaveTextContent('Meaning');
        await user.click(screen.getByRole('button', { name: 'Back' }));
        await user.click(screen.getByRole('button', { name: 'Back' }));
        expect(wordBoxes()).toEqual(['Haus', 'schnell', 'zorplate']);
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

describe('AddWordsPage — the meaning stage', () => {
    const group = (word: string, lemma: string, sense: string, words: Record<string, { word: string; gender?: string }>, extra = {}) => ({
        id: `Noun|${lemma}|${sense}`, partOfSpeech: 'Noun', lemma, sense, senseCount: 1, source: { word, gender: 'die' },
        words: { English: words.English ? [words.English] : [], Spanish: words.Spanish ? [words.Spanish] : [] }, ...extra,
    });
    const answer = (groups: ReturnType<typeof group>[], confidence: 'sure' | 'check') => ({
        status: 'found' as const, partsOfSpeech: ['Noun'], partOfSpeech: 'Noun', groups, chosen: groups[0].id, confidence,
        confidenceByPartOfSpeech: { Noun: confidence },
    });
    const MEANINGS: IntakeFakeOptions['resolved'] = {
        bank: answer([
            group('Bank', 'bank', 'institution', { English: { word: 'bank' }, Spanish: { word: 'banca', gender: 'la' } }, { senseCount: 3 }),
            group('Bank', 'bench', 'seat', { English: { word: 'bench' } }),
        ], 'check'),
        schloss: answer([
            group('Schloss', 'castle', 'building', { English: { word: 'castle' }, Spanish: { word: 'castillo', gender: 'el' } }),
            group('Schloss', 'lock', 'device', { English: { word: 'lock' } }),
        ], 'check'),
        haus: answer([group('Haus', 'house', 'abode', { English: { word: 'house' }, Spanish: { word: 'casa', gender: 'la' } })], 'sure'),
    };

    /** The meaning stage of "bank, schloss, haus, zorplate". */
    async function openStage(options: IntakeFakeOptions = {}) {
        const opened = await open({ resolved: MEANINGS, ...options });
        await opened.user.type(textBox(), 'bank, schloss, haus, zorplate');
        await opened.user.click(findButton());
        await opened.user.click(await screen.findByRole('button', { name: 'Next' }));
        await screen.findByRole('heading', { name: 'Check the meaning' });
        return opened;
    }

    const rowOf = (word: string) => rows().find((row) => within(row).queryAllByText(`die ${word}`).length > 0)!;
    const buildButton = () => screen.getByRole('button', { name: 'Build words' });

    /** "bank" and "schloss" are in this tab; "haus" is ready, "zorplate" not found. */
    const openCheckTab = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('tab', { name: /^To confirm/ }));

    const confirmAll = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Confirm all' }));

    async function pickBench(user: ReturnType<typeof userEvent.setup>) {
        await openCheckTab(user);
        await user.click(screen.getByRole('button', { name: 'Show the meanings of bank' }));
        await user.click(within(screen.getByRole('radiogroup', { name: 'Meaning of bank' })).getByRole('radio', { name: /bench/ }));
    }

    it('has one tab for each kind of word, opens the ones to confirm, each tab with its line', async () => {
        const { user } = await openStage();

        expect(screen.getByRole('tab', { name: 'To confirm (2)' })).toHaveAttribute('aria-selected', 'true');
        await user.click(screen.getByRole('tab', { name: 'Ready (1)' }));
        expect(screen.getByText(/^Nothing to confirm here/)).toBeInTheDocument();
        expect(rows()).toHaveLength(1);
        expect(within(rowOf('Haus')).queryByRole('button', { name: /confirmed: haus/i })).not.toBeInTheDocument();
        // One meaning: no caret.
        expect(screen.queryByRole('button', { name: 'Show the meanings of haus' })).not.toBeInTheDocument();

        await openCheckTab(user);
        expect(screen.getByText(/^These words have more than one likely meaning/)).toBeInTheDocument();
        expect(rows()).toHaveLength(2);
        expect(rowOf('Bank')).toHaveTextContent('“bank — institution”');
        expect(rowOf('Bank')).toHaveTextContent('la banca');

        await user.click(screen.getByRole('tab', { name: 'Not found (1)' }));
        expect(screen.getByText(/^The dictionary does not have these words/)).toBeInTheDocument();
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toHaveTextContent('zorplate');
        expect(within(rows()[0]).getByText('Not saved')).toBeInTheDocument();
    });

    it('shows each meaning once, and closes the list when another one is chosen', async () => {
        const { user } = await openStage();
        await openCheckTab(user);
        const show = () => screen.getByRole('button', { name: 'Show the meanings of bank' });
        await user.click(show());
        expect(screen.getAllByTestId('meaning-words')).toHaveLength(2);
        expect(within(rowOf('Bank')).getAllByText('die Bank')).toHaveLength(2);

        // A click on the words chooses too.
        await user.click(within(screen.getAllByTestId('meaning-words')[1]).getByText('bench'));

        expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
        expect(rowOf('Bank')).toHaveTextContent('bench — seat');
        expect(show()).toHaveFocus();
    });

    it('keeps the list open while the arrow keys move through the meanings', async () => {
        const { user } = await openStage();
        await openCheckTab(user);
        await user.click(screen.getByRole('button', { name: 'Show the meanings of bank' }));
        screen.getByRole('radio', { name: /institution/ }).focus();

        await user.keyboard('{ArrowDown}');

        expect(screen.getByRole('radio', { name: /bench/ })).toBeChecked();
        expect(screen.getByRole('radiogroup', { name: 'Meaning of bank' })).toBeInTheDocument();
    });

    it('explains an Estonian word that comes later, also after a tap', async () => {
        const later = group('Haus', 'house', 'abode', { English: { word: 'house' } }, { ekilexNeeded: true });
        const opened = await open(
            { resolved: { haus: answer([later], 'sure') } },
            { ...SESSION, languages: ['German', 'English', 'Estonian'] },
        );
        await opened.user.type(textBox(), 'haus');
        await opened.user.click(findButton());
        await opened.user.click(await screen.findByRole('button', { name: 'Next' }));

        expect(await screen.findByText('Added later')).toBeInTheDocument();
        await opened.user.click(screen.getByRole('button', { name: 'About the Estonian word' }));

        expect(await screen.findByText('Ladu adds the Estonian word when you build the words.')).toBeInTheDocument();
    });

    describe('a long list with Estonian', () => {
        const ESTONIAN = { ...SESSION, languages: ['German', 'English', 'Estonian'] };
        const SLOW = 'Estonian can make this slower, because Ladu also asks an online dictionary.';
        const words = (count: number) => Array.from({ length: count }, (_, i) => `w${i}`);
        /** Each word is sure, with an Estonian word that comes later (the build asks Ekilex). */
        const resolvedFor = (list: string[]) =>
            Object.fromEntries(list.map((word) => [word, answer([group(word, word, 'x', { English: { word: `${word}-en` } }, { ekilexNeeded: true })], 'sure')]));

        async function paste(count: number, session = ESTONIAN) {
            const opened = await open({ resolved: resolvedFor(words(count)), draftWait: 30 }, session);
            await opened.user.click(textBox());
            await opened.user.paste(words(count).join(','));
            return opened;
        }

        it.each([
            ['51 words with Estonian', 51, ESTONIAN, true],
            ['50 words with Estonian', 50, ESTONIAN, false],
            ['51 words without Estonian', 51, SESSION, false],
        ])('on the Input view, the time warning for %s shows: %s', async (_name, count, session, shown) => {
            await paste(count, session);

            expect(screen.queryByText(SLOW) !== null).toBe(shown);
        });

        it('builds in groups of 25: the busy button counts the words, with the warning', async () => {
            const { user, fake } = await paste(60);
            await user.click(findButton());
            await user.click(await screen.findByRole('button', { name: 'Next' }));
            await screen.findByRole('heading', { name: 'Check the meaning' });
            await user.click(buildButton());

            expect(await screen.findByRole('button', { name: 'Building words: 25 of 60' })).toBeDisabled();
            expect(screen.getByText(SLOW)).toBeInTheDocument();
            await screen.findByRole('heading', { name: 'Summary' });
            expect(fake.draftRequests.map((items) => items.length)).toEqual([25, 25, 10]);
        });
    });

    it('waits for the doubtful words: a press confirms and takes back, another meaning confirms too', async () => {
        const { user } = await openStage();
        expect(buildButton()).toBeDisabled();
        expect(screen.getByText('Confirm 2 words to continue.')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Unconfirmed: schloss' }));
        expect(screen.getByText('Confirm 1 word to continue.')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Confirmed: schloss' }));
        expect(screen.getByText('Confirm 2 words to continue.')).toBeInTheDocument();

        await pickBench(user);
        expect(screen.getByRole('button', { name: 'Confirmed: bank' })).toBeInTheDocument();

        // One of the two is confirmed: "Confirm all" confirms the other one, and takes none back.
        const all = () => screen.getByRole('button', { name: 'Confirm all' });
        expect(all()).toHaveAttribute('aria-pressed', 'false');
        await confirmAll(user);
        expect(all()).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryByText(/words? to continue/)).not.toBeInTheDocument();
        expect(buildButton()).toBeEnabled();

        // All are confirmed: the same button takes all back.
        await confirmAll(user);
        expect(all()).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByText('Confirm 2 words to continue.')).toBeInTheDocument();
    });

    it('counts only the words left to confirm on its tab, down to a check mark', async () => {
        const { user } = await openStage();
        expect(screen.getByRole('tab', { name: 'To confirm (2)' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Unconfirmed: schloss' }));
        expect(screen.getByRole('tab', { name: 'To confirm (1)' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Unconfirmed: bank' }));

        // Nothing is left: the tab shows a check mark (its name keeps the zero), and its words stay in the tab.
        const done = screen.getByRole('tab', { name: 'To confirm (0)' });
        expect(done.querySelector('svg.text-\\(--success\\)')).not.toBeNull();
        expect(rows()).toHaveLength(2);
    });

    it('drops a word with its menu: it stays in its tab, struck through, and nothing waits for it', async () => {
        const { user } = await openStage();
        await user.click(screen.getByRole('button', { name: 'Unconfirmed: bank' }));
        expect(screen.getByText('Confirm 1 word to continue.')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Actions for schloss' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Drop' }));

        expect(rows()).toHaveLength(2);
        expect(within(rowOf('Schloss')).getByText('Dropped')).toBeInTheDocument();
        expect(within(rowOf('Schloss')).queryByRole('button', { name: /confirmed: schloss/i })).not.toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'To confirm (0)' })).toBeInTheDocument();
        expect(screen.queryByText(/words? to continue/)).not.toBeInTheDocument();
        expect(buildButton()).toBeEnabled();

        await user.click(screen.getByRole('button', { name: 'Actions for schloss' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Undo' }));
        expect(screen.getByRole('button', { name: 'Unconfirmed: schloss' })).toBeInTheDocument();
        expect(buildButton()).toBeDisabled();
    });

    it('changes the part of speech of a word with more than one: the word moves to the tab that fits', async () => {
        const verb = group('Lauf', 'run', 'act', { English: { word: 'run' } }, { id: 'Verb|run|act', partOfSpeech: 'Verb' });
        const noun = group('Lauf', 'course', 'path', { English: { word: 'course' } });
        const opened = await open({
            resolved: {
                lauf: {
                    status: 'found' as const, partsOfSpeech: ['Noun', 'Verb'], partOfSpeech: 'Noun', groups: [noun, verb], chosen: noun.id,
                    confidence: 'sure' as const, confidenceByPartOfSpeech: { Noun: 'sure' as const, Verb: 'check' as const },
                },
            },
        });
        await opened.user.type(textBox(), 'lauf');
        await opened.user.click(findButton());
        await opened.user.click(await screen.findByRole('button', { name: 'Next' }));
        expect(await screen.findByRole('tab', { name: 'Ready (1)' })).toBeInTheDocument();

        await choose(opened.user, 'Part of speech of lauf', 'Verb');

        expect(screen.getByRole('tab', { name: 'Ready (0)' })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'To confirm (1)' })).toBeInTheDocument();
    });

    it('changes a meaning, and builds only the rows that changed since the last build', async () => {
        const { user, fake } = await openStage();
        await confirmAll(user);
        await user.click(buildButton());
        await waitFor(() => expect(currentStep()).toHaveTextContent('Summary'));
        expect(fake.draftRequests[0]).toHaveLength(3);
        expect(fake.draftRequests[0][0]).toEqual({
            partOfSpeech: 'Noun',
            meaning: { lemma: 'bank', sense: 'institution' },
            picks: [
                { language: 'German', word: 'Bank', gender: 'die' },
                { language: 'English', word: 'bank' },
                { language: 'Spanish', word: 'banca', gender: 'la' },
            ],
        });

        expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
        await user.click(within(screen.getByRole('list', { name: 'Steps' })).getByRole('button', { name: /Meaning/ }));
        await pickBench(user);
        expect(rowOf('Bank')).toHaveTextContent('bench — seat');
        expect(rowOf('Bank')).toHaveTextContent('No Spanish word');
        await user.click(buildButton());

        await waitFor(() => expect(fake.draftRequests).toHaveLength(2));
        expect(fake.draftRequests[1]).toEqual([{
            partOfSpeech: 'Noun',
            meaning: { lemma: 'bench', sense: 'seat' },
            picks: [{ language: 'German', word: 'Bank', gender: 'die' }, { language: 'English', word: 'bench' }],
        }]);
    });

    it('stays on the stage when a meaning changes while the words are built', async () => {
        const { user, fake } = await openStage({ draftWait: 400 });
        await confirmAll(user);
        await user.click(buildButton());
        await pickBench(user);

        await waitFor(() => expect(screen.getByRole('button', { name: 'Build words' })).toBeEnabled(), { timeout: 3000 });
        expect(currentStep()).toHaveTextContent('Meaning');
        await user.click(buildButton());

        await waitFor(() => expect(fake.draftRequests).toHaveLength(2));
        expect(fake.draftRequests[1].map((row) => row.meaning.lemma)).toEqual(['bench']);
    });

    it('keeps the stage and offers Retry when the words cannot be checked', async () => {
        const { user } = await openStage({ draftFailures: 1 });
        await confirmAll(user);
        await user.click(buildButton());

        expect(await screen.findByRole('alert')).toHaveTextContent('Could not check your words.');
        expect(currentStep()).toHaveTextContent('Meaning');
        await user.click(screen.getByRole('button', { name: 'Retry' }));

        await waitFor(() => expect(currentStep()).toHaveTextContent('Summary'));
    });
});

describe('AddWordsPage — the summary and the save', () => {
    const noun = (word: string, id = word) => ({
        status: 'found' as const, partsOfSpeech: ['Noun'], partOfSpeech: 'Noun', chosen: `Noun|${id}|x`,
        confidence: 'sure' as const, confidenceByPartOfSpeech: { Noun: 'sure' as const },
        groups: [{
            id: `Noun|${id}|x`, partOfSpeech: 'Noun', lemma: id, sense: 'x', senseCount: 1, source: { word, gender: 'das' },
            words: { English: [{ word: `${id}-en` }], Spanish: [{ word: `${id}-es`, gender: 'la' }] },
        }],
    });
    // "heim" has the same meaning as "haus"; the user has "hund" (strong) and "baum" (weak).
    const WORDS: IntakeFakeOptions['resolved'] = {
        haus: noun('Haus', 'house'), heim: noun('Heim', 'house'), hund: noun('Hund', 'dog'), baum: noun('Baum', 'tree'),
        katze: noun('Katze', 'cat'),
    };
    const owned = (id: string, english: string, strength: 'strong' | 'weak') => ({
        word: { id, partOfSpeech: PartOfSpeech.noun, forms: { [Lang.EN]: english, [Lang.DE]: 'mein' }, meaning: null },
        strength, matchedLanguages: [Lang.EN],
    });
    const DRAFTED: IntakeFakeOptions['drafted'] = {
        Hund: { matches: [owned('own-dog', 'Dog', 'strong')] },
        Baum: { matches: [owned('own-tree', 'oak', 'weak')] },
        Katze: { complete: false, problems: { Spanish: ['Spanish: the field "genderES" is required'] } },
    };

    async function openSummary(options: IntakeFakeOptions = {}) {
        const opened = await open({ resolved: WORDS, drafted: DRAFTED, ...options });
        const tagFake = makeTagHandlers({
            callerId: SESSION.id,
            seedTags: [{ id: 'tag-mine', authorId: SESSION.id, label: 'Mine', visibility: 'Private', wordIds: [] }],
        });
        // Add word in list mode looks the words up as it always does: the dictionary has nothing here.
        server.use(...tagFake.handlers, ...makeWordHandlers({ callerId: SESSION.id }).handlers, ...makeAutocompleteHandlers().handlers);
        await opened.user.type(textBox(), 'haus, heim, hund, baum, katze, zorplate');
        await opened.user.click(findButton());
        await opened.user.click(await screen.findByRole('button', { name: 'Next' }));
        await opened.user.click(await screen.findByRole('button', { name: 'Build words' }));
        await screen.findByRole('heading', { name: 'Summary' });
        return opened;
    }

    /** A tab with its count, such as "New (2)". */
    const tabOf = (label: string, count: number) => screen.getByRole('tab', { name: `${label} (${count})` });
    const saveButton = (count: number) => screen.getByRole('button', { name: `Save ${count} word${count === 1 ? '' : 's'}` });
    const choice = (word: string) => within(screen.getByRole('radiogroup', { name: `What to do with ${word}` }));
    const card = (word: string) => within(screen.getByRole('radiogroup', { name: `What to do with ${word}` }).closest('li')!);
    const englishOf = (items: BatchBody['items']) => items.map((item) => [item.meaning?.lemma, item.decision]);
    const openTab = (user: ReturnType<typeof userEvent.setup>, label: 'New' | 'Existing' | 'Incomplete' | 'Not found') =>
        user.click(screen.getByRole('tab', { name: new RegExp(`^${label} \\(`) }));
    /** "Edit" in the menu of the row of a new word. */
    const edit = async (user: ReturnType<typeof userEvent.setup>, word: string) => {
        await user.click(await screen.findByRole('button', { name: `Actions for ${word}` }));
        await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    };
    /** Katze is incomplete and zorplate is not found: the save waits for them. */
    const dismiss = async (user: ReturnType<typeof userEvent.setup>) => {
        await openTab(user, 'Incomplete');
        await user.click(screen.getByRole('checkbox', { name: 'Dismiss all' }));
        await openTab(user, 'Not found');
        await user.click(screen.getByRole('checkbox', { name: 'Dismiss all' }));
        await openTab(user, 'New');
    };

    it('counts each group, marks the language with a problem, and skips the sure duplicates by default', async () => {
        const { user } = await openSummary();

        expect(tabOf('New', 2)).toBeInTheDocument();
        expect(tabOf('Existing', 2)).toBeInTheDocument();
        expect(tabOf('Incomplete', 1)).toBeInTheDocument();
        expect(tabOf('Not found', 1)).toBeInTheDocument();
        expect(tabOf('New', 2)).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByText('Same meaning as "Haus"')).toBeInTheDocument();
        expect(choice('Heim').getByRole('radio', { name: 'Skip' })).toBeChecked();
        await openTab(user, 'Existing');
        expect(choice('Hund').getByRole('radio', { name: 'Skip' })).toBeChecked();
        expect(choice('Baum').getByRole('radio', { name: 'Add' })).toBeChecked();
        // The part of speech is once, on the row of the flags.
        expect(card('Hund').getByRole('columnheader', { name: 'Noun' })).toBeInTheDocument();
        expect(card('Hund').queryByRole('cell', { name: 'Noun' })).not.toBeInTheDocument();
        // The card shows the user's word in its own row.
        expect(card('Hund').getByRole('cell', { name: 'Dog' })).toBeInTheDocument();
        await openTab(user, 'Incomplete');
        expect(screen.getByRole('button', { name: 'Spanish: required fields are missing' })).toBeInTheDocument();
        expect(saveButton(2)).toBeDisabled();
        expect(screen.getByText('Complete or drop 2 words to save.')).toBeInTheDocument();
    });

    it('shows the new words in one table with one header, the list language in bold', async () => {
        await openSummary();

        const [first, second] = screen.getAllByTestId('summary-row');
        const table = first!.closest('table')!;
        expect(second!.closest('table')).toBe(table);
        expect(within(first!).getByRole('cell', { name: 'Noun' })).toBeInTheDocument();
        expect(within(first!).getByRole('cell', { name: 'Haus' })).toHaveClass('font-bold');
        expect(within(table).getAllByRole('columnheader').filter((th) => th.textContent === 'DE')).toHaveLength(1);
    });

    it('shows an incomplete word as a table with the languages that the lookup gave, the problem marked', async () => {
        const { user } = await openSummary();
        await openTab(user, 'Incomplete');

        const card = within(screen.getByTestId('summary-row'));
        expect(card.getByRole('cell', { name: 'Katze' })).toHaveClass('font-bold');
        expect(card.getByRole('button', { name: 'Spanish: required fields are missing' })).toBeInTheDocument();
        expect(card.getByRole('link', { name: 'Complete in Add word: Katze' })).toBeInTheDocument();
        expect(card.getByRole('button', { name: 'Keep Katze as is' })).toBeEnabled();
        expect(card.getByRole('button', { name: 'Drop Katze' })).toBeInTheDocument();
    });

    it('shows the reason of a warning icon on a tap', async () => {
        const { user } = await openSummary();
        await openTab(user, 'Incomplete');
        expect(screen.queryByText('Spanish: required fields are missing')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Spanish: required fields are missing' }));
        expect(await screen.findByText('Spanish: required fields are missing')).toBeInTheDocument();
    });

    it('says why "Keep as is" is off when fewer than 2 languages are good', async () => {
        const problems = { English: ['not found'], Spanish: ['not found'] };
        const { user } = await openSummary({ drafted: { ...DRAFTED, Katze: { complete: false, problems } } });
        await openTab(user, 'Incomplete');

        const card = within(screen.getByTestId('summary-row'));
        expect(card.getByRole('button', { name: 'Keep Katze as is' })).toBeDisabled();
        expect(card.getByText('A word needs 2 or more languages')).toBeInTheDocument();
    });

    it('keeps an incomplete word as is: without the language with the problem, until Undo', async () => {
        const { user, fake } = await openSummary();

        await openTab(user, 'Incomplete');
        await user.click(screen.getByRole('button', { name: 'Keep Katze as is' }));
        // The word stays in its tab, marked as ready; "New" does not get it.
        expect(tabOf('New', 2)).toBeInTheDocument();
        expect(tabOf('Incomplete', 0)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Ready to save' })).toBeInTheDocument();
        expect(screen.getByText('Will be saved without Spanish')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Complete in Add word: Katze' })).toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: 'Dismiss all' })).not.toBeInTheDocument();
        // The buttons stay; "Keep as is" is selected and takes the choice back.
        const keep = () => screen.getByRole('button', { name: 'Keep Katze as is' });
        expect(keep()).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'Drop Katze' })).toHaveAttribute('aria-pressed', 'false');

        await user.click(keep());
        expect(keep()).toHaveAttribute('aria-pressed', 'false');
        expect(screen.queryByRole('button', { name: 'Ready to save' })).not.toBeInTheDocument();
        await user.click(keep());

        // A drop leaves only "Drop" usable, and a second press brings the kept word back.
        await user.click(screen.getByRole('button', { name: 'Drop Katze' }));
        expect(keep()).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Complete in Add word: Katze' })).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Drop Katze' }));
        expect(keep()).toHaveAttribute('aria-pressed', 'true');
        await openTab(user, 'Not found');
        await user.click(screen.getByRole('button', { name: 'Drop zorplate' }));
        await user.click(saveButton(3));

        await waitFor(() => expect(fake.batchRequests).toHaveLength(1));
        const kept = fake.batchRequests[0]!.items.find((item) => item.meaning?.lemma === 'cat')!;
        expect(kept.translations.map(({ language }) => language)).toEqual(['German', 'English']);
    });

    it('goes from a completed word back to the kept original, after a confirm', async () => {
        const { user } = await openSummary();
        const stored = JSON.parse(localStorage.getItem('ladu.intake.user-me')!) as { rows: { id: string; completed?: unknown }[] };
        stored.rows.find((row) => row.id === 'katze')!.completed = {
            partOfSpeech: 'Noun', matches: [],
            translations: [
                { language: 'German', cases: [{ caseName: 'singularNominativDE', word: 'Mieze' }] },
                { language: 'English', cases: [{ caseName: 'singularEN', word: 'kitty' }] },
            ],
        };
        cleanup();
        localStorage.setItem('ladu.intake.user-me', JSON.stringify(stored));
        await open({ resolved: WORDS, drafted: DRAFTED });
        await openTab(user, 'Incomplete');
        expect(screen.getByRole('link', { name: 'Edit: Mieze' })).toBeInTheDocument();
        const original = () => screen.getByRole('button', { name: 'Keep original: Mieze' });

        await user.click(original());
        await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
        expect(screen.getByRole('cell', { name: 'kitty' })).toBeInTheDocument();

        await user.click(original());
        await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Keep original' }));
        expect(screen.queryByRole('cell', { name: 'kitty' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Keep Katze as is' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('Will be saved without Spanish')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Complete in Add word: Katze' })).toBeInTheDocument();
    });

    it('moves a corrected word that the user has to "Existing", and a toast opens that tab', async () => {
        const Katze = { ...DRAFTED!.Katze, matches: [owned('own-cat', 'Cat', 'strong')] };
        const { user } = await openSummary({ drafted: { ...DRAFTED, Katze } });
        await openTab(user, 'Incomplete');
        await user.click(screen.getByRole('button', { name: 'Keep Katze as is' }));

        expect(tabOf('Incomplete', 0)).toBeInTheDocument();
        expect(tabOf('Existing', 3)).toBeInTheDocument();
        expect(await screen.findByText('You already have "Katze". It is now on "Existing".')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Show "Existing"' }));
        expect(tabOf('Existing', 3)).toHaveAttribute('aria-selected', 'true');
        expect(choice('Katze').getByRole('radio', { name: 'Skip' })).toBeChecked();
    });

    it('saves only when each incomplete and not-found word is dropped, and Undo blocks the save again', async () => {
        const { user, fake } = await openSummary();

        await openTab(user, 'Incomplete');
        await user.click(screen.getByRole('button', { name: 'Drop Katze' }));
        expect(screen.getByText('Complete or drop 1 word to save.')).toBeInTheDocument();
        expect(screen.getByText('Dropped')).toBeInTheDocument();
        expect(tabOf('Incomplete', 0)).toBeInTheDocument();
        expect(tabOf('Not found', 1)).toBeInTheDocument();
        await openTab(user, 'Not found');
        await user.click(screen.getByRole('button', { name: 'Drop zorplate' }));
        expect(screen.getByText('Dropped')).toBeInTheDocument();
        expect(saveButton(2)).toBeEnabled();

        await openTab(user, 'Incomplete');
        await user.click(screen.getByRole('button', { name: 'Drop Katze' }));
        expect(saveButton(2)).toBeDisabled();
        // zorplate is dropped already: only the incomplete tab still has a tick.
        await user.click(screen.getByRole('checkbox', { name: 'Dismiss all' }));
        await user.click(saveButton(2));

        await waitFor(() => expect(fake.batchRequests).toHaveLength(1));
        expect(englishOf(fake.batchRequests[0]!.items)).toEqual([['house', 'add'], ['dog', 'skip'], ['tree', 'add']]);
    });

    it('completes a word that was not found in Add word, saves nothing there, and sends it with the batch', async () => {
        const { user, fake, router } = await openSummary();
        await openTab(user, 'Not found');
        expect(screen.getByRole('button', { name: 'Complete in Add word: zorplate' })).toBeDisabled();
        await choose(user, 'Part of speech of zorplate', 'Noun');
        await user.click(screen.getByRole('link', { name: 'Complete in Add word: zorplate' }));

        expect(await screen.findByText('This word goes back to your list. It is saved with the other words.')).toBeInTheDocument();
        expect(screen.queryByRole('combobox', { name: 'Search tags to add…' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Change word type' })).not.toBeInTheDocument();
        // The list language is German; add English.
        await user.click(screen.getByRole('button', { name: 'English' }));
        await user.click(screen.getByRole('radio', { name: 'das' }));
        await waitFor(() => expect(screen.getByLabelText(/^Singular nominative/, { selector: 'input' })).toHaveValue('zorplate'));
        await user.type(screen.getByLabelText(/^Singular\s*\*?$/, { selector: 'input' }), 'zorp');
        await user.type(screen.getByRole('textbox', { name: 'Clue' }), 'a made-up thing');
        await user.click(screen.getByRole('button', { name: 'Add to list' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/add-words'));
        expect(fake.batchRequests).toHaveLength(0);
        // Back on the same tab. The form writes a German noun with a capital letter.
        expect(await screen.findByRole('link', { name: 'Edit: Zorplate' })).toBeInTheDocument();
        expect(tabOf('Not found', 0)).toHaveAttribute('aria-selected', 'true');
        expect(tabOf('New', 2)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Ready to save' })).toBeInTheDocument();
        expect(screen.getByRole('cell', { name: 'zorp' })).toBeInTheDocument();
        expect(screen.queryByRole('combobox', { name: 'Part of speech of zorplate' })).not.toBeInTheDocument();

        // A drop keeps what the user wrote, and Undo makes the word ready again.
        await user.click(screen.getByRole('button', { name: 'Drop Zorplate' }));
        expect(screen.getByRole('cell', { name: 'zorp' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Ready to save' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Edit: zorplate' })).toBeDisabled();
        expect(screen.queryByRole('button', { name: /^Keep original/ })).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Drop zorplate' }));
        expect(screen.getByRole('button', { name: 'Ready to save' })).toBeInTheDocument();

        await openTab(user, 'Incomplete');
        await user.click(screen.getByRole('button', { name: 'Drop Katze' }));
        await user.click(saveButton(3));
        await waitFor(() => expect(fake.batchRequests).toHaveLength(1));
        const item = fake.batchRequests[0]!.items.at(-1)!;
        expect(item).toMatchObject({ partOfSpeech: 'Noun', clue: 'a made-up thing', decision: 'add' });
        expect(item).not.toHaveProperty('meaning');
        expect(item.translations.map((translation) => translation.language)).toEqual(['German', 'English']);
    });

    it('opens a completed word again with its values; Back asks only after a change', async () => {
        const { user } = await openSummary();
        const stored = JSON.parse(localStorage.getItem('ladu.intake.user-me')!) as { rows: { id: string; completed?: unknown }[] };
        stored.rows.find((row) => row.id === 'katze')!.completed = {
            partOfSpeech: 'Noun', matches: [], clue: 'purrs',
            translations: [
                { language: 'German', cases: [{ caseName: 'genderDE', word: 'die' }, { caseName: 'singularNominativDE', word: 'Katze' }] },
                { language: 'English', cases: [{ caseName: 'singularEN', word: 'cat' }] },
            ],
        };
        cleanup();
        localStorage.setItem('ladu.intake.user-me', JSON.stringify(stored));
        await open({ resolved: WORDS, drafted: DRAFTED });

        await openTab(user, 'Incomplete');
        const editKatze = async () => user.click(await screen.findByRole('link', { name: 'Edit: Katze' }));
        await editKatze();
        expect(await screen.findByRole('textbox', { name: 'Clue' })).toHaveValue('purrs');
        expect(screen.getByLabelText(/^Singular nominative/, { selector: 'input' })).toHaveValue('Katze');
        // No change: back at once.
        await user.click(screen.getByRole('button', { name: 'Back to the list' }));
        await editKatze();

        await user.type(await screen.findByRole('textbox', { name: 'Clue' }), ' a lot');
        await user.click(screen.getByRole('button', { name: 'Back to the list' }));
        await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
        await editKatze();

        expect(await screen.findByRole('textbox', { name: 'Clue' })).toHaveValue('purrs');
    });

    it('dismisses only the words of the tab of the tick', async () => {
        const { user } = await openSummary();

        await openTab(user, 'Incomplete');
        await user.click(screen.getByRole('checkbox', { name: 'Dismiss all' }));
        expect(screen.queryByRole('button', { name: 'Drop Katze' })).not.toBeInTheDocument();
        expect(screen.getByText('Not saved')).toBeInTheDocument();
        expect(tabOf('Incomplete', 0)).toBeInTheDocument();
        expect(screen.getByText('Complete or drop 1 word to save.')).toBeInTheDocument();
        await openTab(user, 'Not found');
        expect(screen.getByRole('button', { name: 'Drop zorplate' })).toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'Dismiss all' })).not.toBeChecked();
    });

    /** "Haus": the dictionary has no Estonian word for the meaning, so the draft asks Ekilex. */
    const fromEkilex = (): IntakeFakeOptions => {
        const haus = noun('Haus', 'house');
        return {
            resolved: { ...WORDS, haus: { ...haus, groups: [{ ...haus.groups[0]!, ekilexNeeded: true }] } },
            drafted: {
                ...DRAFTED,
                Haus: {
                    translations: [
                        { language: 'German', word: 'Haus', status: 'found', cases: [{ caseName: 'singularNominativDE', word: 'Haus' }] },
                        { language: 'Estonian', word: 'maja', status: 'found', cases: [{ caseName: 'singularNimetavEE', word: 'maja' }] },
                    ],
                },
            },
        };
    };
    const EKILEX = 'Ekilex gave this word for the English word, not for this meaning. Check it.';

    it('marks an Estonian word from Ekilex, and lets the user open the word in Add word before the save', async () => {
        const { user } = await openSummary(fromEkilex());

        const row = within(screen.getByRole('cell', { name: /maja/ }));
        expect(row.getByRole('button', { name: EKILEX })).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: EKILEX })).toHaveLength(1);
        await edit(user, 'Haus');

        expect(await screen.findByText('This word goes back to your list. It is saved with the other words.')).toBeInTheDocument();
        expect(screen.getAllByDisplayValue('Haus').length).toBeGreaterThan(0);
        expect(screen.getAllByDisplayValue('maja').length).toBeGreaterThan(0);
    });

    it('marks an Estonian word from Ekilex on a word that the user already has', async () => {
        const options = fromEkilex();
        options.drafted!.Haus!.matches = [owned('own-house', 'house', 'weak')];
        const { user } = await openSummary(options);
        await openTab(user, 'Existing');

        expect(card('Haus').getByRole('button', { name: EKILEX })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Edit: Haus' })).toBeInTheDocument();
    });

    it('gives the meaning of a word on a tap of its icon', async () => {
        const { user } = await openSummary();

        await user.click(screen.getByRole('button', { name: 'Meaning of Haus' }));
        expect(await screen.findByText('“house — x”')).toBeInTheDocument();
        await openTab(user, 'Incomplete');
        expect(screen.getByRole('button', { name: 'Meaning of Katze' })).toBeInTheDocument();
        await openTab(user, 'Existing');
        // One icon for both words, in the header of the card.
        expect(card('Hund').getAllByRole('button', { name: /^Meaning of/ })).toHaveLength(1);
    });

    it('gives both meanings on "Existing" when the two words differ, each with whose it is', async () => {
        const match = owned('own-dog', 'Dog', 'strong');
        const meaning = { lemma: 'dog', sense: 'a person', status: 'chosen' as const };
        const { user } = await openSummary({
            drafted: { ...DRAFTED, Hund: { matches: [{ ...match, word: { ...match.word, meaning } }] } },
        });
        await openTab(user, 'Existing');

        await user.click(card('Hund').getByRole('button', { name: 'Meaning of Hund' }));
        expect(await screen.findByText('“dog — a person”')).toBeInTheDocument();
        expect(screen.getByText('“dog — x”')).toBeInTheDocument();
    });

    it('shows the not-found words in a table with a column for each language of the list', async () => {
        const { user } = await openSummary();
        await openTab(user, 'Not found');

        const table = screen.getByRole('table');
        // The header of the button column holds the tick.
        expect(within(table).getAllByRole('columnheader').map((th) => th.textContent).filter(Boolean))
            .toEqual(['DE', 'EN', 'ES', 'Dismiss all']);
        const row = within(screen.getByTestId('summary-row'));
        expect(row.getByRole('combobox', { name: 'Part of speech of zorplate' })).toBeInTheDocument();
        expect(row.getByRole('cell', { name: 'zorplate' })).toHaveClass('font-bold');
        expect(row.getAllByRole('cell', { name: '—' })).toHaveLength(2);
        expect(row.queryByRole('button', { name: /^Meaning of/ })).not.toBeInTheDocument();
    });

    it('keeps the tick in the header of the table, to take the dismissal back', async () => {
        const { user } = await openSummary();
        await openTab(user, 'Incomplete');
        const header = () => within(screen.getAllByRole('rowgroup')[0]!);

        const columns = () => screen.getByRole('table').querySelectorAll('col').length;
        const withButtons = columns();
        await user.click(header().getByRole('checkbox', { name: 'Dismiss all' }));
        expect(screen.queryByRole('button', { name: 'Drop Katze' })).not.toBeInTheDocument();
        // The button column gives its place to the narrow header: the row has no cell of its own under it.
        expect(columns()).toBe(withButtons);
        expect(within(screen.getByTestId('summary-row')).getByRole('button', { name: 'Meaning of Katze' }).closest('td'))
            .toHaveAttribute('colspan', '2');
        await user.click(header().getByRole('checkbox', { name: 'Dismiss all' }));

        expect(screen.getByRole('button', { name: 'Drop Katze' })).toBeInTheDocument();
    });

    it('keeps the tag and the ticks after a reload', async () => {
        const first = await openSummary();
        await dismiss(first.user);
        await chooseTag(first.user, 'New tag');
        await first.user.type(screen.getByRole('textbox', { name: 'Tag name' }), 'Pasted');
        cleanup();

        await open({ resolved: WORDS, drafted: DRAFTED });

        expect(screen.getByRole('textbox', { name: 'Tag name' })).toHaveValue('Pasted');
        expect(saveButton(2)).toBeEnabled();
        await openTab(first.user, 'Incomplete');
        expect(screen.getByRole('checkbox', { name: 'Dismiss all' })).toBeChecked();
    });

    it('says what the chosen tag option does', async () => {
        const { user } = await openSummary();

        // The hint is an icon; its name is the hint. With no tag, the main button is off.
        expect(screen.getByRole('button', { name: 'The words are saved with no tag.' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'No tag' })).toBeDisabled();
        // A new tag has no hint: its name field and visibility say it.
        await chooseTag(user, 'New tag');
        expect(screen.queryByRole('button', { name: /^The words are/ })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Visibility: Private' })).toBeInTheDocument();
        await chooseTag(user, 'Existing tag');
        expect(screen.getByRole('button', { name: 'The words are added to one of your tags.' })).toBeInTheDocument();
    });

    it('saves the words to add, sends the skipped ones that the user has for the tag, and opens the new tag', async () => {
        const { user, fake, router } = await openSummary();
        await dismiss(user);
        await chooseTag(user, 'New tag');
        expect(saveButton(2)).toBeDisabled(); // no name yet
        await user.type(screen.getByRole('textbox', { name: 'Tag name' }), 'Pasted');
        await user.click(saveButton(2));

        await waitFor(() => expect(router.state.location.pathname).toBe('/tag/tag-new'));
        const [body] = fake.batchRequests;
        expect(body!.tag).toEqual({ label: 'Pasted', visibility: 'Private' });
        expect(body!.linkMatches).toBe(true);
        // Haus and Baum are added, Hund is sent for the tag; Heim, Katze and zorplate are not sent.
        expect(englishOf(body!.items)).toEqual([['house', 'add'], ['dog', 'skip'], ['tree', 'add']]);
        expect(localStorage.getItem('ladu.intake.user-me')).toBeNull();
    });

    it('takes the choice of the user, saves with no tag, and opens the word list', async () => {
        const { user, fake, router } = await openSummary();
        await dismiss(user);
        await openTab(user, 'Existing');
        await user.click(choice('Hund').getByRole('radio', { name: 'Add' }));
        await user.click(choice('Baum').getByRole('radio', { name: 'Skip' }));
        await user.click(saveButton(2));

        await waitFor(() => expect(router.state.location.pathname).toBe('/words'));
        expect(fake.batchRequests[0]).not.toHaveProperty('tag');
        expect(fake.batchRequests[0]).not.toHaveProperty('linkMatches');
        expect(englishOf(fake.batchRequests[0]!.items)).toEqual([['house', 'add'], ['dog', 'add'], ['tree', 'skip']]);
    });

    it('puts an existing tag on the words, with no "create" row in its search', async () => {
        const { user, fake } = await openSummary();
        await dismiss(user);
        await chooseTag(user, 'Existing tag');
        const search = screen.getByRole('combobox', { name: 'Search tags to add…' });
        await user.type(search, 'Min');
        expect(screen.queryByRole('button', { name: /Create new tag/ })).not.toBeInTheDocument();
        await user.click(await screen.findByRole('option', { name: /Mine/ }));
        // The tick is in the menu of the split button.
        await user.click(screen.getByRole('button', { name: 'Tag' }));
        await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Add the tag to the words you already have' }));
        await user.keyboard('{Escape}');
        await user.click(saveButton(2));

        await waitFor(() => expect(fake.batchRequests).toHaveLength(1));
        expect(fake.batchRequests[0]).toMatchObject({ tag: { id: 'tag-mine' }, linkMatches: false });
    });

    it('keeps the summary when the save fails, and shows a used tag name under its field', async () => {
        const { user, router } = await openSummary({
            saveFailure: { status: 409, message: 'You already have a tag with this label.' },
        });
        await dismiss(user);
        await chooseTag(user, 'New tag');
        await user.type(screen.getByRole('textbox', { name: 'Tag name' }), 'Mine');
        await user.click(saveButton(2));

        // Under the field (and in the error toast).
        await waitFor(() => expect(screen.getByRole('textbox', { name: 'Tag name' })).toHaveAttribute('aria-invalid', 'true'));
        expect(screen.getAllByText("You already have a tag with this label.").length).toBeGreaterThan(0);
        expect(router.state.location.pathname).toBe('/add-words');
        expect(saveButton(2)).toBeEnabled();
        expect(localStorage.getItem('ladu.intake.user-me')).not.toBeNull();
    });

    const stored = (id: string, forms: Record<string, [string, string]>) => ({
        id, partOfSpeech: PartOfSpeech.noun,
        translations: Object.entries(forms).map(([language, [caseName, word]]) => ({ id: `${id}-${language}`, language: language as Lang, cases: [{ caseName, word }] })),
    });
    const previews: unknown[] = [];
    /** The draft preview: the own word "own-dog" (its English has practice history) and the draft of the request. */
    const previewHandler = () => http.post('*/api/words/merge-preview', async ({ request }) => {
        const body = (await request.json()) as DraftMergeBody;
        previews.push(body);
        const own = stored(body.a, { English: ['singularEN', 'Dog'], German: ['singularNominativDE', 'Hund'] });
        const word = (extra: object) => ({ clue: null, tags: [], origin: null, practice: {}, ...extra });
        return HttpResponse.json({
            keptId: body.a,
            tags: [],
            words: {
                a: word({ ...own, practice: { [`${body.a}-English`]: { knowledge: 80, lastPracticed: null, modifier: null } } }),
                b: word({ id: 'draft', partOfSpeech: PartOfSpeech.noun, translations: body.draft.translations.map((tr) => ({ ...tr, id: `draft-${tr.language}` })) }),
            },
        });
    });

    it.each([
        ['My version', 'Use mine'],
        ['New version', 'Use new'],
    ])('merges every word the user has with "%s" from the menu of "Set all to"', async (option, pressed) => {
        const { user, fake } = await openSummary();
        server.use(previewHandler());
        await dismiss(user);
        await openTab(user, 'Existing');

        await user.click(screen.getByRole('button', { name: 'More merge options' }));
        await user.click(await screen.findByRole('menuitem', { name: option }));

        for (const word of ['Hund', 'Baum']) {
            await waitFor(() => expect(card(word).getByRole('button', { name: pressed })).toHaveAttribute('aria-pressed', 'true'));
        }
        expect(screen.queryByText(/^Choose how to merge/)).not.toBeInTheDocument();
        expect(fake.batchRequests).toHaveLength(0);
    });

    it('resolves a merge in the card before the save, and confirms when it deletes practice history', async () => {
        const { user, fake } = await openSummary();
        server.use(previewHandler());
        await dismiss(user);
        await openTab(user, 'Existing');
        await user.click(choice('Hund').getByRole('radio', { name: 'Merge' }));
        expect(screen.getByText('Choose how to merge 1 word to save.')).toBeInTheDocument();
        expect(saveButton(3)).toBeDisabled();

        await user.click(card('Hund').getByRole('button', { name: 'Use new' }));
        await waitFor(() => expect(saveButton(3)).toBeEnabled());
        expect(previews.at(-1)).toMatchObject({ a: 'own-dog', draft: { partOfSpeech: 'Noun' } });
        await user.click(saveButton(3));

        // "Use new" drops the own English, which has practice history.
        const dialog = within(await screen.findByRole('alertdialog'));
        expect(dialog.getByText('Your practice history of 1 translation will be deleted.')).toBeInTheDocument();
        expect(fake.batchRequests).toHaveLength(0);
        await user.click(dialog.getByRole('button', { name: 'Save and merge' }));

        await waitFor(() => expect(fake.batchRequests).toHaveLength(1));
        expect(fake.batchRequests[0]!.items.find((item) => item.decision === 'merge')).toMatchObject({
            mergeWith: 'own-dog',
            merge: { languages: { English: 'b', German: 'b', Spanish: 'b' } },
        });
    });

    it('keeps "Use mine" without a confirm, and removes a merge that the server refuses', async () => {
        const { user, fake } = await openSummary({ saveFailure: { status: 400, message: 'Item 1: Invalid merge choice' } });
        server.use(previewHandler());
        await dismiss(user);
        await openTab(user, 'Existing');
        await user.click(choice('Hund').getByRole('radio', { name: 'Merge' }));
        await user.click(card('Hund').getByRole('button', { name: 'Use mine' }));
        await waitFor(() => expect(saveButton(3)).toBeEnabled());
        await user.click(saveButton(3));

        expect(await screen.findByText('Could not merge one of your words. Choose its merge again.')).toBeInTheDocument();
        expect(fake.batchRequests[0]!.items[1]).toMatchObject({ decision: 'merge', merge: { languages: { English: 'a', German: 'a', Spanish: 'b' } } });
        expect(saveButton(3)).toBeDisabled();
    });

    it('lets one row only merge into a word', async () => {
        const sameOwn: IntakeFakeOptions['drafted'] = { ...DRAFTED, Baum: { matches: [owned('own-dog', 'Dog', 'weak')] } };
        const { user } = await openSummary({ drafted: sameOwn });
        await openTab(user, 'Existing');
        await user.click(within(screen.getByText('Set all to:').closest('li')!).getByRole('button', { name: 'Merge' }));

        expect(choice('Hund').getByRole('radio', { name: 'Merge' })).toBeChecked();
        expect(choice('Baum').getByRole('radio', { name: 'Skip' })).toBeChecked();
        expect(choice('Baum').getByRole('radio', { name: 'Merge' })).toHaveAttribute('aria-disabled', 'true');
        expect(screen.getByText('Another word of this list merges into this word.')).toBeInTheDocument();
    });

    it('takes the choices of the merge screen back to the list', async () => {
        const { user, router, fake } = await openSummary();
        server.use(previewHandler());
        await dismiss(user);
        await openTab(user, 'Existing');
        await user.click(choice('Hund').getByRole('radio', { name: 'Merge' }));
        await user.click(card('Hund').getByRole('link', { name: 'Manual merge' }));
        await user.click(await screen.findByRole('button', { name: 'Save choices' }));

        await waitFor(() => expect(router.state.location.pathname).toBe('/add-words'));
        expect(await screen.findByRole('link', { name: 'Merged manually' })).toBeInTheDocument();
        await waitFor(() => expect(saveButton(3)).toBeEnabled());
        await user.click(saveButton(3));
        await waitFor(() => expect(fake.batchRequests).toHaveLength(1));
        expect(fake.batchRequests[0]!.items[1]).toMatchObject({ decision: 'merge', mergeWith: 'own-dog' });
    });

    it('goes back and forward from the list of steps while nothing changed', async () => {
        const { user, fake } = await openSummary();
        const steps = within(screen.getByRole('list', { name: 'Steps' }));

        await user.click(steps.getByRole('button', { name: 'Input' }));
        expect(wordBoxes()).toEqual(['haus', 'heim', 'hund', 'baum', 'katze', 'zorplate']);
        await user.click(steps.getByRole('button', { name: 'Summary' }));
        expect(screen.getByRole('heading', { name: 'Summary' })).toBeInTheDocument();
        expect(fake.draftRequests).toHaveLength(1);

        // A change on the first stage: the later ones are passed with their buttons again.
        await user.click(steps.getByRole('button', { name: 'Input' }));
        await user.type(textBox(), ', maus');
        expect(steps.queryByRole('button')).not.toBeInTheDocument();
    });

    it('says what the tag needs before it says what the words need', async () => {
        const { user } = await openSummary();
        expect(screen.getByText('Complete or drop 2 words to save.')).toBeInTheDocument();

        await chooseTag(user, 'Existing tag');
        expect(screen.getByText('Choose a tag to save.')).toBeInTheDocument();
        await chooseTag(user, 'New tag');
        expect(screen.getByText('Name the new tag to save.')).toBeInTheDocument();
        expect(screen.queryByText('Complete or drop 2 words to save.')).not.toBeInTheDocument();
        await user.type(screen.getByRole('textbox', { name: 'Tag name' }), 'Pasted');

        expect(screen.queryByText('Name the new tag to save.')).not.toBeInTheDocument();
        expect(screen.getByText('Complete or drop 2 words to save.')).toBeInTheDocument();
    });

    it('cannot save when no word is left to add', async () => {
        const { user } = await open({ resolved: WORDS, drafted: DRAFTED });
        await user.type(textBox(), 'hund');
        await user.click(findButton());
        await user.click(await screen.findByRole('button', { name: 'Next' }));
        await user.click(await screen.findByRole('button', { name: 'Build words' }));

        expect(await screen.findByRole('button', { name: 'Save 0 words' })).toBeDisabled();
    });
});

describe('AddWordsPage — a word that came through a form', () => {
    const HOUSE: IntakeFakeOptions['resolved'] = {
        'häuser': {
            status: 'found', partsOfSpeech: ['Noun'], partOfSpeech: 'Noun', chosen: 'Noun|house|abode',
            confidence: 'sure', confidenceByPartOfSpeech: { Noun: 'sure' },
            groups: [{
                id: 'Noun|house|abode', partOfSpeech: 'Noun', lemma: 'house', sense: 'abode', senseCount: 1,
                source: { word: 'Haus', gender: 'das' }, fromForm: 'Häuser',
                words: { English: [{ word: 'house' }], Spanish: [{ word: 'casa', gender: 'la' }] },
            }],
        },
    };

    /** The list-language cell reads the form (grey, not for a screen reader), the word and "from …". */
    const expectOrigin = (cell: HTMLElement) => {
        expect(cell).toHaveTextContent(/Häuser →.*Haus from “Häuser”/);
        expect(within(cell).getByText('Häuser →')).toHaveAttribute('aria-hidden', 'true');
    };

    it('shows "form → word" on the meaning and summary stages, and saves the base form', async () => {
        const { user, fake } = await open({ resolved: HOUSE });
        await user.type(textBox(), 'Häuser');
        await user.click(findButton());
        await user.click(await screen.findByRole('button', { name: 'Next' }));
        await screen.findByRole('heading', { name: 'Check the meaning' });
        expectOrigin(screen.getByRole('cell', { name: /Haus ?from/ }));

        await user.click(screen.getByRole('button', { name: 'Build words' }));
        await screen.findByRole('heading', { name: 'Summary' });
        expectOrigin(screen.getByRole('cell', { name: /Haus ?from/ }));
        expect(screen.getByRole('cell', { name: 'house' })).not.toHaveTextContent('→');

        await user.click(screen.getByRole('button', { name: 'Save 1 word' }));
        await waitFor(() => expect(fake.batchRequests).toHaveLength(1));
        expect(fake.draftRequests[0]![0]!.picks[0]).toMatchObject({ language: 'German', word: 'Haus' });
        expect(JSON.stringify(fake.batchRequests[0])).not.toContain('Häuser');
    });
});

describe('AddWordsPage — text mode', () => {
    const ROWS = [
        extractRow('write', { context: 'She wrote a letter.' }, ['wrote', 'writes']),
        extractRow('house', { context: 'The house is old.', count: 3 }),
        extractRow('the', { id: 'form:the', group: 'common', candidates: [] }),
    ];
    const openText = (options: IntakeFakeOptions = {}) => open({ extractRows: ROWS, ...options }, SESSION, 'text');
    const pasteBox = () => screen.getByRole('textbox', { name: 'Text' });

    it('has a link from each page to the other one', async () => {
        const { user } = await open();
        expect(screen.getByRole('combobox', { name: 'Part of speech' })).toBeInTheDocument();
        expect(screen.queryByRole('radio', { name: 'Text' })).not.toBeInTheDocument();

        await user.click(screen.getByRole('link', { name: 'Paste a text instead' }));
        expect(await screen.findByRole('heading', { name: 'Add all words from a text' })).toBeInTheDocument();

        await user.click(screen.getByRole('link', { name: 'Paste a word list instead' }));
        expect(await screen.findByRole('heading', { name: 'Add all words from a list' })).toBeInTheDocument();
    });

    it('shows a text box with a counter instead of the part-of-speech select', async () => {
        const { user } = await openText();

        expect(screen.queryByRole('combobox', { name: 'Part of speech' })).not.toBeInTheDocument();
        expect(screen.getByText('0 / 3,000 characters')).toBeInTheDocument();
        await user.type(pasteBox(), 'She wrote');
        expect(screen.getByText('9 / 3,000 characters')).toBeInTheDocument();
        expect(autoButton()).toBeEnabled();
    });

    it('turns "Get words automatically" off for a text over 3,000 characters or only white space', async () => {
        const { user } = await openText();

        await user.type(pasteBox(), '   ');
        expect(autoButton()).toBeDisabled();

        await user.clear(pasteBox());
        await user.click(pasteBox());
        await user.paste('a'.repeat(3001));
        expect(screen.getByText('The text is too long. Remove 1 character.')).toBeInTheDocument();
        expect(autoButton()).toBeDisabled();
    });

    it('sends the text to extract, shows the new words ticked, and looks up one item for each base form', async () => {
        const { user, fake } = await open({ extractRows: ROWS, resolved: { write: foundWord('Verb'), house: foundWord('Noun') } }, SESSION, 'text');
        await user.type(pasteBox(), 'She wrote a letter. The house is old.');
        await user.click(autoButton());
        await throughSteps(user, 'Choose words');

        await screen.findByRole('heading', { name: 'Choose words' });
        expect(fake.extractRequests).toEqual([{ language: 'German', text: 'She wrote a letter. The house is old.' }]);
        expect(screen.getAllByTestId('choose-row')).toHaveLength(2);
        expect(screen.getByRole('checkbox', { name: 'write' })).toBeChecked();
        expect(screen.getByText('wrote, writes')).toBeInTheDocument();
        expect(screen.getByText('×3')).toBeInTheDocument();
        expect(screen.queryByText('the')).not.toBeInTheDocument();

        await user.click(screen.getByRole('checkbox', { name: 'house' }));
        await user.click(screen.getByRole('button', { name: 'Look up 1 word' }));

        await screen.findByRole('heading', { name: 'Check the part of speech' });
        // The first lookup was the automatic run's.
        expect(fake.resolveRequests).toHaveLength(2);
        expect(fake.resolveRequests.at(-1)).toEqual({
            language: 'German',
            targetLanguages: ['English', 'Spanish'],
            items: [{ text: 'write', context: 'She wrote a letter.', baseForm: true }],
        });
    });

    it('shows "Choose words" in the step list only in text mode, and goes back to it from the next stage', async () => {
        const { user } = await open({ extractRows: ROWS, resolved: { write: foundWord('Verb'), house: foundWord('Noun') } });
        const steps = () => within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem').map((step) => step.textContent);
        expect(steps()).not.toContain('2Choose words');

        await user.click(screen.getByRole('link', { name: 'Paste a text instead' }));
        await screen.findByRole('heading', { name: 'Add all words from a text' });
        // The Input view of the text page has no step list.
        expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument();

        await user.type(pasteBox(), 'She wrote a letter.');
        await user.click(autoButton());
        await throughSteps(user);
        expect(steps()).toEqual(['1Input', '2Choose words', '3Part of speech', '4Meaning', '5Summary']);
        expect(currentStep()).toHaveTextContent('Choose words');
        await screen.findByRole('heading', { name: 'Choose words' });
        await user.click(screen.getByRole('button', { name: /^Look up/ }));
        await screen.findByRole('heading', { name: 'Check the part of speech' });
        await user.click(screen.getByRole('button', { name: 'Back' }));

        expect(await screen.findByRole('heading', { name: 'Choose words' })).toBeInTheDocument();
    });

    describe('"Go through the steps" in the caret of the input button', () => {
        const byHand = async (user: ReturnType<typeof userEvent.setup>) => {
            await user.click(screen.getByRole('button', { name: 'More ways to get words' }));
            await user.click(await screen.findByRole('menuitem', { name: 'Go through the steps' }));
        };

        it('only finds the words, and opens "Choose words" with the step list', async () => {
            const { user, fake } = await openText();
            await user.type(pasteBox(), 'She wrote a letter.');
            await byHand(user);

            expect(await screen.findByRole('heading', { name: 'Choose words' })).toBeInTheDocument();
            expect(fake.calls).toEqual(['extract']);
            // Back on stage 1, the step list is still there.
            await user.click(stepButton('Input'));
            expect(screen.getByRole('list', { name: 'Steps' })).toBeInTheDocument();
        });

        it('keeps the text after a failure, and "Try again" takes the same path', async () => {
            const { user, fake } = await openText();
            fake.failNext('extract');
            await user.type(pasteBox(), 'She wrote a letter.');
            await byHand(user);

            expect(await screen.findByRole('alert')).toHaveTextContent('Ladu could not finish. Nothing changed.');
            expect(pasteBox()).toHaveValue('She wrote a letter.');
            await user.click(screen.getByRole('button', { name: 'Try again' }));

            expect(await screen.findByRole('heading', { name: 'Choose words' })).toBeInTheDocument();
            expect(fake.resolveRequests).toEqual([]);
        });
    });

    describe('the automatic run of "Get words automatically"', () => {
        /** A found word whose source is the word itself, with an English word (the fake answers `drafts` by the source). */
        const own = (word: string, base: ReturnType<typeof foundWord>) => {
            const group = { ...base.groups[0]!, id: `${base.partOfSpeech}|${word}|x`, lemma: word, source: { word }, words: { English: [{ word: `${word}-en` }] } };
            return { ...base, groups: [group], chosen: group.id };
        };
        const doubtful = { ...foundWord('Verb'), confidence: 'check' as const, confidenceByPartOfSpeech: { Verb: 'check' as const } };
        // "zorp" is new in the text, but the lookup does not find it.
        const RUN_ROWS = [...ROWS, extractRow('zorp', { context: 'A zorp.' })];
        const RUN_RESOLVED = { write: own('write', doubtful), house: own('house', foundWord('Noun')) };
        const TEXT = 'She wrote a letter. The house is old. A zorp.';
        const stored = () => JSON.parse(localStorage.getItem('ladu.intake.text.user-me') ?? 'null');
        /** The user has "house" (a strong match): the save skips it. */
        const HAVE_HOUSE: IntakeFakeOptions['drafted'] = {
            house: {
                matches: [{
                    word: { id: 'own-house', partOfSpeech: PartOfSpeech.noun, forms: { [Lang.DE]: 'Haus' }, meaning: null },
                    strength: 'strong', matchedLanguages: [Lang.DE],
                }],
            },
        };

        async function find(options: IntakeFakeOptions = {}) {
            const app = await openText({ extractRows: RUN_ROWS, resolved: RUN_RESOLVED, ...options });
            await app.user.type(pasteBox(), TEXT);
            await app.user.click(autoButton());
            return app;
        }

        it('finds the words, looks them up and builds them, in this order, and shows the counts', async () => {
            const { fake } = await find();

            await result();
            expect(countOf('new words')).toBe('2');
            expect(fake.calls).toEqual(['extract', 'resolve', 'drafts']);
            expect(fake.extractRequests).toEqual([{ language: 'German', text: TEXT }]);
            expect(fake.resolveRequests).toEqual([{
                language: 'German',
                targetLanguages: ['English', 'Spanish'],
                items: [
                    { text: 'write', context: 'She wrote a letter.', baseForm: true },
                    { text: 'house', context: 'The house is old.', baseForm: true },
                    { text: 'zorp', context: 'A zorp.', baseForm: true },
                ],
            }]);
            expect(fake.draftRequests).toHaveLength(1);
            expect(fake.draftRequests[0]!.map((item) => item.partOfSpeech)).toEqual(['Verb', 'Noun']);
            const [toAdd] = screen.getByTestId('auto-counts').children;
            expect(toAdd).toHaveTextContent('Noun 1');
            expect(toAdd).toHaveTextContent('Verb 1');
            // "write" was doubtful: the run chose its meaning.
            expect(countOf('guessed meaning')).toBe('1');
            expect(screen.getByText('This word has more than one possible meaning.')).toBeInTheDocument();
            expect(countOf('discarded word')).toBe('1');
            expect(screen.getByText('Go through the steps to add them.')).toBeInTheDocument();
            expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument();
        });

        it('fills one bar for the whole run and counts the words; with Estonian it warns, before and during the run', async () => {
            const many = Array.from({ length: 60 }, (_, i) => `w${i}`);
            const resolved = Object.fromEntries(many.map((word) => {
                const found = own(word, foundWord('Noun'));
                return [word, { ...found, groups: [{ ...found.groups[0]!, ekilexNeeded: true as const }] }];
            }));
            const app = await open(
                { extractRows: many.map((word) => extractRow(word)), resolved, draftWait: 30 },
                { ...SESSION, languages: ['German', 'English', 'Estonian'] },
                'text',
            );
            await app.user.click(pasteBox());
            await app.user.paste(many.join(' '));
            const slow = 'Estonian can make this slower, because Ladu also asks an online dictionary.';
            expect(screen.getByText(slow)).toBeInTheDocument();
            await app.user.click(autoButton());

            // After the first group of 25: the share of finding and looking up (30%), and 25 of 60 of building (70%).
            const loading = await screen.findByRole('status', { name: 'Building words: 25 of 60' });
            expect(within(loading).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '59');
            expect(within(loading).getByText(slow)).toBeInTheDocument();
            expect(await result()).toBeInTheDocument();
            expect(app.fake.draftRequests.map((items) => items.length)).toEqual([25, 25, 10]);
        });

        it('says which part runs, and the text cannot change meanwhile', async () => {
            await find({ wait: 200 });

            expect(await screen.findByText('Looking up meanings…')).toHaveAttribute('role', 'status');
            expect(pasteBox()).toBeDisabled();
            expect(await result()).toBeInTheDocument();
        });

        it('changes nothing when a call fails, and "Try again" runs again from the start', async () => {
            const app = await openText({ extractRows: RUN_ROWS, resolved: RUN_RESOLVED });
            app.fake.failNext('drafts');
            await app.user.type(pasteBox(), TEXT);
            await app.user.click(autoButton());

            const alert = await screen.findByRole('alert');
            expect(alert).toHaveTextContent('Ladu could not finish. Nothing changed.');
            expect(pasteBox()).toHaveValue(TEXT);
            expect(stored()).toMatchObject({ stage: 'paste', rows: [] });
            expect(stored()).not.toHaveProperty('view');
            expect(stored()).not.toHaveProperty('extract');

            await app.user.click(within(alert).getByRole('button', { name: 'Try again' }));

            expect(await result()).toBeInTheDocument();
            expect(app.fake.extractRequests).toHaveLength(2);
        });

        it('says so when Ladu found no word to add', async () => {
            const { user } = await openText({ extractRows: [] });
            await user.type(pasteBox(), 'Und.');
            await user.click(autoButton());

            expect(await screen.findByText('Ladu found no words to add automatically.')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Save 0 words' })).toBeDisabled();
            await throughSteps(user, 'Choose words');
            expect(await screen.findByText('No words found in this text.')).toBeInTheDocument();
        });

        it('opens "Choose words" with the step list from "Go through the steps", and the later stages stay reached', async () => {
            const { user } = await find();
            await throughSteps(user);

            expect(await screen.findByRole('heading', { name: 'Choose words' })).toBeInTheDocument();
            expect(currentStep()).toHaveTextContent('Choose words');
            await user.click(stepButton('Summary'));
            expect(await screen.findByRole('heading', { name: 'Summary' })).toBeInTheDocument();
        });

        it('shows the stored result again after a reload, with no call', async () => {
            await find();
            await result();
            await waitFor(() => expect(stored()).toMatchObject({ view: 'auto', stage: 'summary' }));
            cleanup();

            const { fake } = await openText();

            await result();
            expect(countOf('new words')).toBe('2');
            expect(fake.calls).toEqual([]);
        });

        it('marks each word to save with its part of speech and a guess with a dashed line, and leaves the others plain', async () => {
            await find();
            await result();

            const panel = within(screen.getByTestId('text-panel'));
            const wrote = panel.getByRole('button', { name: 'wrote, Verb, Guess' });
            expect(wrote).toHaveAttribute('tabindex', '0');
            expect(panel.getByRole('button', { name: 'house, Noun' })).toBeInTheDocument();
            // "zorp" is discarded; "the" is common: text only.
            expect(panel.getByRole('button', { name: 'zorp, Discarded' })).toBeInTheDocument();
            expect(panel.queryByRole('button', { name: /^The/ })).not.toBeInTheDocument();
            expect(within(screen.getByRole('list', { name: 'Colours of the parts of speech' })).getAllByRole('listitem').map((item) => item.textContent))
                .toEqual(['Noun', 'Verb', 'Discarded', 'Guess']);
        });

        it('shows the base form, the part of speech, the words and the meaning of a tapped word, and marks the meaning of a guess', async () => {
            const { user } = await find();
            await result();

            await user.click(within(screen.getByTestId('text-panel')).getByRole('button', { name: 'wrote, Verb, Guess' }));

            const base = await screen.findByText('write', { selector: 'strong' });
            const tooltip = base.parentElement!.parentElement!;
            expect(tooltip).toHaveTextContent('Verb');
            // The languages are flags; the words come with "(more)".
            const english = within(tooltip).getByRole('img', { name: 'English' }).parentElement!;
            expect(english).not.toHaveTextContent('write-en');
            await user.click(within(tooltip).getByRole('button', { name: '(more)' }));
            expect(english).toHaveTextContent('write-en');
            await user.click(within(tooltip).getByRole('button', { name: '(less)' }));
            expect(english).not.toHaveTextContent('write-en');
            // A guess: its meaning has the dashed line.
            expect(within(tooltip).getByText(/^“.+”$/)).toHaveClass('border-dashed');
        });

        it('saves the words to add, sends a word that the user has for the tag, and opens the new tag', async () => {
            server.use(
                ...makeTagHandlers({ callerId: SESSION.id }).handlers,
                ...makeWordHandlers({ callerId: SESSION.id }).handlers,
            );
            const { user, fake, router } = await find({ drafted: HAVE_HOUSE });
            await result();
            expect(countOf('new word')).toBe('1');
            expect(countOf('word you already have')).toBe('1');
            expect(screen.getByText('Ladu skips them.')).toBeInTheDocument();

            await chooseTag(user, 'New tag');
            expect(screen.getByText('Ladu skips them and adds the tag to them.')).toBeInTheDocument();
            await user.type(screen.getByRole('textbox', { name: 'Tag name' }), 'Pasted');
            await user.click(screen.getByRole('button', { name: 'Save 1 word' }));

            await waitFor(() => expect(router.state.location.pathname).toBe('/tag/tag-new'));
            const [body] = fake.batchRequests;
            expect(body!.tag).toEqual({ label: 'Pasted', visibility: 'Private' });
            expect(body!.linkMatches).toBe(true);
            expect(body!.items.map((item) => [item.partOfSpeech, item.decision])).toEqual([['Verb', 'add'], ['Noun', 'skip']]);
        });

        it('asks before a save that deletes practice history, as the summary does', async () => {
            const first = await find({ drafted: HAVE_HOUSE });
            await result();
            await waitFor(() => expect(stored()).toMatchObject({ view: 'auto' }));
            // The user chose a merge on the summary before: it deletes the history of 1 translation.
            const state = stored();
            state.rows = state.rows.map((row: { id: string }) => (row.id === 'house'
                ? { ...row, decision: 'merge', merge: { matchId: 'own-house', kind: 'mine', choices: { languages: {} }, historyLost: 1 } }
                : row));
            localStorage.setItem('ladu.intake.text.user-me', JSON.stringify(state));
            first.unmount();
            cleanup();

            const { user, fake } = await openText();
            await result();
            await user.click(screen.getByRole('button', { name: 'Save 2 words' }));

            const dialog = within(await screen.findByRole('alertdialog'));
            expect(dialog.getByText('Your practice history of 1 translation will be deleted.')).toBeInTheDocument();
            expect(fake.batchRequests).toHaveLength(0);
        });

        it('stays on the result when the save fails', async () => {
            const { user } = await find({ saveFailure: { status: 500, message: 'Internal server error' } });
            await result();

            await user.click(screen.getByRole('button', { name: 'Save 2 words' }));

            expect(await screen.findByText('Could not save your words.')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Go through the steps' })).toBeInTheDocument();
            expect(countOf('new words')).toBe('2');
        });

        it('goes back to the Input view with the edit button, and keeps the text', async () => {
            const { user } = await find();
            await result();

            await user.click(screen.getByRole('button', { name: 'Edit' }));

            expect(autoButton()).toBeEnabled();
            expect(pasteBox()).not.toHaveValue('');
            expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument();
        });

        it('"Back to summary" returns to the result with no new run, only while the input is as before', async () => {
            const { user, fake } = await find();
            await result();
            await user.click(screen.getByRole('button', { name: 'Edit' }));

            await user.type(pasteBox(), 'x');
            expect(screen.queryByRole('button', { name: 'Back to summary' })).not.toBeInTheDocument();
            await user.type(pasteBox(), '{Backspace}');
            await user.click(screen.getByRole('button', { name: 'Back to summary' }));

            expect(await result()).toBeInTheDocument();
            expect(fake.extractRequests).toHaveLength(1);
        });

        it('shows the loading screen while the run works', async () => {
            await find({ wait: 200 });

            expect(await screen.findByRole('progressbar')).toBeInTheDocument();
            await result();
            expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
        });

        it('marks the discarded words, and the existing words with "Show existing words", each with its pop-up', async () => {
            const tree = extractRow('tree', {
                group: 'owned',
                candidates: [{
                    lemma: 'tree', partsOfSpeech: ['Noun'], rank: 1, owned: true,
                    own: { id: 'own-tree', partOfSpeech: PartOfSpeech.noun, forms: { [Lang.DE]: 'tree', [Lang.EN]: 'tree-en' }, meaning: null },
                }],
            });
            const name = extractRow('Zzq', { id: 'form:zzq', group: 'not-found', candidates: [] });
            const { user } = await openText({ extractRows: [...RUN_ROWS, tree, name], resolved: RUN_RESOLVED });
            await user.type(pasteBox(), `${TEXT} A tree. Zzq.`);
            await user.click(autoButton());
            await result();
            const panel = within(screen.getByTestId('text-panel'));
            expect(panel.queryByRole('button', { name: /tree/ })).not.toBeInTheDocument();
            await user.click(screen.getByRole('checkbox', { name: 'Show existing words' }));

            await user.click(panel.getByRole('button', { name: 'tree, Existing' }));
            const own = await screen.findByRole('dialog', { name: 'tree' });
            await user.click(within(own).getByRole('button', { name: '(more)' }));
            expect(own).toHaveTextContent('tree-en');
            await user.keyboard('{Escape}');

            // Not in the dictionary at all, against found as a base form with no meaning.
            await user.click(panel.getByRole('button', { name: 'Zzq, Discarded' }));
            expect(await screen.findByText('No part of speech found.')).toBeInTheDocument();
            await user.keyboard('{Escape}');
            await user.click(panel.getByRole('button', { name: 'zorp, Discarded' }));
            expect(await screen.findByText('No meaning found.')).toBeInTheDocument();
            expect(countOf('discarded words')).toBe('2');
        });

        it('says on the "Discarded words" card how many new words are over the limit', async () => {
            const many = Array.from({ length: 252 }, (_, i) => extractRow(`word${String(i).padStart(3, '0')}`, { count: 260 - i }));
            const { user } = await openText({ extractRows: many, resolved: { word000: own('word000', foundWord('Noun')) } });
            await user.type(pasteBox(), 'Many words.');
            await user.click(autoButton());
            await result();

            const line = screen.getByText('And 2 more new words are over the limit of 250. Go through the steps to choose them.');
            expect(line.closest('.stat-card')).toHaveTextContent('discarded words');
            expect(screen.queryByText('Go through the steps to add them.')).not.toBeInTheDocument();
        });

        it('puts the counts before the text on a phone', async () => {
            mockMobileViewport();
            await find();
            await result();

            const counts = screen.getByTestId('auto-counts');
            expect(counts.compareDocumentPosition(screen.getByTestId('text-panel')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });
    });

    it('keeps the list and the text apart: each page has its own stored state', async () => {
        localStorage.setItem('ladu.intake.user-me', JSON.stringify({
            v: 1, stage: 'paste', text: 'Haus', language: 'German', listPartOfSpeech: 'Auto', targetLanguages: ['English'],
            rows: [], tag: { kind: 'none', label: '', visibility: 'Private' }, linkMatches: true,
            dismissIncomplete: false, dismissNotFound: false, savedAt: Date.now(),
        }));
        // A state without `mode` is a list.
        const first = await open();
        expect(textBox()).toBeInTheDocument();
        expect(first.container.ownerDocument.querySelector('[data-word="Haus"], [title*="Haus"]') ?? screen.getByText('Haus')).toBeTruthy();
        cleanup();

        const { user } = await open({ extractRows: ROWS }, SESSION, 'text');
        expect(pasteBox()).toHaveValue('');
        await user.type(pasteBox(), 'She wrote');

        await waitFor(() => expect(localStorage.getItem('ladu.intake.text.user-me')).not.toBeNull());
        expect(JSON.parse(localStorage.getItem('ladu.intake.user-me')!).text).toBe('Haus');
    });
});

describe('AddWordsPage — "Choose words", complete', () => {
    const tabName = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });
    const ambiguous = extractRow('saw', {
        id: 'form:saw',
        context: 'I saw it.',
        candidates: [
            { lemma: 'see', partsOfSpeech: ['Verb'], rank: 60, owned: false },
            { lemma: 'saw', partsOfSpeech: ['Noun'], rank: 700, owned: true },
        ],
    }, ['saw']);
    const ROWS = [
        extractRow('write', {}, ['wrote', 'writes']),
        ambiguous,
        extractRow('house', { group: 'owned', candidates: [{ lemma: 'house', partsOfSpeech: ['Noun'], rank: 100, owned: true }] }),
        extractRow('the', { id: 'form:the', group: 'common', candidates: [] }, ['the']),
        extractRow('Zzqname', { id: 'form:zzqname', group: 'not-found', candidates: [] }, ['Zzqname']),
    ];

    async function toChoose(options: IntakeFakeOptions = {}) {
        const app = await open({ extractRows: ROWS, ...options }, SESSION, 'text');
        await app.user.type(screen.getByRole('textbox', { name: 'Text' }), 'She wrote. I saw it.');
        await app.user.click(autoButton());
        // "Get words automatically" runs the automatic path: the steps start from its result.
        await throughSteps(app.user, 'Choose words');
        await screen.findByRole('heading', { name: 'Choose words' });
        return app;
    }

    it('has the four tabs with counts, opens New, and does not tick the other groups', async () => {
        const { user } = await toChoose();

        expect(tabName('New')).toHaveTextContent('New (2)');
        expect(tabName('New')).toHaveAttribute('aria-selected', 'true');
        expect(tabName('Existing')).toHaveTextContent('(1)');
        expect(tabName('Common')).toHaveTextContent('(1)');
        expect(tabName('Not in the dictionary')).toHaveTextContent('(1)');
        expect(screen.getByRole('button', { name: 'Look up 2 words' })).toBeInTheDocument();

        await user.click(tabName('Existing'));
        expect(screen.getByRole('checkbox', { name: 'house' })).not.toBeChecked();
        await user.click(tabName('Not in the dictionary'));
        expect(screen.getByRole('checkbox', { name: 'Zzqname' })).not.toBeChecked();
    });

    it('sends a ticked word of another tab, and a not-found word as its first form', async () => {
        const { user, fake } = await toChoose();
        await user.click(tabName('Existing'));
        await user.click(screen.getByRole('checkbox', { name: 'house' }));
        await user.click(tabName('Not in the dictionary'));
        await user.click(screen.getByRole('checkbox', { name: 'Zzqname' }));
        await user.click(screen.getByRole('button', { name: 'Look up 4 words' }));

        // The first lookup was the automatic run's.
        await waitFor(() => expect(fake.resolveRequests).toHaveLength(2));
        expect(fake.resolveRequests.at(-1)!.items.map((item) => item.text)).toEqual(['write', 'see', 'house', 'Zzqname']);
        expect(fake.resolveRequests.at(-1)!.items[3]).not.toHaveProperty('baseForm');
    });

    it('changes the base form of an ambiguous row, which changes the item that "Look up" sends; the owned base form has a mark', async () => {
        const { user, fake } = await toChoose();
        expect(screen.getByRole('checkbox', { name: 'see' })).toBeChecked();
        expect(screen.queryByRole('button', { name: 'You have this word.' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'This form can come from more than one word.' })).toBeInTheDocument();

        await choose(user, 'Choose the base form of saw', 'saw');
        expect(screen.getByRole('checkbox', { name: 'saw' })).toBeChecked();
        // The row stays in its tab and shows the mark.
        expect(screen.getByRole('button', { name: 'You have this word.' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Look up 2 words' }));

        await waitFor(() => expect(fake.resolveRequests).toHaveLength(2));
        expect(fake.resolveRequests.at(-1)!.items).toEqual([
            { text: 'write', context: 'A sentence with wrote.', baseForm: true },
            { text: 'saw', context: 'I saw it.', baseForm: true },
        ]);
    });

    it('"Select all" ticks the open tab and takes it back', async () => {
        const { user } = await toChoose();
        await user.click(tabName('Common'));
        const all = screen.getByRole('button', { name: 'Select all' });
        expect(all).toHaveAttribute('aria-pressed', 'false');

        await user.click(all);
        expect(screen.getByRole('checkbox', { name: 'the' })).toBeChecked();
        expect(all).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'Look up 3 words' })).toBeInTheDocument();

        await user.click(all);
        expect(screen.getByRole('checkbox', { name: 'the' })).not.toBeChecked();
    });

    it('stops at 250 different base forms: the other boxes are off, with the reason', async () => {
        const many = Array.from({ length: 252 }, (_, i) => extractRow(`word${String(i).padStart(3, '0')}`, { count: 260 - i }));
        const { user } = await toChoose({ extractRows: many });

        expect(screen.getByRole('button', { name: 'Look up 250 words' })).toBeInTheDocument();
        expect(screen.getByText('Max 250')).toBeInTheDocument();
        // At the limit, an icon says why a box is off.
        expect(screen.getByRole('button', { name: 'Remove a word to add another.' })).toBeInTheDocument();
        // The two rarest-count words are not ticked, and cannot be.
        expect(screen.getByRole('checkbox', { name: 'word250' })).toHaveAttribute('data-disabled');
        expect(screen.getByRole('checkbox', { name: 'word251' })).toHaveAttribute('data-disabled');
        expect(screen.getByRole('button', { name: 'Look up 250 words' })).toBeEnabled();

        await user.click(screen.getByRole('checkbox', { name: 'word000' }));
        expect(screen.getByRole('checkbox', { name: 'word250' })).not.toHaveAttribute('data-disabled');
    });

    describe('Shift+click selects a range (QOL-1)', () => {
        const FOUR = ['alpha', 'bravo', 'charlie', 'delta'].map((word) => extractRow(word));
        const box = (name: string) => screen.getByRole('checkbox', { name });
        const ticked = () => ['alpha', 'bravo', 'charlie', 'delta'].map((name) => box(name).getAttribute('aria-checked') === 'true');

        it('clears a range from a checkbox, then ticks a range from the box of a word', async () => {
            const { user } = await toChoose({ extractRows: FOUR });
            expect(ticked()).toEqual([true, true, true, true]);

            await user.click(box('alpha'));
            await user.keyboard('{Shift>}');
            await user.click(box('charlie'));
            expect(ticked()).toEqual([false, false, false, true]);

            await user.keyboard('{/Shift}');
            await user.click(box('bravo'));
            await user.keyboard('{Shift>}');
            // The box itself (not its checkbox or its word) of a word that is not ticked: the range is ticked.
            await user.click(screen.getAllByTestId('choose-row')[2]!);
            await user.keyboard('{/Shift}');
            expect(ticked()).toEqual([false, true, true, true]);
            expect(screen.getByRole('button', { name: 'Look up 3 words' })).toBeInTheDocument();
        });

        it('a range that ticks stops at the limit', async () => {
            const many = Array.from({ length: 252 }, (_, i) => extractRow(`word${String(i).padStart(3, '0')}`, { count: 260 - i }));
            const { user } = await toChoose({ extractRows: many });
            await user.click(box('word000'));
            await user.click(box('word001'));
            await user.click(box('word000'));
            expect(screen.getByRole('button', { name: 'Look up 249 words' })).toBeInTheDocument();

            await user.keyboard('{Shift>}');
            await user.click(box('word251'));
            await user.keyboard('{/Shift}');

            expect(screen.getByRole('button', { name: 'Look up 250 words' })).toBeInTheDocument();
            expect(box('word001')).toBeChecked();
            expect(box('word251')).not.toBeChecked();
        });
    });

    it('shows the text in the side panel: the ticked words are marked, and a tap ticks and clears a word', async () => {
        const { user } = await toChoose();

        const panel = within(screen.getByTestId('text-panel'));
        expect(screen.getByTestId('text-panel')).toHaveTextContent('She wrote. I saw it.');
        expect(panel.getByRole('button', { name: 'wrote' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('checkbox', { name: 'write' })).toBeChecked();

        await user.click(panel.getByRole('button', { name: 'wrote' }));

        expect(panel.getByRole('button', { name: 'wrote' })).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByRole('checkbox', { name: 'write' })).not.toBeChecked();
        expect(screen.getByRole('button', { name: 'Look up 1 word' })).toBeInTheDocument();

        // The checkbox of the list changes the panel too.
        await user.click(screen.getByRole('checkbox', { name: 'write' }));
        expect(panel.getByRole('button', { name: 'wrote' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('names the group of a word that is not ticked, and keeps it a toggle', async () => {
        const { user } = await toChoose({ extractTokens: [{ start: 0, end: 3, rowId: 'form:the' }, { start: 4, end: 9, rowId: 'lemma:write' }] });

        const common = within(screen.getByTestId('text-panel')).getByRole('button', { name: 'She, Common' });
        expect(common).toHaveAttribute('aria-pressed', 'false');

        await user.click(common);
        expect(within(screen.getByTestId('text-panel')).getByRole('button', { name: 'She' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('turns off a word of the panel that the limit blocks, as the checkbox of the list', async () => {
        const many = Array.from({ length: 252 }, (_, i) => extractRow(`word${String(i).padStart(3, '0')}`, { count: 260 - i }));
        const tokens = [
            { start: 4, end: 9, rowId: 'lemma:word000' },
            { start: 13, end: 16, rowId: 'lemma:word251' },
        ];
        await toChoose({ extractRows: many, extractTokens: tokens });

        const panel = within(screen.getByTestId('text-panel'));
        expect(panel.getByRole('button', { name: 'wrote' })).toBeEnabled();
        expect(panel.getByRole('button', { name: 'saw' })).toBeDisabled();
    });

    it('has the panel on the first three stages of the text, and the list page has none', async () => {
        const { user } = await toChoose({ resolved: { write: foundWord('Verb'), see: foundWord('Verb') } });
        expect(screen.getByRole('complementary', { name: 'Your text' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Look up 2 words' }));
        await screen.findByRole('heading', { name: 'Check the part of speech' });
        expect(screen.getByTestId('text-panel')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Next' }));
        await screen.findByRole('heading', { name: 'Check the meaning' });
        expect(screen.getByTestId('text-panel')).toBeInTheDocument();
        cleanup();
        await open();
        expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    });

    describe('on the part-of-speech stage', () => {
        const RESOLVED_TEXT = { write: foundWord('Verb', 'Noun'), see: foundWord('Verb') };

        async function toPartOfSpeech() {
            const app = await toChoose({ resolved: RESOLVED_TEXT });
            await app.user.click(screen.getByRole('button', { name: 'Look up 2 words' }));
            await screen.findByRole('heading', { name: 'Check the part of speech' });
            return app;
        }

        it('colours each looked-up word by its part of speech, with the name as the title and the accessible name, and a legend', async () => {
            await toPartOfSpeech();

            const panel = within(screen.getByTestId('text-panel'));
            const wrote = panel.getByRole('button', { name: 'wrote, Verb' });
            expect(wrote).toHaveAttribute('title', 'Verb');
            expect(wrote).not.toHaveAttribute('aria-pressed');
            expect(wrote.style.borderColor).toBe('var(--pos-verb)');
            expect(within(screen.getByRole('list', { name: 'Colours of the parts of speech' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Verb']);
        });

        it('shows a word that has no card as plain text, and changes the colour when the card gets another part of speech', async () => {
            const { user } = await toPartOfSpeech();
            const panel = within(screen.getByTestId('text-panel'));
            // "house" and "the" are not in this text; "She" and "I" and "it" have no row at all: text only.
            expect(panel.queryByRole('button', { name: /^She/ })).not.toBeInTheDocument();

            await choose(user, 'Part of speech of write', 'Noun');

            expect(panel.getByRole('button', { name: 'wrote, Noun' }).style.borderColor).toBe('var(--pos-noun)');
            expect(within(screen.getByRole('list', { name: 'Colours of the parts of speech' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Noun', 'Verb']);
        });

        it('leads to the card of the tapped word: focus and blink', async () => {
            const { user } = await toPartOfSpeech();
            const scrolled = vi.fn();
            Element.prototype.scrollIntoView = scrolled;

            await user.click(within(screen.getByTestId('text-panel')).getByRole('button', { name: 'saw, Verb' }));

            const card = document.activeElement as HTMLElement;
            expect(card).toHaveAttribute('data-intake-row', 'see');
            expect(card).toHaveAttribute('data-flash');
            expect(scrolled).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
        });

        it('marks a dropped word as dropped: struck through, and the name says so', async () => {
            const { user } = await toPartOfSpeech();

            await user.click(screen.getByRole('button', { name: 'Drop write' }));

            const dropped = within(screen.getByTestId('text-panel')).getByRole('button', { name: 'wrote, Verb, Dropped' });
            expect(dropped).toHaveClass('line-through');
        });
    });

    describe('on the meaning stage', () => {
        const doubtful = { ...foundWord('Verb'), confidence: 'check' as const, confidenceByPartOfSpeech: { Verb: 'check' as const } };

        async function toMeaning() {
            const app = await toChoose({ resolved: { write: foundWord('Verb'), see: doubtful } });
            await app.user.click(screen.getByRole('button', { name: 'Look up 2 words' }));
            await app.user.click(await screen.findByRole('button', { name: 'Next' }));
            await screen.findByRole('heading', { name: 'Check the meaning' });
            return app;
        }
        /** The automatic run confirmed "see" as a guess: these tests start from an unconfirmed word. */
        async function toMeaningUnconfirmed() {
            const app = await toMeaning();
            await app.user.click(screen.getByRole('button', { name: 'Guess: see' }));
            await app.user.click(screen.getByRole('button', { name: 'Confirmed: see' }));
            return app;
        }
        const panel = () => within(screen.getByTestId('text-panel'));
        const legend = () =>
            within(screen.getByRole('list', { name: 'Statuses of the words' })).getAllByRole('listitem').map((item) => item.textContent);

        it('shows a meaning that the automatic run chose as a guess, and a press makes it the user\'s confirmation', async () => {
            const { user } = await toMeaning();
            // The stage opens on the words to confirm, where the guess is.
            expect(screen.getByRole('tab', { name: /^To confirm/ })).toHaveAttribute('aria-selected', 'true');

            await user.click(screen.getByRole('button', { name: 'Guess: see' }));

            expect(screen.getByRole('button', { name: 'Confirmed: see' })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Guess: see' })).not.toBeInTheDocument();
        });

        it('marks each word by the status of its card: the colour, a different line, the name, and a legend', async () => {
            await toMeaningUnconfirmed();

            const ready = panel().getByRole('button', { name: 'wrote, Ready' });
            expect(ready.style.borderColor).toBe('var(--success)');
            expect(ready).not.toHaveClass('border-dashed');
            const toConfirm = panel().getByRole('button', { name: 'saw, To confirm' });
            expect(toConfirm.style.borderColor).toBe('var(--warning)');
            expect(toConfirm).toHaveClass('border-dashed');
            expect(legend()).toEqual(['Ready', 'To confirm']);
        });

        it('turns a word from "to confirm" to "confirmed" when its card is confirmed', async () => {
            const { user } = await toMeaningUnconfirmed();

            await user.click(screen.getByRole('button', { name: 'Unconfirmed: see' }));

            expect(panel().getByRole('button', { name: 'saw, Confirmed' }).style.borderColor).toBe('var(--success)');
            expect(legend()).toEqual(['Ready', 'Confirmed']);
        });

        it('opens the tab of the tapped word, and leads to its card', async () => {
            const { user } = await toMeaningUnconfirmed();
            // The stage opens on "To confirm"; "wrote" is ready.
            expect(screen.getByRole('tab', { name: /^To confirm/ })).toHaveAttribute('aria-selected', 'true');
            Element.prototype.scrollIntoView = vi.fn();

            await user.click(panel().getByRole('button', { name: 'wrote, Ready' }));

            await waitFor(() => expect(screen.getByRole('tab', { name: /^Ready/ })).toHaveAttribute('aria-selected', 'true'));
            await waitFor(() => expect(document.activeElement).toHaveAttribute('data-intake-row', 'write'));
            expect(document.activeElement).toHaveAttribute('data-flash');
        });

        it('marks a dropped word: grey, struck through, and the name says so', async () => {
            const { user } = await toMeaningUnconfirmed();

            await user.click(screen.getByRole('tab', { name: /^Ready/ }));
            await user.click(screen.getByRole('button', { name: 'Actions for write' }));
            await user.click(await screen.findByRole('menuitem', { name: 'Drop' }));

            const dropped = panel().getByRole('button', { name: 'wrote, Ready, Dropped' });
            expect(dropped).toHaveClass('line-through');
            expect(legend()).toEqual(['To confirm', 'Dropped']);
        });
    });

    describe('on the summary stage', () => {
        /** A sure verb whose source word is its own (the fake answers `drafted` by the first picked word). */
        const verb = (word: string) => {
            const item = foundWord('Verb');
            const group = { ...item.groups[0]!, id: `Verb|${word}|x`, lemma: word, source: { word } };
            return { ...item, groups: [group], chosen: group.id };
        };
        // "write" is incomplete (a problem in a language); "see" is complete and new.
        const DRAFTED = { write: { complete: false, problems: { English: ['English: the field is required'] } } };

        async function toSummary() {
            const app = await toChoose({ resolved: { write: verb('write'), see: verb('see') }, drafted: DRAFTED });
            // A tick changed and back is a change: the lookup and the build run again, with no choice of the automatic run.
            await app.user.click(screen.getByRole('checkbox', { name: 'write' }));
            await app.user.click(screen.getByRole('checkbox', { name: 'write' }));
            await app.user.click(screen.getByRole('button', { name: 'Look up 2 words' }));
            await app.user.click(await screen.findByRole('button', { name: 'Next' }));
            await app.user.click(await screen.findByRole('button', { name: 'Build words' }));
            await screen.findByRole('heading', { name: 'Summary' });
            return app;
        }
        const panel = () => within(screen.getByTestId('text-panel'));
        const legend = () =>
            within(screen.getByRole('list', { name: 'Statuses of the words' })).getAllByRole('listitem').map((item) => item.textContent);

        it('marks each word by its group in the summary: the colour, a different line, the name, and a legend', async () => {
            await toSummary();

            const added = panel().getByRole('button', { name: 'saw, New' });
            expect(added.style.borderColor).toBe('var(--success)');
            const incomplete = panel().getByRole('button', { name: 'wrote, Incomplete' });
            expect(incomplete.style.borderColor).toBe('var(--warning)');
            expect(incomplete).toHaveClass('border-dashed');
            expect(legend()).toEqual(['New', 'Incomplete']);
        });

        it('opens the tab of the tapped word, and leads to its row', async () => {
            const { user } = await toSummary();
            // "New" opens first: it has a word. "wrote" is in "Incomplete".
            expect(screen.getByRole('tab', { name: /^New/ })).toHaveAttribute('aria-selected', 'true');
            Element.prototype.scrollIntoView = vi.fn();

            await user.click(panel().getByRole('button', { name: 'wrote, Incomplete' }));

            await waitFor(() => expect(screen.getByRole('tab', { name: /^Incomplete/ })).toHaveAttribute('aria-selected', 'true'));
            await waitFor(() => expect(document.activeElement).toHaveAttribute('data-intake-row', 'write'));
            expect(document.activeElement).toHaveAttribute('data-flash');
        });

        it('marks a word that is not saved (dropped, or dismissed with "Dismiss all") as struck through', async () => {
            const { user } = await toSummary();

            await user.click(screen.getByRole('tab', { name: /^Incomplete/ }));
            await user.click(screen.getByRole('checkbox', { name: /Dismiss all/ }));

            const dismissed = panel().getByRole('button', { name: 'wrote, Incomplete, Not saved' });
            expect(dismissed).toHaveClass('line-through');
            expect(legend()).toEqual(['New', 'Dropped']);
        });
    });

    it('says so when the text has no words', async () => {
        await toChoose({ extractRows: [] });

        expect(screen.getByText('No words found in this text.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();
    });

    it('shows an alert with "Try again" when the lookup fails', async () => {
        const { user, fake } = await toChoose({ resolved: { write: foundWord('Verb'), see: foundWord('Verb') } });
        // The lookup of the automatic run worked; the next one fails. A tick changed and back makes "Look up" call again.
        await user.click(screen.getByRole('checkbox', { name: 'write' }));
        await user.click(screen.getByRole('checkbox', { name: 'write' }));
        fake.failNext('resolve');
        await user.click(screen.getByRole('button', { name: 'Look up 2 words' }));

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Could not look up your words.');
        await user.click(within(alert).getByRole('button', { name: 'Try again' }));

        await screen.findByRole('heading', { name: 'Check the part of speech' });
        expect(fake.resolveRequests).toHaveLength(3);
    });

    describe('"Finish automatically"', () => {
        const finishButton = () => screen.getByRole('button', { name: 'Finish automatically' });
        /** A found verb whose source is the word itself, with one meaning for each lemma; doubtful with two. */
        function verb(word: string, ...lemmas: string[]) {
            const base = foundWord('Verb');
            const groups = (lemmas.length > 0 ? lemmas : [word]).map((lemma) => ({
                ...base.groups[0]!, id: `Verb|${lemma}|x`, lemma, sense: `${lemma} sense`, source: { word }, words: { English: [{ word: lemma }] },
            }));
            return {
                ...base, groups, chosen: groups[0]!.id,
                ...(groups.length > 1 ? { confidence: 'check' as const, confidenceByPartOfSpeech: { Verb: 'check' as const } } : {}),
            };
        }

        it('is not on stage 1, and keeps a word that the user unticked out of the run', async () => {
            const { user, fake } = await toChoose({ resolved: { write: verb('write'), see: verb('see') } });
            await user.click(screen.getByRole('checkbox', { name: 'write' }));

            await user.click(finishButton());

            await result();
            expect(fake.resolveRequests.at(-1)!.items.map((item) => item.text)).toEqual(['see']);
            expect(countOf('new word')).toBe('1');
            await throughSteps(user, 'Input');
            expect(screen.queryByRole('button', { name: 'Finish automatically' })).not.toBeInTheDocument();
        });

        it('keeps a meaning that the user chose, and does not count it as a guess', async () => {
            const { user, fake } = await toChoose({ resolved: { write: verb('write'), see: verb('see', 'see', 'date') } });
            await user.click(screen.getByRole('button', { name: 'Look up 2 words' }));
            await user.click(await screen.findByRole('button', { name: 'Next' }));
            await screen.findByRole('heading', { name: 'Check the meaning' });
            await user.click(screen.getByRole('button', { name: 'Show the meanings of see' }));
            await user.click(within(screen.getByRole('radiogroup', { name: 'Meaning of see' })).getByRole('radio', { name: /date/ }));

            await user.click(finishButton());

            await result();
            expect(countOf('new words')).toBe('2');
            expect(screen.queryByText(/^meanings? (is|are) a guess$/)).not.toBeInTheDocument();
            await user.click(screen.getByRole('button', { name: 'Save 2 words' }));
            await waitFor(() => expect(fake.batchRequests).toHaveLength(1));
            expect(fake.batchRequests[0]!.items.map((item) => item.meaning?.lemma)).toEqual(['write', 'date']);
        });

        it('makes no call from the summary when nothing changed, and opens the result', async () => {
            const { user, fake } = await toChoose({ resolved: { write: verb('write'), see: verb('see') } });
            await user.click(screen.getByRole('button', { name: 'Look up 2 words' }));
            await user.click(await screen.findByRole('button', { name: 'Next' }));
            await user.click(await screen.findByRole('button', { name: 'Build words' }));
            await screen.findByRole('heading', { name: 'Summary' });
            const calls = fake.calls.length;

            await user.click(finishButton());

            await result();
            expect(fake.calls).toHaveLength(calls);
        });

        it('opens the result at once from "Choose words" when nothing changed: no call and no loading screen', async () => {
            const { user, fake } = await toChoose({ resolved: { write: verb('write'), see: verb('see') } });
            const calls = fake.calls.length;

            await user.click(finishButton());

            // No wait: the result is on the screen right after the click.
            expect(screen.getByText(/^new words?$/)).toBeInTheDocument();
            expect(fake.calls).toHaveLength(calls);
        });

        it('"Look up" with no change makes no call and keeps the built words', async () => {
            const { user, fake } = await toChoose({ resolved: { write: verb('write'), see: verb('see') } });
            const calls = fake.calls.length;

            await user.click(screen.getByRole('button', { name: 'Look up 2 words' }));

            expect(await screen.findByRole('heading', { name: 'Check the part of speech' })).toBeInTheDocument();
            await user.click(stepButton('Summary'));
            expect(await screen.findByRole('heading', { name: 'Summary' })).toBeInTheDocument();
            expect(fake.calls).toHaveLength(calls);
        });

        it('changes nothing when a call fails, and "Try again" opens the result', async () => {
            const { user, fake } = await toChoose({ resolved: { write: verb('write'), see: verb('see') } });
            await user.click(screen.getByRole('checkbox', { name: 'write' }));
            fake.failNext('resolve');

            await user.click(finishButton());

            const alert = await screen.findByRole('alert');
            expect(alert).toHaveTextContent('Ladu could not finish. Nothing changed.');
            expect(screen.getByRole('heading', { name: 'Choose words' })).toBeInTheDocument();
            expect(screen.getByRole('checkbox', { name: 'write' })).not.toBeChecked();
            expect(screen.getByRole('checkbox', { name: 'see' })).toBeChecked();

            await user.click(within(alert).getByRole('button', { name: 'Try again' }));

            await result();
            expect(countOf('new word')).toBe('1');
        });

        it('"Start over" in the result opens the Input view with no step list', async () => {
            const { user } = await toChoose({ resolved: { write: verb('write'), see: verb('see') } });
            await user.click(finishButton());
            await result();

            await user.click(screen.getByRole('button', { name: 'Start over' }));
            await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /Start over|Clear/ }));

            expect(await screen.findByRole('textbox', { name: 'Text' })).toHaveValue('');
            expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument();
        });
    });

    it('shows "wrote, writes → write" on the meaning stage for a word from a text', async () => {
        const { user } = await toChoose({ resolved: { write: foundWord('Verb'), see: foundWord('Verb') } });
        await user.click(screen.getByRole('button', { name: 'Look up 2 words' }));
        await user.click(await screen.findByRole('button', { name: 'Next' }));
        await screen.findByRole('heading', { name: 'Check the meaning' });

        expect(screen.getByText('wrote, writes →')).toBeInTheDocument();
        // "saw" was the form of the base form "see".
        expect(screen.getByText('saw →')).toBeInTheDocument();
        expect(screen.getAllByText(/→/)).toHaveLength(2);
    });
});
