import { test, expect } from '@playwright/test';
import { closePool, deleteUsersByEmail } from '../fixtures/db';
import { API, authHeader, createdEmails, createNoun, loginForToken, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * Follow hiding (`.context/features/word-intake.md`): the headline journey. A user who owns
 * "knife / Messer" follows a tag with the same word. The word list does not show the followed word;
 * the tag page lists it as hidden, and "Show anyway" brings it back.
 */

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await closePool();
});

test('a followed word that the user already has is hidden, and can be shown again', async ({ page, request }) => {
    const author = await registerAndVerify(request, 'Hiding Author', ['English', 'German']);
    const authorToken = await loginForToken(request, author);
    const followedId = await createNoun(request, authorToken, 'Knife', 'Messer');
    const created = await request.post(`${API}/api/tags`, {
        headers: authHeader(authorToken),
        data: { label: `Kitchen ${Date.now()}`, visibility: 'Public' },
    });
    expect(created.ok()).toBeTruthy();
    const tagId = ((await created.json()) as { id: string }).id;
    const linked = await request.post(`${API}/api/tags/links`, {
        headers: authHeader(authorToken),
        data: { tagIds: [tagId], wordIds: [followedId] },
    });
    expect(linked.ok()).toBeTruthy();

    const follower = await registerAndVerify(request, 'Hiding Follower', ['English', 'German']);
    const followerToken = await loginForToken(request, follower);
    await createNoun(request, followerToken, 'knife', 'Messer');
    const followed = await request.post(`${API}/api/tags/${tagId}/follow`, { headers: authHeader(followerToken) });
    expect(followed.ok()).toBeTruthy();
    await signIn(page, follower);

    const messerRows = page.getByRole('row').filter({ hasText: 'Messer' });
    await page.goto('/words');
    await expect(messerRows).toHaveCount(1);

    await page.goto(`/tag/${tagId}`);
    await page.getByRole('tab', { name: 'Hidden (1)' }).click();
    const hidden = page.getByTestId('hidden-words');
    await expect(hidden).toContainText('You have a matching word: knife / Messer');
    await hidden.getByRole('button', { name: 'Show anyway' }).click();
    await expect(page.getByTestId('shown-anyway')).toContainText('Knife / Messer');
    await expect(page.getByRole('tab', { name: 'Hidden (0)' })).toBeVisible();

    await page.goto('/words');
    await expect(messerRows).toHaveCount(2);
});
