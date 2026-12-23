import { test, expect, type Page } from '@playwright/test';
import { closePool, deleteDictionaryNouns, deleteUsersByEmail, seedDictionaryNouns } from '../fixtures/db';
import { createdEmails, createNoun, loginForToken, registerAndVerify, signIn } from '../fixtures/practice';

/**
 * "Add all words from a text" (word intake step 4b; `.context/features/word-intake.md`, "Paste a text"):
 * the headline journeys. A user pastes a short text with an inflected form, common words, a word that
 * the user has and an unknown name, and saves the one new word into a new tag: once by the automatic
 * path (with the way to the steps and back), once by the steps.
 *
 * The spec seeds its own invented words, their form rows too, and deletes them after the run: a local
 * e2e database keeps the full lexicon and CI has the small fixtures. The prefix is not `zzintake`
 * (`paste-word-list.spec.ts`) or `zzplural` (`paste-word-list-forms.spec.ts`): their cleanup would
 * delete these rows while this spec runs. The words in the other languages are real nouns of the fixtures.
 */
const PREFIX = 'zztext';
const PET = `${PREFIX}pet`;
const PETS = `${PET}s`;
const HOME = `${PREFIX}home`;
const TEXT = `The ${PETS} and the ${HOME} of Zzqname.`;

// One worker for the whole file. With `fullyParallel`, each test gets its own worker, and each worker runs the
// hooks below: the first test to finish deletes the dictionary words that the other one still needs.
test.describe.configure({ mode: 'default' });

test.beforeAll(async () => {
    await deleteDictionaryNouns(PREFIX);
    await seedDictionaryNouns([
        { english: PET, plural: PETS, sense: 'e2e dog', words: { German: { word: 'Hund', gender: 'der' }, Spanish: { word: 'perro', gender: 'el' } } },
        { english: HOME, sense: 'e2e home', words: { German: { word: 'Haus', gender: 'das' }, Spanish: { word: 'casa', gender: 'la' } } },
    ]);
});

test.afterAll(async () => {
    await deleteUsersByEmail(createdEmails);
    await deleteDictionaryNouns(PREFIX);
    await closePool();
});

/** A user with English, German and Spanish who already has the word HOME, on the text page with the text typed. */
async function openWithText(page: Page, request: Parameters<typeof registerAndVerify>[0], name: string) {
    const user = await registerAndVerify(request, name, ['English', 'German', 'Spanish']);
    await createNoun(request, await loginForToken(request, user), HOME, 'Haus');
    await signIn(page, user);

    await page.goto('/addWord');
    await page.getByRole('link', { name: 'Paste a text', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Add all words from a text' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Text' }).fill(TEXT);
}

/** Saves into a new tag from the bottom bar (the result and the summary have the same one); the tag page lists only the base form. */
async function saveIntoNewTag(page: Page, label: string) {
    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New tag' }).click();
    await page.getByRole('textbox', { name: 'Tag name' }).fill(label);
    await page.getByRole('button', { name: 'Save 1 word' }).click();

    await expect(page).toHaveURL(/\/tag\//);
    await expect(page.getByRole('heading', { name: label })).toBeVisible();
    await expect(page.getByRole('cell', { name: new RegExp(`^${PET}$`, 'i') })).toHaveCount(1);
    await expect(page.getByRole('cell', { name: new RegExp(PETS, 'i') })).toHaveCount(0);
    // The word that the user has was not ticked, so it does not get the tag.
    await expect(page.getByRole('cell', { name: new RegExp(HOME, 'i') })).toHaveCount(0);
}

test('the automatic path finds the one new word, goes to the steps and back, and saves it into a new tag', async ({ page, request }) => {
    await openWithText(page, request, 'Text Auto User');
    await page.getByRole('button', { name: 'Get words automatically' }).click();

    // The result: one new word (the base form of the plural).
    const newWords = page.locator('.stat-card', { has: page.getByText('new word', { exact: true }) });
    await expect(newWords.locator('.s-num')).toHaveText('1');

    // "Go through the steps" opens "Choose words"; with no change, "Finish automatically" returns to the same result.
    await page.getByRole('button', { name: 'Go through the steps' }).click();
    await expect(page.getByRole('list', { name: 'Steps' }).locator('[aria-current="step"]')).toContainText('Choose words');
    await page.getByRole('button', { name: 'Finish automatically' }).click();
    await expect(newWords.locator('.s-num')).toHaveText('1');

    await saveIntoNewTag(page, 'Text words');
});

test('the steps show the groups of the text and "plural → word", and save the new word into a new tag', async ({ page, request }) => {
    await openWithText(page, request, 'Text Steps User');
    await page.getByRole('button', { name: 'More ways to get words' }).click();
    await page.getByRole('menuitem', { name: 'Go through the steps' }).click();

    // Choose words: the new base form is ticked; the word the user has, the common words and the name are not.
    await expect(page.getByRole('heading', { name: 'Choose words' })).toBeVisible();
    const tab = (label: string, count: number) => page.getByRole('tab', { name: `${label} (${count})` });
    await expect(tab('New', 1)).toBeVisible();
    await expect(page.getByRole('checkbox', { name: PET })).toBeChecked();
    await tab('Existing', 1).click();
    await expect(page.getByRole('checkbox', { name: HOME })).not.toBeChecked();
    await tab('Common', 3).click();
    for (const word of ['the', 'and', 'of']) await expect(page.getByRole('checkbox', { name: word })).not.toBeChecked();
    await tab('Not in the dictionary', 1).click();
    await expect(page.getByRole('checkbox', { name: /zzqname/i })).not.toBeChecked();

    await page.getByRole('button', { name: 'Look up 1 word' }).click();
    await expect(page.getByRole('heading', { name: 'Check the part of speech' })).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();

    // "plural → word" for the eyes; for a screen reader, the word and then where it came from.
    await expect(page.getByRole('heading', { name: 'Check the meaning' })).toBeVisible();
    await expect(page.getByRole('cell', { name: `${PET} from “${PETS}”` })).toContainText(`${PETS} →`);
    await page.getByRole('button', { name: 'Build words' }).click();

    await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
    await expect(tab('New', 1)).toBeVisible();
    await saveIntoNewTag(page, 'Text steps');
});
