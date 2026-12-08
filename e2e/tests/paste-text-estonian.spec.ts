import { test, expect } from '@playwright/test';
import { closePool, deleteDictionaryNouns, deleteUsersByEmail, seedDictionaryNouns } from '../fixtures/db';
import { createdEmails, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * "Add all words from a text" with an Estonian text (Estonian data plan, `.context/features/word-intake.md`,
 * "The forms of the index"): two case forms of one noun give one new word, its base form, and that word
 * is saved with its English meaning.
 *
 * The spec seeds its own invented noun, with index-only cases as the Estonian ingest names them
 * (`inessSgEE`, `illSg2EE`), and deletes it after the run: a local e2e database can have older Estonian
 * rows than CI. That the ingest and the load give these rows for real words is a backend test
 * (`lexiconEstonian.test.js`).
 */
const PREFIX = 'zzeesti';
const HOUSE = `${PREFIX}maja`;
const IN_THE_HOUSE = `${HOUSE}s`;
const INTO_THE_HOUSE = `${PREFIX}majja`;
const ENGLISH = `${PREFIX}house`;
const TEXT = `${IN_THE_HOUSE} ja ${INTO_THE_HOUSE}, Zzqname.`;

test.beforeAll(async () => {
    await deleteDictionaryNouns(PREFIX);
    await seedDictionaryNouns([
        {
            english: ENGLISH,
            sense: 'e2e house',
            words: {
                Estonian: {
                    word: HOUSE,
                    forms: { singularNimetavEE: HOUSE, inessSgEE: IN_THE_HOUSE, illSg2EE: INTO_THE_HOUSE },
                },
            },
        },
    ]);
});

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await deleteDictionaryNouns(PREFIX);
    await closePool();
});

test('two case forms of an Estonian noun give one new word, which is saved as its base form', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Text Estonian User', ['English', 'Estonian']);
    await signIn(page, user);

    await page.goto('/add-words-from-text');
    await page.getByRole('combobox', { name: 'Language of the list' }).click();
    await page.getByRole('option', { name: /Eesti/ }).click();
    await page.getByRole('textbox', { name: 'Text' }).fill(TEXT);
    await page.getByRole('button', { name: 'More ways to get words' }).click();
    await page.getByRole('menuitem', { name: 'Go through the steps' }).click();

    // Choose words: one base form for the two case forms; "ja" is a common word and the name is unknown.
    await expect(page.getByRole('heading', { name: 'Choose words' })).toBeVisible();
    const tab = (label: string, count: number) => page.getByRole('tab', { name: `${label} (${count})` });
    await expect(tab('New', 1)).toBeVisible();
    await expect(page.getByRole('checkbox', { name: HOUSE })).toBeChecked();
    await expect(tab('Common', 1)).toBeVisible();
    await expect(tab('Not in the dictionary', 1)).toBeVisible();

    await page.getByRole('button', { name: 'Look up 1 word' }).click();
    await expect(page.getByRole('heading', { name: 'Check the part of speech' })).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: 'Check the meaning' })).toBeVisible();
    await page.getByRole('button', { name: 'Build words' }).click();

    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New tag' }).click();
    await page.getByRole('textbox', { name: 'Tag name' }).fill('Estonian text');
    await page.getByRole('button', { name: 'Save 1 word' }).click();

    // The saved word: the base form with its English meaning, not a form of the text.
    await expect(page).toHaveURL(/\/tag\//);
    await expect(page.getByRole('cell', { name: new RegExp(`^${HOUSE}$`, 'i') })).toHaveCount(1);
    await expect(page.getByRole('cell', { name: new RegExp(ENGLISH, 'i') })).toHaveCount(1);
    await expect(page.getByRole('cell', { name: new RegExp(`${IN_THE_HOUSE}|${INTO_THE_HOUSE}`, 'i') })).toHaveCount(0);
});
