import { test, expect, type Locator, type Page } from '@playwright/test';
import { closePool, deleteUsersByEmail } from '../fixtures/db';
import { createdEmails, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * The meaning key of a word (`.context/features/autocomplete.md`, "Meaning key"): the headline
 * journey. A verb made with "Start from a word" shows its meaning; an edit that changes it asks the
 * user, who keeps the old one, later takes the new one and locks it.
 *
 * The `lexeme_translations` table holds the committed fixture in CI, or the full data locally. The
 * sense labels can differ, so after the pick the spec compares the texts that it reads from the page
 * and from the dialog. The fixture has no German or Spanish verb forms, so the spec types the
 * required fields that the draft leaves empty.
 */

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await closePool();
});

async function fillIfEmpty(field: Locator, value: string): Promise<void> {
    if ((await field.inputValue()) === '') await field.fill(value);
}

/** Opens the edit state, makes one change, saves, and waits for the toast. */
async function editAndSave(page: Page, change: () => Promise<void>): Promise<void> {
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await change();
    await page.getByRole('button', { name: 'Save word' }).click();
    await expect(page.getByText('Word was updated successfully').last()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save word' })).toHaveCount(0);
}

test('a word shows its meaning, and an edit that changes it asks to keep it or to use the new one', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Meaning User', ['English', 'German', 'Spanish']);
    await signIn(page, user);

    await page.goto('/addWord');
    await page.getByTestId('start-word-input').pressSequentially('run');
    await page
        .getByTestId('sense-list')
        .getByRole('option')
        .filter({ hasText: 'move quickly on two feet' })
        .first()
        .click();
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page.getByRole('heading', { name: 'New Verb' })).toBeVisible();
    await fillIfEmpty(page.getByLabel('Gerund non-finite simple'), 'corriendo');
    await fillIfEmpty(page.getByLabel('Participle non-finite simple'), 'corrido');
    await page.getByRole('button', { name: 'Save word' }).click();
    await page.getByRole('button', { name: /Click here/ }).click();

    // The desktop sidebar of the word page starts collapsed.
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    const line = page.getByTestId('word-meaning');
    await expect(line).toContainText('move quickly on two feet');
    const picked = await line.innerText();

    const infinitive = page.getByLabel('Infinitive', { exact: true });
    const dialog = page.getByRole('dialog');

    // "fließen" is not a way to run on two feet: keep the old meaning.
    await editAndSave(page, () => infinitive.fill('fließen'));
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep the old meaning' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(line).toHaveText(picked);

    // The next change of a word form asks again: take the new meaning and lock it.
    await editAndSave(page, () => infinitive.fill('rinnen'));
    await expect(dialog).toBeVisible();
    const proposed = await dialog.getByTestId('meaning-now').innerText();
    expect(proposed).not.toBe(picked);
    await dialog.getByRole('checkbox', { name: 'Do not ask again for this word' }).click();
    await dialog.getByRole('button', { name: 'Use the new meaning' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(line).toHaveText(proposed);

    // Locked: a change that would ask again does not.
    await editAndSave(page, () => infinitive.fill('rennen'));
    await expect(dialog).toHaveCount(0);
    await expect(line).toHaveText(proposed);
});
