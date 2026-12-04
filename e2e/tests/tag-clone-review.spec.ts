import { test, expect } from '@playwright/test';
import { closePool, deleteUsersByEmail } from '../fixtures/db';
import { API, authHeader, createdEmails, createNoun, loginForToken, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * The clone review (`.context/features/word-intake.md`): the headline journey. A user clones a tag
 * with two words that they already have and one new word. One is skipped, and the user's own word joins
 * the new tag. The other is merged with "Use mine", chosen before the clone, which does both at once.
 */

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await closePool();
});

test('a tag clone skips one duplicate and merges the other, in one step', async ({ page, request }) => {
    const author = await registerAndVerify(request, 'Clone Author', ['English', 'German']);
    const authorToken = await loginForToken(request, author);
    const wordIds = [
        await createNoun(request, authorToken, 'Knife', 'Messer'),
        await createNoun(request, authorToken, 'Fork', 'Gabel'),
        await createNoun(request, authorToken, 'Spoon', 'Loeffel'),
    ];
    const created = await request.post(`${API}/api/tags`, {
        headers: authHeader(authorToken),
        data: { label: `Cutlery ${Date.now()}`, visibility: 'Public', wordIds },
    });
    expect(created.ok()).toBeTruthy();
    const tagId = ((await created.json()) as { id: string }).id;

    // The learner's own words have a small first letter, so they can be told from the author's.
    const learner = await registerAndVerify(request, 'Clone Learner', ['English', 'German']);
    const learnerToken = await loginForToken(request, learner);
    await createNoun(request, learnerToken, 'knife', 'Messer');
    await createNoun(request, learnerToken, 'fork', 'Gabel');
    await signIn(page, learner);

    await page.goto(`/tag/${tagId}`);
    await page.getByRole('button', { name: 'Clone', exact: true }).click();
    const matches = page.getByTestId('clone-matches');
    await expect(matches.getByRole('listitem')).toHaveCount(2);
    await expect(page.getByText('You might already have 2 words from this tag. Decide what to do with the matches.')).toBeVisible();
    await matches.getByRole('radiogroup', { name: 'Fork / Gabel' }).getByRole('radio', { name: 'Merge' }).click();
    await expect(page.getByRole('checkbox', { name: 'Add the Tag to the 1 previously existing Word.' })).toBeChecked();
    // The clone waits for the merge of the row.
    const submit = page.getByRole('button', { name: 'Clone 2 words' });
    await expect(submit).toBeDisabled();

    // The merge screen reads the tag's word before it is copied, and gives its choices back to the row.
    await matches.getByRole('link', { name: 'Manual merge' }).click();
    await page.getByRole('button', { name: 'Save choices' }).click();
    await expect(matches.getByRole('link', { name: 'Merged manually' })).toBeVisible();
    await matches.getByRole('button', { name: 'Use mine' }).click();
    // No practice history would be deleted, so no question comes first.
    await submit.click();

    await expect(page).toHaveURL(/\/tag\/(?!.*clone)/);
    const rows = page.getByRole('row').filter({ hasText: /Messer|Gabel|Loeffel/ });
    await expect(rows).toHaveCount(3);
    for (const word of ['knife', 'fork', 'Spoon']) {
        await expect(rows.getByText(word, { exact: true })).toBeVisible();
    }
    await expect(page.getByTestId('merge-queue-banner')).toHaveCount(0);
});
