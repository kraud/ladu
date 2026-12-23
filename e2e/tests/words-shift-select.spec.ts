import { test, expect } from '@playwright/test';
import { closePool, deleteUsersByEmail } from '../fixtures/db';
import { createdEmails, loginForToken, registerAndVerify, seedNouns, signIn } from '../fixtures/practice';

/**
 * Shift+click selects a range of rows (`.context/features/words-list.md`, "Range selection"): the
 * headline journey on `/words`. A real browser is needed here: the checkbox reads the Shift key from
 * the click that the browser sends, and the browser selects page text on a Shift+click by default.
 */

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await closePool();
});

test('a user selects a range of words with Shift+click, then clears a part of it', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Range User');
    await seedNouns(request, await loginForToken(request, user));
    await signIn(page, user);

    await page.goto('/words');
    const rows = page.locator('tbody').getByRole('row');
    const checkboxes = rows.getByRole('checkbox');
    const count = page.locator('.bulkbar .count');
    await expect(checkboxes).toHaveCount(6);

    // The checkbox: the first row is the anchor, Shift+click on the fourth selects all four.
    await checkboxes.nth(0).click();
    await expect(count).toHaveText('1');
    await checkboxes.nth(3).click({ modifiers: ['Shift'] });
    await expect(count).toHaveText('4');
    for (const index of [0, 1, 2, 3]) await expect(checkboxes.nth(index)).toBeChecked();
    for (const index of [4, 5]) await expect(checkboxes.nth(index)).not.toBeChecked();

    // The row itself (the owner dot is no button): Shift+click on the selected second row clears rows 2 to 4.
    await rows.nth(1).locator('.owner-dot').click({ modifiers: ['Shift'] });
    await expect(count).toHaveText('1');
    await expect(checkboxes.nth(0)).toBeChecked();

    // It does not ask to open the word, and it selects no text of the page.
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/words$/);
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
});
