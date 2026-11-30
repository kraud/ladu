# Plan: Word intake step 1, duplicate warning and merge

Status: **in progress. Planned on 2026-11-30; PR 1a (slices 1a-1 to 1a-4) built the same day, merged (PR #178) and deployed to staging and production on 2026-11-30; PR 1b built (slices 1b-1 to 1b-5, first commit); the fold is the second commit of slice 1b-5.** The lasting rules of PR 1a are in `.context/features/word-intake.md`. Step 1 of `.context/plans/word-intake-roadmap.md` (roadmap "Step 1: Duplicate warning and merge", lines 132 to 158). It needs step 0, which is built (`.context/archive/2026-11-word-intake-0-meaning-key.md`).

Goal: a user adds a word that is already in their dictionary. Ladu tells the user while they type. The warning never blocks the save. The user can join two of their own words into one word.

Success: the user owns "dog / Hund / perro" and types "dog / Hund" on Add word. Ladu shows "You already have this word". The user can open the existing word, or save and merge. Nothing is lost silently: the merge screen shows every deletion before the user confirms. One matcher is the shared base for roadmap steps 2, 3 and 4. No later step writes its own matcher.

## Branches and PRs

Step 1 has two PRs (roadmap "Branches and PRs", line 45; WI-28).

| PR | Branch | Slices | Useful alone because |
|---|---|---|---|
| 1a: matcher and warning | `word-intake-1a-duplicate-warning` (the user already made it; this plan file is committed on it) | 1a-1 to 1a-4 | The user sees duplicates before the save. |
| 1b: merge | `word-intake-1b-word-merge` (the user makes it **after** PR 1a is merged to `main` and is on staging) | 1b-1 to 1b-5 | The user joins two words. |

- Each slice is one commit. The user makes all commits and branches.
- Each suggested commit message ends with the attribution line that the session gives (`.context/README.md`, "Conventions": `Co-Authored-By: ...`). A PR description ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Each PR ends with a green Playwright e2e spec and `npm run test:e2e`.

## How to work through this plan

- Read `CLAUDE.md` ("How we work together"), `.context/README.md`, `.context/guides/testing-policy.md` and the roadmap first.
- Do one slice at a time. Start each slice with the plain-language overview of that slice. Say it to the user **before** you change a file. Stop at the end of each slice. Give the commit message and wait for the user.
- Write tests and docs in the same slice as the code. Write functional tests (testing policy §2). Backend integration tests use `require('./request')`, never `supertest` directly, and one server per file (`backend/tests/request.js`). Backend mocks use `mockModule` (testing policy §8), never `vi.mock`.
- Never pipe a test command through `tail` or `head`.
- "Check during slice N" means: verify the fact in the code before you build on it. If the fact is wrong, stop and tell the user.
- The section "Open points" lists gaps that were found while planning. Each has the slice where it must close. At the start of that slice, present the open point to the user by severity, with the recommended option first (CLAUDE.md, "Present issues by severity"). Record the answer in the Review log.
- Read `.context/design/README.md` before you build any UI (slices 1a-3, 1b-3, 1b-4).

## Concepts

- **Duplicate.** Two words of the same user that are one concept. Example: "dog / Hund" and "dog / Hund / perro".
- **Matcher.** One backend module (`backend/services/words/matcher.ts`). It compares a new word (a **draft**) with the user's own words. It answers how strongly they match. The warning (step 1), the follow and clone rules (step 2) and the pasted lists (steps 3 and 4) all call it.
- **Base form.** The dictionary form of a translation: the noun singular, the verb infinitive, and so on. The case names per part of speech and language are in `BASE_FORM_CASES` (`backend/lib/baseForms.ts:12`). A paired conjunction ("weder … noch") has several spellings (`baseFormsOf`, `:49`).
- **Search key.** The base form, made comparable: Unicode NFC, trimmed, lower case. Accents stay. `searchKey()` in `backend/lib/lexicon/searchKey.ts:9`. "Hund", " hund" and "HUND" have the same search key. "año" and "ano" do not.
- **NFC normalisation.** One letter can be stored in two ways: "é" as one code point (NFC), or "e" plus a combining accent (NFD). They look the same but compare as different text. NFC turns both into the one-code-point form, so they compare as equal.
- **Match strength.** The answer of the matcher. Defined once in the roadmap ("Match strengths", lines 97 to 118):
  - **meaning**: both words have the same trusted meaning key;
  - **strong**: 2 or more languages have the same base form, and no language conflicts;
  - **weak**: 1 language has the same base form, and no language conflicts;
  - **conflict**: a language that both words have has a different base form (walk / caminar against stroll / caminar). Not a duplicate. No note.
  - **none**: no match.
- **Trusted meaning key.** The step 0 key (`features/autocomplete.md` §6). The matcher trusts the statuses `chosen` and `inferred`. It treats `inferred_tie` as no key (DM-2), because a tie can store the wrong sense.
- **Candidate query.** One SQL query that finds the few own words that **can** match a draft. Then the matcher classifies only those few words in TypeScript. Without it, the server must load all the user's words.
- **Expression index.** A database index on a computed value, not on a plain column. Here the value is `lower(normalize(btrim(word), NFC))` of `translation_cases.word`. Postgres can then find "the stored forms whose search key is 'hund'" quickly. Postgres uses it only when the query writes the **same** expression. The function must be **immutable** (the same input always gives the same output).
- **Foreign-key index.** A foreign key (for example `translations.word_id`) has no index by itself in Postgres. Without an index, "all translations of word X" reads the whole table. A cascade delete also reads the whole child table.
- **Merge survivor.** The word that stays after a merge. It keeps its id, so its `/word/:id` link and its created date stay. The other word (the **removed word**) is deleted. The user still chooses each translation, the clue and the origin. The survivor is the **older** word (DM-3).
- **Transaction.** A group of database writes that succeed or fail together.
- **Transaction row lock.** `SELECT ... FOR UPDATE` inside a transaction locks the rows. A second request that wants the same rows waits until the first transaction ends. It serializes merge against merge. A merge and an edit can still race, exactly as two edits can today (`updateWord` reads without a lock and locks only the rows it writes). Accepted risk, Review log #7.
- **Debounce.** Wait until the user stops typing for a short time (here about 600 ms), then send one request.

## Facts from the code (checked on 2026-11-30)

Schema (`backend/src/db/schema.ts`):
- `words` at `:365`. Origin columns: `is_cloned` (`:372`), `original_creator_id` (`:374`, set null), `source_word_id` (`:381`, self reference, `onDelete: 'set null'`). Meaning columns `:387` to `:392` (including `meaning_locked`). Indexes: `words_created_at_id_idx`, `words_meaning_idx` on (user_id, part_of_speech, meaning_lemma, meaning_sense) (`:400`). Timestamps `created_at`, `updated_at` (`:50`).
- `translations` at `:414`: `word_id` (cascade), `language`. **No index.**
- `translation_cases` at `:426`: `translation_id` (cascade), `case_name`, `word`. **No index.**
- `tag_words` at `:469`: primary key (tag_id, word_id), index `tag_words_word_id_idx` (`:482`).
- `exercise_performances` at `:645`: `user_id`, `word_id` (cascade), `translation_id` (cascade). Indexes: `ep_user_word_idx` (user_id, word_id) and unique `ep_user_translation_unique` (user_id, translation_id). No index starts with `translation_id`.
- `practice_configs` at `:700`: `word_ids uuid[]`, no foreign key on purpose (`:697` comment, D8).
- `practice_sessions` at `:730`: a jsonb `snapshot`.
- Migrations: the latest is `backend/src/db/migrations/0035_words_meaning_key.sql`. The next is `0036`. `grep "CREATE INDEX"` over all migrations finds no index on `translations(word_id)`, `translation_cases(translation_id)`, `words(source_word_id)` or `exercise_performances(translation_id)`.

Postgres:
- Local and CI run Postgres 15 (`docker-compose.yml:8` `postgres:15-alpine`; `.github/workflows/ci.yml:53` and `:135`). Production and staging run `postgres:15.20-alpine` (`deploy/compose/docker-compose.platform.yml:25`). An upgrade to 17 is planned (`.context/plans/postgres-major-upgrade.md`).
- Checked on the local container (Postgres 15.18, read-only queries): `normalize(text, text)`, `lower(text)` and `btrim(text)` are all immutable (`pg_proc.provolatile = 'i'`). Server encoding UTF8. Database collation and ctype `en_US.utf8` for `keelapp_v2_dev`, `keelapp_v2_test` and `keelapp_e2e`. `lower('ÉÑÄÕÜẞŠŽ')` gives `éñäõüßšž`. So the expression index is allowed.
- `btrim(word)` removes only spaces. `btrim(chr(160) || 'x' || chr(9))` keeps the no-break space and the tab. JavaScript `trim()` removes both. See O-1.

Backend code:
- `searchKey(word) = word.normalize('NFC').trim().toLowerCase()` (`backend/lib/lexicon/searchKey.ts:9`).
- `baseFormsOf(partOfSpeech, language, cases)` (`backend/lib/baseForms.ts:49`) trims with JavaScript and returns `[]`, one form, or one form per pair spelling (`PAIR_SEPARATORS`, `:43`). The first part of a pair alone is not in the list.
- `backend/services/dictionary/meaning.ts`: `MeaningExecutor` (`:22`, `db` or a `tx`), `searchKeysOf` (`:61`, **not exported**), `sameBaseForms` (`:72`), `inferMeanings` (`:132`, batch), `inferMeaning` (`:151`), `fitsMeaning` (`:161`, M-6), `findSense` (`:166`), `meaningColumns` (`:210`), `meaningOf` (`:221`).
- `backend/controllers/wordController.ts`:
  - `getWordById` (`:641`) answers **400** "Word not found" and **403** "User not authorized".
  - `meaningOfNewWord` (`:709`): a picked sense is `chosen` only when it fits the inference **and** `findSense` finds it; else the inference (M-7).
  - `setWord` (`:738`, `POST /api/words`). It does **not** trim the words of the cases. The frontend does not trim them either.
  - `updateWord` (`:875`), `setWordMeaning` (`:1111`, answers **404** "Word not found" and **403** "User not authorized"), `deleteWord` (`:1148`, 400 and 401), `filterWordByAnyTranslation` (`:1219`, `GET /api/words/searchWord`, `ilike` on any written form, own and followed words).
  - `GET /api/words/simple` (`getWordsSimplified`, `:406`) already filters by `q`, `pos` (`:448`) and `owner=me` (`:498`).
- `backend/routes/wordRoutes.js`: `GET /searchWord` (`:15`) comes before `GET /:id` (`:17`). `PUT /:id/meaning` at `:24`. The comment at `:26` warns about route order.
- `backend/services/wordService.ts`: `WordResponse` (`:81`, no `sourceWordId`), `fetchTranslationsMap` (`:107`, reads with `db`, not with a transaction), `assembleWord` (`:221`), `fetchWordsWithRelations` (`:264`, reads with `db`), `cloneWordsForUser` (`:341`; a clone sets `isCloned`, `originalCreatorId`, `sourceWordId` at `:378`), `notHiddenByOwnCopy` (`:492`), `ownCopyIdsBySource` (`:508`). Only clones have an origin. Onboarding and the demo copy do not set it.
- Tags: a user can link only own tags to own words (`backend/controllers/tagController.ts:503`). So all tags on an own word are own tags. A tag union is safe.
- `backend/services/words/` exists and holds `validityCheck.ts` only.
- Saved sessions handle a deleted word: saving an answer returns 404, and the session can finish (`.context/features/saved-practice.md:61`).
- Practice summary data: `exercise_performances.average_translation_knowledge` and `last_date_modified_translation` (`schema.ts:645`).
- Tests: `backend/tests/wordMeaning.test.js` shows the pattern (mockModule for email, `loadLexiconFile(pool, TRANSLATIONS)`, `registerAndLogin`, `complete()` from `tests/fixtures/words.js`). Direct inserts into `exercise_performances`: `backend/tests/exercisePerformanceIntegrity.test.js:67`. Unit tests: `backend/tests/unit/*.test.js` (example `baseForms.test.js`).
- The translation fixture (`backend/scripts/lexicon/fixtures/translations-en-fixture.jsonl`), Noun "dog": sense 0.0 "animal" (German Hund, Spanish perro, Estonian koer, French chien) and sense 0.3 "morally reprehensible person — see also scoundrel" (German Hund, Spanish perro, French chien). So "dog / Hund" and "dog / Hund / perro" are a **tie** (`inferred_tie`). Noun "lake" sense 0.0 "body of water" (German See, Spanish lago) is a unique `inferred` key.

Frontend code (`frontend/src`):
- Routes: `app/router.tsx`. `addWordRoute` `/addWord/{-$partOfSpeech}` (`:202`), `wordRoute` `/word/$wordId` (`:209`), `reviewRoute` `/words` (`:216`). The protected children list is at `:293`.
- `features/words/pages/AddWordPage.tsx`: keeps the Start from a word `draft` (`:34`), sends `draft.meaning` with the save (`:62`), resets the form after a save (`:68`).
- `features/words/form-engine/WordForm.tsx`: create and edit modes; `state.buildPayload()` (`useWordFormState.ts:177`); the bar is `WordEditorLayout` (`:277`), whose props are in `features/words/layout/WordEditorLayout.tsx:33` (no `notice` prop; `children` renders in the content column above the fixed bar, so a trailing child could hold the note, but a dedicated `notice` prop is the cleaner API).
- `features/words/review/OpenWordDialog.tsx`: a confirm dialog "Open this word?". The page navigates in `onOpen`.
- `features/words/review/BulkActionBar.tsx`: props at `:43`. `ReviewPage.tsx:175` computes `allSelectedOwn` with `selection.selectedRow(id)` (a `WordSimpleBE` with `user` and `partOfSpeech`).
- `features/words/pages/WordPage.tsx`: `isOwn` at `:132`; owner actions `viewActions` at `:223`.
- `features/words/review/languageOrder.ts:20` `initialOrder(active, allLanguages)`.
- `features/words/meaning.ts` `formatMeaning`. `features/words/errors.ts` maps backend **messages** to i18n keys.
- `components/common/ConfirmDialog.tsx`: `description` is a string; there is no children slot.
- `lib/useDebouncedCallback.ts`: a value debounce hook.
- `features/words/keys.ts`: `wordKeys.all = ['words']`. `features/tags/keys.ts:15`: `tagKeys.all`.
- MSW: `test/msw/wordHandlers.ts`; unhandled requests fail (`onUnhandledFrame: 'error'`, `test/setup.ts:16`; the note in `test/msw/handlers.ts:5`). MSW takes the first matching handler, so `*/api/words/merge-preview` must come before `*/api/words/:id` (`wordHandlers.ts:390`).
- UI strings: `frontend/public/locales/{en,es,de,ee,fr}/*.json`. Word strings in `wordRelated.json` (groups `addWordPage`, `displayWord`, `meaningChange`, `wordForm`); table strings in `review.json` (`openWord` `:46`, `bulk` `:51`).

e2e (`e2e/`):
- Specs are in `e2e/tests/` (not in `e2e/`). Example: `e2e/tests/meaning-key.spec.ts`.
- Helpers: `registerAndVerify`, `signIn`, `loginForToken`, `authHeader`, `createNoun(request, token, english, german)` (`e2e/fixtures/practice.ts:85`), `seedTag` and `backdateWordsCreatedAt` (`e2e/fixtures/db.ts:277`, `:122`), `deleteUsersByEmail`, `closePool`.
- The e2e database loads the fixture dictionary (`lexicon:load:fixture --if-empty`, run by the Playwright webServer command). The fixture lexemes do have German and Spanish verbs; the step 0 trap was only that the "run" concept has no German or Spanish lexeme rows (`features/autocomplete.md` §6, whose wording "no German or Spanish verb forms" is too broad). Use nouns: the dog and lake entries have several senses and full translation sets, which is what the step 1 spec needs.

## Today vs Target

| Topic | Today | Target |
|---|---|---|
| Duplicate check | None. | A live note on Add word (manual and Start from a word). |
| Matcher | None. | `services/words/matcher.ts`: `classifyMatch`, `findCandidates`, `findMatches`. Steps 2 to 4 reuse it. |
| Indexes | No index on the forms or on two foreign keys. | An expression index on the forms, and the foreign-key indexes (O-1, O-2). |
| Join two words | Not possible. | `/merge?a=&b=`, from the note, the word list and the word page. |
| Data in a merge | — | Tags union, history follows the kept translation, saved configs and clones point to the survivor. |
| Docs | No word-intake feature file. | `features/word-intake.md` with "Matcher" and "Merge". |

## Decisions

All decisions are in the **Decisions log** at the end (DM-1 to DM-15, plus the roadmap decisions that apply). Read it before slice 1a-1.

## Open points

Each open point closes in the named slice. Ask the user at the start of that slice. Record the answer in the Review log.

The user decided O-1, O-2, O-5 and O-6 on 2026-11-30: option (a) for each (Review log #1 to #4). O-4 was changed on the same day (Review log #5). Do not ask about these again. The other points are still open.

| # | Severity | Closes in | Gap | Options (recommended first) |
|---|---|---|---|---|
| O-1 | Moderate | **Decided: (a)** | The exact index expression. Facts: `normalize()` is immutable on local 15.18 (see Facts). The design wrote `lower(normalize(btrim(word), NFC))`. But `btrim(word)` removes only spaces, and `searchKey` (JavaScript `trim`) also removes tabs, line breaks and the no-break space. Words are not trimmed on save, so a stored "Hund " would not be found. Also: one composite index or a partial index. | (a) **Recommended:** composite index on `(case_name, lower(normalize(btrim(word, E' \t\n\r '), NFC)))`, not partial. Write the expression once, as a TypeScript helper next to `searchKey` (see slice 1a-1), and use it in the schema and in the query. The agreement test covers space, tab, no-break space, capitals and NFD. Rarer Unicode spaces stay a known gap: they only miss a candidate, they never make a wrong match. (b) `btrim(word)` as designed (tab and no-break space are a gap). (c) A partial index `WHERE case_name IN (<base cases>)` (smaller, but the planner uses it only when the query repeats the same list). Also check on staging, read-only: `SELECT provolatile FROM pg_proc WHERE proname = 'normalize'` gives `i`. If it is not immutable on some server: stop and tell the user; the fallback is option B of DM-7 (a stored column of search keys). |
| O-2 | Moderate | **Decided: (a)** | The design names two missing foreign-key indexes. Two more foreign keys are written by the merge with no index: `words.source_word_id` (repoint clones, `notHiddenByOwnCopy` already queries it) and `exercise_performances.translation_id` (move history of all users; every translation delete cascades into it). | (a) **Recommended:** add all four indexes in migration 0036. (b) Only the two of the design. |
| O-3 | Moderate | **Decided: (a)** | The design says the React Query key is "the normalised base forms". The frontend has no list of the base-form cases (only the backend `BASE_FORM_CASES`). | (a) **Recommended:** the key is the whole draft (part of speech, meaning, and every translation with its cases, each value trimmed and in lower case). No copy of the backend list; the key is never stale. A change of a non-base field sends one more request after the debounce. (b) Copy `BASE_FORM_CASES` into the frontend (two lists can drift; a missed case gives a stale answer). |
| O-4 | Open | 1a-4 | Can the e2e fixture infer keys for the seeded nouns? Fact: "dog / Hund" is `inferred_tie` in the fixture (Facts), so the e2e shows a **strong text** match, not a meaning match. | **Changed by the user (2026-11-30):** start with "dog / Hund" for the headline journey (the meaning and strong notes have the same text). If "dog / Hund" does not fit a case (a test needs a specific strength, or a run shows that the tie gives a different result), use another noun of the fixture dictionary that fits, for example "lake / See" (a unique `inferred` key, so a meaning match). Read `backend/scripts/lexicon/fixtures/translations-en-fixture.jsonl` to choose. Say which noun you used and why in "As built". No need to ask the user. |
| O-5 | Moderate | **Decided: (a)** | "Open my word opens `OpenWordDialog` (draft kept)". The dialog only confirms; a navigation in the same tab loses the draft. | (a) **Recommended:** after the confirm, open `/word/<id>` in a new browser tab (`window.open(url, '_blank', 'noopener')`). The draft stays in the first tab, so the user can still save. (b) Navigate in the same tab, and the dialog says that the draft is lost. |
| O-6 | Moderate | **Decided: (a)** | The design adds `own=true&partOfSpeech=` to `GET /api/words/searchWord`. But `GET /api/words/simple` already has `q`, `owner=me` and `pos` (Facts), and `searchWord` has no frontend user today. | (a) **Recommended:** use `GET /api/words/simple?q=<text>&owner=me&pos=<PoS>&limit=10`. No backend change. (b) Extend `searchWord` as designed, with backend tests. |
| O-7 | Minor | **Decided: (a)** | The design says "a Start from a word draft sends its sense; verify with `findSense`, status `chosen`". The save (M-7) also checks that the sense fits. If the matcher skips the fit check, the note can promise a meaning match that the saved word does not have. | (a) **Recommended (obvious fix):** use the same rule as the save. Move the body of `meaningOfNewWord` (`wordController.ts:709`) into `meaning.ts` as `draftMeaning(executor, partOfSpeech, translations, picked)`. `setWord` and the matcher call it (M-4: one inference). (b) `findSense` only. |
| O-8 | Open | **Decided: (a)** | UI copy in all five UI languages. | (a) **Recommended:** write English in STE100, write the other four, and add an open item "strings not reviewed by a native speaker" to `features/word-intake.md`, as step 0 did (`features/autocomplete.md` §5). |
| O-9 | Minor | **Decided: (a)** | `clue` or `origin` sent when the screen did not show that row. | (a) **Recommended (obvious fix):** the server ignores it. (b) 400. |
| O-10 | Minor | **Decided: (a)** | Which "knowledge" the preview shows. | (a) **Recommended:** the stored `average_translation_knowledge` (the value at the last practice) and `last_date_modified_translation`. No new math. (b) The aged value now (`translationAverage` over the case rows). |

## PR 1a: matcher and duplicate warning

**Done (2026-11-30).** PR #178 is merged to `main` (`00dcef8`). The CI jobs of that push, the staging deploy, the staging smoke test and the production deploy passed (Deploy run 46465530316). Migration 0036 built the expression index on staging and production. Postgres accepts only immutable functions in an index, so this also closes the `normalize()` check of O-1.

### Slice 1a-1: Indexes and `classifyMatch`

**Overview for the user (say this first).** This slice adds database indexes and the pure part of the matcher. Nothing in the app changes for the user yet. Explain: what a foreign-key index is, and why Postgres does not make one by itself; what an expression index is, and why the query must write the same expression; why NFC matters ("é" in two spellings); what "immutable" means for an index. Then explain `classifyMatch`: it takes two words and answers meaning, strong, weak, conflict or none. It uses no database, so table tests can prove every rule. Walk through the roadmap case table (walk / caminar against stroll / caminar is a conflict). O-1 and O-2 are decided (a): say what they mean, do not ask again.

**Files.**

1. `backend/lib/lexicon/searchKey.ts`: add the SQL twin of `searchKey`, next to it, so the two definitions are read together:
   ```ts
   /** The SQL form of `searchKey` for a text column. The expression index on translation_cases uses the
    *  same text: change both together (migration 0036). */
   export const searchKeySql = (column: SQL | AnyColumn) => sql`lower(normalize(btrim(${column}, <chars of O-1>), NFC))`;
   ```
   Use the trim characters of O-1 (a), decided: space, tab, line feed, carriage return and no-break space (U+00A0). Check during slice 1a-1 that drizzle-kit writes `NFC` as a keyword (not as a quoted value).
2. `backend/src/db/schema.ts`:
   - `translations` (`:414`): add a table callback with `index('translations_word_id_idx').on(table.wordId)`.
   - `translationCases` (`:426`): add `index('translation_cases_translation_id_idx').on(table.translationId)` and `index('translation_cases_search_key_idx').on(table.caseName, searchKeySql(table.word))` (exact form per O-1).
   - O-2 (a), decided: `index('words_source_word_id_idx').on(table.sourceWordId)` on `words`, and `index('ep_translation_idx').on(table.translationId)` on `exercise_performances`.
   - Add a comment on each: why it exists (the matcher candidate query, the merge, the cascade). Cite `features/word-intake.md` (made in slice 1a-4; until then cite this plan).
3. Generate the migration: `npm run db:generate -w backend -- --name word_match_indexes`. Check that the file is `backend/src/db/migrations/0036_word_match_indexes.sql` with `meta/0036_snapshot.json` and a journal entry. Read the SQL: only `CREATE INDEX`. If drizzle-kit cannot write the expression correctly, write it by hand with `drizzle-kit generate --custom` and tell the user. Apply: `npm run db:migrate -w backend` and `npm run db:migrate:test -w backend`. Note: a plain `CREATE INDEX` blocks writes to the table while it builds. Count the rows of `translation_cases` on the dev database and tell the user the build time.
4. `backend/services/dictionary/meaning.ts`: export `searchKeysOf` (`:61`). No behaviour change.
5. New `backend/services/words/matcher.ts`. Follow the `require` style of `meaning.ts`. Header comment: what the file is, the strengths (roadmap "Match strengths"), DM-2, and "steps 2 to 4 call this file; no other matcher".
   ```ts
   export type MatchStrength = 'meaning' | 'strong' | 'weak' | 'conflict' | 'none';
   export interface MatchShape {
       partOfSpeech: string;
       meaning: { lemma: string; sense: string; status: MeaningStatus } | null;
       /** language → the search keys of its base form (baseFormsOf + searchKey); a language with no base form is absent. */
       forms: Map<string, string[]>;
   }
   export interface MatchResult { strength: MatchStrength; matchedLanguages: string[]; conflictLanguages: string[] }
   export function matchShape(partOfSpeech: string, translations: MeaningTranslation[], meaning: MatchShape['meaning']): MatchShape;
   export function classifyMatch(a: MatchShape, b: MatchShape): MatchResult;
   ```
   Rules of `classifyMatch`, in this order (DM-9):
   1. Different part of speech: `none`.
   2. A key is **usable** when it is present and its status is `chosen` or `inferred`.
   3. Both keys usable: same `lemma` and same `sense` → `meaning`; else → `none` (even when the text is the same: a homograph).
   4. Else compare text. For each language that **both** words have with a base form: the search key lists overlap → matched language; no overlap → conflict language.
   5. Any conflict language → `conflict`. Else 2 or more matched languages → `strong`, 1 → `weak`, 0 → `none`.
   6. `matchedLanguages` and `conflictLanguages` are always filled from step 4, also for `meaning` (the note can show them).

**Tests (unit, new `backend/tests/unit/wordMatcher.test.js`).** Build the shapes with `matchShape` and real case names. One table test per row:
- The roadmap table (lines 113 to 118): walk / caminar → stroll / caminar is `conflict` (ES matched, EN conflict); Hund / dog → Hund / perro is `weak` (DE); Hund / dog / perro → Hund / dog is `strong` (DE, EN); dog / Hund → dog / Hund is `strong`.
- Capitals, spaces and NFD accents match ("Café" NFD against "café").
- Same usable key with conflicting text → `meaning`. Different usable keys with the same text → `none`.
- `inferred_tie` on one side counts as no key: the text decides.
- Different part of speech → `none`.
- A paired conjunction ("weder" + correlative + "noch") matches the same pair; against "weder" alone it is a `conflict`.

**Done check.** `npm run db:migrate:test -w backend`; `npx vitest run tests/unit/wordMatcher.test.js` in `backend/`; then `npm test` (the whole backend suite: new indexes must not break a test).

**Docs.** None yet (slice 1a-4). Fill in this plan's slice 1a-1 with what you found ("As built").

**As built (2026-11-30).**
- drizzle-kit wrote the expression correctly, with `NFC` as a keyword. `0036_word_match_indexes.sql` was generated, not written by hand; it holds five `CREATE INDEX` statements and nothing else.
- `searchKeySql` is in `lib/lexicon/searchKey.ts`. `schema.ts` loads it with `require`. The no-break space is written as the Postgres escape `\u00a0` in an `E'...'` string.
- Local dev database (Postgres 15.18): `translation_cases` has 31,163 rows (5.3 MB), `translations` 4,122, `words` 1,254, `exercise_performances` 469. All five indexes built in about 75 ms; the search-key index alone took 57 ms. A temporary copy with 1,028,379 rows built the search-key index in 2.2 s and the `translation_id` index in 0.3 s.
- Staging was **not** counted. Run the query below on staging before the deploy of PR 1a.
- `EXPLAIN` shows an index scan on `translation_cases_search_key_idx` for the case name plus the same expression. `normalize` is immutable (`provolatile = 'i'`) on the local server.
- Checks: `tests/unit/wordMatcher.test.js` 13 passed; `tsc --noEmit` clean; whole backend suite 85 files, 3,078 tests passed.

Staging check (read-only, in the staging `psql` shell of `guides/infrastructure-guide/02-environments-and-databases.md`):

```sql
SELECT count(*) AS cases, pg_size_pretty(pg_total_relation_size('translation_cases')) AS size FROM translation_cases;
SELECT provolatile FROM pg_proc WHERE proname = 'normalize';  -- must be i
```

**Suggested commit message.**
```
Added indexes for the word matcher (migration 0036: the foreign keys of translations and translation_cases, and an expression index on the search key of each form) and the pure part of the matcher (services/words/matcher.ts: classifyMatch gives meaning, strong, weak, conflict or none; an inferred_tie key counts as no key). Word intake step 1a, slice 1.
```

### Slice 1a-2: Candidate query, `findMatches` and `POST /api/words/matches`

**Overview for the user.** This slice lets the server answer "does the user already have this word?". First one SQL query finds the few own words that can match (same meaning key, or a base form with the same search key). Then `classifyMatch` decides the strength of each. A new endpoint sends the answer to the frontend. Explain why one query serves a whole batch (step 3 sends many words at once), and why the test compares the SQL expression with `searchKey`. Present O-7.

**Files.**

1. `backend/services/dictionary/meaning.ts`: add `draftMeaning(executor, partOfSpeech, translations, picked?)`. It is the body of `meaningOfNewWord` (`wordController.ts:709`): a picked sense that fits and that `findSense` finds → `chosen`; else the inference. It returns the `meaningColumns` shape. `setWord` calls it instead of `meaningOfNewWord` (delete the old function). No behaviour change for the save.
2. `backend/services/words/matcher.ts`, add:
   ```ts
   export interface MatchDraft { partOfSpeech: string; translations: MeaningTranslation[]; meaning: MatchShape['meaning'] }
   export interface CandidateWord { id: string; partOfSpeech: string; createdAt: Date; meaning: MatchShape['meaning'];
       translations: MeaningTranslation[] }
   export interface WordMatch extends MatchResult { word: CandidateWord }
   export async function findCandidates(executor: MeaningExecutor, userId: string, drafts: MatchDraft[],
       options?: { excludeWordIds?: string[] }): Promise<string[][]>;   // per draft: candidate word ids
   export async function findMatches(executor: MeaningExecutor, userId: string, drafts: MatchDraft[],
       options?: { excludeWordIds?: string[] }): Promise<{ matches: WordMatch[]; conflicts: WordMatch[] }[]>;
   ```
   - `findCandidates` runs **one** query for all drafts. Shape (build it with drizzle `sql`, `sql.join`; leave a branch out when its list is empty; cast the values, for example `$n::text`):
     ```sql
     WITH key_wanted(draft, part_of_speech, lemma, sense) AS (VALUES ...),      -- drafts with a usable key
          form_wanted(draft, part_of_speech, case_name, search_key) AS (VALUES ...)
     SELECT k.draft, w.id FROM key_wanted k
       JOIN words w ON w.user_id = $user AND w.part_of_speech = k.part_of_speech
                   AND w.meaning_lemma = k.lemma AND w.meaning_sense = k.sense
                   AND w.meaning_status IN ('chosen', 'inferred')
      WHERE w.id <> ALL($exclude)
     UNION
     SELECT f.draft, w.id FROM form_wanted f
       JOIN translation_cases tc ON tc.case_name = f.case_name AND <searchKeySql(tc.word)> = f.search_key
       JOIN translations t ON t.id = tc.translation_id
       JOIN words w ON w.id = t.word_id AND w.user_id = $user AND w.part_of_speech = f.part_of_speech
      WHERE w.id <> ALL($exclude)
     ```
   - `form_wanted` rows: for each draft language, each case name of `BASE_FORM_CASES[partOfSpeech][language]`, and the search key of the **plain** value of the first filled base case (for a pair: the first part, "weder"). The stored pair keeps its two parts in two cases, so the full pair text never equals one stored case. `classifyMatch` then compares the full spellings.
   - Only the user's own words. Never another user's words (step 1 scope; followed words are step 2).
   - `findMatches`: call `findCandidates`; load the candidate rows (meaning columns, `created_at`) and their translations and cases **with the given executor** (two or three queries for all candidates; do not use `fetchWordsWithRelations`, which always reads with `db`); build the shapes; classify. Per draft: `matches` = meaning, strong and weak; `conflicts` = conflict. Order: meaning, strong, weak; then more matched languages first; then the older word first (`created_at`, then `id`). Callers choose what to show.
3. New `backend/controllers/wordMatchController.ts`, `findWordMatches` (`POST /api/words/matches`, access: `protect`):
   - Body `{ partOfSpeech, translations, meaning?, excludeWordId? }`. `translations` has the shape of `POST /api/words`. A draft can be incomplete: do **not** call `assertSavableWord`.
   - Check the shape. `partOfSpeech` is one of the six parts of speech (`BASE_FORM_CASES` keys). `translations` is an array of at most 5 items; each has a known `language` and a `cases` array of `{ caseName: string, word: string }`. `excludeWordId` is a UUID when present. Else 400 "Invalid draft". A wrong `meaning` shape: 400 "Invalid meaning" (same check as `setWord`).
   - Draft key: `draftMeaning` (O-7).
   - Answer `{ matches: [{ word, strength, matchedLanguages }] }`: only meaning, strong and weak; at most 5; in the order above. `word` = `{ id, partOfSpeech, forms: { [language]: string }, meaning }`: `forms` holds the first spelling of `baseFormsOf` per language (display text, not the search key); `meaning` is `{ lemma, sense, status }` or null.
4. `backend/routes/wordRoutes.js`: `router.post('/matches', protect, findWordMatches)`. Put it before `router.post('/:id/clone', ...)` for clarity (there is no clash).

**Tests (backend integration, new `backend/tests/wordMatches.test.js`; translation fixture loaded as in `wordMeaning.test.js`).**
- Normal path: the owner has "dog / Hund / perro" (Noun). Draft "dog / Hund" → one match, `strong`, matched languages English and German.
- Weak: own "Hund / dog", draft "Hund / perro" → `weak`, German (no other shared language). Draft "Hund / cat" against own "Hund / dog" is a **conflict** (shared EN differs), not weak — the endpoint never returns it.
- Conflict is not returned: own "walk / caminar"-type nouns with a fixture-free word pair, for example own "house / casa", draft "home / casa" → `matches: []`.
- Own only: another user owns the same word → no match. A draft with `excludeWordId` of the own match → no match.
- At most 5, in strength order: 6 own duplicates → 5 matches, meaning first.
- A chosen draft meaning is used: own "dog / Hund" saved with `meaning: { lemma: 'dog', sense: 'animal' }` (chosen). Draft "doggy / perro" with the same meaning → `meaning` match, although English conflicts. The same draft without `meaning` → no match (perro is a tie, so text decides, and English conflicts).
- 400 "Invalid draft" for a missing `translations`, a wrong part of speech, a bad `excludeWordId`; 400 "Invalid meaning"; 401 with no token.
- **SQL and `searchKey` agree:** insert forms "Hund", "HUND", " hund ", "Hund\t", "Hund " (per O-1), "Café" (NFD), "Straße"; select `searchKeySql(word)` for each row; compare with `searchKey(word)` in JavaScript. All equal.

**Done check.** `npx vitest run tests/wordMatches.test.js` and `npm test`. With `npm run dev` running, call the endpoint once with a token on the dev database. Run `EXPLAIN ANALYZE` of the candidate query on the dev database (psql) and show the plan to the user: it must use `translation_cases_search_key_idx`.

**Docs.** Fill in "As built" in this plan.

**As built (2026-11-30).**
- O-7: (a). `draftMeaning` is in `services/dictionary/meaning.ts`; `setWord` and the new endpoint call it. The shape check of a picked sense is one function too, `isPickedMeaning`.
- `lib/baseForms.ts` has a new `plainBaseFormOf` (the first filled base case). `baseFormsOf` uses it; the candidate query uses it for `form_wanted`.
- The form branch of the query has `SELECT DISTINCT`. With no key branch there is no `UNION`, and a word that matched in two languages came back twice (found by the tests).
- The paired-conjunction test uses an invented pair: the fixture gives "weder … noch" a meaning key, so that pair would not prove the text path.
- Added beyond the test list: a batch test of `findMatches` (draft order and conflicts), a draft with no base form, and the paired conjunction.
- Dev server call on the dev database: the seed account's noun "saw / Säge / saag" gave one `meaning` match. `EXPLAIN (ANALYZE)` of the generated query: index scans on `translation_cases_search_key_idx` (text) and `words_meaning_idx` (key), 0.26 ms.
- Checks: `tests/wordMatches.test.js` 19 passed; `tsc --noEmit` clean; whole backend suite 86 files, 3,097 tests passed.

**Suggested commit message.**
```
Added the candidate query and POST /api/words/matches: one SQL query finds the user's own words with the same trusted meaning key or a base form with the same search key, the matcher gives each a strength, and the answer lists up to 5 meaning, strong and weak matches. The draft meaning follows the save rule (draftMeaning, shared with POST /api/words). Word intake step 1a, slice 2.
```

### Slice 1a-3: The duplicate note on Add word

**Overview for the user.** The Add word form now asks the server, while the user types, if the word is already in the dictionary. It waits about 600 ms after the last key. When it finds a duplicate, a note shows above the save bar. The note never blocks the save. When the check fails or is slow, no note shows and no error shows. Explain the debounce and the TanStack Query key: a new input has a new key, so an old answer never shows for new text. Present O-3 and O-8. O-5 is decided (a): say it, do not ask again.

**Files.**

1. `features/words/types.ts`: `WordMatchSummary` (`id`, `partOfSpeech`, `forms`, `meaning`), `WordMatch` (`word`, `strength: 'meaning' | 'strong' | 'weak'`, `matchedLanguages`), `WordMatchesBody`, `WordMatchesResponse`.
2. `features/words/api.ts`: `findWordMatches(body)` → `POST /words/matches`.
3. `features/words/keys.ts`: `matches: (draft: unknown) => ['words', 'matches', draft] as const`. It sits under `wordKeys.all`, so a word create, edit or delete refreshes it.
4. `features/words/hooks.ts`: `useWordMatches(draft, { enabled })`. It debounces the draft with `useDebouncedCallback(value, 600)`. The key is per O-3. It runs only when at least one translation has a filled value. `retry: false`. No `keepPreviousData`. An error gives no note.
5. New `features/words/components/DuplicateNote.tsx` (`data-testid="duplicate-note"`):
   - meaning or strong: "You already have this word: dog / Hund / perro".
   - weak: "Possible duplicate: you have Hund / dog" and the name of the matching language.
   - The forms are joined with " / " in the user's language order: account languages first, then the others (`initialOrder` of `review/languageOrder.ts`).
   - The first match shows. "+N more" expands the list.
   - Action "Open my word": opens `OpenWordDialog` (`review/OpenWordDialog.tsx`); after the confirm, per O-5.
   - Leave a place for "Save and merge" (slice 1b-4). Do not render it in PR 1a.
6. `form-engine/WordForm.tsx`: in **create** mode only, call `useWordMatches` with `{ ...state.buildPayload(), meaning: initialDraft?.meaning }` and render `DuplicateNote`. Edit mode sends nothing and shows nothing. Show the note directly above the bar: add an optional `notice?: ReactNode` prop to `layout/WordEditorLayout.tsx`, rendered above the bar on desktop and on the phone. Check the phone layout during the slice.
7. i18n: a `duplicateNote` group in `wordRelated.json`, in all five locale folders (O-8).
8. `test/msw/wordHandlers.ts`: a default `http.post('*/api/words/matches', () => HttpResponse.json({ matches: [] }))`, and a way to set the matches per test (follow the factory style of the file). Without it, every create-mode test fails (`onUnhandledRequest: 'error'`).

**Tests (frontend flow, `features/words/pages/AddWordPage.test.tsx`, MSW).**
- The user types "House / Casa"; the handler answers a strong match → the note "You already have this word: …" shows; the request body has the typed translations.
- A weak match → "Possible duplicate" with the language name.
- The handler answers 500 → no note; "Save word" still saves (the POST is sent).
- "+N more" shows the other matches.
- "Open my word" opens the confirm dialog; the confirm opens the word per O-5 (spy on `window.open` for O-5 (a)).
- `WordPage` edit mode sends no `/words/matches` request (one case in `WordPage.test.tsx`).

**Done check.** `npm test -w frontend` (includes the i18n test that all locale files have the same keys). In the browser (`npm run dev`), type a word that you own; check the note, its delay, the phone width.

**As built (2026-11-30).**
- O-3 (a), O-8 (a), and "hide the note while the user types" (Review log #10 to #12).
- The fact behind O-3 was partly wrong: `lib/words.ts` `primaryCaseWord` gives one required field per language. It is not the backend list (it ignores the second part of a pair), so it cannot key the check.
- New `features/words/matchDraft.ts`: `matchesBody` (only the filled cases; nothing when no translation has one) and `comparableDraft` (the O-3 key: trimmed, lower case; the clue and the tags are not in it).
- `useWordMatches` debounces the draft as **text**. `useDebouncedCallback` compares by identity and the form builds a new object on each render, so a debounced object would never settle.
- `WordEditorLayout` `notice` renders inside the measured footer, so the page and the sidebar end above the note. The note is capped at 35% of the window height.
- MSW: `makeWordHandlers({ matches })` and `matchRequests`.
- Tests added beyond the list: the note hides at a key press and returns.
- Browser check (dev server, seed account, "saw / Säge"): the request left about 600 ms after the last key; the note was right at 1440px (light and dark) and 375px with no horizontal scroll; "Open my word" opened `/word/<id>` in a new tab and the draft stayed. The German interface was not checked in the browser.
- Design docs: a row in `design/05-components.md` and the screenshot `app-add-word-duplicate.png`.
- Checks: `tsc -b` clean; ESLint on the changed folders has no error (2 old warnings in `ReviewPage.tsx`); frontend suite 148 files, 2,164 tests passed.

**Suggested commit message.**
```
The Add word form shows a note when the user already has the word: about 600 ms after typing it asks POST /api/words/matches, and shows "You already have this word" for a meaning or strong match and "Possible duplicate" for a weak one, with "Open my word". The note never blocks the save and shows nothing when the check fails. Strings in all five UI languages. Word intake step 1a, slice 3.
```

### Slice 1a-4: Docs and the e2e spec

**Overview for the user.** This slice writes the lasting rules of the matcher into a new feature file, and proves the headline journey in a real browser. Explain why the e2e spec uses nouns (the fixture has no German or Spanish verb forms), and say which noun the spec uses (O-4, decided: no question).

**Files.**

1. New `.context/features/word-intake.md` (format: `.context/features/README.md`): `## Summary` (2 to 4 sentences), the header line (this plan; built dates; e2e spec), the code map, decisions (DM-1 to DM-15 that apply to the matcher and the warning, and WI-8, WI-27), then section **"Matcher"**: the strengths, the rule order, DM-2, the candidate query and its index (the expression must equal `searchKeySql`), the API contract of `POST /api/words/matches`, the known gap of O-1, open items (O-8 strings). Leave a heading "Merge" with "Planned in PR 1b".
2. `.context/README.md`: a row for `features/word-intake.md` in the Features table. (The row for this plan in "Plans in flight" was added when the plan was written.)
3. `.context/plans/word-intake-roadmap.md`: step 1 status "In progress ([plan](word-intake-1-duplicates-merge.md))" (it says "Planned" with the link since the plan was written).
4. `.context/features/autocomplete.md` §6 traps (`:88`): the line about `inferred_tie` points to `features/word-intake.md` DM-2.
5. New `e2e/tests/duplicate-warning.spec.ts`. Journey: register a user with English and German; `createNoun(request, token, 'Dog', 'Hund')`; sign in; open `/addWord`; pick Noun; add English and German; type "dog" and "Hund" and pick the German gender; expect `duplicate-note` with "You already have this word"; "Open my word" → confirm → the word opens (with O-5 (a): `page.waitForEvent('popup')` and check the popup shows the word); back on the form, "Save word" → the success toast. `afterAll`: `deleteUsersByEmail(createdEmails)` and `closePool()`.

**Done check.** `npm test`, `npm test -w frontend`, `npm run test:e2e` all green. Then the user opens PR 1a.

**As built (2026-11-30).**
- O-4: the spec uses "Dog / Hund", the first choice. The test dictionary gives it a tie, so the note comes from a strong text match; the journey needs no meaning match.
- `features/word-intake.md` also records the open-point answers O-1, O-3, O-5, O-7 and the "hide while typing" answer as decisions, because code cites them.
- Added one line to the traps of `plans/postgres-major-upgrade.md` (rebuild of the expression index, from the Risks table).
- The overview text of this slice was wrong about the fixture: see Review log #8.
- Checks: `npm test` 86 files, 3,097 tests; `npm test -w frontend` 148 files, 2,164 tests; `npm run test:e2e` 151 passed. `tsc --noEmit` in `e2e/` reports one unused constant in `language-french-forms.spec.ts` (not from this PR).

**Suggested commit message.**
```
Wrote features/word-intake.md (summary, decisions, the Matcher section), linked it and this plan from .context/README.md and the roadmap, and added the e2e spec duplicate-warning.spec.ts: a user who owns dog / Hund types it again, sees the note, opens the word and saves anyway. Word intake step 1a, slice 4.
```

## PR 1b: merge

Start only after PR 1a is merged to `main` and is on staging. The user makes the branch `word-intake-1b-word-merge` from `main`.

### Slice 1b-1: `GET /api/words/merge-preview`

**Overview for the user.** The merge screen needs both words in full, the union of their tags, their origins, and the practice summary of each translation for this user. This slice adds a read-only endpoint for it. Explain the survivor rule (the older word stays, DM-3) and why the route must come before `GET /:id` in Express (else Express reads "merge-preview" as an id). Present O-10.

**Files.**

1. New `backend/services/words/merge.ts`:
   - `pickSurvivor(a, b)`: the older by `created_at`, then the smaller `id`. Pure. Used by the preview and the merge.
   - `loadMergePair(executor, userId, aId, bId)`: reads both word rows with the executor; checks (in this order): both ids are UUIDs and different → else 400 "Invalid merge request"; both exist → else 404 "Word not found"; both owned by `userId` → else 403 "User not authorized"; same part of speech → else 400 "Words have different parts of speech". Throw with `withStatus` (`lib/httpError.ts`), as other services do.
2. New `backend/controllers/wordMergeController.ts`, `getMergePreview` (`GET /api/words/merge-preview?a=&b=`):
   ```ts
   {
     keptId: string,                       // pickSurvivor
     words: { a: MergeWord, b: MergeWord },// in the order of the query
     tags: WordTagSummary[],               // union by tag id
   }
   MergeWord = WordResponse & {
     origin: { sourceWordId: string | null, originalCreatorId: string | null, originalCreatorName: string | null } | null, // null when is_cloned is false
     practice: Record<translationId, { knowledge: number | null, lastPracticed: string | null, modifier: 'Mastered' | 'Revise' | null }>, // this user only (O-10, Review log #13)
   }
   ```
3. `backend/routes/wordRoutes.js`: `router.get('/merge-preview', protect, getMergePreview)` **before** `router.get('/:id', ...)` (`:17`).

**Tests (backend integration, new `backend/tests/wordMerge.test.js`).**
- Normal: two own nouns; the older one is `keptId` (use the created order, or set `created_at` directly); `tags` is the union; `practice` has the owner's rows only (insert `exercise_performances` rows directly for the owner and for a second user, pattern `exercisePerformanceIntegrity.test.js:67`).
- An origin: a cloned word shows `origin` with the creator name.
- 404 unknown id; 403 when one word is another user's; 400 same id; 400 different parts of speech; 400 a bad UUID; 401 no token.

**Done check.** `npx vitest run tests/wordMerge.test.js` and `npm test`.

**As built (2026-11-30).**
- Each `practice` entry also has `modifier` (Review log #13).
- A translation that was never practised has no entry in `practice`.
- The two ids are compared without case: the same id in capitals is 400.
- Checks: `npx vitest run tests/wordMerge.test.js` 14 tests; `npm test` 87 files, 3,111 tests; `tsc --noEmit` clean; `eslint` 0 errors.

**Suggested commit message.**
```
Added GET /api/words/merge-preview: both words in full, the union of their tags, their origins, and this user's practice summary per translation, with the kept (older) word named. Own words of the same part of speech only. Word intake step 1b, slice 1.
```

### Slice 1b-2: `POST /api/words/merge`

**Overview for the user.** This slice joins two words in one transaction. The server picks the survivor; the client never sends it. Explain the row lock, the order of the steps, and why the order matters: the practice rows of a kept translation must point to the survivor **before** the removed word is deleted, else the cascade deletes the history of every user. Present O-9.

**Files.**

1. `backend/services/words/merge.ts`, `mergeWords(userId, body)`. Body:
   ```ts
   { a: string, b: string,
     languages: { [language: string]: 'a' | 'b' | 'drop' },
     clue?: 'a' | 'b' | 'none',
     origin?: 'a' | 'b' }
   ```
   `'a'` means "the translation of the word sent as `a`".
2. Checks (before and again under the lock): `loadMergePair` (400, 404, 403); every language of either word has exactly one choice, and no other key; `'a'` only when word `a` has that language, `'b'` likewise → else 400 "Invalid merge choice"; 2 or more languages stay → else 400 "Please add 2 or more translations" (the existing message, already mapped in `errors.ts`); `clue` is required only when both words have a non-empty clue and the clues differ; `origin` is required only when both words have `is_cloned = true`; missing when required → 400 "Invalid merge choice"; sent when not required → ignored (O-9).
3. One `db.transaction`. All reads inside it use `tx` (not `fetchTranslationsMap`, which reads with `db`).
   0. Lock: `SELECT id FROM words WHERE id IN (a, b) ORDER BY id FOR UPDATE` (drizzle `.for('update')`). The id order prevents a deadlock between merge(a, b) and merge(b, a). A word that is gone now → 404. Then load both words' translations and cases with `tx`, and repeat the checks of item 2.
   1. Per language. The survivor's side is "S", the removed word's side is "R":
      - choice is S's translation: delete R's translation in that language, if any (cascade deletes its cases and the history of **all** users, DM-4).
      - choice is R's translation: delete S's translation in that language, if any. Move R's translation: `UPDATE translations SET word_id = S, updated_at = now() WHERE id = <R translation>`. Then `UPDATE exercise_performances SET word_id = S WHERE translation_id = <R translation>` (all users, WI-12).
      - `drop`: delete both sides' translations in that language.
   2. Tags (WI-11): `INSERT INTO tag_words (tag_id, word_id, created_at) SELECT tag_id, S, created_at FROM tag_words WHERE word_id = R ON CONFLICT DO NOTHING` (the link date stays, Review log #18).
   3. Saved configurations of **every** user (WI-13): replace R by S in `word_ids`, keep the first position, no repeated id. Do not change `updated_at` (the owner of the config did not edit it).
      ```sql
      UPDATE practice_configs SET word_ids = (
        SELECT array_agg(id ORDER BY pos) FROM (
          SELECT CASE WHEN w = $R THEN $S ELSE w END AS id, min(ord) AS pos
          FROM unnest(word_ids) WITH ORDINALITY AS u(w, ord) GROUP BY 1) s)
      WHERE $R = ANY(word_ids);
      ```
   4. Clones of other users (DM-5): `UPDATE words SET source_word_id = S WHERE source_word_id = R AND id <> S`.
   5. Clue and origin (DM-14). Clue: one side has a clue → keep it; both the same → keep it; else the choice (`none` → null). Origin: one side has one → keep it; both → the choice. An origin moves as one set (`source_word_id`, `original_creator_id`, `is_cloned`). When the kept `source_word_id` is S itself → null.
   6. Meaning (DM-13): first, a **locked** word with a key wins (S before R): its key, status and hints stay with no fit check, and `meaning_locked` stays true (Review log #16). A lock with no key is not kept. Else `inferMeaning(tx, partOfSpeech, <merged translations in memory>)`. Candidates in this order: S's key if `chosen`, R's key if `chosen`, S's key if `inferred`, R's key if `inferred`. Keep the first that `fitsMeaning` (M-6), with its status and hints. Else store `meaningColumns(<new inference>)` (can be `inferred_tie` or null). In both cases `meaning_locked` = false.
   7. Delete R. Set S `updated_at = now()`.
4. `wordMergeController.ts`: `mergeWordsHandler` → answers the survivor in the `GET /api/words/:id` shape (`fetchWordWithRelations` after the commit).
5. `backend/routes/wordRoutes.js`: `router.post('/merge', protect, mergeWordsHandler)`.

**Tests (backend integration, `backend/tests/wordMerge.test.js`).** One test per rule:
- The kept translation of R moves with its cases; its history moves for the owner **and** for a second user (rows inserted directly); `word_id` of those rows is S.
- A dropped translation and the non-chosen translation of S are deleted with the history of both users.
- Tags: union, no repeated link.
- `practice_configs` of two users: R becomes S; a list with both R and S has S once, at the first position.
- A clone of R by another user now has `source_word_id = S`.
- Origin: both cloned → the chosen origin; one cloned → that origin; the chosen origin points to S → null.
- Clue: both differ → the choice; `none` → null; only R has one → kept.
- Meaning: S `chosen` that still fits stays; S `inferred_tie` and R `chosen` that fits → R's key; no key fits → the new inference; a locked key that does not fit stays (S before R); a lock with no key is not kept.
- The survivor is the older word, also when the newer one is sent as `a`.
- Errors: 404 unknown; 403 other user's word; 400 same id; 400 different parts of speech; 400 "Invalid merge choice" (missing language, extra language, `'a'` for a language that `a` does not have, missing required `clue` or `origin`); 400 "Please add 2 or more translations"; 401 no token. After each error: nothing changed.

**Done check.** `npx vitest run tests/wordMerge.test.js` and `npm test`.

**As built (2026-11-30).**
- The checks of item 2 that read only the word rows (`loadMergePair`) run before the transaction and again under the lock. The checks of the choices run one time, under the lock: the answer is the same, and a refused request rolls back.
- The merge does not run `wordRules` again: it moves stored translations and writes no form. So an old word that misses a field can still be merged.
- A clue that holds only spaces counts as no clue. Two clues are different when their trimmed texts are different. The screen (slice 1b-3) must use the same rule.
- A test sends two merges of one pair at the same time (one 200, one 404). It failed in 3 of 3 runs with the lock removed.
- Checks: `npx vitest run tests/wordMerge.test.js` 47 tests; `npm test` 87 files, 3,144 tests; `tsc --noEmit` clean; `eslint` clean on the changed files.

**Suggested commit message.**
```
Added POST /api/words/merge: in one locked transaction the older word survives, each language keeps the chosen translation with every user's practice history or drops it, tags join, saved configurations and other users' clones point to the survivor, clue and origin follow the choice, and the meaning key is kept when it is locked or still fits. Word intake step 1b, slice 2.
```

### Slice 1b-3: The merge screen `/merge`

**Overview for the user.** This slice adds the merge screen. It looks like a tool that resolves a merge conflict: one row per language, the two words side by side, and a choice per row. A summary lists every deletion before the user confirms. Explain the defaults (the kept word wins every row) and why the button is disabled with fewer than 2 languages.

**Files.**

1. `app/router.tsx`: `mergeRoute`, path `/merge`, under `protectedLayoutRoute`, `validateSearch` → `{ a?: string; b?: string }`. Add it to the children list (`:293`).
2. `features/words/api.ts`, `types.ts`, `hooks.ts`: `getMergePreview`, `mergeWords`; `useMergePreview(a, b)` (key `['words', 'merge-preview', a, b]`); `useMergeWords` (on success: set the detail cache of the survivor, remove the detail of the removed word, invalidate `wordKeys.all`, `tagKeys.all` and `metricsKeys.all`. `tagKeys` because the survivor gains the removed word's tag links, so tag word counts go stale; `useDeleteWord` invalidates only word and metrics keys, so do not copy it).
3. New `features/words/merge/mergeChoices.ts` (pure): the rows (languages of either word in the user's language order, `initialOrder`), the defaults (both have it → the kept word's; one has it → Keep; clue row → kept word; origin row → kept word), the list of deletions, `canMerge` (2 or more languages stay), `hasDroppedHistory`, and the request body (map the screen choices to `'a'`/`'b'`/`'drop'` with `keptId`).
4. New `features/words/pages/MergePage.tsx` and `features/words/merge/MergeRow.tsx`: header "Kept word" / "Merged word"; one row per language with compact read-only cards and the practice summary (knowledge, date, and the Mastered / Revise mark); Keep A / Keep B / Drop, or Keep / Drop; a Clue row (only when both have one and they differ: A / B / None); an Origin row (only when both have one: A / B); a Tags line "union of both". The meaning key is not a row. Under the rows: the summary, for example "Spanish 'perros' (Merged word) and its practice history". "Merge words" is disabled with fewer than 2 languages. When a dropped translation has practice history, `ConfirmDialog` repeats the list (it takes a string: join the lines, and check that line breaks show; else add an optional `children` slot to `ConfirmDialog`). After the merge: go to `/word/<kept id>` and show a toast. Cancel: back (`history.back()`, or `/words` when there is no history). Phone: rows stack, the choice buttons sit under the cards.
5. `features/words/errors.ts`: map "Invalid merge request", "Words have different parts of speech", "Invalid merge choice". i18n: a `merge` group in `wordRelated.json`, five locale files (O-8).
6. `test/msw/wordHandlers.ts`: handlers for `GET */api/words/merge-preview` (**before** `*/api/words/:id`) and `POST */api/words/merge`.

**Tests.**
- Unit `features/words/merge/mergeChoices.test.ts`: defaults, the deletion list, `canMerge`, the body mapping when `a` is the newer word.
- Flow `features/words/pages/MergePage.test.tsx` (MSW): the screen shows the kept word's choices selected; Drop adds the line to the summary; dropping until one language stays disables "Merge words"; a dropped translation with history opens the confirm dialog, and the request is sent only after the confirm, with the expected body; success goes to `/word/<kept id>`; a 400 shows the mapped error. One phone test: the choice buttons are under the cards (structure, not classes).

**Done check.** `npm test -w frontend`. In the browser: open `/merge?a=<id>&b=<id>` for two own nouns; check desktop and phone widths.

**As built (2026-11-30).**
- After slice 1b-4 the user asked for a clearer discarded card: gray fill, gray top border, and "(will be discarded)" after the word.
- A card shows the base form, the gender, the number of forms (the gender is not counted) and the practice. "Show all forms" opens `TranslationCard` read-only (Review log #20).
- The summary also lists a clue and an origin that go, not only translations.
- Changed after slice 1b-4 (user, Review log #29): a translation row has no radios. Each card has a "Keep" button at the end of its title row; a second press drops the language, and the row title says so. The accessible names are "Keep: kept word" and "Keep: merged word" ("Keep" for one translation). The clue and origin rows keep radios.
- The refresh after a merge skips the preview query (Review log #21). A refused merge reads the preview again.
- New small shared files: `features/practice/modifierPill.ts`, `features/words/review/genderClass.ts`. `ConfirmDialog` has a `children` slot. The route is `wide`.
- Checks: `npm test -w frontend` 150 files, 2,184 tests; `tsc -b` clean; `eslint` 0 errors. In the browser (local seed account, no merge sent): desktop, 375px with no sideways scroll, verb forms open, German strings, the confirm dialog (practice data added in the browser only). `npm run test:e2e` runs in slice 1b-5.


**Suggested commit message.**
```
Added the merge screen /merge?a=&b=: one row per language with the two words side by side and their practice, Keep or Drop per row, clue and origin rows when both words have one, a list of everything that will be deleted, and a confirm when practice history would be lost. Strings in all five UI languages. Word intake step 1b, slice 3.
```

### Slice 1b-4: The ways into the merge screen

**Overview for the user.** The user can now reach the merge screen in three ways: "Save and merge" in the duplicate note, "Merge" in the word list when exactly two own words of the same type are selected, and "Merge with…" on the word page. O-6 is decided (a): the search uses `GET /api/words/simple`.

**Files.**

1. `DuplicateNote.tsx`, `WordForm.tsx`, `AddWordPage.tsx`: "Save and merge" on each listed match, for every strength. It saves the draft (`useCreateWord`, same body as "Save word", including `meaning`), then navigates to `/merge?a=<match id>&b=<new id>`. A failed save shows the normal error toast and stays on the form.
2. `review/BulkActionBar.tsx`: an optional `onMerge` prop; a "Merge" button when it is set. `pages/ReviewPage.tsx` sets it only when exactly 2 rows are selected, both are own (`selection.selectedRow(id)?.user === userId`) and they have the same `partOfSpeech`. It navigates to `/merge?a=&b=`. The tag page (`TagViewPage`) does not pass it. i18n `review.json` `bulk.merge`.
3. `pages/WordPage.tsx`: "Merge with…" in `viewActions` for the owner only (`isOwn`). New `features/words/components/MergeWithDialog.tsx`: first the matcher results for this word (`useWordMatches` with the word's own translations and `excludeWordId`); then a search box over own words of the same part of speech (O-6 (a): `GET /api/words/simple?q=&owner=me&pos=`; the answer is `{ items, nextCursor, total }`, not a bare array), without the word itself. A pick goes to `/merge?a=<this id>&b=<picked id>`.

**Tests (frontend flow, MSW).**
- `AddWordPage.test.tsx`: "Save and merge" sends `POST /words`, then the URL is `/merge?a=<match>&b=<new>`.
- `ReviewPage.test.tsx`: two own nouns → "Merge" shows and navigates; one own and one followed → no "Merge"; a noun and a verb → no "Merge"; three rows → no "Merge".
- `WordPage.test.tsx`: the owner sees "Merge with…"; a follower does not; the dialog lists the match first; a pick navigates.

**Done check.** `npm test -w frontend`. In the browser: each of the three ways.

**As built (2026-11-30).**
- "Save and merge" is disabled while "Save word" is disabled (Review log #25). It saves, replaces the form with the new word's page, and opens `/merge` on top of it, so "Cancel" shows the saved word (Review log #24).
- "Merge with…" asks the matcher at once (`useWordDuplicates`), not with `useWordMatches`. It sends the meaning only when it is `chosen` (Review log #26, #27). The search reuses `useWordsInfinite` (`owner=me`, same type, 10 results, 300 ms wait).
- A page of a removed word steps over itself on the way back (`wordKeys.mergedInto`, Review log #28).
- `features/words/formsLabel.ts` makes the "dog / Hund" line for the note and the dialog.
- Checks: `npm test -w frontend` 150 files, 2,198 tests; `tsc -b` clean; `eslint` 0 errors. In the browser (local seed account): the three ways reach `/merge`; the phone bulk bar wraps to two lines with no sideways scroll; "Save and merge" then "Cancel" shows the new word (that one test word was deleted after). No merge was sent.


**Suggested commit message.**
```
Added the three ways into the merge screen: "Save and merge" in the duplicate note saves the draft and opens the merge with the existing word, "Merge" in the word list for exactly two own words of the same type, and "Merge with…" on the word page with the matching words first and a search of own words. Word intake step 1b, slice 4.
```

### Slice 1b-5: Docs, e2e spec, and the fold

**Overview for the user.** This slice writes the merge rules into the feature file and proves the merge in a browser. Then step 1 is done: the plan is folded and archived.

**Files.**

1. `.context/features/word-intake.md`: section **"Merge"**: the survivor rule, the API contracts of `GET /merge-preview` and `POST /merge`, the transaction steps in order, the data that moves or is deleted, what stays unchanged (saved sessions, the meaning backfill and check script), traps (the order of step 1 before step 7; reads inside the transaction use `tx`; the lock order).
2. `.context/features/words-list.md`: a line for the bulk "Merge" that links `word-intake.md`. `.context/features/tags.md`: one line, "a merge joins the tags of both words (word-intake.md)".
3. New `e2e/tests/word-merge.spec.ts`. Journey: a user with English, German and Spanish; seed by API two nouns: A "Dog / Hund" with tag T1 (older; `backdateWordsCreatedAt` if needed), B "dog / Hund / perro" (Spanish gender required, check `lib/wordRules.ts`) with tag T2; open `/words`; select both rows; "Merge"; keep B's English, keep A's German, Drop Spanish; the summary lists Spanish "perro"; "Merge words"; the page is `/word/<A id>`; it shows "dog" and "Hund", no Spanish, tags T1 and T2.
4. The fold, as a second commit: `.context/archive/2026-11-word-intake-1-duplicates-merge.md` (or the month of the last commit; 30 lines or fewer; format `archive/README.md`); roadmap step 1 status "Built <date> ([record](...))"; delete this plan; `.context/README.md` "Plans in flight": remove the row.

**Done check.** `npm test`, `npm test -w frontend`, `npm run test:e2e` all green. Then the user opens PR 1b.

**As built (2026-11-30), first commit.**
- The e2e journey presses the "Keep" buttons (Review log #29): English from the merged word, German by default, Spanish dropped. It also checks that Back leads to the word list.
- `features/word-intake.md` got the "Merge" section and the decisions DM-16 to DM-20 (the choices of Review log #13, #14, #20, #29, #24 and #28), so the code can cite the feature file.
- Checks: `npm test` 87 files, 3,144 tests; `npm test -w frontend` 150 files, 2,200 tests; `npm run test:e2e` 152 passed; `typecheck` of backend and frontend clean; `lint` of backend, frontend and admin 0 errors.


**Suggested commit messages.**
```
Wrote the Merge section of features/word-intake.md, linked it from words-list.md and tags.md, and added the e2e spec word-merge.spec.ts: two duplicate nouns are merged from the word list, one translation kept from each, one dropped, and the kept word has the tags of both. Word intake step 1b, slice 5.
```
```
Folded word intake step 1 into features/word-intake.md, set step 1 to Built in the roadmap, wrote the archive record and deleted the plan.
```

## Risks

| Risk | Where | Why it matters | First answer |
|---|---|---|---|
| The SQL expression and `searchKey` differ | 1a-1, 1a-2 | A stored form is never found, and a duplicate shows no note. | One helper `searchKeySql`; the agreement test; O-1. |
| A Postgres upgrade changes Unicode rules | Later | `normalize()` can give new results for new characters after 15 → 17. | Tell the user: add "REINDEX the expression index" to `plans/postgres-major-upgrade.md`. |
| Index build blocks writes | 1a-1 deploy | `CREATE INDEX` on `translation_cases` (the largest word table) blocks writes while it builds. | Count the rows in slice 1a-1; tell the user before the staging deploy. |
| A wrong meaning key joins or splits words | All | A tie can store the wrong sense. | DM-2: a tie counts as no key; the text decides. |
| Merge loses data | 1b-2 | A dropped translation deletes the history of all users. | The summary and the confirm (DM-4); tests per step. |
| The cascade deletes kept history | 1b-2 | `exercise_performances.word_id` cascades on delete of the removed word. | Step 1 moves `word_id` first; a test for a second user's history. |
| Deadlock | 1b-2 | Two merges of the same pair in different order. | Lock in id order. |
| Stale preview | 1b-3 | The words change between the preview and the merge. | The server checks every language again under the lock and answers 400; the screen shows the error. |
| Many requests while typing | 1a-3 | Each check runs the inference and the candidate query. | The 600 ms debounce; the indexes; no retry. |
| A practice answer during a merge | 1b-2 | The first answer for a translation of the removed word can get a server error: its row points to a word that the merge deletes. | Accepted (Review log #19). A retry works when the translation stays. |
| Strings not reviewed | 1a-3, 1b-3 | ES, DE, EE and FR copy may be wrong. | The open item in `features/word-intake.md` (O-8). |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Moderate | O-1: `btrim` in SQL removes only spaces; JavaScript `trim` also removes tab, line breaks and the no-break space. A stored form with one of them would never be found. | 2026-11-30, user: (a). Composite index on `(case_name, <expression>)`, not partial. The expression trims space, tab, line feed, carriage return and no-break space. One helper `searchKeySql` next to `searchKey`. |
| 2 | Moderate | O-2: two more foreign keys used by the merge have no index (`words.source_word_id`, `exercise_performances.translation_id`). | 2026-11-30, user: (a). All four indexes in migration 0036. |
| 3 | Moderate | O-5: "Open my word" in the same tab loses the draft. | 2026-11-30, user: (a). After the confirm, open `/word/<id>` in a new browser tab. |
| 4 | Moderate | O-6: `GET /api/words/simple` already filters by `q`, `owner=me` and `pos`; `searchWord` needs no change. | 2026-11-30, user: (a). "Merge with…" uses `/api/words/simple`. No backend change. |
| 5 | Open | O-4: "dog / Hund" is a tie in the e2e fixture, so the e2e shows a strong text match. | 2026-11-30, user: start with "dog / Hund"; use another fixture noun (for example "lake / See") where a case needs it, without asking. |
| 6 | Major | Slice 1a-2's weak test ("Hund / cat" against "Hund / dog") contradicts DM-9: both words share English with different base forms, so the result is a conflict, which the endpoint never returns. | 2026-11-30, review: the weak test uses the roadmap pair own "Hund / dog", draft "Hund / perro". |
| 7 | Moderate | The merge row lock serializes merge against merge only: `updateWord` reads without `FOR UPDATE` and locks only the rows it writes, so a merge and an edit can race (as two edits can today). The Concepts claim "two merges (or a merge and an edit)" was too strong. | 2026-11-30, user: reword. The lock serializes merge against merge only; a merge and an edit races as two edits do today. Accepted risk. |
| 8 | Minor | Fact drift found by the review: e2e fixture wording (DE/ES verb lexemes exist; only the "run" lemmas are missing), MSW option is `onUnhandledFrame` at `test/setup.ts:16`, `useDeleteWord` does not invalidate `tagKeys`, `GET /api/words/simple` answers `{ items, nextCursor, total }`, dog sense 0.3 label is "morally reprehensible person — see also scoundrel", `WordEditorLayout` already renders `children` above the bar, meaning columns are `:387` to `:392`. | 2026-11-30, review: applied to the Facts and slices above. |
| 9 | Minor | O-7: if the matcher skipped the fit check of the save rule, the note could promise a meaning match that the saved word does not have. | 2026-11-30, slice 1a-2: (a), the obvious fix, applied without a question. `draftMeaning` is shared by `POST /api/words` and `POST /api/words/matches`. |
| 10 | Moderate | O-3: which change of the draft sends a new check. The frontend has no copy of the base-form list (`primaryCaseWord` gives one field per language only). | 2026-11-30, user: (a). The key is the whole draft, trimmed and in lower case. |
| 11 | Minor | During the 600 ms wait the answer on screen is for the previous text. | 2026-11-30, user: hide the note while the user types; it returns with the new answer. It can blink, also for a non-base field. |
| 12 | Minor | O-8: the note text in five interface languages. | 2026-11-30, user: (a). All five written; "not reviewed by a native speaker" goes to the open items of `features/word-intake.md` (slice 1a-4). |
| 13 | Moderate | The planned `practice` data had no Mastered / Revise mark. Practice scores a Mastered translation as 100 and ignores the stored value (`services/exerciseService.ts:121`), so the merge screen could lead the user to delete a mastered translation. | 2026-11-30, user: add `modifier` to each practice entry. Slice 1b-3 shows it. |
| 14 | Minor | O-10: which knowledge value the preview shows. | 2026-11-30, user: (a). The stored `average_translation_knowledge` and the date of the last practice. |
| 15 | Minor | `originalCreatorName` did not say which user field it is. | 2026-11-30, slice 1b-1: the obvious fix. The username, as for tag authors. Null when the account is gone. |
| 16 | Moderate | DM-13 kept only a key that fits, and no tie key. A locked key can be one that does not fit ("Keep the old meaning" and "Do not ask again", `controllers/wordController.ts:831`, M-8), so a merge would replace the user's choice and remove the lock. | 2026-11-30, user: a locked key wins with no fit check and stays locked; the survivor first. A lock with no key is not kept. |
| 17 | Minor | O-9: `clue` or `origin` sent when the screen did not show that row. | 2026-11-30, slice 1b-2: (a), the obvious fix. The server ignores it. |
| 18 | Minor | The planned tag copy gave each moved link a new date. The word list shows the newest link first, so the tags of the removed word would move to the front. | 2026-11-30, slice 1b-2: the obvious fix. The copy keeps `created_at`. |
| 19 | Minor | A first practice answer for a translation, sent during a merge, can fail with a server error (the foreign key to the removed word). | 2026-11-30, slice 1b-2: accepted risk, as #7. Added to Risks. |
| 20 | Moderate | The plan said "compact read-only cards" but not what they show. The full card is very long for a verb. | 2026-11-30, user: compact (base form, gender, number of forms), with "Show all forms". |
| 21 | Moderate | The planned refresh of `wordKeys.all` also reads the preview of the open screen again, which then asks for the deleted word. | 2026-11-30, slice 1b-3: the obvious fix. The refresh skips the preview query (it is dropped when the screen closes, `gcTime: 0`). |
| 22 | Minor | The plan had no state for a preview that fails. | 2026-11-30, slice 1b-3: the obvious fix. The mapped message and a button to the word list. |
| 23 | Minor | `ConfirmDialog` takes one text, so a list in it is hard to read. | 2026-11-30, slice 1b-3: an optional `children` slot. |
| 24 | Moderate | The plan did not say where "Cancel" goes after "Save and merge". Back would show an empty Add word form, although the word is saved, so the user could type it again. | 2026-11-30, user: the new word's page. |
| 25 | Moderate | The duplicate note shows also while the draft cannot be saved. | 2026-11-30, slice 1b-4: the obvious fix. "Save and merge" is disabled as "Save word" is. |
| 26 | Moderate | "Merge with…" sends the saved word to the matcher. A tie meaning sent as a picked sense would be trusted as `chosen` (against DM-2). | 2026-11-30, slice 1b-4: the obvious fix. The meaning goes only when its status is `chosen`. |
| 27 | Minor | `useWordMatches` waits 600 ms and has no loading state. | 2026-11-30, slice 1b-4: the dialog has its own query, with loading and error states. |
| 28 | Moderate | Found while building: after a merge, Back can reach the page of the removed word (always after "Save and merge", because the new word is the newer one). It showed "This word could not be found". | 2026-11-30, slice 1b-4: the obvious fix. The session keeps where a merged word went; its page steps back once more, or opens the kept word when there is no history. |
| 29 | Minor | The radio row under the cards was a long way to choose a translation. | 2026-11-30, user: a "Keep" button on each card, at the end of the title row. Pressed = kept; a second press drops the language, with "(this language will be dropped)" beside the language name; a press on the other card moves the choice. |

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| DM-1 | 2026-11-30 | The warning is live, before the save, debounced about 600 ms. | After the save only (the duplicate always exists first); both (more complexity). |
| DM-2 | 2026-11-30 | A key with status `inferred_tie` counts as **no** key: the matcher uses the text. Keys with `chosen` or `inferred` are trusted. | Trust a tie like any key (a wrong guess joins or splits words); a tie gives only a weak match (more rules). |
| DM-3 | 2026-11-30 | The survivor is the older word (`created_at`, then `id`), in every case: "Save and merge" (the existing word is older), the word list and the word page (any two own words: typed, onboarding, demo, own clones), and later the step 2b clone review. The id decides only which `/word/:id` link stays and the created date. Translations, clue and origin are chosen apart, and outside links move. | The user picks (a question the user cannot answer); the word with more history wins (surprising). |
| DM-4 | 2026-11-30 | Followers' practice history on a **dropped** translation is deleted by the cascade, as a word delete does today. A kept translation moves with the history of every user. | Show a count (no such note on delete today; new SQL); move it to the kept translation (breaks WI-12). |
| DM-5 | 2026-11-30 | Other users' clones (`source_word_id` = removed word) point to the survivor. Saved practice sessions (jsonb snapshot) do not change: they already handle a missing word (`features/saved-practice.md:61`). | Not discussed. |
| DM-6 | 2026-11-30 | Three ways into the merge: "Save and merge" in the warning; the word list bulk bar (exactly 2 own words, same part of speech); "Merge with…" on the word page. | Only the warning; only the list. |
| DM-7 | 2026-11-30 | Candidates: approach A, one SQL query on the stored forms with an expression index, plus the missing foreign-key indexes. | B: a new `word_base_forms` table (a copy in 6 write paths; drift); C: load all words of the part of speech in memory (slow; no use for step 2). |
| DM-8 | 2026-11-30 | Create `features/word-intake.md` now, with sections "Matcher" (PR 1a) and "Merge" (PR 1b). Steps 2 to 4 extend it. `features/words-list.md` links it for the bulk Merge. The roadmap status table links this plan. | Not discussed (the roadmap first planned the file at the end, line 17). |
| DM-9 | 2026-11-30 | `classifyMatch` rules in order: different part of speech → none; both keys usable → same key = meaning, else none; else text per shared language: overlap = match, no overlap = conflict; any conflict → conflict; 2+ matches strong, 1 weak, 0 none. | Not discussed beyond WI-8 and WI-27. |
| DM-10 | 2026-11-30 | `POST /api/words/matches` compares only the user's own words, returns only meaning, strong and weak, at most 5, in strength order. A draft key follows the save rule (O-7). Followed words are step 2. Only own words can be merged. | Not discussed. |
| DM-11 | 2026-11-30 | `POST /api/words/merge`: the server picks the survivor; the client never sends it. Every language of either word has exactly one valid choice; 2 or more languages stay. | Not discussed. |
| DM-12 | 2026-11-30 | The merge runs in one transaction that first locks both word rows `FOR UPDATE`; the steps run in the order of slice 1b-2. | Not discussed. |
| DM-13 | 2026-11-30 | Meaning after a merge: keep the first usable key that still fits (M-6), in the order survivor chosen, removed chosen, survivor inferred, removed inferred; else the new inference. `meaning_locked` is true only when the kept key came from a locked word. **Changed 2026-11-30 (Review log #16):** a locked key stays with no fit check, the survivor first. | Not discussed. For #16: keep only a key that fits; give a locked key priority only when it fits. |
| DM-14 | 2026-11-30 | The Clue row shows only when both words have a clue and they differ (A / B / None, default the kept word). The Origin row shows only when both words have an origin (A / B, default the kept word). An origin moves as one set; an origin that points to the survivor itself becomes null. Tags are an info line (union). The meaning key is not a row. | Not discussed. |
| DM-15 | 2026-11-30 | Two PRs (1a: 4 slices, 1b: 5 slices), each with its own e2e spec: `duplicate-warning.spec.ts`, `word-merge.spec.ts`. | One PR (a large review; roadmap WI-28). |
| WI-11 | 2026-11-28 | Applies: tags are the union of both words. | — |
| WI-12 | 2026-11-28 | Applies: history follows the kept translation and is never combined. | — |
| WI-13 | 2026-11-28 | Applies: `practice_configs.word_ids` of the removed word point to the survivor. | — |
| WI-14 | 2026-11-28 | Applies: one origin; the user picks when both words have one. | — |
| WI-27 | 2026-11-29 | Applies: the conflict rule cancels a text match. | — |

## Test review log

Audit of the PR 1b tests (2026-11-30, `/audit-tests`): 10 mutations in a scratch worktree; 5 killed by the
existing tests (survivor rule, history-move order, ownership 403, choice mapping, tie meaning), 5 survived.

| # | Severity | Finding | Resolution |
|---|---|---|---|
| T1 | Moderate | "Save and merge" had no test of the body it saves; nothing proved the draft's picked sense (`meaning`) travels with it (plan 1b-4: same body as "Save word"). Mutation: bypass `save()` in `handleSaveAndMerge` — survived. | Test added (`AddWordPage.test.tsx`): a Start-from-a-word draft saved through "Save and merge" asserts `meaning` in the POST body. Mutation re-run: killed. The first mutation tried (dropping `meaning` from the argument) was equivalent — `save()` re-adds it from the draft. |
| T2 | Minor | The preview-skip of the refresh (Review log #21) had no guard. Mutation: invalidate the open preview too — survived, and still survives with the new assertion: the refetch is aborted before it reaches MSW once the screen unmounts, so the flash the rule prevents is not observable in jsdom. | The "merges at once" test now asserts exactly one preview request (pins the contract, catches double-fetch regressions); the skip rule itself stays under code review. |
| T3 | Minor | The "Merge with…" dialog's failed state (Review log #27) was never exercised: no test made a request fail. Mutation: `status('failed')` renders nothing — survived. | Test added (`WordPage.test.tsx`): a 500 from `POST /words/matches` shows "The words could not be loaded." and a search pick still merges. Mutation re-run: killed. |
| T4 | Minor | DM-5 ("saved practice sessions do not change") had no test; the refused-request snapshot does not cover `practice_sessions`. Mutation: the merge deletes the user's sessions — survived. | Test added (`wordMerge.test.js`): a session of the owner survives the merge. Mutation re-run: killed. |
| T5 | Minor | The server clue rule "a clue of only spaces is no clue" (feature doc §Merge) was covered only by the screen unit test. Mutation: `mergedClue` no longer trims — survived. | Test added (`wordMerge.test.js`): a spaces-only clue needs no choice; the other clue is kept. Mutation re-run: killed. |

Not findings: demo/admin permission cases (merge is not in the demo-restricted list, `features/demo.md` D10;
`wordMergeController` has no `assertNotDemo`), e2e mutations (every e2e assertion sits on a rule a lower
layer proved; the spec was flake-checked ×3 instead). No flakes: backend and frontend green twice under
`--sequence.shuffle`, e2e green ×3.
