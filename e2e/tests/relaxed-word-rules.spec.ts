import { test, expect, type Page } from '@playwright/test';
import { clickUseValues, closeTypeAheadList } from '../fixtures/autocomplete';
import { closePool, deleteUsersByEmail } from '../fixtures/db';
import { createdEmails, registerAndVerify, signIn, type Account } from '../fixtures/practice';

/**
 * Relaxed word rules (`.context/features/word-forms/validation.md`, `adverb-gradability.md`): a field
 * that the dictionary cannot fill does not stop a save.
 *
 *  1. A Spanish verb with the infinitive only is saved.
 *  2. An Estonian adjective with no comparison data (Ekilex stub "välismaine") is filled and saved with
 *     no comparative; the "kõige" box shows an empty superlative with a hint.
 *  3. A German adverb with no degree data ("hier") gets "Non-gradable". On the Estonian card the user
 *     chose "Gradable" first: the choice stays, and the word saves.
 */

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await closePool();
});

/** New word → part of speech → one card per language (its native name). */
async function openCards(page: Page, partOfSpeech: RegExp, languages: string[]): Promise<void> {
    await page.goto('/addWord');
    await expect(page.getByRole('heading', { name: 'New word' })).toBeVisible();
    await page.getByRole('radio', { name: partOfSpeech }).click();
    for (const language of languages) await page.getByRole('button', { name: language }).click();
}

/** Saves the new word, opens its page and loads it again, so the page shows what the server stored. */
async function saveAndReopen(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Word was created successfully')).toBeVisible();
    await page.getByRole('button', { name: 'Click here to see the new word' }).click();
    await expect(page).toHaveURL(/\/word\/.+/);
    await page.reload();
    await expect(page.getByText(/Detailed view:/)).toBeVisible();
}

test.describe.serial('Relaxed word rules', () => {
    let user: Account;

    test.beforeAll(async ({ request }) => {
        user = await registerAndVerify(request, 'Relaxed User', ['English', 'German', 'Spanish', 'Estonian']);
    });

    test.beforeEach(async ({ page }) => {
        await signIn(page, user);
    });

    test('a Spanish verb with the infinitive only is saved', async ({ page }) => {
        await openCards(page, /Verb/, ['English', 'Español']);
        await page.getByLabel('I', { exact: true }).first().fill('mean');
        await closeTypeAheadList(page);
        await page.getByLabel('Infinitive non-finite simple').fill('querer decir');
        await closeTypeAheadList(page);

        await saveAndReopen(page);
        await expect(page.getByText('querer decir', { exact: true })).toBeVisible();
    });

    test('an Estonian adjective with no comparative is filled and saved', async ({ page }) => {
        await openCards(page, /Adjective/, ['Eesti']);
        await page.getByLabel('Positive degree').pressSequentially('välismaine');
        await clickUseValues(page);
        await expect(page.getByLabel('Plural nominative')).toHaveValue('välismaised');
        await expect(page.getByLabel('Comparative degree')).toHaveValue('');
        await page.getByRole('checkbox', { name: /No one-word superlative/ }).click();
        await expect(page.getByTestId('derived-ulivorre')).toHaveValue('');
        await expect(page.getByTestId('derived-ulivorre')).toHaveAttribute('placeholder', '+ comparative');

        await page.getByRole('button', { name: 'English' }).click();
        await page.getByLabel('Positive', { exact: true }).fill('foreign');
        await closeTypeAheadList(page);

        await saveAndReopen(page);
        await expect(page.getByText('välismaised', { exact: true })).toBeVisible();
    });

    test('an adverb with no degree data gets "Non-gradable"; a choice of the user stays', async ({ page }) => {
        await openCards(page, /Adverb/, ['Deutsch']);
        await page.getByLabel('Adverb', { exact: true }).pressSequentially('hier');
        await clickUseValues(page);
        await expect(page.getByRole('radio', { name: 'Non-gradable', exact: true })).toBeChecked();

        await page.getByRole('button', { name: 'Eesti' }).click();
        await page.getByRole('radio', { name: 'Gradable', exact: true }).last().click();
        await page.getByLabel('Adverb', { exact: true }).last().pressSequentially('väga');
        await closeTypeAheadList(page);
        // Nothing is left to fill: the default is not offered over the choice.
        await expect(page.getByText('Autocomplete values applied')).toHaveCount(2);
        await expect(page.getByRole('radio', { name: 'Gradable', exact: true }).last()).toBeChecked();

        await saveAndReopen(page);
        await expect(page.getByRole('paragraph').filter({ hasText: /^Non-gradable$/ })).toBeVisible();
        await expect(page.getByRole('paragraph').filter({ hasText: /^Gradable$/ })).toBeVisible();
    });
});
