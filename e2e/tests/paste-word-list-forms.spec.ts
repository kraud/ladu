import { test, expect } from '@playwright/test';
import { closePool, deleteDictionaryNouns, deleteUsersByEmail, seedDictionaryNouns } from '../fixtures/db';
import { createdEmails, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * A pasted list finds the base form of an inflected word (word intake step 4a;
 * `.context/features/word-intake.md`, "Paste a list"): a user pastes a plural, sees "plural → word"
 * and saves the word into a new tag.
 *
 * The spec seeds its own invented word, its form rows too, and deletes them after the run: a local
 * e2e database keeps the full lexicon and CI has the small fixtures. The prefix is not the one of
 * `paste-word-list.spec.ts` (`zzintake`), whose cleanup would delete these rows while this spec runs.
 * The words in the other languages are real nouns of the fixtures.
 */
const PREFIX = 'zzplural';
const WORD = `${PREFIX}word`;
const PLURAL = `${WORD}s`;

test.beforeAll(async () => {
    await deleteDictionaryNouns(PREFIX);
    await seedDictionaryNouns([
        {
            english: WORD,
            plural: PLURAL,
            sense: 'e2e woman',
            words: { German: { word: 'Frau', gender: 'die' }, Spanish: { word: 'mujer', gender: 'la' } },
        },
    ]);
});

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await deleteDictionaryNouns(PREFIX);
    await closePool();
});

test('a pasted plural finds its base form, which is saved into a new tag', async ({ page, request }) => {
    const user = await registerAndVerify(request, 'Forms User', ['English', 'German', 'Spanish']);
    await signIn(page, user);

    await page.goto('/add-words');
    await page.getByRole('textbox', { name: 'Words' }).fill(PLURAL);
    await page.getByRole('button', { name: 'Find words' }).click();
    await expect(page.getByRole('heading', { name: 'Check the part of speech' })).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();

    // "plural → word" for the eyes; for a screen reader, the word and then where it came from.
    const origin = page.getByRole('cell', { name: `${WORD} from “${PLURAL}”` });
    await expect(page.getByRole('heading', { name: 'Check the meaning' })).toBeVisible();
    await expect(origin).toContainText(`${PLURAL} →`);

    await page.getByRole('button', { name: 'Build words' }).click();
    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'New (1)' })).toBeVisible();
    await expect(origin).toContainText(`${PLURAL} →`);

    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New tag' }).click();
    await page.getByRole('textbox', { name: 'Tag name' }).fill('Plurals');
    await page.getByRole('button', { name: 'Save 1 word' }).click();

    // The tag has the base form, not the plural.
    await expect(page).toHaveURL(/\/tag\//);
    await expect(page.getByRole('cell', { name: new RegExp(`^${WORD}$`, 'i') })).toHaveCount(1);
    await expect(page.getByRole('cell', { name: new RegExp(PLURAL, 'i') })).toHaveCount(0);
});
