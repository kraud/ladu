import { test, expect } from '@playwright/test';
import { closePool, deleteDictionaryNouns, deleteUsersByEmail, seedDictionaryNouns } from '../fixtures/db';
import { createdEmails, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * Completing a word of a pasted list before the save (word intake step 3;
 * `.context/features/word-intake.md`, "Paste a list"): a word with a missing field is completed in
 * Add word, which saves nothing; the one batch save then stores it with the other words and the tag.
 *
 * The spec seeds its own invented words, as `paste-word-list.spec.ts` does and for the same reason.
 * The German word of one sense is invented too: no dictionary has its gender, so its row is incomplete.
 */
const PREFIX = 'zzcomplete';

test.beforeAll(async () => {
    await deleteDictionaryNouns(PREFIX);
    await seedDictionaryNouns([
        { english: 'zzcompletecity', sense: 'e2e city', words: { German: { word: 'Stadt', gender: 'die' }, Spanish: { word: 'ciudad', gender: 'la' } } },
        { english: 'zzcompletething', sense: 'e2e thing', words: { German: { word: 'Zzquorb' }, Spanish: { word: 'casa', gender: 'la' } } },
    ]);
});

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await deleteDictionaryNouns(PREFIX);
    await closePool();
});

test('a user completes a pasted word in Add word, and one save stores it with the others and the tag', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Complete User', ['English', 'German', 'Spanish']);
    await signIn(page, user);

    await page.goto('/add-words');
    await page.getByRole('textbox', { name: 'Words' }).fill('zzcompletecity, zzcompletething, zzcompletenothing');
    await page.getByRole('button', { name: 'Find words' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Build words' }).click();

    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
    const stat = (label: string) => page.locator('.stat-card', { hasText: label }).locator('.s-num');
    await expect(stat('Incomplete')).toHaveText('1');
    await expect(stat('Not found')).toHaveText('1');
    await expect(page.getByRole('button', { name: 'Save 1 word' })).toBeDisabled();

    await page.getByRole('radio', { name: 'New tag' }).click();
    await page.getByRole('textbox', { name: 'Tag name' }).fill('Completed words');

    // Add word, list mode: the form is filled; only the German gender is missing.
    await page.getByRole('link', { name: 'Complete in Add word: zzcompletething' }).click();
    await expect(page.getByText('This word goes back to your list.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to list' })).toBeDisabled();
    await page.getByRole('radio', { name: 'das', exact: true }).click();
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await page.getByRole('textbox', { name: 'Clue' }).fill('an e2e thing');
    await page.getByRole('button', { name: 'Add to list' }).click();

    // Back on the summary: the word is new now, and the tag choice is still there.
    await expect(page).toHaveURL(/\/add-words$/);
    await expect(stat('New words')).toHaveText('2');
    await expect(stat('Incomplete')).toHaveText('0');
    await expect(page.getByRole('textbox', { name: 'Tag name' })).toHaveValue('Completed words');
    await page.getByRole('button', { name: 'Drop zzcompletenothing' }).click();
    await page.getByRole('button', { name: 'Save 2 words' }).click();

    await expect(page).toHaveURL(/\/tag\//);
    await expect(page.getByRole('heading', { name: 'Completed words' })).toBeVisible();
    for (const word of ['zzcompletecity', 'zzcompletething']) {
        await expect(page.getByRole('cell', { name: new RegExp(word, 'i') })).toHaveCount(1);
    }
    // The completed word keeps what the user added in the form.
    await page.getByRole('cell', { name: /zzcompletething/i }).click();
    // The tag page asks before it opens a word.
    await page.getByRole('alertdialog').getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page).toHaveURL(/\/word\//);
    await expect(page.getByText('an e2e thing')).toBeVisible();
});
