import { test, expect, type APIRequestContext } from '@playwright/test';
import { backdateWordsCreatedAt, closePool, deleteUsersByEmail } from '../fixtures/db';
import { API, authHeader, createdEmails, loginForToken, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * The merge of two words (`.context/features/word-intake.md`, "Merge"): the headline journey. A user
 * owns "Dog / Hund" and, added later, "dog / Hund / perro". They select both in the word list, keep one
 * translation of each, drop Spanish, and get one word with the tags of both.
 */

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await closePool();
});

type Translation = { language: string; cases: { caseName: string; word: string }[] };

const english = (word: string): Translation => ({ language: 'English', cases: [{ caseName: 'singularEN', word }] });
const german: Translation = {
    language: 'German',
    cases: [
        { caseName: 'genderDE', word: 'der' },
        { caseName: 'singularNominativDE', word: 'Hund' },
    ],
};
const spanish: Translation = {
    language: 'Spanish',
    cases: [
        { caseName: 'genderES', word: 'el' },
        { caseName: 'singularES', word: 'perro' },
    ],
};

/** A noun with one new tag, both made by the API. Returns the word id. */
async function createTaggedNoun(request: APIRequestContext, token: string, tag: string, translations: Translation[]) {
    const made = await request.post(`${API}/api/tags`, {
        headers: authHeader(token),
        data: { label: tag, visibility: 'Private', description: '' },
    });
    expect(made.ok()).toBeTruthy();
    const { id: tagId } = (await made.json()) as { id: string };
    const res = await request.post(`${API}/api/words`, {
        headers: authHeader(token),
        data: { partOfSpeech: 'Noun', translations, tagIds: [tagId] },
    });
    expect(res.ok()).toBeTruthy();
    return ((await res.json()) as { id: string }).id;
}

test('a user merges two duplicate words from the word list', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Merge User', ['English', 'German', 'Spanish']);
    const token = await loginForToken(request, user);
    const olderId = await createTaggedNoun(request, token, 'Animals', [english('Dog'), german]);
    await createTaggedNoun(request, token, 'Home', [english('dog'), german, spanish]);
    await backdateWordsCreatedAt([olderId], new Date('2026-01-01T00:00:00Z'));
    await signIn(page, user);

    await page.goto('/words');
    const rows = page.getByRole('row').filter({ hasText: 'Hund' });
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) await row.getByRole('checkbox').click();
    await page.getByRole('button', { name: 'Merge', exact: true }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Merge words' })).toBeVisible();
    const englishRow = page.getByRole('region', { name: 'English' });
    await englishRow.getByRole('button', { name: 'Keep: merged word' }).click();
    // German keeps its default (the kept word). A second press on the only Spanish translation drops it.
    const spanishRow = page.getByRole('region', { name: 'Español' });
    await spanishRow.getByRole('button', { name: 'Keep', exact: true }).click();
    await expect(spanishRow.getByRole('heading')).toContainText('this language will be dropped');

    const summary = page.getByTestId('merge-summary');
    await expect(summary).toContainText('Español “perro” (Merged word)');
    await expect(summary).toContainText('English “Dog” (Kept word)');
    await page.getByRole('button', { name: 'Merge words' }).click();

    await expect(page).toHaveURL(new RegExp(`/word/${olderId}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'dog', exact: true })).toBeVisible();
    await expect(page.getByText('Hund', { exact: true })).toBeVisible();
    await expect(page.getByText('perro')).toHaveCount(0);
    // The tags show in the side panel, which starts closed.
    await page.getByRole('button', { name: 'Tags' }).click();
    await expect(page.getByText('Animals', { exact: true })).toBeVisible();
    await expect(page.getByText('Home', { exact: true })).toBeVisible();

    // Back leads to the word list, which has one word now.
    await page.goBack();
    await expect(page).toHaveURL(/\/words/);
    await expect(rows).toHaveCount(1);
});
