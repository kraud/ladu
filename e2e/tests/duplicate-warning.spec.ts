import { test, expect } from '@playwright/test';
import { closeTypeAheadList } from '../fixtures/autocomplete';
import { closePool, deleteUsersByEmail } from '../fixtures/db';
import { createdEmails, createNoun, loginForToken, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * The duplicate warning (`.context/features/word-intake.md`): the headline journey. A user who owns
 * "Dog / Hund" types it again on Add word, sees the note, opens the existing word in a new tab, and
 * saves anyway.
 *
 * The test dictionary gives "dog / Hund" a tie, so the note comes from a strong text match.
 */

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await closePool();
});

test('a user who adds a word again sees a note, can open the word, and can still save', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Duplicate User', ['English', 'German']);
    const wordId = await createNoun(request, await loginForToken(request, user), 'Dog', 'Hund');
    await signIn(page, user);

    await page.goto('/addWord');
    await page.getByRole('radio', { name: /Noun/ }).click();
    await page.getByRole('button', { name: 'English' }).click();
    await page.getByLabel('Singular', { exact: true }).first().fill('dog');
    await closeTypeAheadList(page);
    await page.getByRole('button', { name: 'Deutsch' }).click();
    await page.getByRole('radio', { name: 'der', exact: true }).click();
    await page.getByLabel('Singular nominative').fill('Hund');
    await closeTypeAheadList(page);

    const note = page.getByTestId('duplicate-note');
    await expect(note).toContainText('You already have this word: Dog / Hund');

    await note.getByRole('button', { name: 'Open my word' }).click();
    const [tab] = await Promise.all([
        page.waitForEvent('popup'),
        page.getByRole('alertdialog').getByRole('button', { name: 'Open', exact: true }).click(),
    ]);
    await expect(tab).toHaveURL(new RegExp(`/word/${wordId}$`));
    await expect(tab.getByRole('heading', { level: 1, name: 'Dog' })).toBeVisible();
    await tab.close();

    // The draft is still there, and the note does not block the save.
    await expect(page.getByLabel('Singular nominative')).toHaveValue('Hund');
    await page.getByRole('button', { name: 'Save word' }).click();
    await expect(page.getByText('Word was created successfully')).toBeVisible();
});
