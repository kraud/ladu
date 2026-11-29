# Plan: Word intake step 0, store the meaning (meaning key)

Status: in progress. Slices 1 to 5 are built (2026-11-29). Slice 6: the script, guide and e2e spec are built and the local backfill ran; the docs fold is open. Step 0 of `.context/plans/word-intake-roadmap.md`.

Goal: each Word stores a stable **meaning key**: the dictionary sense that the word is. Ladu shows the meaning on the word page. Later steps (duplicate warning and merge, hiding followed duplicates, pasted word lists, pasted text) compare meanings, not only text.

Branch and PR: all work goes on the existing branch `multi-word-intake-process`. That branch already holds the roadmap docs commit (`cd84575`). One PR has the roadmap docs and step 0. This is an accepted exception to the roadmap rule "Do not put two steps in one PR" (roadmap, "Branches and PRs"), because the roadmap commit only adds docs. The PR has 6 slices, and each slice is one commit. The user makes all commits. Each suggested commit message ends with the attribution line that the session gives (`.context/README.md`, "Conventions").

## How to work through this plan

- Read `CLAUDE.md`, `.context/README.md`, `.context/guides/testing-policy.md` and the roadmap first.
- Do one slice at a time. Start each slice with a plain-language overview for the user, before you change any file. Stop at the end of each slice. Give the commit message and wait for the user.
- Write tests and docs in the same slice as the code. Use functional tests (testing policy §2). Backend integration tests use `require('./request')`, never `supertest` directly. Backend mocks use `mockModule` (testing policy §8).
- Never pipe a test command through `tail` or `head`.
- When this plan says "check during slice N", verify the fact in the code before you build on it. If the fact is wrong, stop and tell the user.
- "Open points found while planning" (near the end) lists the gaps found after the design. All are **resolved** (2026-11-29): apply the "Resolution" column. A reference "see O-n" in a slice means: do what that resolution says.

## Concepts

- **Meaning key.** The name of one dictionary sense: part of speech + English entry word + Wiktionary sense label. Example: `Verb` + `run` + `to move quickly on two feet`. English is only the internal hub of the dictionary data. The key does not make English a "primary" language for the user.
- **Position hint.** The place of the sense in the dictionary data (`entry_order`, `sense_order`). Ladu stores it next to the key, but it is **not** part of the key. A lexicon rebuild can change the numbers. A rebuild also gives new row ids, so the key never uses a row id.
- **Inference.** Ladu finds the meaning from the word's own translations. It takes the base form of each translation ("run", "rennen", "correr"). It finds the senses in the dictionary that list these base forms. The sense that matches the most languages wins.
- **Tie.** Two or more senses match the same, highest number of languages. Example: English "run" + German "laufen" match many senses of "run". Ladu then takes the first one in dictionary order (the main sense) and marks it `inferred_tie`.
- **Fits.** A given sense **fits** a word when it is one of the winners of the inference: it matches as many languages as the best sense. A chosen sense or a stored key that fits stays. The tie rule (take the main sense) applies only when the word has no key yet.
- **Status.** `chosen`: the user picked the sense (Start from a word) or the onboarding pool names it. `inferred`: one clear winner. `inferred_tie`: a tie. No key: the status is null.
- **Lock.** A per-word "do not ask again" flag. When it is on, an edit never changes or questions the key.
- **Backfill.** A one-time script run that gives a key to the existing words, by inference.
- **Idempotent.** A second run of the same script changes nothing. It fills only words with no key.
- **Expand-only migration.** A migration that only adds things (columns, an index, a constraint). The release before it still works after it runs (`.context/guides/infrastructure-guide/02-environments-and-databases.md`, "Migrations and the expand/contract rule"). A new NOT NULL column is safe there only with a default.

## Facts from the code (checked on 2026-11-29)

- `words` is at `backend/src/db/schema.ts:365`, `translations` at `:394`, `translation_cases` at `:406` (`case_name`, `word`). A Word stores no sense today.
- `lexeme_translations` is at `schema.ts:916`. One row per (English entry, sense, target word). Columns: `english_lemma`, `english_search_key`, `part_of_speech`, `entry_order`, `sense`, `sense_order`, `language`, `word`, `word_order`, `search_key`. Indexes: `lexeme_translations_english_idx` (part_of_speech, english_search_key) at `:947` and `lexeme_translations_word_idx` (language, part_of_speech, search_key) at `:949`. Target languages: Estonian, French, German, Spanish. English is only in `english_lemma`.
- `searchKey()` (`backend/lib/lexicon/searchKey.ts`) = NFC + trim + lowercase, accents kept.
- Measured by the user on the local dev lexicon: 124,938 distinct senses. 4 have an empty label. Only 13 labels repeat inside one (english_lemma, part_of_speech), for 26 senses. So (part of speech, lemma, label) is unique for all but 26 senses. Treating those 26 as one meaning is harmless.
- Measured by the user (test inference on 1,252 seed words): one sense matches all languages 70%; ties 19%; a unique best sense that matches only some languages 26 words; a best sense with a tie on some languages 55; no candidate 55.
- The latest migration is `backend/src/db/migrations/0034_mastered_language_pairs.sql` (journal `meta/_journal.json`, idx 34). The next is `0035`. A check constraint pattern exists: `users_onboarding_status_check` (`schema.ts:246`, migration `0030_onboarding_status.sql`).
- Word creation sites (from `grep "insert(words)"`):
  - `backend/controllers/wordController.ts:743`, inside **`setWord`** (`:703`; the design called it "createWord"). It serves `POST /api/words`: manual entry, type-ahead and Start from a word.
  - `backend/services/onboardingService.ts:109`, inside `createOnboarding` (`:76`).
  - `backend/services/wordService.ts:341`, inside `cloneWordsForUser` (`:333`). The tag clone and the word clone both use it. It takes `WordResponse[]` (assembled words), not word rows.
  - `backend/lib/demoTemplate.ts:136` (template seed, `seedDemoTemplate` at `:90`) and `:265` (copy to a demo account, `cloneDemoTemplate` at `:214`).
  - `backend/scripts/bench-exercises.ts:39` (a dev bench script; its words stay without a key, the backfill covers them).
- `updateWord` is at `wordController.ts:799`. It answers 400 "Word not found" (`:807`) and **401** "User not authorized" (`:815`). `getWordById` (`:637`) answers 400 "Word not found" and **403** "User not authorized". The frontend maps errors by message, not by status (`frontend/src/features/words/errors.ts`).
- In `updateWord`, two case inserts use `db.insert` inside the `tx` callback (`wordController.ts:942` and `:979`), so they run outside the transaction. See open point O-13.
- `WordResponse` is at `wordService.ts:79` and `assembleWord` at `:217`. Every word response (`GET /api/words/:id`, `POST`, `PUT`, clone) goes through `assembleWord`. `GET /api/words/simple` builds its own rows (`simplifyWord`, `wordController.ts:289`) and does not need the meaning.
- The routes are in `backend/routes/wordRoutes.js`. `router.put('/:id', protect, updateWord)` is at line 23.
- `SenseKey` is at `backend/services/dictionary/translate.ts:158` and `SenseSuggestion` at `:165`. A suggestion carries `english` (= `englishLemma`) and `sense` (the label). `senseWords` (`:288`) reads one sense by key.
- The frontend `SenseSuggestion` (`frontend/src/features/autocomplete/types.ts:60`) has `english` and `sense`. `WordDraft` (`types.ts:106`) has only `partOfSpeech` and `translations`: the sense does **not** reach the save today. The flow is `SensePreview` (`useCreateDraft`, `onDraft`) → `AddWordPage.handleDraft` (keeps `draft` in state) → `WordForm` → `AddWordPage.handleSubmit` → `useCreateWord`.
- `KEY_CASES` (`backend/lib/onboardingPool.ts:112`) lists the cases a translation **must have to be saved**. It includes gender groups (`genderES`, `genderDE`, `genderFR`), so it is not a list of base forms. It has no Conjunction and no Preposition. The base-form case names for all six parts of speech are in `getRequiredFieldsData` (`wordController.ts:134`). Conjunction: `conjunctionEN/ES/DE/EE/FR` (`:189`). Preposition: `prepositionEN/ES/DE/EE/FR` (`:208`). They are also in `frontend/src/ts/enums.ts` (`ConjunctionCases`, `PrepositionCases`).
- The English verb has only `simplePresent1sEN` as its base case (`enums.ts:234`, "DEFAULT CASE"). There is no English infinitive case.
- `PoolConcept.senseKey` (`onboardingPool.ts:42`) is `<entryOrder>.<senseOrder>` or `manual`. The pool file `backend/scripts/onboarding/pool.tsv` has 583 `keep` lines: 527 `0.0`, 2 `manual`, the rest other numbers. It also has a `sense` column (the label at build time). `SelectedConcept` (`services/onboarding/select.ts:42`) has only `id`, `topic`, `topics`, `partOfSpeech`, `translations`. The pool concept (with `senseKey` and `words.English`) is found by `id` in `poolData().pool`.
- Backend tests empty `lexemes` and `lexeme_translations` in `clearDB()` (`backend/tests/db.js`). A test loads the translation fixture with `loadLexiconFile(pool, TRANSLATIONS)` (pattern: `backend/tests/dictionary.test.js:697`, `:725`).
- `backend/tests/snapshots.test.js` snapshots a word response (`__snapshots__/snapshots.test.js.snap`, "a full Word with 3 languages"). A new `meaning` field changes that snapshot.
- Script pattern: a small `.js` wrapper registers `tsx/cjs`, loads `.env` outside production, calls one TS function, prints one line, and calls `pool.end()` (`backend/scripts/seed-demo-template.js`, `backend/scripts/purge.js`). On the VPS: `docker exec backend-<env> node scripts/<file>.js`.
- The e2e backend start runs `migrate`, then `lexicon:load:fixture` (`--if-empty`), then `demo:template` (`e2e/playwright.config.ts:96`). The translation fixture (`backend/scripts/lexicon/fixtures/translations-en-fixture.jsonl`) has 13 English entries: in, because, bank, big, after, eat, run, lake, house, quickly, sea, ago, dance, dog, water, "neither … nor". "stroll" is **not** in it. Useful senses of `Verb run`:
  - `0.0` "to move quickly on two feet": Estonian jooksma, French courir, German rennen, laufen, Spanish correr, apeonar.
  - `0.5` "to flow": French s'écouler, couler, German fließen, rinnen, Spanish correr.
  - German `laufen` is also in `0.1`, `0.6`, `0.9`, `0.11`, `0.14`, `0.18`.
- The UI has five locale folders: `frontend/public/locales/{en,es,de,ee,fr}/wordRelated.json`. The sidebar strings are under `wordForm.sidebar` (`en/wordRelated.json:181`).
- The sidebar sections are built by `useWordSidebarSections` (`frontend/src/features/words/layout/SidebarFields.tsx`). `WordPage` (`frontend/src/features/words/pages/WordPage.tsx:323`) and `WordForm` (`frontend/src/features/words/form-engine/WordForm.tsx:150`) call it.
- `ConfirmDialog` (`frontend/src/components/common/ConfirmDialog.tsx`) has no checkbox. The primitives `components/ui/alert-dialog.tsx`, `dialog.tsx` and `checkbox.tsx` exist.

## Today vs Target

| Topic | Today | Target |
|---|---|---|
| Word meaning | Not stored. Only text forms. | `words` has a meaning key (lemma + label), position hints, a status and a lock. |
| Start from a word | The picked sense is lost at save. | The save sends `meaning: { lemma, sense }`. The server stores it as `chosen` when it fits. |
| Type-ahead and manual entry | No sense. | The server infers the meaning at save. |
| Onboarding | No sense on the Word. | `chosen` from the pool's sense key; `manual` concepts by inference. |
| Clone, demo | No sense. | The clone and the demo copy copy the key. The demo template seed infers it. |
| Edit | No sense. | The server checks the key after each save. When it no longer fits, the user chooses (keep or use the new one, and can lock). |
| Word page | No meaning shown. | A read-only line "Meaning: run (to move quickly on two feet)", with "inferred" for an inferred key. |
| Existing words | No key. | A backfill script gives keys by inference. |
| Lexicon rebuild | Nothing checks user data. | `--check` counts the keys with no match; `--repair` fixes the unlocked ones. |

## Decisions

All were decided with the user before this plan.

| ID | Decision | Rejected |
|---|---|---|
| M-1 | Data approach A: new nullable columns on `words`: `meaning_lemma` (text), `meaning_sense` (text, may be `''`), `meaning_entry_order`, `meaning_sense_order` (integer, hints only), `meaning_status` (varchar with a check: `chosen`, `inferred`, `inferred_tie`; null when there is no key), `meaning_locked` (boolean, NOT NULL, default false). Index on (`user_id`, `part_of_speech`, `meaning_lemma`, `meaning_sense`). Expand-only migration. | B: a one-to-one table `word_meanings` (an extra join in every query). C: a jsonb column (poor indexing for the step 2 SQL match). |
| M-2 | The key that later steps compare = `part_of_speech` + `meaning_lemma` + `meaning_sense`. The hints are not part of it. | A lexeme row id (rows are rebuilt each quarter, roadmap WI-5). `SenseKey` numbers as the key (a rebuild can change them). |
| M-3 | Statuses `chosen`, `inferred`, `inferred_tie`. A tie stores the main sense (lowest `entry_order`, `sense_order`) as `inferred_tie`. **This replaces part of roadmap WI-6** ("an unclear match keeps no key"): now only "no match" keeps no key. Slice 6 updates the roadmap. | No key on a tie (19% of the seed words would have no key). |
| M-4 | One inference function, `inferMeaning`, in `backend/services/dictionary/meaning.ts`. Backfill, create, edit, repair, onboarding (`manual`) and the demo seed use it. No other copy. | One matcher per write path. |
| M-5 | The base-form case names go into one shared module, `backend/lib/baseForms.ts`. `KEY_CASES` moves there too. Onboarding and the inference import it. Conjunction and Preposition are added. | Reading `KEY_CASES` as base forms (it has gender groups and lacks two parts of speech). |
| M-6 | Fits = the sense is one of the winners. A chosen sense on create and a stored key on edit use this rule. The tie rule applies only when there is no key yet. | "Fits = the single best sense" (a valid choice in a tie would be replaced). |
| M-7 | `POST /api/words` takes an optional `meaning: { lemma, sense }`. When that sense exists for the part of speech and fits: `chosen`, with hints. Else: the inference. | Trusting the client key without a check. |
| M-8 | `PUT /api/words/:id`: after the save, run the inference. In order: (1) locked → no change; (2) the edit changes no base form and there is a stored key, or the stored key still fits → keep, nothing shown; (3) no stored key → store the inferred key silently; (4) the stored key no longer fits → do **not** change it, and answer with `meaningProposal: { current, proposed | null }`. Reason (the user): "we trust the user to know better if the meaning changed". | Changing the key silently on edit. |
| M-9 | New endpoint `PUT /api/words/:id/meaning` with `{ action: 'keep' | 'accept', lock: boolean }`, owner only. `accept` recomputes the inference on the server and stores it, or clears the key when no sense fits. It never takes a key from the client. `keep` leaves the key. `lock` sets `meaning_locked`. | A client-sent key. |
| M-10 | Onboarding: senseKey `e.s` → read the label of (the concept's English word, part of speech, `entry_order` e, `sense_order` s) at write time → `chosen`. `manual` → the inference. Batched (onboarding inserts up to 150 words). | Using the label in `pool.tsv` without a check (it can be stale after a rebuild). |
| M-11 | Clone (`cloneWordsForUser`) copies the lemma, label, hints and status. It does not copy `meaning_locked` (the user's own choice); the copy gets false. Demo: the template seed runs the inference; the copy to a demo account copies the columns. | Inferring again on clone (slower, and can lose a `chosen` key). |
| M-12 | Every word response gets `meaning: { lemma, sense, status } | null`. A word of a followed tag shows the owner's meaning, read-only. | Leaving the status out (the UI then cannot say "inferred"). |
| M-13 | Word page sidebar: a read-only line "Meaning: run (to move quickly on two feet)". It adds "inferred" for `inferred` and `inferred_tie`. No change control in step 0. Strings in all five UI languages. | A change control (more UI). A hidden meaning (it fails commandment 7: the user cannot see what Ladu knows). |
| M-14 | Change prompt after an edit save (case 4): "The meaning of this word seems to have changed. Before: … Now: …". Buttons "Keep the old meaning" and "Use the new meaning", and a checkbox "Do not ask again for this word". With `proposed` null, "Now" says that no meaning was found, and "Use the new meaning" clears it. The answer calls `PUT /api/words/:id/meaning`. Closing the dialog = keep. Ladu asks again at the next edit that is still case 4. | No prompt (silent change, or a key that is wrong forever). |
| M-15 | Script `backend/scripts/meaning/`: `--dry-run` (report only: counts per status, the words with no match); normal run (fills only words with no key; idempotent); `--check` (counts stored keys that no longer exist in `lexeme_translations`); `--repair` (infers again for those words, except locked ones, which are only listed; no user prompt; the report lists the changes). Run order: local → staging → production. The commands go into infrastructure guide file 02, next to the lexicon reload, with a step "run the meaning check" in the reload procedure. | No check (roadmap WI-7). |
| M-16 | Tests as in "Testing" per slice. One e2e spec `e2e/tests/meaning-key.spec.ts`. | e2e checks of API rules (testing policy §3). |
| M-17 | One PR on `multi-word-intake-process` with the roadmap docs and step 0, 6 slices. | A separate PR for the roadmap docs. |

## Slices

### Slice 1: Migration, shared base forms, `inferMeaning`

**Overview for the user (say this first).** This slice adds the new columns to `words`. No code writes them yet, so the app works as before. It moves the list of base-form fields into one shared file, so the onboarding and the new inference read the same list. It adds the inference function and its tests. Explain: what a migration is and why it must be expand-only here; what a base form is; how the ranking works (count matched languages, the top count wins, a tie takes the main sense).

**Files.**

1. `backend/src/db/schema.ts`, table `words` (`:365`). Add the columns:
   ```ts
   meaningLemma:      text('meaning_lemma'),
   meaningSense:      text('meaning_sense'),
   meaningEntryOrder: integer('meaning_entry_order'),
   meaningSenseOrder: integer('meaning_sense_order'),
   meaningStatus:     varchar('meaning_status', { length: 16 }),
   meaningLocked:     boolean('meaning_locked').notNull().default(false),
   ```
   Add to the table callback (it holds `words_created_at_id_idx` today):
   ```ts
   index('words_meaning_idx').on(table.userId, table.partOfSpeech, table.meaningLemma, table.meaningSense),
   check('words_meaning_status_check', sql`meaning_status IN ('chosen', 'inferred', 'inferred_tie')`),
   ```
   Add a short comment: the key is (part of speech, lemma, label); the orders are hints; cite this plan (later: `features/autocomplete.md`, "Meaning key"). Open point O-10 asks about one more check constraint.
2. Generate the migration: `npm run db:generate -w backend -- --name words_meaning_key`. Check during slice 1 that the file is `backend/src/db/migrations/0035_words_meaning_key.sql`, with a new `meta/0035_snapshot.json` and a journal entry. Read the SQL. It must hold only `ADD COLUMN` (5 nullable, 1 `boolean DEFAULT false NOT NULL`), `ADD CONSTRAINT ... CHECK`, and `CREATE INDEX`. No `DROP`, no `ALTER ... SET NOT NULL` on an existing column. This fits the expand/contract rule (guide 02, "Migrations and the expand/contract rule"): a NOT NULL column with a default is allowed. Apply it: `npm run db:migrate` and `npm run db:migrate:test`.
3. New `backend/lib/baseForms.ts`:
   - Move `KEY_CASES` here from `lib/onboardingPool.ts:112`, unchanged. In `onboardingPool.ts`, import it from the new module (keep `hasKeyCases` in `onboardingPool.ts`; it uses `PLURAL_ONLY_NOUNS_EN`). Update the comment in `backend/scripts/lexicon/onboarding-forms.ts:6`, which cites `lib/onboardingPool.ts KEY_CASES`.
   - Add `BASE_FORM_CASES: Record<partOfSpeech, Record<language, string[]>>`: the case names that hold the base form, in order of preference. Take them from `getRequiredFieldsData` (`wordController.ts:134`), without the gender fields:
     - Noun: English `singularEN`, Spanish `singularES`, German `singularNominativDE`, Estonian `singularNimetavEE`, French `singularFR`.
     - Verb: `simplePresent1sEN`, `infinitiveNonFiniteSimpleES`, `infinitiveDE`, `infinitiveMaEE`, `infinitiveFR`.
     - Adjective: `positiveEN`, Spanish `maleSingularES` then `neutralSingularES`, `positiveDE`, `algvorreEE`, `maleSingularFR`.
     - Adverb: `adverbEN`, `adverbES`, `adverbDE`, `adverbEE`, `adverbFR`.
     - Conjunction: `conjunctionEN`, `conjunctionES`, `conjunctionDE`, `conjunctionEE`, `conjunctionFR`.
     - Preposition: `prepositionEN`, `prepositionES`, `prepositionDE`, `prepositionEE`, `prepositionFR`.
     Check during slice 1 each name against `frontend/src/ts/enums.ts`.
   - Add `baseFormOf(partOfSpeech, language, cases): string | null`: the first non-empty case of the list, else null. For an English plural-only noun (`PLURAL_ONLY_NOUNS_EN`, `onboardingPool.ts:135`), `pluralEN` is a fallback when `singularEN` is empty. (To avoid a circular import, the list can move to `baseForms.ts` and `onboardingPool.ts` re-exports it. Check during slice 1.)
   - Correlative conjunctions: the translation table writes "weder … noch", but a saved word may hold `conjunctionDE` "weder" and `secondPartDE` "noch" (`features/conjunctions-prepositions.md` Q11). Check during slice 1 how a saved correlative stores its parts (the `correlative*` and `secondPart*` cases in `enums.ts`). If it stores them apart, the base form is `<first> … <second>` (with the "…" character the table uses) when the correlative box is `'true'`. Tell the user what you found.
4. New `backend/services/dictionary/meaning.ts`. Follow the `require` style of `translate.ts`. Take an executor parameter (`db` or a transaction `tx`; type pattern `type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]` from `onboardingService.ts:17`), so that callers inside a transaction can use it. Exports:
   ```ts
   export type MeaningStatus = 'chosen' | 'inferred' | 'inferred_tie';
   export interface MeaningKey { lemma: string; sense: string }
   export interface SenseRef extends MeaningKey { entryOrder: number; senseOrder: number }
   export interface InferredMeaning extends SenseRef {
       status: 'inferred' | 'inferred_tie';
       winners: SenseRef[];   // all senses with the top count, sorted
   }
   export interface MeaningTranslation { language: string; cases: { caseName: string; word: string }[] }

   export async function inferMeanings(executor, items: { partOfSpeech: string; translations: MeaningTranslation[] }[]): Promise<(InferredMeaning | null)[]>;
   export async function inferMeaning(executor, partOfSpeech: string, translations: MeaningTranslation[]): Promise<InferredMeaning | null>; // inferMeanings with one item
   export function fitsMeaning(result: InferredMeaning | null, key: MeaningKey): boolean;
   export async function findSense(executor, partOfSpeech: string, key: MeaningKey): Promise<SenseRef | null>;
   export function meaningColumns(value: (SenseRef & { status: MeaningStatus }) | null): { meaningLemma; meaningSense; meaningEntryOrder; meaningSenseOrder; meaningStatus };
   export function meaningOf(row: { meaningLemma: string | null; meaningSense: string | null; meaningStatus: string | null }): { lemma: string; sense: string; status: MeaningStatus } | null;
   ```
   The algorithm:
   1. For each translation: `baseFormOf(...)`, then `searchKey(...)`. Skip a translation with no base form.
   2. Candidates, with **two queries per part of speech** (the batch groups items by part of speech, in chunks, for example 500 items, so the bind parameters stay far below the Postgres limit of 65,535):
      - English: `select distinct english_lemma, entry_order, sense_order, sense from lexeme_translations where part_of_speech = $pos and english_search_key in (...)`. It uses `lexeme_translations_english_idx`.
      - Other languages: `select english_lemma, entry_order, sense_order, sense, language, search_key from lexeme_translations where part_of_speech = $pos and language in (...) and search_key in (...)`. It uses `lexeme_translations_word_idx`. Then keep in memory only the (language, search_key) pairs of each item.
   3. A sense is identified during ranking by (`english_lemma`, `entry_order`, `sense_order`). For each sense, count the distinct languages of the item that it matches. English matches when `english_search_key` equals the English base form.
   4. Winners = the senses with the top count (at least 1). Sort them by `entry_order`, then `sense_order` (and see open point O-8 for winners from different English words). One winner → `inferred`. More → the first one, `inferred_tie`. No candidate → null.
   5. `fitsMeaning`: true when (`lemma`, `sense`) equals (`english_lemma`, `sense`) of one of `winners`.
   6. `findSense`: the row with `part_of_speech`, `english_search_key = searchKey(lemma)`, `english_lemma = lemma`, `sense = label`, lowest `entry_order`, `sense_order`. Null when none.
   The function returns the lemma and the label. The frontend builds the display text.

**Tests.**

- New `backend/tests/meaning.test.js` (integration, real database). `beforeEach`: `clearDB()`, then `loadLexiconFile(pool, TRANSLATIONS)` with the committed translation fixture (pattern `dictionary.test.js:697`). Cases, all from the fixture:
  - One sense: Verb, English "dance", German "tanzen", Spanish "bailar" → `dance` / "move rhythmically to music", `inferred`.
  - Tie: Verb, English "run", German "laufen" → `run` / "to move quickly on two feet" (entry 0, sense 0), `inferred_tie`, with more than one winner.
  - Partial: Noun, English "lake", German "See", Spanish a word that is not in the fixture → `lake` / "body of water", `inferred` (2 of 3 languages).
  - None: words that are not in the fixture → null.
  - Fits: in the tie case, "to move quickly" (0.1, also lists laufen) fits; "to flow" does not.
  - One batch call with two items gives the same results as two single calls.
- New `backend/tests/unit/baseForms.test.js` (pure logic with branches): the Spanish adjective falls back to `neutralSingularES`; a plural-only English noun uses `pluralEN`; a missing case gives null; the correlative rule if slice 1 adds one.
- `backend/tests/unit/onboardingPool.test.js` must pass unchanged.

**Done check.**

```bash
npm run db:migrate
npm run db:migrate:test
npm test -w backend -- tests/meaning.test.js tests/unit/baseForms.test.js tests/unit/onboardingPool.test.js
npm test
npm run typecheck -w backend
npm run lint -w backend
```

**Docs.** Fill in this plan's slice 1 with what you found (the correlative rule, the exact file names).

**As built (2026-11-29).**

- Files: `src/db/migrations/0035_words_meaning_key.sql` (+ `meta/0035_snapshot.json`), `lib/baseForms.ts`, `services/dictionary/meaning.ts`, `tests/meaning.test.js`, `tests/unit/baseForms.test.js`. `onboardingPool.ts` re-exports `PLURAL_ONLY_NOUNS_EN`.
- Check constraints: `words_meaning_status_check` and `words_meaning_key_check` (O-10).
- `baseFormOf(...): string | null` is **`baseFormsOf(...): string[]`**. A saved pair holds its parts apart (`conjunctionDE`, `correlativeDE` = `'true'`, `secondPartDE`). The dictionary writes pairs in more than one way (local data: only 17 of 46 conjunction pair rows use `a … b`), so a pair gives the spellings `a … b`, `a ... b`, `a... b`, `a...b`, `a…b`. Two odd rows with a trailing mark ("à la fois ... et ...", "tanto... como...") do not match. The first part alone is not a base form.
- Case names agree with `frontend/src/ts/enums.ts`.
- English verbs: 1 of 95 saved verbs on the local database has no dictionary match ("am").
- Reflexive verbs: no saved German or Spanish verb (86 and 89 on the local database) matches only with its pronoun. French was not measured (no saved French verb). No pronoun variants were added.
- `npm run db:generate` failed before this slice: `drizzle-kit` is in the root `node_modules`, `drizzle-orm` only in `backend/node_modules`. The migration was made and applied with a temporary link; the install layout was fixed after slice 1 (review log #10).

**Suggested commit message.**

```
Added the meaning key columns to words (migration 0035, expand-only) and one meaning inference (services/dictionary/meaning.ts): it finds the dictionary sense of a word from the base forms of its translations, and the sense that matches the most languages wins. Moved KEY_CASES and the base-form case names to lib/baseForms.ts. Word intake step 0, slice 1.
```

### Slice 2: Create paths and `meaning` in the word response

**Overview for the user.** Every place that creates a Word now stores a meaning key. Start from a word can send the picked sense (the frontend sends it in slice 4). The server keeps it only when it exists and fits; otherwise it infers. Onboarding uses the sense of its pool. Clones and demo copies copy the key. Every word response now carries `meaning`. Explain why the server never trusts a client key without a check.

**Files.**

1. `backend/services/wordService.ts`:
   - `WordResponse` (`:79`): add `meaning: { lemma: string; sense: string; status: MeaningStatus } | null`.
   - `assembleWord` (`:217`): `meaning: meaningOf(word)`. It must give null when the columns are null **or undefined** (the unit test `tests/unit/wordService.test.js` builds rows without them).
   - `cloneWordsForUser` (`:333`): it receives `WordResponse[]` with no hints. With `tx`, select `id`, `meaningLemma`, `meaningSense`, `meaningEntryOrder`, `meaningSenseOrder`, `meaningStatus` from `words` where the id is in the source ids (one query). Add these 5 columns to each insert value (`:343`). Do not set `meaningLocked` (the default false applies).
2. `backend/controllers/wordController.ts`, `setWord` (`:703`):
   - Validate `req.body.meaning` when it is present: an object with a non-empty string `lemma` and a string `sense` (may be `''`). See open point O-4 for a bad shape.
   - Before the transaction, after `capitalizeGermanNouns` (`:714`): when `meaning` is present, `findSense(db, partOfSpeech, meaning)`. Run `inferMeaning(db, partOfSpeech, req.body.translations)`. If the sense exists and `fitsMeaning(result, meaning)`: store it with status `chosen` and the hints of `findSense`. Else: store the inference result (or null).
   - Add `...meaningColumns(...)` to the insert values at `:744`.
3. `backend/services/onboardingService.ts`, `createOnboarding` (`:76`):
   - For each selected concept, find its `PoolConcept` by `id` in `poolData().pool`.
   - Concepts with senseKey `e.s`: one query for all of them: rows of `lexeme_translations` with `part_of_speech` and `english_search_key` in the set of `searchKey(concept.words.English.word)`; keep in memory the rows that match (lemma, `entry_order`, `sense_order`). Store the label with status `chosen` and the hints. See open point O-5 for a key with no row.
   - Concepts with `manual` (and see O-5): one `inferMeanings(tx, ...)` call for all of them.
   - Add the columns to the insert values at `:110`. All inside the existing transaction (use `tx`).
4. `backend/lib/demoTemplate.ts`:
   - Seed (`:136`): before the loop, build the inputs from `data.words` (`translations` is an object `language → { caseName: value }`; turn it into `MeaningTranslation[]`), and call `inferMeanings(tx, ...)` once. Add the columns to the insert at `:137`.
   - Copy (`:265`): add `meaningLemma`, `meaningSense`, `meaningEntryOrder`, `meaningSenseOrder`, `meaningStatus` from each template row `w`. The template never has a lock; `meaningLocked` keeps its default.
5. `backend/tests/__snapshots__/snapshots.test.js.snap`: update it with `npm test -w backend -- tests/snapshots.test.js -u`. Read the diff: only `"meaning": null` may be new.
6. `.context/features/words-list.md`, §2 "API contract": add one line: every word response has `meaning: { lemma, sense, status } | null` (the rules: `features/autocomplete.md`, "Meaning key", written in slice 6; until then this plan).

**Tests (backend integration; load the translation fixture in the tests that need a key).**

- `backend/tests/words.test.js`, `POST /api/words`:
  - A valid chosen meaning: Verb, English "run" (`simplePresent1sEN`), German "rennen" (`infinitiveDE`), Spanish "correr" (`infinitiveNonFiniteSimpleES`), `meaning: { lemma: 'run', sense: 'to move quickly on two feet' }` → response `meaning` = that, status `chosen`. The row has hints 0 and 0.
  - A chosen meaning that does not fit: the same words with `sense: 'to flow'` → `run` / "to move quickly on two feet", status `inferred`.
  - No meaning → the inference (`inferred`).
  - A label that does not exist → the inference.
  - The lexicon is empty → `meaning: null`, and the word is still created.
  - A bad `meaning` shape → the result that O-4 decides.
- `backend/tests/wordClone.test.js`: the source word has a key and `meaning_locked = true` (set both in the database directly). The copy has the same lemma, label, hints and status, and `meaning_locked = false`. (`cloneWordsForUser` is shared with the tag clone, so one test covers both.)
- `backend/tests/onboarding.test.js`: a synthetic pool (`setOnboardingData`) with a concept `noun:house`, English "house", senseKey `0.0`, and one `manual` concept. The created Words have `house` / "human abode" `chosen`, and the inferred key (or null) for the manual one. Check during slice 2 the helper that builds the synthetic concepts (`onboarding.test.js:192`, `:221`).
- `backend/tests/demoTemplate.test.js`: with the fixture loaded, a seeded template word whose words are in the fixture has a key, and `cloneDemoTemplate` copies it. Check during slice 2 which words of `backend/scripts/demo-template/data.json` are in the fixture.

**Done check.**

```bash
npm test -w backend -- tests/words.test.js tests/wordClone.test.js tests/onboarding.test.js tests/demoTemplate.test.js tests/snapshots.test.js
npm test
npm run typecheck -w backend
```

**Suggested commit message.**

```
Every new Word now stores its meaning key: POST /api/words takes an optional picked sense (kept as "chosen" only when it exists and fits, else inferred), onboarding uses the sense of its pool, clones and demo copies copy the key (not the lock), and the demo template seed infers it. Every word response has `meaning`. Word intake step 0, slice 2.
```

**As built (2026-11-29).**

- `POST /api/words`: `meaningOfNewWord` in `wordController.ts`. A `meaning` of `null` counts as not sent. A bad shape (or an empty `lemma`) answers 400 "Invalid meaning".
- Onboarding: `meaningsOfConcepts` in `onboardingService.ts`, with the new `findSensesAt` in `meaning.ts` (one query).
- `baseFormsOf` ignores a case value that is not text, so that a bad request body cannot make the inference fail.
- Tests use the committed translation fixture. "dog" + "perro" is a tie there.
- Demo: the template that exists in an environment was seeded before this slice, so its words have no key until the backfill (slice 6) or a `demo:template --reset`.
- Measured on the local lexicon: all 581 keyed pool concepts have a sense at their place. With all languages, 5 of those senses do not fit the inference of the concept's own words (English + one language: 2 to 8). See review log #11.

### Slice 3: Edit cases and `PUT /api/words/:id/meaning`

**Overview for the user.** After a word is edited, Ladu checks if the stored meaning still fits. A fitting key stays. A word with no key gets one silently. When the key no longer fits, Ladu does not change it. The answer carries a proposal, and the user decides (slice 5 shows the dialog). A new endpoint takes the decision. Explain the four cases in order and the lock.

**Files.**

0. **Fix O-13 first** (a bug that existed before step 0). In `updateWord`, the two form-row inserts at `wordController.ts:942` and `:979` use `db.insert` inside the `tx` callback. Change both to `tx.insert`. Then the whole edit is one transaction. Tell the user in the slice overview: what a transaction is, and why a write on `db` inside it escapes it. Test first (it must fail before the fix, if it can): in `backend/tests/words.test.js`, a `PUT` that adds a new language with its forms saves the translation and its forms; and a `PUT` that fails after the new translation (for example a forced error, with `mockModule` or a bad case value that the database refuses — check during slice 3 which way is possible) leaves the word as it was. Tell the user what the test showed before the fix.
1. `backend/controllers/wordController.ts`, `updateWord` (`:799`). After the transaction and the word field update (`:997` to `:1010`), before the response (`:1012`):
   - Read the word row again (it has the meaning columns). Read the assembled word (`fetchWordWithRelations`).
   - Case 1: `meaningLocked` → no change, no proposal.
   - Before the edit, keep the base forms of the stored translations (`baseFormsOf` for each language). After the edit, compare them (review log #11). A changed, added or removed base form is a change.
   - Else run `inferMeaning(db, row.partOfSpeech, assembled.translations)`.
   - Case 2: a stored key, and no base form changed or `fitsMeaning(result, stored)` → no change.
   - Case 3: no stored key and a result → store `meaningColumns(result)` (status `inferred` or `inferred_tie`), and answer with the new `meaning`.
   - Case 4: a stored key that does not fit → no change. Answer `{ ...assembled, meaningProposal: { current: meaningOf(row), proposed: result ? { lemma, sense, status } : null } }`.
   - `meaningProposal` is present only in case 4.
2. New controller `setWordMeaning` in `wordController.ts` (export it in `module.exports`, `:1181`). Route in `backend/routes/wordRoutes.js`: `router.put('/:id/meaning', protect, setWordMeaning)`, next to `router.put('/:id', ...)` (line 23).
   - Validation: `action` is `'keep'` or `'accept'`, `lock` is a boolean. Else 400 with a client message (for example "Invalid meaning action"). Set the status first, then throw (`.context/README.md`, "Backend errors").
   - Not found and not the owner: use the messages "Word not found" and "User not authorized" (the frontend maps them). The status codes: open point O-3.
   - `keep`: set only `meaningLocked = lock`.
   - `accept`: run the inference on the stored translations; store the result, or clear the 5 key columns when it is null; set `meaningLocked = lock`. The status that `accept` stores: open point O-1. A stored key that fits again: open point O-2.
   - Answer 200 with the assembled word.
3. No frontend change in this slice.

**Tests (backend integration, new file `backend/tests/wordMeaning.test.js`; translation fixture loaded).** Make a word with `POST` (EN run, DE rennen, ES correr, chosen "to move quickly on two feet") as the start of each case.

- Case 1: lock it (endpoint, `keep` + `lock: true`), then `PUT` with German "fließen" → key unchanged, no `meaningProposal`.
- Case 2: `PUT` with only a new clue → key unchanged, no `meaningProposal`.
- Case 2, a key that does not fit (set it in the database): `PUT` with only a new clue → key unchanged, no `meaningProposal`.
- Case 3: a word with no key (insert it while the lexicon is empty, or clear the columns), then `PUT` → `meaning` is the inferred key; the row has it.
- Case 4: `PUT` with German "fließen" → key unchanged; `meaningProposal.current` = run / "to move quickly on two feet" / `chosen`; `meaningProposal.proposed` = run / "to flow" / `inferred`.
- Case 4 with no sense: `PUT` with words that are not in the fixture → `proposed: null`.
- Endpoint: `keep` changes nothing; `keep` + `lock: true` sets the lock; `accept` stores the proposal; `accept` with no fitting sense clears the key; another user's word → refused (the O-3 code) and nothing changes; no token → 401; a bad `action` → 400.
- A demo user can answer for an own word, if a demo-account helper exists in the tests (check during slice 3: `tests/demoRestrictions.test.js`). Skip it otherwise and say so.

Item 0 fixes O-13 first, so these tests can also add a language in a `PUT`.

**Done check.**

```bash
npm test -w backend -- tests/wordMeaning.test.js tests/words.test.js
npm test
npm run typecheck -w backend
```

**Suggested commit message.**

```
Fixed the word edit: two form-row inserts ran outside its transaction. After an edit, the server checks the word's meaning key: a locked or still fitting key stays, a word with no key gets one, and a key that no longer fits stays but the answer carries `meaningProposal`. New PUT /api/words/:id/meaning ({action: keep | accept, lock}) takes the user's answer; accept infers again on the server. Word intake step 0, slice 3.
```

**As built (2026-11-29).**

- The O-13 tests failed before the fix. An edit that added a language answered **500** (the forms could not see the uncommitted translation). A later failure left the earlier new form saved.
- The update of the word's own fields (`clue`, …) was also outside the transaction. It is inside now.
- `sameBaseForms` (in `meaning.ts`) compares the part of speech and the base-form search keys, so a change of capital letters is not a change.
- `withMeaningAfterEdit` in `wordController.ts` holds the four cases. `PUT /:id/meaning`: `setWordMeaning`. An id that is not a UUID answers 500, as on the other word routes.
- Tests: `tests/wordMeaning.test.js`; the two transaction tests are in `tests/words.test.js`. A demo account can answer for its own word (tested).

### Slice 4: Frontend, the sidebar line and the sense on save

**Overview for the user.** The word page shows the meaning in the sidebar, read-only: "Meaning: run (to move quickly on two feet)", plus "inferred" when Ladu guessed it. Start from a word now sends the picked sense with the save. Explain why the label is in English (it is the dictionary's own label, from the English hub) and that no language is made primary.

**Files.**

1. `frontend/src/features/words/types.ts`:
   ```ts
   export type MeaningStatus = 'chosen' | 'inferred' | 'inferred_tie';
   export interface WordMeaning { lemma: string; sense: string; status: MeaningStatus }
   export interface MeaningProposal { current: WordMeaning; proposed: WordMeaning | null }
   ```
   `WordBE` gets `meaning: WordMeaning | null` and `meaningProposal?: MeaningProposal` (only on a `PUT /:id` answer). `CreateWordBody` gets `meaning?: { lemma: string; sense: string }`.
2. Add `meaning: null` to every `WordBE` fixture that TypeScript then reports (about 10: `frontend/src/test/msw/wordHandlers.ts`, `WordForm.test.tsx`, `useWordFormState.test.ts`, and others). Check during slice 4 that the MSW `POST */api/words` handler (`wordHandlers.ts:428`) echoes a `meaning`; let it answer `meaning: null` or a value that a test sets.
3. `frontend/src/features/autocomplete/types.ts`: `WordDraft` gets `meaning?: { lemma: string; sense: string }`.
4. `frontend/src/features/words/start-from-word/SensePreview.tsx`: at "Create draft" (`:225`), hand `{ ...draft, meaning: { lemma: suggestion.english, sense: suggestion.sense } }` to `onDraft`.
5. `frontend/src/features/words/pages/AddWordPage.tsx`, `handleSubmit`: when `draft?.meaning` exists, send `{ ...body, meaning: draft.meaning }`. `resetToGate` already clears `draft`, so a manual word after it sends no meaning.
6. New `frontend/src/features/words/meaning.ts` (check the folder rules in `.context/guides/frontend-structure.md` §4): `formatMeaning(meaning)` → `"run (to move quickly on two feet)"`, or `"run"` when the label is `''`.
7. `frontend/src/features/words/layout/SidebarFields.tsx`: a new optional prop `meaning?: WordMeaning | null`. A new section `id: 'meaning'`, label "Meaning", a Phosphor icon (follow `.context/design/README.md`), content: `formatMeaning(meaning)` and, for `inferred` or `inferred_tie`, a muted "inferred" marker. Add `data-testid="word-meaning"` on the text for the e2e spec. When to show it (null, edit mode): open point O-9. Update the file's header comment.
8. `frontend/src/features/words/pages/WordPage.tsx` (`:323`): pass `meaning: word.meaning`. `WordForm.tsx` (`:150`): pass `initialWord?.meaning` in edit mode if O-9 says so.
9. i18n: `frontend/public/locales/{en,es,de,ee,fr}/wordRelated.json`, under `wordForm.sidebar`: `meaningLabel` ("Meaning") and `meaningInferred` ("inferred"). Write all five languages. Keep the same keys in every file.

**Tests (frontend, MSW).**

- `frontend/src/features/words/pages/WordPage.test.tsx`: an own word with a `chosen` meaning shows "run (to move quickly on two feet)" and no "inferred"; an `inferred` meaning shows the marker. Check that the existing rail-icon test (`WordPage.test.tsx:83`, "view mode shows only the icons of what the word has") still passes; its seed has `meaning: null`.
- `frontend/src/features/words/pages/AddWordPage.test.tsx`: Start from a word → pick a sense → Create draft → Save → the `POST` body has `meaning: { lemma, sense }` of the picked suggestion. A manual word sends no `meaning`.

**Done check.**

```bash
npm test -w frontend
npm run build
```

**Suggested commit message.**

```
The word page shows the word's meaning in the sidebar (read-only, with "inferred" when Ladu guessed it), in all five UI languages. Start from a word sends the picked sense with the save. Word intake step 0, slice 4.
```

**As built (2026-11-29).**

- New `features/words/meaning.ts` (`formatMeaning`). The section sits between Clue and Tags, with the `BookOpenIcon`. The text has `lang="en"`.
- The "inferred" mark shows for every status that is not `chosen`.
- A word with a meaning shows its rail icon (and phone menu icon) in the view state.
- Checked in a real browser with a temporary spec (removed): Start from a word sends `{ lemma, sense }`, and the line shows after the save. `words-sidebar-layout.spec.ts` and the Start from a word spec pass.
- For slice 6: the desktop sidebar of the word page starts collapsed, so the e2e spec must press "Expand sidebar" before it reads `word-meaning`.

### Slice 5: Frontend, the change prompt

**Overview for the user.** When a save answers with `meaningProposal`, a dialog asks the user: keep the old meaning or use the new one, with "Do not ask again for this word". Closing the dialog keeps the meaning, and Ladu asks again at the next such edit. Explain the TanStack Query mutation and the cache update.

**Files.**

1. `frontend/src/features/words/api.ts`: `setWordMeaning(id, body: { action: 'keep' | 'accept'; lock: boolean }): Promise<WordBE>` → `PUT /api/words/:id/meaning`.
2. `frontend/src/features/words/hooks.ts`: `useSetWordMeaning()`. On success: `setQueryData(wordKeys.detail(word.id), word)` and invalidate `wordKeys.all` (same as `useUpdateWord`, `hooks.ts:68`).
3. `frontend/src/app/query-client.ts`: add the edge `setWordMeaning ⇒ wordKeys.all` to the invalidation-graph comment.
4. New `frontend/src/features/words/MeaningChangeDialog.tsx` (or the folder that slice 4 chose). Build it on `components/ui/alert-dialog.tsx` (or `dialog.tsx`) and `components/ui/checkbox.tsx`. `ConfirmDialog` has no checkbox. Props: `proposal`, `open`, `pending`, `onKeep(lock)`, `onAccept(lock)`, `onClose()`. Texts:
   - Title: "The meaning of this word seems to have changed."
   - "Before: run (to move quickly on two feet)." "Now: run (to flow)." With `proposed` null: "Now: no dictionary meaning was found."
   - Buttons "Keep the old meaning", "Use the new meaning"; checkbox "Do not ask again for this word".
5. `frontend/src/features/words/pages/WordPage.tsx`, `handleUpdate`: in `onSuccess(word)`, when `word.meaningProposal` exists, keep it in local state (`useState`), and open the dialog. Do not read it from the query cache. Keep → `setWordMeaning.mutate({ action: 'keep', lock })`. Use → `{ action: 'accept', lock }`. Close (Escape, outside click) → clear the state, no request. An error → a toast with `wordErrorKey`.
6. i18n in all five `wordRelated.json` files, under a new key group (for example `meaningChange`): `title`, `before`, `now`, `noneFound`, `keep`, `useNew`, `doNotAskAgain`.
7. MSW: in `frontend/src/test/msw/wordHandlers.ts`, add `PUT */api/words/:id/meaning`, and an option so that the `PUT */api/words/:id` handler (`:450`) answers with a `meaningProposal`.

**Tests (`WordPage.test.tsx`, MSW).**

- A save that answers with a proposal opens the dialog with the "Before" and "Now" texts. "Keep the old meaning" sends `{ action: 'keep', lock: false }`, and the sidebar line stays.
- Tick the checkbox, then "Use the new meaning" → sends `{ action: 'accept', lock: true }`; the sidebar line shows the new meaning.
- Closing the dialog sends no request.
- `proposed: null` shows the "no dictionary meaning" text.

**Done check.**

```bash
npm test -w frontend
npm run build
```

**Suggested commit message.**

```
After an edit, when the word's meaning no longer fits, a dialog asks: keep the old meaning or use the new one, with "Do not ask again for this word". The answer goes to PUT /api/words/:id/meaning; closing the dialog keeps the meaning. Word intake step 0, slice 5.
```

**As built (2026-11-29).**

- `features/words/components/MeaningChangeDialog.tsx` (the `components/` folder of the feature, guide `frontend-structure.md` §4). It is built on `dialog.tsx`, because an `alert-dialog` does not close on a click outside. No close (X) button.
- The i18n keys `meaningChange.before` and `.now` are the labels only; the meaning is a separate element (`meaning-before`, `meaning-now` test ids) with `lang="en"`.
- Checked in a real browser with a temporary spec (removed), desktop and phone: "Keep the old meaning" keeps the line, a clue-only edit shows no dialog, and "Use the new meaning" with the lock changes the line.
- For slice 6 (review log #14): with the e2e fixture, the Start from a word draft of the verb "run" leaves required fields empty, so "Save word" stays disabled. The Spanish card needs the gerund and the participle ("corriendo", "corrido"); the spec fills what is empty by hand. The German infinitive "rennen" is also in a second input, so the spec takes the first one.

### Slice 6: Backfill and check script, operations docs, e2e spec, fold the docs

**Overview for the user.** A script gives keys to the existing words and checks the keys after each lexicon reload. Explain a dry run, why a normal run is idempotent, the run order (local, staging, production), and why `--repair` never touches a locked word. Then the e2e spec walks the whole journey in a real browser. At the end, the lasting rules go into `features/autocomplete.md`, and this plan is archived.

**Files.**

1. New `backend/services/dictionary/meaningBackfill.ts`:
   - `runBackfill({ dryRun })`: read the words with `meaning_lemma IS NULL` (and see open point O-6 for locked words), in chunks (for example 500), with their translations (`fetchTranslationsMap` in `wordService.ts:103`). Run `inferMeanings`. Dry run: count per status (`inferred`, `inferred_tie`, none) and list the words with no match (word id, part of speech, base forms). Normal run: write the keys. Return the counts.
   - `runCheck()`: one SQL query: the words with a key and no row in `lexeme_translations` with the same `part_of_speech`, `english_lemma` = `meaning_lemma` and `sense` = `meaning_sense` (`NOT EXISTS`). Return the count and the list (word id, lemma, label, locked).
   - `runRepair()`: for the words of `runCheck`: locked → list only (their stored text still shows); else run the inference and store the result (or clear the key). Return the changes (word id, old key, new key).
   - Guard: open point O-7 (an empty lexicon).
2. New `backend/scripts/meaning/backfill.js`: a wrapper like `backend/scripts/seed-demo-template.js` (SlowBuffer polyfill, `require('tsx/cjs')`, `.env` outside production, `pool.end()` in `finally`, `process.exitCode = 1` on an error). Flags: none, `--dry-run`, `--check`, `--repair`. One header comment with the commands. Print a timestamped report.
3. `backend/package.json`: script `"meaning": "node scripts/meaning/backfill.js"`. Local use: `npm run meaning -w backend -- --dry-run`.
4. `.context/guides/infrastructure-guide/02-environments-and-databases.md`, in "The autocomplete lexicon" (`:151`): after "Check what is loaded" (`:196`), add a subsection "The meaning keys of the words (after a reload)". Give the commands:
   ```bash
   # the first time (backfill), per environment: staging first, then production
   docker exec backend-staging node scripts/meaning/backfill.js --dry-run
   docker exec backend-staging node scripts/meaning/backfill.js
   # after every lexicon reload, per environment:
   docker exec backend-staging node scripts/meaning/backfill.js --check
   docker exec backend-staging node scripts/meaning/backfill.js --repair   # only when --check found keys
   ```
   Same with `backend-prod`. Locally: `npm run meaning -w backend -- --check`. In "Load or refresh" (`:168`), add one line: after the load, run the meaning check in each environment.
5. New `backend/tests/meaningBackfill.test.js` (call the service functions, not the script). Translation fixture loaded. Cases:
   - A dry run reports the counts and changes no row.
   - A normal run fills the words with no key; a second run changes nothing (same rows, counts of new keys = 0).
   - `--check` counts a key whose label is not in the lexicon (set a stored key to a label that does not exist).
   - `--repair` infers again for that word and lists a locked word with a dead key without a change.
6. New `e2e/tests/meaning-key.spec.ts` (pattern `e2e/tests/autocomplete-slice-g-start-from-word.spec.ts`: `registerAndVerify`, `signIn`, `deleteUsersByEmail` in `afterAll`). The design named "run" and "stroll"; "stroll" is not in the e2e fixture, so the spec uses "run" with German "fließen" (the "to flow" sense). The journey:
   1. Account with English, German, Spanish. `/addWord`. Type "run" in the start field. Pick the line with "run" and "move quickly on two feet". Create draft. Save.
   2. Open the word page (from the toast's details button, or from `/words`; check during slice 6). The meaning line (`word-meaning`) shows "run (to move quickly on two feet)". Read its text into a variable.
   3. Edit. In the German card, set the infinitive to "fließen" (check during slice 6 the label and the card test id in the German verb config). Save. The dialog shows. Click "Keep the old meaning". The line still has the old text.
   4. Edit. Change the clue. Save. The dialog shows again. Read its "Now" text. Tick "Do not ask again for this word". Click "Use the new meaning". The line shows the "Now" text.
   5. Edit. Change the clue. Save. The success toast shows, and no dialog shows.
   Assert the line against the text read from the page and the dialog, not hard-coded labels, after step 1. Then the spec also passes when `keelapp_e2e` holds the full local lexicon (its labels can differ). Check during slice 6 that it passes with the fixture and, if available, with the full data.
7. Fold the docs (after a green `npm run test:e2e` and the user's OK):
   - `.context/features/autocomplete.md`: a new section "Meaning key" with the lasting rules: the key shape and the hints (M-1, M-2), the statuses and the tie (M-3), fits (M-6), the write paths (M-7, M-10, M-11), the edit cases and the endpoint (M-8, M-9), the response field (M-12), the UI (M-13, M-14), the script (M-15), and the answers to the open points. Add the new files to its code map and the gate `e2e/tests/meaning-key.spec.ts`.
   - `.context/plans/word-intake-roadmap.md`: step 0 status "Built" (link this plan while in progress; the archive record at the end). In "Branches and PRs", correct the step 0 size note ("No UI" → a sidebar line and a dialog). In WI-6, note that M-3 replaced "an unclear match keeps no key" (a tie now stores `inferred_tie`). Add the step 0 decisions to its Decisions log, or a pointer to `features/autocomplete.md`.
   - `.context/README.md`: this plan is already listed in "Plans in flight" (added 2026-11-29); remove the line at the end. Update the autocomplete row in "Features" (it now includes the meaning key).
   - Write `.context/archive/YYYY-MM-word-intake-0-meaning-key.md` (30 lines or fewer, the fields of `.context/archive/README.md`). Then delete this plan.

**Done check.**

```bash
npm test
npm test -w frontend
npm run build
npm run test:e2e
npm run meaning -w backend -- --dry-run
npm run meaning -w backend
npm run meaning -w backend -- --check
```

Run the script on the local dev database first. Show the dry-run report to the user before the normal run. Staging and production run after the merge and deploy, by the user, with the commands in guide 02.

**Suggested commit messages** (two commits: the feature, then the docs fold).

```
Added the meaning script (scripts/meaning/backfill.js: --dry-run, a normal idempotent run, --check and --repair after a lexicon reload; repair skips locked words), its commands in infrastructure guide 02, and the e2e spec meaning-key.spec.ts. Word intake step 0, slice 6.
```

```
Folded word intake step 0 into features/autocomplete.md ("Meaning key"), set step 0 to Built in the roadmap, wrote the archive record and deleted the plan.
```

**As built (2026-11-29), before the docs fold.**

- `services/dictionary/meaningBackfill.ts`, `scripts/meaning/backfill.js`, `tests/meaningBackfill.test.js`, guide 02 ("The meaning keys of the words").
- The script refuses an unknown or a second argument with exit code 1, so a typed flag with an error cannot start the writing mode.
- Each write repeats its condition (no key and no lock; or still the same dead key and no lock), so a save by a user during a run is not overwritten.
- The e2e journey differs from item 6 above (review log #11 and #14): the second and third edits change the German infinitive ("rinnen", then "rennen"), because a clue-only edit asks nothing. The last edit proves the lock: without it, "rennen" would ask.
- The full e2e suite passed (150 tests) with the fixture. With the full dictionary of the dev database, the inference gives the results that the spec needs for "rennen", "fließen" and "rinnen"; the browser run was not done with the full data.
- Local dry run: 1,252 words with no key; 897 `inferred`, 291 `inferred_tie`, 64 with no match. The 64 are old test data (case names that no form uses, or no translations). `--check`: 0.

**After the localhost check (user, 2026-11-29).**

- The sidebar line also shows in a "Start from a word" draft, before the first save (this extends O-9, review log #15). It shows the picked sense with no "inferred" mark. The server still checks the sense at the save (M-7): if the user changes the words so that it no longer fits, the saved word has the inferred meaning.
- Local backfill: 1,188 words got a key, 64 have no match; a second run changed nothing; `--check` found 0.

## Risks

| Risk | Where | Why it matters | First answer |
|---|---|---|---|
| English verbs use `simplePresent1sEN` as the base form | Slice 1 | "be" is stored as "am", so English does not match. | Accept: the other languages still match. Check during slice 1 how many seed verbs have a first person that differs from the lemma. |
| Reflexive verbs | Slice 1 | Verbs are stored without the pronoun (D8), but the table can list "correrse" or "s'écouler". Those languages do not match. | Check during slice 1 on the dev data how often this happens. If it is common, tell the user. Do not add pronoun variants without a decision. |
| Correlative conjunctions | Slice 1 | The table writes "weder … noch"; the word may store the parts apart. | The base-form rule found in slice 1. |
| A tie key is wrong | All | 19% of the seed words tie; the main sense can be the wrong one ("run"). | The status `inferred_tie` and the "inferred" marker. Note for the step 1 plan: treat `inferred_tie` with care in the matcher. |
| The label is English | Slice 4 | A user who reads no English sees an English label. | It is dictionary data from the English hub, not a primary language (commandment 4). Note it in the feature doc. |
| An empty lexicon | Slice 6 | After a database restore the lexicon is empty (guide 02, `:180`). `--check` then reports every key as dead, and `--repair` would clear them all. | Open point O-7 (a guard). Guide 02 says to reload the lexicon before the check. |
| Speed of create and edit | Slices 2, 3 | Each save adds two or three indexed queries. | The queries use the existing indexes. Onboarding and the backfill batch them. |
| Labels differ between the fixture and the full data | Slice 6 | A hard-coded label can fail locally with the full lexicon. | The e2e spec reads the texts from the page and the dialog. |
| Sidebar tests | Slice 4 | A new section can change rail-icon tests (`WordPage.test.tsx:83`, `e2e/tests/words-sidebar-layout.spec.ts`). | Run them; a word with no meaning must keep today's icons. |
| The word snapshot | Slice 2 | `snapshots.test.js` fails on the new field. | Update the snapshot with `-u` and read the diff. |
| Stale hints | All | A rebuild can change `entry_order` and `sense_order`. | The hints are never part of the key. `--repair` writes new hints only for dead keys. |

## Open points found while planning

All resolved on 2026-11-29. The user chose O-1, O-9 and O-13. The others had one obvious fix: the recommended option (a) applies.

| # | Resolution |
|---|---|
| O-1 | (a) `accept` stores status `chosen` (the user confirmed it). User decision. |
| O-2 | (a) When the stored key fits again, `accept` does not change the key; only `lock` applies. |
| O-3 | (a) 404 "Word not found" and 403 "User not authorized", with the existing messages. |
| O-4 | (a) A bad `meaning` shape answers 400 "Invalid meaning". |
| O-5 | (a) An onboarding senseKey with no lexicon row falls back to the inference. |
| O-6 | (a) The backfill skips locked words. |
| O-7 | (a) Every mode stops with a message and exit code 1 when `lexeme_translations` is empty. |
| O-8 | (a) Winners sort by `entry_order`, `sense_order`, then `english_lemma`, then the label. |
| O-9 | (a) The line shows in the view state and the edit state, and is hidden when the meaning is null. User decision. |
| O-10 | (a) Add the check constraint: the key columns are all null or all set. |
| O-11 | (a) Case 2 leaves the hints as they are. |
| O-12 | Slice 6 updates roadmap WI-6 as M-3 says. |
| O-13 | (b) Fix it in slice 3, with a regression test. User decision. See slice 3, item 0. |

The gaps as found (kept for the record):

| # | Slice | Gap | Options |
|---|---|---|---|
| O-1 | 3 | Which status does `accept` store? The design says "recomputes the inference and stores it". | (a) `chosen`, because the user confirmed it (recommended). (b) The inference status (`inferred` or `inferred_tie`). |
| O-2 | 3 | `accept` when the stored key fits again (for example, the user edited in between). The inference can return a different winner in a tie. | (a) No change to the key; only `lock` applies (recommended). (b) Always store the inference result. |
| O-3 | 3 | Status codes of the new endpoint. The design says "403/404 like other word endpoints", but `updateWord` answers 400 and 401, and `getWordById` answers 400 and 403 (`wordController.ts:641`, `:653`, `:807`, `:815`). | (a) 404 "Word not found" and 403 "User not authorized", with the existing messages so `errors.ts` still maps them (recommended). (b) The same codes as `updateWord` (400 and 401). |
| O-4 | 2 | A `POST /api/words` with a `meaning` of the wrong shape. | (a) 400 "Invalid meaning" (recommended; the testing policy asks for validation tests). (b) Ignore it and infer. |
| O-5 | 2 | An onboarding senseKey `e.s` with no row in the lexicon (a rebuild moved it, or the lexicon is empty). | (a) Use the inference (recommended). (b) No key. |
| O-6 | 6 | A locked word with no key (the user accepted "no meaning" and locked it). Should the normal backfill run fill it? | (a) Skip locked words (recommended; the lock means "no change"). (b) Fill it. |
| O-7 | 6 | The script on an empty `lexeme_translations`. | (a) Stop with a message and exit code 1 for every mode (recommended). (b) Stop only `--check` and `--repair`. |
| O-8 | 1 | Winners from different English words (a word with no English translation). Sorting by `entry_order`, `sense_order` alone is not stable then. | (a) Then by `english_lemma`, then by the label (recommended; the result is the same on every run). (b) Then by the number of rows of the sense. |
| O-9 | 4 | When to show the sidebar line. The design names only the word page. | (a) The view state and the edit state, hidden when the meaning is null (recommended). (b) The view state only. (c) Also show "No dictionary meaning" when the meaning is null. |
| O-10 | 1 | One more check constraint: the key columns are all null or all set (`(meaning_lemma IS NULL) = (meaning_status IS NULL)`, `meaning_sense` not null when `meaning_lemma` is set). It is expand-safe, because all rows are null. | (a) Add it (recommended). (b) Only the status check of M-1. |
| O-11 | 3 | Hints when the key still fits (case 2). They can be stale after a rebuild. | (a) Leave them (recommended; they are only hints). (b) Write the hints of the fitting winner. |
| O-12 | 6 | WI-6 of the roadmap says that an unclear match keeps no key; M-3 stores a tie. | Confirm that slice 6 updates WI-6 as written in M-3 (recommended). |
| O-13 | — | In `updateWord`, the case inserts at `wordController.ts:942` and `:979` use `db.insert` inside the `tx` callback, so they run outside the transaction. A new translation with cases on edit may fail on its foreign key, or the save is not atomic. Not verified by a test. Step 0 does not need this change. | (a) Ask the user: fix it in a separate PR with a regression test (recommended). (b) Fix it in slice 3 with a test. (c) Leave it. |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Major | O-13: two form-row inserts in `updateWord` (`wordController.ts:942`, `:979`) run on `db` inside the `tx` callback, so the edit is not atomic (existed before step 0). | Fix in slice 3, item 0, with a regression test (user, 2026-11-29). |
| 2 | Moderate | O-1: the status that `accept` stores was not defined. | `chosen` (user, 2026-11-29). |
| 3 | Moderate | O-3: the design said "403/404 like other word endpoints", but `updateWord` answers 400 and 401, and `getWordById` 400 and 403. | 404 and 403 with the existing messages (obvious fix). |
| 4 | Moderate | `KEY_CASES` is not a list of base forms (gender fields, no Conjunction or Preposition). | A separate `BASE_FORM_CASES` list in `lib/baseForms.ts` (M-5). |
| 5 | Moderate | M-3 conflicts with roadmap WI-6 ("an unclear match keeps no key"). | Slice 6 updates WI-6 (O-12). |
| 6 | Minor | O-9: where the meaning line shows. | View and edit, hidden when null (user, 2026-11-29). |
| 7 | Minor | "stroll" is not in the e2e fixture. | The e2e spec uses "run" → German "fließen" ("to flow"). |
| 8 | Minor | O-2, O-4 to O-8, O-10, O-11: small gaps with one obvious fix. | Option (a) of each (2026-11-29). |
| 9 | Moderate | Slice 1: the dictionary writes conjunction pairs with `…` and `...`, with different spaces. The plan assumed `…` only. | Try all spellings (user, 2026-11-29). |
| 10 | Moderate | Slice 1: `drizzle-kit` cannot find `drizzle-orm` since the dependency update of 2026-11-26 (`522364a`), so `db:generate` and `db:migrate` fail. | Fixed 2026-11-29 in its own commit (user): the `drizzle-orm` entry of `package-lock.json` moved to the root `node_modules`, same version. `npm dedupe` did not move it. If a later update splits the two packages again, move the entry the same way. |
| 11 | Moderate | Slice 2: an onboarding word stores the pool sense as `chosen` with no fit check (M-10). For about 1% of the pool the sense does not fit, so by M-8 case 4 any later edit (also a new clue) asks "the meaning seems to have changed". | Check only changed words: an edit that changes no base form keeps a stored key and asks nothing (user, 2026-11-29). See M-8 and slice 3. |
| 12 | Blocker | Slice 3: O-13 is worse than recorded. On `main`, an edit that adds a language answers 500, so a user cannot add a language to a saved word. | Fixed in slice 3, with a regression test. The word field update moved into the transaction too. It reaches production with step 0, not in a separate PR (user, 2026-11-29). |
| 13 | Major | Slice 3, found in the code (existed before step 0): `PUT /api/words/:id` accepts `user` and `partOfSpeech` from the body. An owner can move a word into another account, and change a part of speech that must not change. | Fixed in slice 3, with step 0 (user, 2026-11-29): `user` is ignored, another `partOfSpeech` answers 400 "Part of speech cannot be changed", and the clue is the only word-row field of an edit. |
| 14 | Moderate | Slice 5 browser check: the e2e dictionary fixture has no German or Spanish verb forms, so the slice 6 journey cannot save the "run" draft as written. | The e2e spec types the empty required fields after "Create draft" (obvious fix; check in slice 6 which fields are empty). |
| 15 | Minor | Localhost check: a "Start from a word" draft did not show the meaning before the first save. | Shown in the draft too (user, 2026-11-29). |
