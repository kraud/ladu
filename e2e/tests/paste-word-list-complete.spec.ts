import { test, expect } from '@playwright/test';
import { closePool, deleteDictionaryNouns, deleteUsersByEmail, seedDictionaryNouns } from '../fixtures/db';
import { createdEmails, createNoun, loginForToken, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * What the user decides on the summary of a pasted list, before the one save (word intake step 3;
 * `.context/features/word-intake.md`, "Paste a list"): a word with a missing field is completed in
 * Add word, which saves nothing, and a word that the user has is merged with "Use mine". The one batch
 * save then stores everything, with the tag.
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

test('a user completes one pasted word and merges another, and one save stores both with the tag', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Complete User', ['English', 'German', 'Spanish']);
    // The user has this word already, in English and German only.
    await createNoun(request, await loginForToken(request, user), 'zzcompletecity', 'Stadt');
    await signIn(page, user);

    await page.goto('/add-words');
    await page.getByRole('textbox', { name: 'Words' }).fill('zzcompletecity, zzcompletething, zzcompletenothing');
    await page.getByRole('button', { name: 'Find words' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Build words' }).click();

    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
    // A tab of the summary with its count.
    const tab = (label: string, count: number) => page.getByRole('tab', { name: `${label} (${count})` });
    await expect(tab('Incomplete', 1)).toBeVisible();
    await expect(tab('Not found', 1)).toBeVisible();
    await expect(tab('Existing', 1)).toBeVisible();

    // Merge: nothing can be saved until the user says how.
    const have = page.getByRole('radiogroup', { name: 'What to do with zzcompletecity' });
    await have.getByRole('radio', { name: 'Merge' }).click();
    await expect(page.getByRole('button', { name: 'Save 1 word' })).toBeDisabled();
    await page.getByRole('button', { name: 'Use mine' }).click();
    await expect(page.getByRole('button', { name: 'Use mine' })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New tag' }).click();
    await page.getByRole('textbox', { name: 'Tag name' }).fill('Completed words');

    // Add word, list mode: the form is filled; only the German gender is missing.
    await page.getByRole('tab', { name: 'Incomplete (1)' }).click();
    await page.getByRole('link', { name: 'Complete in Add word: zzcompletething' }).click();
    await expect(page.getByText('This word goes back to your list.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to list' })).toBeDisabled();
    await page.getByRole('radio', { name: 'das', exact: true }).click();
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await page.getByRole('textbox', { name: 'Clue' }).fill('an e2e thing');
    await page.getByRole('button', { name: 'Add to list' }).click();

    // Back on the summary: the word stays in its tab, marked as ready, and the tag choice is still there.
    await expect(page).toHaveURL(/\/add-words$/);
    // Its tab counts only the words that are not finished.
    await expect(tab('Incomplete', 0)).toBeVisible();
    await expect(tab('New', 0)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ready to save' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit: zzcompletething' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Tag name' })).toHaveValue('Completed words');
    await page.getByRole('tab', { name: 'Not found (1)' }).click();
    await page.getByRole('button', { name: 'Drop zzcompletenothing' }).click();
    // One new word and one merge.
    await page.getByRole('button', { name: 'Save 2 words' }).click();

    await expect(page).toHaveURL(/\/tag\//);
    await expect(page.getByRole('heading', { name: 'Completed words' })).toBeVisible();
    for (const word of ['zzcompletecity', 'zzcompletething']) {
        await expect(page.getByRole('cell', { name: new RegExp(word, 'i') })).toHaveCount(1);
    }
    // The user's own word stayed, and has the Spanish word of the list now.
    await expect(page.getByRole('cell', { name: /ciudad/i })).toHaveCount(1);
    // The completed word keeps what the user added in the form.
    await page.getByRole('cell', { name: /zzcompletething/i }).click();
    // The tag page asks before it opens a word.
    await page.getByRole('alertdialog').getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page).toHaveURL(/\/word\//);
    await expect(page.getByText('an e2e thing')).toBeVisible();
});
