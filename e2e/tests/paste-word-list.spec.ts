import { test, expect } from '@playwright/test';
import { closePool, deleteDictionaryNouns, deleteUsersByEmail, seedDictionaryNouns } from '../fixtures/db';
import { createdEmails, createNoun, loginForToken, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * "Add all words from a list" (word intake step 3; `.context/features/word-intake.md`, "Paste a list"):
 * the headline journey. A user pastes four words, corrects one meaning, and saves into a new tag.
 *
 * The spec seeds its own invented words (`zzintake…`) in the dictionary tables and deletes them after
 * the run: a local e2e database keeps the full lexicon and CI has the small fixtures, so the senses of
 * a real word differ between the two. The words in the other languages are real nouns of the
 * fixtures, so their forms are looked up as usual.
 */
const PREFIX = 'zzintake';
const noun = (german: string, gender: string, spanish: string, article: string) => ({
    German: { word: german, gender },
    Spanish: { word: spanish, gender: article },
});

test.beforeAll(async () => {
    await deleteDictionaryNouns(PREFIX);
    await seedDictionaryNouns([
        { english: 'zzintakepet', sense: 'e2e dog', words: noun('Hund', 'der', 'perro', 'el') },
        { english: 'zzintakepet', sense: 'e2e book', senseOrder: 1, words: noun('Buch', 'das', 'libro', 'el') },
        { english: 'zzintakehome', sense: 'e2e home', words: noun('Haus', 'das', 'casa', 'la') },
        { english: 'zzintakecity', sense: 'e2e city', words: noun('Stadt', 'die', 'ciudad', 'la') },
    ]);
});

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await deleteDictionaryNouns(PREFIX);
    await closePool();
});

test('a user pastes a list, corrects one meaning, and saves the new words into a tag', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Paste User', ['English', 'German', 'Spanish']);
    await createNoun(request, await loginForToken(request, user), 'zzintakehome', 'Haus');
    await signIn(page, user);

    await page.goto('/addWord');
    await page.getByRole('link', { name: 'Start from a list of words' }).click();
    await page.getByRole('textbox', { name: 'Words' }).fill('zzintakepet, zzintakehome\nzzintakecity, zzintakenothing');
    await page.getByRole('button', { name: 'Find words' }).click();

    // Part of speech: the word that the dictionary does not have is on top.
    await expect(page.getByRole('heading', { name: 'Check the part of speech' })).toBeVisible();
    await expect(page.getByTestId('intake-row').first()).toContainText('zzintakenothing');
    await page.getByRole('button', { name: 'Next' }).click();

    // Meaning: the second meaning of one word.
    await page.getByRole('button', { name: 'Show the meanings of zzintakepet' }).click();
    await page.getByRole('radiogroup', { name: 'Meaning of zzintakepet' }).getByRole('radio', { name: /e2e book/ }).click();
    await page.getByRole('button', { name: 'Build words' }).click();

    // Summary: 2 new, 1 that the user has, 1 not found.
    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
    // A tab of the summary with its count.
    const tab = (label: string, count: number) => page.getByRole('tab', { name: `${label} (${count})` });
    await expect(tab('New', 2)).toBeVisible();
    await expect(tab('Existing', 1)).toBeVisible();
    await expect(tab('Not found', 1)).toBeVisible();

    // The save waits until the word that was not found is dropped.
    await expect(page.getByRole('button', { name: 'Save 2 words' })).toBeDisabled();
    await page.getByRole('tab', { name: 'Not found (1)' }).click();
    await page.getByRole('button', { name: 'Drop zzintakenothing' }).click();

    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New tag' }).click();
    await page.getByRole('textbox', { name: 'Tag name' }).fill('Pasted words');
    await page.getByRole('button', { name: 'Save 2 words' }).click();

    // The tag has the 2 new words, and the word that the user already had (the checkbox is on).
    await expect(page).toHaveURL(/\/tag\//);
    await expect(page.getByRole('heading', { name: 'Pasted words' })).toBeVisible();
    for (const word of ['zzintakepet', 'zzintakecity', 'zzintakehome']) {
        await expect(page.getByRole('cell', { name: new RegExp(word, 'i') })).toHaveCount(1);
    }
    // The chosen meaning was saved: "book", not "dog".
    await expect(page.getByRole('cell', { name: /Buch/ })).toBeVisible();
    await expect(page.getByRole('cell', { name: /Hund/ })).toHaveCount(0);
});
