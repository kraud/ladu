# Plan: Word intake step 4, paste a text (no LLM)

Status: **in progress. PR 4a built on 2026-12-05. Planned on 2026-12-05.** This is step 4 of the roadmap ("Step 4: Paste text (no LLM)", `.context/plans/word-intake-roadmap.md`). It needs step 3, which is built (`.context/features/word-intake.md`, "Paste a list"). In slice 4a-1, link this plan in the roadmap status table (row 4: "In progress", link to this file). The row in `.context/README.md`, "Plans in flight", was added on 2026-12-05. Slices 4b-5 and 4b-6 wait for `.context/plans/word-intake-4b-auto-finish.md` (the automatic path). They also wait for `.context/plans/word-intake-4b-limits.md` (3,000 characters, 250 words, groups; added 2026-12-08).

Goal: a learner pastes a paragraph (a book page, a poster, song lyrics) in one language. Ladu finds the useful words in it, with their base forms. The learner chooses the words and saves them with a tag, in the same review-and-save flow as step 3 on `/add-words`. The list mode of step 3 also maps an inflected form to its base form ("wrote" → "write"). Today such a word shows "Not found".

Success:
- (a) The user pastes about one page of text, chooses the words, and saves them with a tag in the same flow as step 3.
- (b) An inflected form in a pasted list ("wrote") finds its base form ("write"). The screens show "wrote → write".
- (c) Very common words (articles, pronouns, auxiliary verbs) and the words that the user already has are not ticked by default.
- (d) No LLM. Steps 5 (LLM meaning choice), 6 (photo) and 7 (speech) send text into this step, so the extract endpoint is reusable.

## Branches and PRs

Step 4 has two PRs (roadmap "Branches and PRs"; WI-28; PT-2).

| PR | Branch | Slices | Useful alone because |
|---|---|---|---|
| 4a: form index and list mode | `word-intake-4-paste-text` (the branch of the plan; user decision, 2026-12-05) | 4a-1 to 4a-5 | A pasted list finds the base form of an inflected word ("wrote" → "write"). |
| 4b: paste a text | `word-intake-4b-paste-text` (made after PR 4a is merged and on staging) | 4b-1 to 4b-4, 4b-P (polishing), 4b-T1 to 4b-T5 (text page and text panel), 4b-5, 4b-6 | The user pastes a text, chooses the words and saves them with a tag. |

- Each slice is one commit. The user makes all branches and all commits. Never commit yourself.
- End each suggested commit message with the attribution line that the session gives. End a PR description with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Each PR ends with its own green e2e spec and a green `npm run test:e2e` (from the repository root). Then it merges to `main` and goes to staging. PR 4b starts only after that.

## How to work through this plan

- First read `CLAUDE.md` ("How we work together"; all communication is in ASD-STE100 Simplified Technical English: short sentences, active voice, simple words, one instruction in each sentence). Then read `.context/README.md`, `.context/guides/testing-policy.md`, the roadmap (step 4, "Match strengths", WI-15, WI-21, WI-30), `.context/features/word-intake.md` ("Matcher", "Paste a list") and `.context/features/autocomplete.md` (§2, §6).
- Do one slice at a time. Start each slice with its plain-language overview. Say the overview to the user **before** you change a file. Explain each new concept in it. Stop at the end of each slice. Give the suggested commit message and wait for the user.
- Write tests and docs in the same slice as the code. Write functional tests by default (testing policy §2). A backend integration test uses `require('./request')` (one server for each file), never `supertest` directly. A backend mock uses `mockModule` or `mockModuleFactory` (testing policy §8), never `vi.mock`. Backend tests run under Vitest.
- Never pipe a test command through `tail` or `head` when you check pass or fail.
- "Check during slice N" means: verify the fact in the code before you build on it. If the fact is wrong, stop and tell the user.
- "Open points" lists the gaps that the user has not decided. Each point names the slice where it closes. At the start of that slice, present the point to the user by severity, with the recommended option first (CLAUDE.md, "Present issues by severity"). Record the answer in the Review log.
- Before you build any UI, read `.context/design/README.md` and the documents that it lists, especially `05-components.md` section 0 and `07-agent-checklist.md`. Use only the parts that this plan names. **Ask the user before you add any other UI part** (CLAUDE.md, reuse rule).
- Show the English UI strings to the user at the start of each UI slice. Write the strings in all 5 UI languages. The files are `frontend/public/locales/{en,es,de,ee,fr}/wordRelated.json`, group `addWordsPage` (Estonian is `ee`, not `et`).
- For a manual or browser check, sign in with the test account in `.dev-accounts.json` (git-ignored). Do not make throw-away accounts.
- After each slice, add an "As built" note under the slice: what was different from the plan, what you found, and the test counts.
- Do not add scope that is not in this plan. Do not drop a decision of the Decisions log.

## Concepts (plain language)

- **Base form and inflected form.** A dictionary lists a word in its base form: "write", "schreiben", "Haus". In a text the word often has another form: "wrote", "schrieb", "Häuser". That is an **inflected form**. To save a word, Ladu needs its base form.
- **Form index (reverse lookup).** The table `lexemes` has one row for each dictionary word, with all its forms in one `forms` column (JSON). Ladu can go from a word to its forms. A text needs the reverse: from a form to its word. A scan of the JSON of about one million rows for each request is too slow. So step 4 adds a new table, `lexeme_forms`: one row for each (form, base form) pair, with an index on the form. One indexed query then answers "which base forms have the form 'wrote'?" for all words of a text at once (WI-21).
- **Reference data.** `lexemes`, `lexeme_translations` and the new `lexeme_forms` are not user data. They are built from versioned dictionary files and loaded again about once a quarter. The nightly backup keeps their table definitions but not their rows. After a restore, an operator loads the files again. Nothing refers to their row ids, because the ids change at each load.
- **Metadata case.** Some values in `lexemes.forms` are not word forms but facts about the word: `genderDE: "das"`, `auxVerbDE: "haben"`, `prefixDE: "vor"`. If Ladu indexed them, "das" would point to every neuter noun and "vor" to "vorstellen". So only word-form cases go into the index. The list of cases is in one TypeScript module.
- **Ambiguous form.** One form can come from two or more base forms: English "saw" (see, or the noun saw), Spanish "fue" (ser or ir), German "sein" (the verb, or the pronoun "his"). Ladu shows one row with a choice of the base forms. The most frequent base form is chosen first.
- **Splitting (tokenizing).** A computer must cut a text into words before it can look them up. Here a word is a run of letters (and accent marks), which can have a hyphen or an apostrophe inside it ("E-Mail", "don't"). Digits, punctuation and symbols are dropped. "Haus" and "haus" are the same word (compared by search key).
- **Elision (French).** French drops a vowel before a vowel and writes an apostrophe: "le homme" becomes "l'homme", "je ai" becomes "j'ai". The splitter cuts these short words off (l', d', j', qu', n', s', c', m', t'), so "l'homme" gives "homme".
- **Stop words.** The most common function words of a language: articles ("the", "der"), pronouns ("ich", "he"), auxiliary verbs ("be", "haben"), common prepositions and conjunctions. A learner rarely wants to save them. Ladu has a written list for each language (about 100 to 200 words) and puts these words in a "Common" group that is not ticked by default.
- **Context sentence.** For each word, the extract endpoint keeps the sentence of its first place in the text (at most 500 characters). The browser sends it with the word to `resolve` (the `context` of an intake item). Step 4 does not show it and the server does not store it. Step 5 (the LLM) uses it to choose the meaning.
- **The extract endpoint.** `POST /api/dictionary/intake/extract` takes a language and a text. It splits the text, looks up all forms in one query, groups the words, and marks the common words and the words that the user has. It does not choose meanings. After the user chooses the words, the browser sends them to the existing `resolve` endpoint, and the step 3 flow goes on. Steps 6 and 7 will send their recognised text to the same endpoint.
- **Pre-selection is not hiding.** The "You have" group of the new "Choose words" stage only means "not ticked by default". The user can tick such a word. The Summary stage then runs the full matcher, as in step 3. WI-15 (a weak match never hides) is about hiding and merging, not about this pre-selection (PT-9).

## Order of operations (text mode)

| # | Stage (screen) | Ladu | User |
|---|---|---|---|
| 1 | **Input** | — | Selects "Text" in the toggle, the language and the target languages; pastes up to 5,000 characters. "Find words" calls `extract`. |
| 2 | **Choose words** (new, text mode only) | Tabs New / You have / Common / Not in the dictionary, with counts. Every "New" word is ticked (the 50 most relevant when there are more). | Ticks and unticks words (at most 50 different base forms); chooses a base form of an ambiguous form. "Look up N words" calls `resolve`. |
| 3 | **Part of speech** | As step 3 ("Auto-select"). | As step 3. |
| 4 | **Meaning** | As step 3. A word from a form shows "wrote → write". | As step 3. |
| 5 | **Summary and save** | As step 3 (full matcher, `drafts`, batch save). | As step 3. |

List mode is unchanged, except that `resolve` also finds the base forms of an inflected word.

## Facts from the code (checked on 2026-12-05)

### Dictionary and lexicon (backend)

- `backend/src/db/schema.ts:971` `lexemes` (`language`, `part_of_speech`, `lemma`, `search_key`, `forms` jsonb `Record<caseName, string>`, `frequency_rank`, `entry_order`, `source`, `licence`, `source_version`); index `lexemes_lookup_idx` (`:996`, language, part of speech, `search_key text_pattern_ops`). No index covers `forms`. `lexemeTranslations` at `:1008`.
- `backend/scripts/lexicon/load.js`: `target()` (`:120`), `loadLexiconFile` (`:155`). One transaction (`:163` to `:181`): `DELETE` of the file's language (a translation file: the whole table), then batched `INSERT`. `--if-empty` (`:164`) skips a language that has rows. `search_key` is computed in JavaScript (`searchKey`). The TypeScript modules are required lazily inside `target()`, after `tsx/cjs` is registered (`:156`, `:195`). Keep that pattern.
- `backend/lib/lexicon/searchKey.ts`: `searchKey` (`:13`: NFC, trim, lower case; accents stay) and `searchKeySql` (`:26`: `lower(normalize(btrim(col, E' \t\n\r '), NFC))`, the expression of `translation_cases_search_key_idx`).
- The last migration is `backend/src/db/migrations/0039_lexeme_translation_sense_tags.sql`. The new one is `0040`. Migrations are made with `drizzle-kit generate` (`backend/package.json`: `db:generate`), applied by `scripts/migrate.js` in e2e and in a deploy (before the container swap), and by `npm run db:migrate` / `db:migrate:test` locally. The rule: the previous release must still work after the migration (`.context/guides/infrastructure-guide/02-environments-and-databases.md`, "Migrations and the expand/contract rule"). Older migrations (`0037`, `0038`) also contain hand-written statements after `--> statement-breakpoint`.
- `deploy/scripts/backup.sh:27`: `pg_dump … --exclude-table-data=public.lexemes --exclude-table-data=public.lexeme_translations`. The `backup` Ansible role copies the script to the VPS (`deploy/ansible/roles/backup/tasks/main.yml:42`). A change needs a run of that role.
- `backend/tests/db.js:97` `clearDB` does **not** truncate the lexicon tables. A test that loads a fixture replaces that language.
- Lexicon fixtures: `backend/scripts/lexicon/fixtures/lexicon-{de,en,es,et,fr}-fixture.jsonl` (about 18 to 66 rows) and `translations-en-fixture.jsonl` (375 rows; English lemmas after, ago, bank, because, big, cucumber, dance, dog, eat, house, in, lake, lemon, quickly, run, sea, water).
- **Measured on the full local lexicon (planner, 2026-12-05).** Only the six parts of speech of `TRANSLATE_PARTS_OF_SPEECH` exist in `lexemes` (no articles, no pronouns). Lexemes: English 611,989; Spanish 109,349; French 84,873; German 88,614; Estonian 10,551. Estimated `lexeme_forms` rows with the rules of PT-12: English 827,731; Spanish 437,830; French 279,079; German 256,648; Estonian 97,427; **about 1.9 million in total**. The query took 15 s.
- **Case keys of the full local lexicon** that are metadata, not forms: `auxVerbDE auxVerbFR caseTypeDE conjunctionTypeDE conjunctionTypeEN conjunctionTypeES conjunctionTypeFR correlativeDE correlativeEN correlativeFR genderDE genderES genderFR governedCaseDE gradableDE gradableEN gradableES gradableFR hasVowelFormFR periphrasticEN positionDE positionEN positionES positionFR prefixDE reflexiveCaseDE reflexivityDE reflexivityES reflexivityFR regularityDE regularityEN regularityES secondPartDE secondPartEN secondPartFR verbGroupFR`. All other keys hold forms (for example `vowelFormFR: "bel"`, `shortFormEE: "majja"`, `simplePast1sEN: "saw"`). Some keys exist only in the full lexicon, not in the fixtures (`correlativeFR`, `conjunctionTypeES`, `conjunctionTypeFR`, `secondPartEN`, `secondPartFR`, `superlativeEN`, `comparativeFR`, `positionFR` and others).
- Values that are not one word: about 650,000 English values have white space ("ice cream"), some have `/` or `,` ("7/11", "für den Fall, dass"). Multi-word lemmas: 96,167 English nouns, about 15,882 English verbs, and French reflexive verbs such as "se souvenir" (its forms are one word: "souviens"). Paired conjunctions: lemma "sowohl ... als auch" with `conjunctionDE: "sowohl"`, `correlativeDE: "true"`, `secondPartDE: "als auch"`.
- German separable verbs are stored joined ("vorstellen": `indicativePresent1sDE: "vorstelle"`). In a text, "stelle … vor" gives "stelle" → "stellen". The German perfect is stored as the participle only ("vorgestellt"). The English future and conditional cases hold the bare verb ("see").

### Intake (backend)

- `backend/services/intake/resolve.ts`: `listedSenses` (`:63`, query 1: `lexeme_translations` by `search_key`, or by `english_search_key` for an English list), `targetWords` (`:89`, query 2), `frequencyRanks` (`:116`, query 3, reads `lexemes`), `groupSenses` (`:136`), `resolveItems` (`:170`), `candidatesOf` (`:190`). The part-of-speech order is `[rank of the pasted word in the list language, -number of senses, fixed order]` (`:228`). A word is found **only** through `lexeme_translations`.
- `backend/services/intake/types.ts`: `MAX_INTAKE_ITEMS = 50`, `MAX_TEXT_LENGTH = 100`, `MAX_CONTEXT_LENGTH = 500` (`:25` to `:27`), `IntakeItem` (`:29`; `context` is accepted and not used), `SenseGroup` (`:38`), `parseIntakeItems` (`:90`), `parseLanguages` (`:182`; it checks that the **target** languages are account languages, **not** the list language).
- `backend/controllers/intakeController.ts`: `resolveIntake` (`:30` to `:40`), `module.exports` (`:161`). `backend/routes/dictionaryRoutes.js:8` to `:9`: `POST /intake/resolve`, `POST /intake/drafts` with `protect`.
- `backend/services/words/matcher.ts`: `MatchDraft` (`:81`, `{ partOfSpeech, translations, meaning }`), `findCandidates` (`:117`, one query for a batch), `findMatches(executor, userId, drafts)` (`:238`). `findCandidates` reads `BASE_FORM_CASES[draft.partOfSpeech][language]` (`backend/lib/baseForms.ts`; only the six parts of speech). A draft with only one language and no meaning gives at most a `weak` match (classifyMatch rule 3).
- `backend/app.js:35` to `:39`: larger body limits only for three routes; the global `express.json()` keeps 100 kB. A text of 5,000 characters is far below it.
- **There is no rate limiter in the backend** (no `express-rate-limit`, no `limit_req` in `deploy/`). `intake/resolve` has none.
- Tests: `backend/tests/intakeResolve.test.js` (loads the translation fixture and the German and English lexicon fixtures; `seedSense` and `seedRank` insert invented rows, `:47` to `:60`), `backend/tests/lexiconLoad.test.js` (the rollback test at `:89` makes the INSERT fail with a source of 33 characters).

### Frontend

- `frontend/src/features/intake/intakeState.ts`: `initialState` (`:17`), the actions (`:35`), `rowOf` (`:63`, row id = search key of the answer's `text`), `STAGES` (`:139`), `sourceOf` (`:143`, what makes later stages "not reached"), `intakeReducer` (`:149`), `isEmpty` (`:254`), `storageKey` (`:256`), `read`/`write` (`:259`, `:269`), `REMEMBERED_LANGUAGE_KEY = 'ladu.intake.language'` (`:279`), `restore` (`:298`: `{ ...initialState(…), ...stored }`, so a stored state without a new field gets its default).
- `frontend/src/features/intake/types.ts`: `SenseGroup` (`:30`), `Stage` (`:123`, `'paste' | 'partOfSpeech' | 'meaning' | 'summary'`), `IntakeRow` (`:133`), `IntakeState` (`:158`, `v: 1`).
- `frontend/src/features/intake/stages/PasteStage.tsx`: the part-of-speech select (`:80` to `:95`), `WordListInput` (`:118`), the failure alert with "Retry" (`:139`), the footer "Find words" (`:150`).
- `frontend/src/features/intake/pages/AddWordsPage.tsx`: `findWords` (`:61`), the stages (`:160` to `:195`).
- `frontend/src/features/intake/components/IntakeStepper.tsx:31`: the stage list depends on `listPartOfSpeech`.
- `frontend/src/features/intake/stages/PartOfSpeechStage.tsx`: caret-only `Select` (`:78`), `IconTooltip` (`:67`), `useWordColumns` (`:43`), the Back button goes to `paste` (`:147`).
- `frontend/src/features/intake/components/MeaningCard.tsx:73` to `:75`: the list-language cell shows `group.source` in bold. `NewWordsTable.tsx:140`: the list-language cell (also used by `IncompleteTable` and `NotFoundTable`).
- `frontend/src/features/intake/components/CountTabsList.tsx`: tabs with icon and count. `frontend/src/components/ui/segmented-toggle.tsx` (`allowDeselect` is `true` by default: pass `false`), `textarea.tsx`, `checkbox.tsx`, `select.tsx`, `components/common/IconTooltip.tsx`.
- API client: `features/intake/api.ts`, `hooks.ts` (`useResolveIntake`). MSW: `frontend/src/test/msw/intakeHandlers.ts` (each test opts in).
- `landing/privacy.html`: storage rows `ladu.intake.<your account id>` (`:201`) and `ladu.intake.language` (`:213`); "Last updated 2026-12-05." (`:45`).

### e2e

- `e2e/playwright.config.ts:93`: the webServer runs `migrate`, then `lexicon:load:fixture` (`--if-empty`). CI gets the fixtures; a local e2e database keeps the full lexicon. So the migration must fill `lexeme_forms` from existing rows, or a local e2e database has an empty index.
- `e2e/fixtures/db.ts:626` `seedDictionaryNouns` (English entry + target words, `source 'e2e'`), `:647` `deleteDictionaryNouns(prefix)`. `e2e/tests/paste-word-list.spec.ts` seeds invented `zzintake…` nouns; `createNoun` (`e2e/fixtures/practice.ts`) gives the user an own word.

### Corrections to the brainstorm notes

1. **There is no rate limit on `intake/resolve`** (and none in the backend). "The same rate limit as resolve" means none (OP-5).
2. **The group order must check "common" before "not-found".** Articles and pronouns are not in `lexemes` (only six parts of speech exist), so "the", "der", "ich" would be "not-found" with the order of the notes. This plan uses: common, not-found, owned, new (PT-14).
3. `parseLanguages` of `resolve` does not check that the list language is an account language. `extract` checks it (as the notes say). `resolve` does not change.
4. "Remember the last mode" needs a new storage key (`ladu.intake.mode`). So `landing/privacy.html` gets a new row, not only the changed text of the `ladu.intake.<id>` row.
5. The new migration is `0040` (the notes said "about 0039").
6. `prefixDE` ("vor") and `secondPart*` ("als auch", "nor") are metadata. Without that, "vor" would map to "vorstellen".
7. The fixtures do not have every case key of the full lexicon. The unit test reads the fixtures; slice 4a-1 also checks the full local lexicon once.
8. A multi-word lemma gives no lemma row, but its one-word forms are indexed ("souviens" → "se souvenir"). A paired conjunction ("neither … nor") gives no rows (PT-12).
9. `resolve` with a base form can also find other base forms ("como" is "como" and a form of "comer"). The rule that keeps the old answer for a base form is OP-2.
10. In text mode the browser sends base forms to `resolve`. Without a change, `resolve` would map a base form that is also a form of another word ("saw" → "see") again (OP-3).

## Data: the table `lexeme_forms`

| Column | Type | Note |
|---|---|---|
| `language` | varchar(16), not null | As `lexemes.language`. |
| `form_key` | text, not null | The search key of the form. |
| `lemma` | text, not null | The base form, as `lexemes.lemma` ("Haus"). |
| `lemma_key` | text, not null | `lexemes.search_key` of the base form. |
| `part_of_speech` | varchar(16), not null | As `lexemes.part_of_speech`. |
| `frequency_rank` | integer, null | `min(lexemes.frequency_rank)` of the lexemes with this lemma and part of speech. |

- Index `lexeme_forms_lookup_idx` on (`language`, `form_key`). No primary key, no foreign key, no row id.
- One row for each different (`language`, `form_key`, `lemma`, `part_of_speech`). The lemma itself is also a row (`form_key = lemma_key`).
- Rules (PT-12): a form case only (`FORM_CASES`); a value with white space is not indexed; a lemma with white space gives no lemma row; a paired conjunction (a `correlative…` case with `"true"`) gives no rows.
- Filled by `load.js` in the same transaction as the `lexemes` rows of a language. Filled for existing rows by migration `0040`.

## API

All intake routes need a signed-in user (`protect`).

### `POST /api/dictionary/intake/resolve` (changed in 4a and 4b)

- **4a.** For each item, the lookup keys are the item's own search key **plus** the `lemma_key` of each `lexeme_forms` row of that key (`form_key = own key AND lemma_key <> own key`). A sense found through a base form counts only for the part of speech of its form row. A group whose first sense came through a form gets `fromForm: <the pasted text>`. `source.word` is then the base form ("write"). The order rule is OP-2. Groups, `confidence` and "To confirm" (PL-15) work as before. An English list maps English forms to English lemmas, used as `english_search_key`.
- **4b (OP-3, recommended).** An item can have `baseForm: true`. Then `resolve` uses only the item's own key (no form mapping). Text mode sends it.

```
group: { id, partOfSpeech, lemma, sense, senseCount, source: { word, gender? }, words, ekilexNeeded?, fromForm? }
```

### `POST /api/dictionary/intake/extract` (new in 4b, reads only)

```
body   { language, text }        // language: an account language; text: 1 to 5,000 characters (text.length), not only white space
answer { rows: [{
           id,                   // 'lemma:<lemma_key>' (one base form) or 'form:<form_key>' (ambiguous or not found)
           forms: [string],      // the spellings from the text (first spelling of each key), in text order
           count,                // how many times the forms of the row are in the text
           firstIndex,           // character offset of the first place in the text
           context,              // the sentence of the first place, at most 500 characters
           candidates: [{ lemma, partsOfSpeech: [string], rank: number | null, owned: boolean }],  // most frequent first; [] when not found
           group: 'common' | 'not-found' | 'owned' | 'new' }] }   // rows in text order
```

- 400 "Invalid extract request": a bad shape, an unknown language, a language that is not in `req.user.languages`, a text that is empty after trim or longer than 5,000 characters. 401 with no token.
- No Ekilex call, no meaning groups, nothing stored.
- The browser then sends the ticked rows to `resolve`: one item for each different base form, `{ text: <chosen lemma>, context, baseForm: true }`. A not-found row goes as `{ text: <its first form>, context }` and becomes a "Not found" word, as in step 3. `drafts` and the batch save do not change.

## Slices

### PR 4a: form index and list mode

The branch is `word-intake-4-paste-text`, the branch that holds the plan commit (Review log, #2).

#### Slice 4a-1: The list of form cases, and the size check

**Overview for the user (say this first).** This slice writes, in one place, which cases of `lexemes.forms` hold a word form and which hold a fact about the word (metadata). It also measures how large the new form table will be on the full local lexicon, before we build it. Explain the form index (reverse lookup), the metadata case ("vor" must not point to "vorstellen"), and why the size matters (the table is on staging and production, on one VPS). At the start, present OP-1.

**Files.**
1. `.context/plans/word-intake-roadmap.md`: status row 4 → "In progress" with a link to this plan. (The row in `.context/README.md`, "Plans in flight", exists already.)
2. New `backend/lib/lexicon/formKeys.ts`:
   ```ts
   /** The cases of `lexemes.forms` that hold a word form. Only these go into `lexeme_forms` (PT-12). */
   export const FORM_CASES: readonly string[];        // sorted
   /** The cases that hold a fact about the word (gender, auxiliary verb, separable prefix, the second part of a pair …). Never indexed. */
   export const METADATA_CASES: readonly string[];    // sorted; the list in "Facts from the code"
   ```
   `FORM_CASES` is every other case key that the fixtures and the full local lexicon have. A header comment says: a new case key goes into one of the two lists; a change of `FORM_CASES` needs a new migration that fills `lexeme_forms` again (as `searchKeySql` needs one for its index).
3. **The size check (no file in the repository).** Write the SQL in the session scratchpad. Run it read-only on the dev database (`docker exec keelapp-v2-postgres psql -U keelapp_user -d keelapp_v2_dev -Atc "…"`; check the container and user names first):
   - `SELECT DISTINCT jsonb_object_keys(forms) FROM lexemes`: every key must be in exactly one list.
   - The number of rows per language with the rules of PT-12 (the SELECT part of the builder of slice 4a-2), and an estimate of the size (about 90 bytes per row plus the index).
   - Report the numbers to the user. The planner measured about 1.9 million rows. **If the result is more than 3 million rows or more than about 400 MB with the index, stop and ask the user.** Ask the user how much free disk the VPS has (staging and production are on one VPS, so the size counts two times).

**Tests (unit, new `backend/tests/unit/lexiconFormKeys.test.js`).**
- Every case key of the 5 lexicon fixtures is in exactly one of the two lists; the lists do not overlap. The failure message names the unclassified key.

**Done check.** In `backend/`: `npx vitest run tests/unit/lexiconFormKeys.test.js`, `npm run typecheck`, `npm run lint`.

**Docs.** None other than the two status rows (the table docs come with the table in 4a-2).

**Suggested commit message.**
```
Added lib/lexicon/formKeys.ts: the cases of lexemes.forms that hold a word form, and the metadata cases (gender, auxiliary verb, separable prefix, second part of a pair) that a form index must not hold. A unit test fails on a case key of the fixtures that is in neither list. Measured the future form table on the full local lexicon. Linked the step 4 plan in the roadmap and the README. Word intake step 4a, slice 1.
```

**As built (2026-12-05).**
- `formKeys.ts`: 185 form cases and 36 metadata cases, 221 in total, the same keys as the full local lexicon. The fixtures have no key that the lexicon does not have. The metadata list is the list in "Facts from the code", with no change.
- Size check on the full local lexicon: 1,898,709 rows (English 827,728; Spanish 437,830; French 279,077; German 256,647; Estonian 97,427). Estimate: about 230 to 260 MB with the index (about 41 bytes of text in a row). Below both limits. `lexemes` is 594 MB and the dev database is 885 MB.
- Tests: 2 new unit tests pass. Typecheck passes. Lint: 0 errors.
- VPS disk (user, 2026-12-05): 125 GB, 67 GB used, 54 GB free (56%). The table is not a disk problem.

#### Slice 4a-2: The table `lexeme_forms`, its load and its migration

**Overview for the user (say this first).** This slice adds the table `lexeme_forms` and fills it. `load.js` fills it in the same transaction as the `lexemes` rows of a language, so the two tables never differ, and a failed load changes neither. The migration also fills it from the `lexemes` rows that each database has now, so local, e2e, staging and production get the index without a new lexicon load (else `--if-empty` would leave it empty). The nightly backup skips its rows, as for `lexemes`. Explain "reference data" and why a test runs the SQL of the migration and compares it with the load (the list of cases is written two times: once in TypeScript, once frozen in the migration).

**Files.**
1. `backend/src/db/schema.ts`: `lexemeForms` after `lexemes`, as in "Data". A comment: reference data, filled by `load.js` and migration `0040`, nothing refers to it.
2. New `backend/lib/lexicon/lexemeForms.ts` (the builder, in one place):
   ```ts
   /** INSERT … SELECT of the form rows of one language from `lexemes`. $1: language, $2: FORM_CASES (text[]). */
   export const FORM_ROWS_SQL: string;
   /** DELETE the language's rows, then FORM_ROWS_SQL. Runs on the caller's client, inside its transaction. */
   export async function refillLexemeForms(client: { query: (text: string, values?: unknown[]) => Promise<unknown> }, language: string): Promise<void>;
   ```
   The SELECT: for each lexeme of the language that is not a paired conjunction, the lemma row (only when `lemma !~ '\s'`; `form_key = lemma_key = search_key`) and one row for each `jsonb_each_text(forms)` entry with `key = ANY($2)`, a value that is not empty and has no white space; `form_key` = the expression of `searchKeySql` on the value; `GROUP BY language, form_key, lemma, search_key, part_of_speech` with `min(frequency_rank)`.
3. `backend/scripts/lexicon/load.js`: for a lexicon file (not a translation file), call `refillLexemeForms(client, header.language)` after the last INSERT and before `COMMIT`. Require the module lazily, as `target()` requires `searchKey`. Update the header comment.
4. Migration: `npm run db:generate -w backend -- --name lexeme_forms` gives `0040_lexeme_forms.sql` and its snapshot. Append `--> statement-breakpoint` and one `INSERT INTO "lexeme_forms" … SELECT …` for **all** languages, with the `FORM_CASES` list as a literal array (print it with `npx tsx -e`, do not type it). A comment: the list is frozen here; `formKeys.ts` is the live list.
5. `deploy/scripts/backup.sh:27`: add `--exclude-table-data=public.lexeme_forms`; update the comment above it.

**Tests (backend integration, `backend/tests/lexiconLoad.test.js`).**
- A German fixture load writes the form rows: a fixture verb's inflected form gives a row to its lemma (check during the slice which verb; "vorstellen" → "vorstellte"); a repeated form ("vorgestellt", six cases) is one row; the lemma is a row; no row for a metadata value ("haben", "vor", "das"); no row for a value with a space; "sowohl ... als auch" gives no row.
- A second load replaces the form rows of the language; another language keeps its rows; `--if-empty` on a filled language writes nothing.
- The existing rollback test (`:89`) also checks that `lexeme_forms` keeps its old rows.
- **The migration gives the same rows as the load:** load the 5 fixtures, read the rows, `TRUNCATE lexeme_forms`, run the INSERT statement of `0040_lexeme_forms.sql` (read the file, take the part after the last `--> statement-breakpoint`), read the rows again: the two sets are equal.
- For each fixture form row, `form_key` equals `searchKey(form)` (the SQL expression and the JavaScript function agree on the fixtures).

**Run it.** `npm run db:migrate -w backend` on the dev database (it fills the table from the full lexicon), and `npm run db:migrate:test -w backend`. Then measure: `SELECT count(*) FROM lexeme_forms` and `SELECT pg_size_pretty(pg_total_relation_size('lexeme_forms'))`, and the time of the migration. Report them.

**Done check.** In `backend/`: `npx vitest run tests/lexiconLoad.test.js tests/intakeResolve.test.js tests/dictionary.test.js`, `npm run typecheck`, `npm run lint`, then `npm test`.

**Docs.**
- `.context/features/autocomplete.md` §2 "Tables": add `lexeme_forms` (what it holds, the rules, filled by the load in the same transaction and by migration `0040`, excluded from the backup). Code map: `lib/lexicon/formKeys.ts`, `lib/lexicon/lexemeForms.ts`, migration `0040`.
- `.context/guides/infrastructure-guide/02-environments-and-databases.md`, "The autocomplete lexicon": the three tables; the backup line; "after a restore, the load fills `lexeme_forms` too". A trap: load a lexicon file only with a release that has migration `0040` (an older loader does not fill `lexeme_forms`, and the index of that language then has old rows). After the merge, the backup role must run on the VPS (ask the user).

**Suggested commit message.**
```
Added the table lexeme_forms (migration 0040): one row for each form and base form of the lexicon, with an index on the form, so that an inflected word finds its base form in one query. load.js fills it in the same transaction as the lexemes of a language, and the migration fills it from the existing rows; a test checks that both give the same rows. Metadata cases, values with a space and paired conjunctions are not indexed. The nightly backup skips its rows. Word intake step 4a, slice 2.
```

**As built (2026-12-05).**
- As the plan, with these differences. The migration was generated with `npm run db:generate -- --name lexeme_forms` and its INSERT was written from `FORM_ROWS_SQL` by a script (without the language filter, with the case list as a literal array).
- The "form_key equals searchKey(form)" check compares each indexed key with `searchKey` of all fixture values and lemma keys. One more test checks that homographs give one row with the best rank.
- The guide section "The autocomplete lexicon" has `lexeme_forms` in its title now; the two links to it changed too. Its "Space" paragraph has the new sizes of a full local load.
- Dev database: 1,898,709 rows, as the size check. Migration about 17 s. Table 142 MB, index 69 MB, 211 MB in total (less than the estimate). A lookup of three forms takes under 0.1 ms.
- Tests: `lexiconLoad`, `intakeResolve` and `dictionary` 179 pass; full backend suite 3,303 tests in 95 files pass. Typecheck passes. Lint: 0 errors.
- Still to do after the merge: run the `backup` Ansible role (slice 4a-5, "After the merge").

#### Slice 4a-3: `resolve` finds the base form of an inflected word

**Overview for the user (say this first).** This slice changes `POST /api/dictionary/intake/resolve`. For each pasted word it also asks `lexeme_forms` for its base forms, in one more query for the whole list. "wrote" then gives the meanings of "write". Each meaning group that came through a form gets `fromForm: "wrote"`, so the screens can show "wrote → write". A base form gives the same answer as before (a regression test checks it). At the start, present OP-2.

**Files.**
1. `backend/services/intake/types.ts`: `SenseGroup.fromForm?: string` (doc comment: the pasted text, when the group came through a form).
2. `backend/services/intake/resolve.ts`:
   - New query 0, `formLemmas(language, keys)`: `lexeme_forms` rows with `language = L`, `form_key = ANY(keys)`, `lemma_key <> form_key` → per own key, the pairs `(lemma_key, part_of_speech, frequency_rank)`.
   - `listedSenses` and `frequencyRanks` get the own keys plus the lemma keys.
   - `candidatesOf(item)`: the rows of the own key (all parts of speech) and the rows of each lemma key, **only** for the part of speech of its pair. A sense that comes both ways counts as direct. Keep a `viaForm` flag on a sense.
   - The order (OP-2, recommended): the sense sort key gets a first element, 0 for a direct sense and 1 for a sense through a form. The part-of-speech order gets a first element, 0 when the part of speech has a direct sense, else 1; the rank of a part of speech is the best (lowest) of the own key's rank and the ranks of its lemma pairs. A group through a form counts for `confidenceOf` only when the part of speech has no direct sense.
   - A group whose first sense is through a form gets `fromForm: item.text`.
   - Update the header comment (four queries).
3. `frontend/src/features/intake/types.ts`: `SenseGroup.fromForm?: string` (no UI yet; the type follows the API).

**Tests (backend integration, `backend/tests/intakeResolve.test.js`; add a helper `seedForm(language, form, lemma, partOfSpeech, rank?)` that inserts into `lexemeForms` with `searchKey`).**
- An inflected form gives the groups of its base form, with `fromForm` and `source.word` = the base form; the item's `text` stays the pasted text.
- An ambiguous form (two base forms, invented rows) gives the groups of both.
- A form row counts only for its part of speech (a noun with the same lemma key does not come with a verb form).
- An English list: an English form gives the groups of the English lemma.
- **Regression:** for a set of fixture base forms ("haus", "Bank", "schnell", "house"), the answer with the form rows equals the answer after `TRUNCATE lexeme_forms`.

**Done check.** In `backend/`: `npx vitest run tests/intakeResolve.test.js tests/intakeDrafts.test.js`, `npm run typecheck`, `npm run lint`, then `npm test`. Try one list on the dev database with the test account (for example German "schrieb, Häuser, ging") and report the answer.

**Docs.** `.context/features/word-intake.md`, "Paste a list", API row of `resolve`: the form rule and `fromForm`.

**Suggested commit message.**
```
POST /api/dictionary/intake/resolve now finds the base form of an inflected word through lexeme_forms ("wrote" gives the meanings of "write"), in one more query for the whole list. A form counts only for the part of speech of its form row. A group that came through a form has fromForm. A base form keeps its old answer: direct senses come first. Word intake step 4a, slice 3.
```

**As built (2026-12-05).**
- OP-2 closed: the word itself first, with the German capital rule (Review log, #5). Four queries for the batch (`formLemmas` is query 0).
- Different from the plan: for a part of speech with a direct sense, the rank and the sense count use the direct senses only (Review log, #4). The direct senses also decide for themselves which senses have no target word, so a form never removes them. A form sense with the same target words as a direct group joins that group (it then adds to "+N similar senses").
- Test on the dev database with the test account: about 100 ms for a list. "wrote", "ging", "Häuser" and "fue" find their base forms. "saw" and "como" keep the word first.
- With the capital rule, "schrieb" opens as the verb "schreiben". The OP-2 test pastes its German word with a capital for this reason.
- Tests: `intakeResolve` and `intakeDrafts` 52 pass (7 new); full backend suite 3,310 pass; frontend `features/intake` 80 pass. Typecheck passes in both. Lint: 0 errors.

#### Slice 4a-4: "wrote → write" on the Meaning and Summary stages

**Overview for the user (say this first).** The screens show where a word came from: on the Meaning stage and on the Summary, the list-language word reads "wrote → write" when it came through a form. This is only text in two existing parts (`MeaningCard`, `NewWordsTable`); no new part. Show the strings first.

**Files.**
1. `frontend/src/features/intake/intakeState.ts`: `formOrigin(row: IntakeRow): string | undefined` (list mode: `chosenGroup(row)?.fromForm`; slice 4b-4 adds text mode). One rule for both parts.
2. `components/MeaningCard.tsx` (`:73`): in the list-language cell, before the bold word, the form in the muted colour and "→" (`aria-hidden`), and a screen-reader text after the word (string `addWordsPage.fromForm`, for example "from “{{form}}”").
3. `components/NewWordsTable.tsx` (`:140`): the same in the list-language cell (so `IncompleteTable` and `NotFoundTable` get it too).
4. Strings in the 5 locale files.

**Tests (frontend flow, `pages/AddWordsPage.test.tsx`).**
- A resolve answer with a group that has `fromForm: 'wrote'` and `source.word: 'write'`: the Meaning stage shows "wrote" and "write"; after "Build words" the Summary shows them too. The save body has "write" (PL-13).

**Done check.** In `frontend/`: `npx vitest run src/features/intake`, `npm run typecheck`, `npm run lint`, then `npm test`. Check in the browser with the test account (a list with "wrote"): light and dark, 1440 px and 375 px, no sideways scroll, no console error.

**Docs.** `.context/features/word-intake.md`, "Paste a list", "Stages" 3 and 4: one line each about "wrote → write".

**Suggested commit message.**
```
The Meaning and Summary stages of /add-words show "wrote → write" when a pasted word came through one of its forms. One rule (formOrigin) for both tables; strings in the five UI languages. Word intake step 4a, slice 4.
```

**As built (2026-12-05).**
- `formOrigin(row, group = chosenGroup(row))`: `MeaningCard` gets the prop `origin`, so each meaning of an open card shows its own form; `NewWordsTable` uses the chosen meaning. Strings approved by the user.
- The cards of the words that the user has ("Existing", `CloneMatchCard`) show no "form → word"; the plan did not list them.
- Browser check with the test account, English list "wrote, houses, saw": light and dark, 1440 px and 375 px, no console error. No word was saved.
- Found and fixed: on the summary at 375 px the page was 524 px wide. The cause was older than this slice: the absolute, hidden "(0)" of `CountTabsList` escaped the scroll area of the tabs. The list is `relative` now.
- Tests: frontend `features/intake` 81 pass (1 new); full frontend suite 2,327 pass. Typecheck passes. Lint: 0 errors.

#### Slice 4a-5: e2e for forms in a list, docs, PR 4a

**Overview for the user (say this first).** This slice adds the e2e spec of PR 4a. It pastes a list with an inflected form of an invented word, sees "form → base", and saves it into a tag. The spec seeds its own dictionary rows, form rows too, because a local e2e database and CI have different dictionaries (step 3 trap). Then the docs of PR 4a, and the full gate.

**Files.**
1. `e2e/fixtures/db.ts`: `SeedSense` gets `plural?: string`. `seedDictionaryNouns` writes `pluralEN` into the English lexeme's forms and inserts the `lexeme_forms` rows (the lemma row, and the plural → lemma row). `deleteDictionaryNouns` also deletes the `lexeme_forms` rows of the prefix (`language = 'English' AND lemma_key LIKE '<prefix>%'`).
2. New `e2e/tests/paste-word-list-forms.spec.ts` (header comment: why it seeds rows). Account languages English, German, Spanish. Seed `zzintakeform` (plural `zzintakeforms`) with real target nouns of the fixtures (as `paste-word-list.spec.ts`). Paste "zzintakeforms"; on Meaning see "zzintakeforms" and "zzintakeform"; build; on Summary see it on "New"; save with a new tag; the tag page lists "zzintakeform".

**Done check.** From the root: `npm run test:e2e` (the full run; the step 3 specs must stay green). In `backend/` and `frontend/`: `npm test`, `npm run typecheck`, `npm run lint`.

**Docs.**
- `.context/features/word-intake.md`: Summary (one sentence: a pasted list finds base forms); "Paste a list": the decisions PT-11 to PT-13 into its decisions table, a trap ("A form maps only to the lexicon: Estonian adjectives and adverbs (Ekilex only), German separable verbs ('stelle … vor') and idioms are not mapped"); code map: `lib/lexicon/formKeys.ts`, `lexemeForms.ts`, migration `0040`.
- Roadmap status row 4: "In progress: PR 4a built (date)".

**After the merge (tell the user).** On staging: check that the migration filled the table (`SELECT language, count(*) FROM lexeme_forms GROUP BY 1`); paste "wrote" in an English list on `/add-words`. Run the `backup` Ansible role so that the VPS gets the new `backup.sh` (ask the user to run it; give the command from the infrastructure guide). Then production, the same checks.

**Suggested commit message.**
```
Added the e2e spec paste-word-list-forms: a pasted plural of an invented word shows "form → base" and is saved with its base form into a new tag. The e2e seed helper writes form rows. Docs: the form rule, its decisions and its limits in features/word-intake.md. Word intake step 4a, slice 5.
```

**As built (2026-12-05).**
- The invented word is `zzpluralword`, not `zzintakeform`: `paste-word-list.spec.ts` deletes every row that starts with `zzintake`, also while another spec runs. Every English word of `seedDictionaryNouns` now has its form row; `plural` adds one.
- Gate: `npm run test:e2e` 160 pass; backend 3,310 and frontend 2,327 tests pass; typecheck passes in both; lint 0 errors.
- `tsc` in `e2e/` has one older error (`language-french-forms.spec.ts:423`, an unused name); not changed.

### PR 4b: paste a text

The branch is `word-intake-4b-paste-text`, made by the user from `main` after PR 4a is merged and on staging.

#### Slice 4b-1: Split a text into words, and the stop lists

**Overview for the user (say this first).** This slice adds two pure parts of the server, with no endpoint yet. The splitter cuts a text into words and keeps the sentence of each word. The stop lists are five short written lists of very common words. Explain splitting, elision and stop words. At the start, present OP-4 and OP-6. At the end, show the five lists to the user: the user reviews each list before the PR merges.

**Files.**
1. New `backend/lib/lexicon/splitText.ts`:
   ```ts
   export interface TextToken { form: string; key: string; index: number; sentence: number }  // index: character offset
   export interface SplitText { tokens: TextToken[]; sentences: { start: number; end: number }[] }
   /** Words of the text: runs of letters and marks (\p{L}\p{M}), with an inner hyphen or apostrophe. ’ counts as '. Digits, punctuation and symbols are dropped. French: an elided l', d', j', qu', n', s', c', m', t' is cut off. `key` = searchKey(form). */
   export function splitText(language: LanguageName, text: string): SplitText;
   /** The sentence of a token (cut at . ! ? … and at line breaks), trimmed; a longer sentence is cut to at most `max` characters around the token. */
   export function contextOf(text: string, split: SplitText, token: TextToken, max?: number): string;  // max = MAX_CONTEXT_LENGTH
   ```
2. New `backend/lib/lexicon/stopwords/{en,de,es,fr,et}.json` (file names by the `wiktionary` code of `lib/languages.ts`): a JSON array of lower-case words, about 100 to 200 each: articles, pronouns (all cases), the auxiliary verbs and their forms (be/have/do/will…, sein/haben/werden, ser/estar/haber, être/avoir, olema…), common prepositions and conjunctions. Written by us (no licence question). Function words only (PT-4).
3. New `backend/lib/lexicon/stopwords/index.ts`: `isStopWord(language: LanguageName, key: string): boolean` (a `Set` of search keys for each language, built one time).

**Tests (unit, new `backend/tests/unit/lexiconSplitText.test.js`).**
- Shared rules, once: hyphen and apostrophe inside a word ("E-Mail", "don't"), digits and punctuation dropped ("2026", "¿Qué?" → "qué"), the curly apostrophe, "Haus" and "haus" have one key.
- French: "l'homme", "qu'il", "j'ai" give "homme", "il", "ai"; "aujourd'hui" stays one word.
- Context: the sentence of the first place; a sentence over 500 characters is cut around the word; a line break ends a sentence.
- Stop lists: each file loads, holds only search keys (equal to `searchKey(entry)`), and has no duplicate.

**Done check.** In `backend/`: `npx vitest run tests/unit/lexiconSplitText.test.js`, `npm run typecheck`, `npm run lint`.

**Docs.** None yet (the section "Paste a text" starts in 4b-2).

**Suggested commit message.**
```
Added lib/lexicon/splitText.ts: it cuts a text into words (letters with an inner hyphen or apostrophe; French elision cut off) and gives the sentence of each word, at most 500 characters. Added a written stop list of function words for each of the five languages. Word intake step 4b, slice 1.
```

#### Slice 4b-2: The extract endpoint

**Overview for the user (say this first).** This slice adds `POST /api/dictionary/intake/extract`. It splits the text, finds the base forms of all words in one query on `lexeme_forms`, groups the words by base form, and puts each row into a group: common, not in the dictionary, already yours, or new. "Already yours" uses the step 1 matcher (`findMatches`); there is no new matcher. It also adds the `baseForm` flag to the intake item (OP-3). At the start, present OP-3 and OP-5.

**Files.**
1. `backend/services/intake/types.ts`: `MAX_EXTRACT_TEXT_LENGTH = 5000`; `ExtractCandidate`, `ExtractRow`, `ExtractGroup` (as the API); `parseExtractRequest(body, accountLanguages): { language, text } | null`. `IntakeItem.baseForm?: true` and its check in `parseIntakeItems` (only `true` or absent).
2. New `backend/services/intake/extract.ts`:
   ```ts
   export async function extractWords(userId: string, language: LanguageName, text: string): Promise<ExtractRow[]>;
   ```
   - `splitText`; the different keys.
   - One query: `lexeme_forms` with `language = L AND form_key = ANY(keys)`. Per key: its base forms, grouped by `lemma_key` (the lemma spelling of the best rank; the parts of speech; the best rank). Different parts of speech of one lemma are not a choice here.
   - Rows: a key with exactly one base form joins the row of that base form (`id 'lemma:<key>'`; `forms` and `count` add up). A key with 2 or more base forms is its own row (`id 'form:<key>'`), candidates most frequent first (no rank last). A key with none is its own not-found row.
   - Group, first that applies: `common` (the form key is a stop word, or every candidate's lemma key is), `not-found` (no candidate), `owned` (the first candidate is owned), `new`.
   - `owned`: for each candidate of the rows that are not `common` or `not-found`, one draft for each of its parts of speech (`{ partOfSpeech, translations: [{ language, cases: [{ caseName: BASE_FORM_CASES[pos][language][0], word: lemma }] }], meaning: null }`), skipping a part of speech that `BASE_FORM_CASES` does not have. One `findMatches(db, userId, drafts)` call. A candidate is owned when one of its drafts has a match.
   - `context` with `contextOf` for the first token of the row; `firstIndex` of that token; rows sorted by `firstIndex`.
3. `backend/services/intake/resolve.ts`: an item with `baseForm: true` uses only its own key (no form pairs).
4. `backend/controllers/intakeController.ts`: `extractIntake` (400 "Invalid extract request"; answers `{ rows }`). Export it.
5. `backend/routes/dictionaryRoutes.js`: `router.post('/intake/extract', protect, extractIntake)` next to the other intake routes.

**Tests (backend integration, new `backend/tests/intakeExtract.test.js`; load the English, German and French lexicon fixtures; one user with English, German, Spanish, French).**
- One text gives the four groups: a stop word → `common`; an invented name → `not-found`; a word the user has (made with `POST /api/words` first) in an inflected form → `owned`; another inflected word → `new`.
- One row for each base form: two forms of one verb give one row with both forms, in text order, and the total count.
- An ambiguous form (invented `lexeme_forms` rows, or a fixture form with two base forms; check during the slice) is its own row with both candidates, the more frequent first; `owned` is set for each candidate.
- An article that is not in the lexicon is `common`, not `not-found` (correction 2).
- French elision through the endpoint (one case).
- The context of a row is the sentence of its first place.
- 5,000 characters pass; 5,001 → 400; empty or only white space → 400; a language that is not on the account → 400; an unknown language → 400; no token → 401. A text of digits only → `rows: []`.
- `resolve` (in `intakeResolve.test.js`): an item with `baseForm: true` and a form text gives no form mapping; `baseForm: 'yes'` → 400.

**Done check.** In `backend/`: `npx vitest run tests/intakeExtract.test.js tests/intakeResolve.test.js`, `npm run typecheck`, `npm run lint`, then `npm test`. Measure on the dev database: one page of real text (about 3,000 characters) in German and in English; report the time and the answer size.

**Docs.** `.context/features/word-intake.md`: a new section "Paste a text" with the API table (extract, and the `baseForm` flag of `resolve`). `.context/features/autocomplete.md` §1 Routes: one row for `POST /intake/extract`; code map: `services/intake/extract.ts`, `lib/lexicon/splitText.ts`, `lib/lexicon/stopwords/`.

**Suggested commit message.**
```
Added POST /api/dictionary/intake/extract: it splits a text of up to 5,000 characters, finds the base forms of all its words in one query, and answers one row for each base form (or for each ambiguous form) with its forms, count, first sentence and candidates, in the groups common, not found, owned (step 1 matcher) and new. resolve takes baseForm: true for a word that is already a base form. Word intake step 4b, slice 2.
```

**As built (4b-1, 4b-2).** 4b-1: `et.json` is the Estonian list (code `et`). 4b-1 has 14 unit tests. 4b-2: new `intakeExtract.test.js` (16 tests) and 2 more in `intakeResolve.test.js`; full backend suite 97 files, 3,342 tests. `extract` owned check: one `findMatches` call. Measured on the dev database with 3,000 characters (a repeated page of about 750 characters): German 44 ms first call, 10 ms next (105 rows, 28 kB); English 18 ms, 9 ms (100 rows, 29 kB). `POST /api/words` answers 200, not 201 (test note).

#### Slice 4b-3: Text mode on the Input stage, and the first "Choose words" stage

**Overview for the user (say this first).** The Input stage gets a toggle "Word list | Text". "Text" shows a text box with a character counter and hides the part-of-speech select (a text always uses "Auto-select"). "Find words" calls `extract` and opens the new stage "Choose words". In this slice that stage is simple: the "New" words with a checkbox each, and "Look up N words", which calls `resolve` and goes on as in step 3. Slice 4b-4 completes it. Explain the approved exception: `textarea.tsx` on the Input stage (PT-6). Show the strings first.

**Files.**
1. `frontend/src/features/intake/types.ts`: `Stage` adds `'choose'`. `IntakeState` adds `mode: 'list' | 'text'`, `pasteText: string` (the text of text mode; `text` stays the word list), `extract?: { rows: ExtractRow[]; ticked: string[]; choices: Record<string, string> }` (row ids; a choice is a candidate's lemma for an ambiguous row). `IntakeRow.forms?: string[]` (text mode: the forms from the text). `ExtractRow`, `ExtractCandidate` (mirror of the API). `IntakeItem.baseForm?: true`.
2. `frontend/src/features/intake/intakeState.ts`:
   - `initialState` takes the remembered mode (default `'list'`). `rememberedMode()` / `rememberMode()` with the key `ladu.intake.mode` (as `ladu.intake.language`).
   - Actions: `setMode` (text mode also sets `listPartOfSpeech` to `AUTO`), `setPasteText`, `extracted` (rows, default ticks; stage `'choose'`; a row with the same id as before keeps its tick and choice), `toggleTick`, `chooseCandidate`. `resolved` takes an optional `forms` map (base key → forms) and sets `IntakeRow.forms`.
   - `STAGES = ['paste', 'choose', 'partOfSpeech', 'meaning', 'summary']`. `sourceOf` adds `mode`, `pasteText`, the ticks and the choices (a tick or a choice change makes later stages "not reached"). `isEmpty` also checks `pasteText`.
3. New `frontend/src/features/intake/chooseWords.ts` (pure, tested): `MAX_TEXT_CHARACTERS = 5000`; `defaultTicks(rows)` (every `new` row; in this slice no limit rule); `selectedKeys(state)` (different base keys of the ticked rows; a not-found row counts by its form key); `lookupRequest(state): { items: IntakeItem[]; forms: Record<string, string[]> }` (one item for each different base key: `{ text: lemma, context, baseForm: true }`; a not-found row: `{ text: forms[0], context }`).
4. `api.ts`: `extractText({ language, text })`. `hooks.ts`: `useExtractText`. `frontend/src/test/msw/intakeHandlers.ts`: an extract handler.
5. `stages/PasteStage.tsx`: `SegmentedToggle` (`allowDeselect={false}`, label "Word list" / "Text") above the words box; `rememberMode` on change. Text mode: `Textarea` with a label, the counter "1,240 / 5,000 characters" (`text.length`, number formatted for the UI language), and over 5,000 a red line and "Find words" off; the part-of-speech select and its hint are hidden. "Find words" also needs a text that is not only white space. The failure alert shows for an extract failure too; the text stays.
6. New `stages/ChooseWordsStage.tsx` (first version): title and hint; the `new` rows in a grid (`useWordColumns`, rows as `li` with `data-word-box` and `data-word`): `Checkbox`, base form bold, the other forms from the text in grey, "×3"; footer "Back" and "Look up N words" (off at 0).
7. `pages/AddWordsPage.tsx`: `findWords` calls `extract` in text mode (dispatch `extracted`); `lookUp()` calls `resolve` with `lookupRequest` (dispatch `resolved` with `forms`); renders `ChooseWordsStage`. `components/IntakeStepper.tsx`: a `mode` prop; the stage `choose` shows only in text mode. `stages/PartOfSpeechStage.tsx` (`:147`): "Back" goes to `choose` in text mode.
8. `.context/design/05-components.md` section 0: the row "Paste a text → `components/ui/textarea.tsx`, on the Input stage of `/add-words` (approved 2026-12-05)".
9. `landing/privacy.html`: the `ladu.intake.<your account id>` row says "A word list or text that you did not save yet: …"; a new row `ladu.intake.mode` ("Whether you last added a word list or a text." / "Until you clear your browser data."); the "Last updated" date.
10. Strings in the 5 locale files: `addWordsPage.paste.*` (toggle, text label, placeholder, counter, over-limit line), `addWordsPage.steps.choose`, `addWordsPage.choose.*`.

**Tests (frontend flow, `pages/AddWordsPage.test.tsx`; unit, new `chooseWords.test.ts`).**
- Flow: the toggle shows the text box and the counter and hides the part-of-speech select; over 5,000 characters "Find words" is off; "Find words" sends `{ language, text }` to extract; "Choose words" shows the new words ticked; "Look up" sends one item for each base form, with `context` and `baseForm: true`; the stage list shows "Choose words" only in text mode.
- Stored state: an old stored state without `mode` opens as "Word list"; the last mode is remembered for a new list.
- Unit: `lookupRequest` sends a base form one time when two rows give it; a not-found row goes as its form.

**Done check.** In `frontend/`: `npx vitest run src/features/intake`, `npm run typecheck`, `npm run lint`, then `npm test`. In the browser with the test account: a German text, "Find words", "Look up", through to the Summary; light and dark, 1440 px and 375 px, no sideways scroll, no console error.

**Docs.** `.context/features/word-intake.md`, "Paste a text": the Input stage and the first stage list. Trap: the `ladu.intake.<user id>` list now holds a text too (the Privacy Policy says so).

**Suggested commit message.**
```
/add-words has a "Word list | Text" toggle on the Input stage. Text mode shows a text box with a counter (5,000 characters at most) and always uses Auto-select. "Find words" calls the extract endpoint and opens the new stage "Choose words" with the new words ticked; "Look up N words" sends one item for each base form to resolve, and the step 3 flow goes on. The mode is remembered; the Privacy Policy lists the new key. Word intake step 4b, slice 3.
```

**As built (4b-3).** The field of the row is `IntakeRow.textForms`, not `forms` (a `forms` field already tells a `SummaryRow` from an `IntakeRow` in `NotFoundTable` and `SummaryStage`). The text counter uses `htmlLangByI18nCode` for the number format. The counter strings use `{{current}}` and `{{over}}` (not `count`, so that i18next does not look for plural keys). Tests: 6 new flow tests in `AddWordsPage.test.tsx`, 5 unit tests in `chooseWords.test.ts`; frontend suite 159 files, 2,337 tests. Checked in the browser with the test account (German text of 406 characters): 34 base forms, Meaning stage "Ready (14) / To confirm (19) / Not found (1)"; light and dark; 1000 px and 1440 px; 375 px (2 columns, no sideways scroll); no console error. Known gap: a not-found word ("Zzqname") is not shown yet (tab "Not in the dictionary" is slice 4b-4). The German text shows two capitalised base forms that come from the data ("Großer", "Anderes").

#### Slice 4b-4: "Choose words", complete

**Overview for the user (say this first).** The stage gets its four tabs (New, You have, Common, Not in the dictionary) with counts, the choice of a base form for an ambiguous form, the limit of 50 words, "Select all / Clear", and the default ticks over 50 (the most relevant 50). Later stages show "wrote → write" for a word from the text too. Explain the relevance rule. At the start, present OP-7. Show the strings first.

**Files.**
1. `stages/ChooseWordsStage.tsx`:
   - `CountTabsList` in `Tabs`: New (opens first), You have, Common, Not in the dictionary, each with its count.
   - Top line "18 of 50 selected" (`selectedKeys`). At 50, an unticked checkbox whose base key is not yet selected is off, with the line "Remove a word to add another."
   - "Select all / Clear" at the end of the line of the tabs, a toggle with `aria-pressed` as "Confirm all" of the Meaning stage: it ticks the rows of the open tab in text order until 50, or clears them.
   - Ambiguous row: a caret-only `Select` of its candidates (as `PartOfSpeechStage`), the chosen one shown as the base form, and an `IconTooltip` "This form can come from more than one word." A change is a `chooseCandidate`.
   - Owned mark (OP-7, recommended): when the chosen candidate of a row is owned, an `IconTooltip` "You have this word." The row stays in its tab.
   - Empty result: "No words found in this text." and "Back".
   - A `resolve` failure after "Look up": the alert with "Try again", on this stage.
2. `chooseWords.ts`: `defaultTicks` over 50: tick the 50 most relevant `new` rows by different base key: higher `count` first, then the larger `rank` (less frequent in the dictionary), then no rank, then text order. The list stays in text order.
3. `intakeState.ts`: `formOrigin(row)` in text mode: the forms of `row.forms` whose search key differs from the row's base form, joined with ", ".
4. Strings in the 5 locale files.

**Tests.**
- Unit (`chooseWords.test.ts`): the relevance order over 50; two rows with one base form count one time; the 50 limit counts base forms.
- Flow (`AddWordsPage.test.tsx`): the four tabs with counts, New opens first; at 50 the other checkboxes are off with the line; "Select all / Clear"; an ambiguous row's select changes the item that "Look up" sends; a word from a form shows "wrote → write" on the Meaning stage.

**Done check.** In `frontend/`: `npx vitest run src/features/intake`, `npm run typecheck`, `npm run lint`, then `npm test`. In the browser with the test account: a text of about one page in German and one in French; the tabs at 1440 px, 921 px and 375 px (the tabs scroll sideways on a phone); light and dark; no console error.

**Docs.** `.context/features/word-intake.md`, "Paste a text": the "Choose words" stage.

**Suggested commit message.**
```
The "Choose words" stage of /add-words is complete: tabs New, You have, Common and Not in the dictionary with counts; at most 50 different base forms, with the 50 most relevant ticked by default (count in the text, then the rarer word); a select for a form with more than one base form; "Select all / Clear"; a mark on a word the user has. Later stages show "wrote → write" for a word from the text. Word intake step 4b, slice 4.
```

**As built (4b-4).** The line "N of 50 selected" is above the list, not in the footer. "Select all" has one label and `aria-pressed` (user, 2026-12-06). The owned mark shows only outside the "You have" tab (there it would say the same for every row). `defaultTicks` ticks every row of a base key that is chosen (two rows with one base key count one). New: action `setTicks`, `tickAllIds` and `candidateOf` in `chooseWords.ts`. The text-over-limit string has a plural pair (`textOverLimit_one` and `_other`). Tests: 12 new flow and unit tests; frontend suite 159 files, 2,349 tests. Browser, test account: a German text (34 new, 2 you have, 15 common, 3 not found) and a French text (36 new, 24 common, 1 not found; elision works); 1440 px, 921 px and 375 px (the tabs scroll sideways, no page scroll); light and dark; no console error.

#### Slice 4b-P: Polishing (user-driven, many small rounds)

**What this is.** After 4b-4 the user uses the screens in the browser, reviews them and gives one small task at a time. Each round: the user gives a task, Claude does it, the user tries it and says what is next. These rounds are **one slice**, not one slice for each change. The slice ends when the user says that the polish is done; then 4b-5 (e2e and docs) runs on the final UI.

**Rules for the rounds.**
- One task at a time. Do only what the task says; if the task needs a decision (a new UI part, a new string, a rule change), ask first (CLAUDE.md).
- Reuse the UI parts that the app has (`05-components.md` section 0). Show new English strings before you write the five languages.
- After each round run the checks of the part that changed (`npx vitest run src/features/intake` in `frontend/`, or the backend test of the part, plus `npm run typecheck` and `npm run lint`). Before the slice ends, run the full `npm test` in both workspaces.
- Do not commit. After each round give a one-line suggested commit message if the user asks for one; the slice ends with one commit message that covers all rounds.
- Keep a short list under "Polishing log" below: one line for each round (what changed and where). Docs (`features/word-intake.md`) change in the round that changes a rule, not later.

**Known items that may come up** (not tasks until the user says so):
- Function words that are not in the dictionary and not on a stop list fall into "Not in the dictionary" ("meiste", "Jeden" in German). A larger stop list, or a rule for words that are only a form of a function word, can fix this.
- Two German base forms come capitalised from the data ("Großer", "Anderes").
- The tab "Not in the dictionary" is not ticked by default; the user may want another rule.
- The five stop lists are approved by the user but not reviewed by a native speaker.

**Polishing log.**
1. Meaning stage (2026-12-06): each card has a three-dots button with "Drop" / "Undo" (`RowMenu`, top right after the mark); a dropped word stays in its tab, grey and struck through, and is not counted; a word with 2 or more parts of speech has a select for it in the top left cell (the word moves to the tab that fits); the count of "To confirm" shows the words not confirmed yet, with a check mark at 0 (`CountTab.checkAtZero` for one tab). Files: `stages/MeaningStage.tsx`, `components/MeaningCard.tsx`, `components/CountTabsList.tsx`, `AddWordsPage.test.tsx` (3 new tests). No new string. Docs: `features/word-intake.md`, "Paste a list", stage 3.
2. Limit of 100 words (2026-12-06, user decision after a measurement): `MAX_INTAKE_ITEMS` 50 → 100 (`resolve`, `drafts`, batch), `MAX_LIST_ITEMS` and `MAX_SELECTED` in the frontend; the strings already take `{{max}}`. Tests with 50/51 moved to 100/101 (backend `intakeResolve`, `intakeDrafts`, `wordBatch`; frontend `parseList`, `chooseWords`, `AddWordsPage`). Docs: PL-6, PL-10, the API line, "Choose words", and a trap with the measurement in `features/word-intake.md`. This changes PT-5 (the default ticks are the 100 most relevant) and PL-6.
3. Sideways scroll on a phone (2026-12-06): the `sr-only` "from “form”" text is absolute inside the table scroller; the scroller is `relative` now in `MeaningCard` and `NewWordsTable`.
4. Slice 4b-T1 (2026-12-06): the page split (see the slice 4b-T1 block under "As built").
5. Slice 4b-T2 (2026-12-06): `extract` answers `tokens`; the text panel on "Choose words" (see the slice 4b-T2 block under "As built").
6. Slice 4b-T3 (2026-12-06): the text panel on "Part of speech": colour by part of speech, legend, tap to the card with scroll, focus and blink (see the slice 4b-T3 block under "As built").
7. Slice 4b-T4 (2026-12-06): the text panel on "Meaning": status marks, a tap that opens the card's tab; the card header keeps the mark and the menu, compact on a narrow card; the stepper and the title no longer widen the page (see the slice 4b-T4 block under "As built").
8. Slice 4b-T5 (2026-12-06): the text panel on "Summary": group marks, a tap that opens the tab and leads to the row (see the slice 4b-T5 block under "As built"). With it the text panel is on stages 2 to 5.
9. The way back and a wider panel (2026-12-06): `TextWordButton` makes the word of a row a button on the text page (stage 2 the base form next to the checkbox, stage 3 the word of the card, stages 4 and 5 the list-language cell of `MeaningCard` and `NewWordsTable`); a tap opens the panel when it is a rail or a sheet, scrolls the panel to the first place of the word and blinks all its places (`showWordInText` in `showCard.ts`; the panel words have `data-card`). The panel of the text page has `width="fluid"` in `SidebarLayout` (24rem to 40rem, it meets the column on a big window). The "Existing" cards have it too: `HaveRow` gives `secondWord` to `CloneMatchCard`, which passes it to `WordRow` as `renderWord`.
10. Text panel on "Choose words" (2026-12-07): a word that is not ticked shows its group (Existing blue dotted, Not in the dictionary amber dashed, Common grey dotted; `groupMark` in `StageTextPanel`, `ColoredMark.pressed` keeps the toggle). The tab "You have" is now "Existing" in the five languages (the word of the summary).
11. "Choose words" and "Part of speech" (2026-12-07): Existing has a lighter marker; a legend on "Choose words" (new string `textPanel.selected`; the hint lost its colour sentences); the counter on the title row; rows of one height; yes and no words and number words are "Common", ordinals stay (`stopwords/numbers.ts`); a number with joined letters is not a word ("10th" gave "th"); the group titles of "Part of speech" have the mark of their words (`markLook.ts`); no hover on a word that is not a button.
12. Tabs (2026-12-07): "Part of speech" has one tab for each part of speech, with the not-found line under the tabs; on the text page the open tab of stages 3 to 5 has the mark of its words (`CountTabsList` `mark`); a tap in the text opens the tab on stage 3 too, and a tap no longer carries over to the next stage.
13. The part of speech of a text form (2026-12-07): `extract` answers `formPartsOfSpeech` for each candidate; "Look up" sends `partOfSpeech` when all forms of a base form in the text allow only one, so "swollen" opens as the verb "swell".
14. Open tab (2026-12-07): only the bottom line takes the mark; no background.
15. Open tab on "Choose words" (2026-12-07): the same bottom line as on the other stages (`CHOOSE_MARKS`).
16. Abbreviations (2026-12-07): abbreviations, single letters before a dot, and web and mail addresses are not words, and their dots end no sentence (`lib/lexicon/abbreviations.ts`).
17. The tag in the bottom bar of the summary (2026-12-07): the tag card is gone from this page (`FooterTagPicker`; `SplitButton` got `mainDisabled`, `middle`, a ticked item); the reason of a disabled "Save" is an icon on a phone or a narrow bar. On a phone, with a tag, the whole tag control is one row above "Save", which fills its row.
18. Phone step list and titles (2026-12-07): the step list is always one row; "Show text" and "Start over" share a row on a phone (alone, "Start over" takes the whole row); no stage title on the screen (`sr-only` headings); "Max 100" next to "Look up" replaces the counter of "Choose words".
19. Automatic result (2026-12-08): the text card has no title; its header has the legend, then the hint, and a line under it; an edit button (`common:buttons.edit`) next to the text goes back to the Input view and keeps the text; the count cards have two columns (`StatCard` `split`). 1 new test. No new string.
20. Count cards (2026-12-08): bigger details in the body font; the part-of-speech names have the marks of the text (`partOfSpeechCount` uses `Trans`); the guess card has new lines and a dashed line under its number; the big number of "More words are possible" is only the not-found words, and its line counts the incomplete translations. The words over the limit of 100 are not shown (`autoSummary` has no `overLimit`).
21. Last polish (2026-12-08): "Back to summary" on the Input view after the edit button; a loading screen for the automatic run, at least 2 s (`LoadingStory`, shared with the demo start; 8 lines approved by the user); the text column of the result is 2/3 wide; the parts of speech of the first count card are bars.
22. The text column of the result is 60% wide; the loading of the automatic run covers only the page content, under the title (2026-12-08).
23. The text card of the result fits the window from 921 px and only its text scrolls; the guess card says "guessed meanings" (2026-12-08).
24. The scroll bar of the text is at the edge of the card, with the edit button over the top right; the word tooltip has flags, and the dashed line under the meaning replaces the guess sentence (2026-12-08).
25. The third card says "discarded words"; the text card is higher (28 px above the bottom bar) with its scroll bar inside the corners; the word pop-up is a new `Popover` (approved) that shows flags, and the words only after "(more)" (2026-12-08).
26. The count cards have an icon at the top right of the number (`StatCard` `icon`) (2026-12-08).
27. The guess card lost "Ladu chose the most likely one."; the details of the guess card and of "discarded words" are in italics (2026-12-08).
28. The first count card says "new words"; "Existing" and "Discarded" toggles in the legend of the automatic result, with their pop-ups; `extract` answers the user's word of an owned base form (`candidates[].own`) (2026-12-08).
29. "Discarded" is always marked, in the legend before "Guess"; "Existing" is the checkbox "Show existing words" after the hint (`MarkLegend` has no toggle) (2026-12-08).
30. The way back to the result (2026-12-08, after slices L1 to L4): "Go through the steps" opens "Choose words" (was the summary). A run of "Finish automatically" that needs no call opens the result at once, with no loading screen (`finishWithoutCalls` in `autoFinish.ts`). From "Choose words", the run and "Look up" skip `resolve` when no tick or base form changed (`lookupCurrent` in `intakeState.ts`, the rule of the step list), so the built words and the user's choices stay. User decisions: the step-list rule (not a stored key of the last lookup); "Look up" uses the same rule; no "Back to result" button. Tests: `autoFinish.test.ts` +4 (`callsFrom` with a state, `finishWithoutCalls`); `AddWordsPage.test.tsx` +2 (no call and no loading from "Choose words"; "Look up" with no change), 1 changed ("Go through the steps" opens "Choose words"), and 4 tests change a tick and back to force a new lookup. Docs: `features/word-intake.md`, "Three views", "The way between the views", "Loading", trap 4.

**Suggested commit message.** Written at the end of the slice, from the log.

#### Slices 4b-T1 to 4b-T5: the text page and the text panel (user request, 2026-12-06)

**Goal.** A separate page for texts, `/add-words-from-text`, with a collapsible side panel that shows the pasted text on stages 2 to 5. The words that the user works with are marked in the text. A tap on a word works on the panel and scrolls to its card. This is one more slice group before 4b-5, because the e2e must run on the final UI. All slices are in PR 4b, one commit each (user decision: PR 4b stays one PR).

**Decisions (user, 2026-12-06).** Path `/add-words-from-text`; the toggle "Word list | Text" is removed (PT-18). `extract` answers `tokens` (PT-19). Two new parts are approved: `TextPanel` (words as buttons inside a `SidebarLayout` section) and the blink on a card (PT-20). Stages 2 to 5 get the panel; a tap on stage 3 scrolls to the card (PT-21).

**Facts from the code (checked on 2026-12-06).**
- `SidebarLayout` (`components/layout/sidebar/SidebarLayout.tsx`): docked panel on a desktop, icon rail when collapsed, slide-in `Sheet` below 920 px with a `SidebarTrigger`. A page gives `sections`. The route needs `staticData: { sidebar: true }` (see `/words`, `/addWord`). The panel id is a `SidebarId` of `stores/uiStore.ts`.
- `extract` answers `forms`, `count`, `firstIndex` and `context` for each row, not the place of every word. `splitText` (`backend/lib/lexicon/splitText.ts`) has `TextToken { form, key, index }`.
- One stored state (`ladu.intake.<user id>`) and one remembered mode (`ladu.intake.mode`) serve both modes today (`intakeState.ts:315`, `:357`). `handoffOf` and `CompleteWordPage` (`backToList`), `MergePage` (`navigate({ to: '/add-words' })`) and `AddWordPage` (the link `addWordsPage.link`) name `/add-words` only.
- PR 4b is not merged, so no user has a stored state with `mode: 'text'`: no migration.
- A Meaning card needs about 850 px for five languages. A docked panel takes 16 or 24 rem. Check this in the browser (risk: a sideways scroll inside the card between about 1000 and 1300 px).

| Slice | What it builds | Ends with |
|---|---|---|
| 4b-T1 | The page split: the route, its own stored state key for the text (`ladu.intake.text.<user id>`), links between the two pages, no toggle, no `ladu.intake.mode`; the return paths of Add word and Merge go to the right page; on `/addWord`, the card "Start from a text" in the right half of the row of "Start from a word" (PT-22); Privacy Policy, e2e and docs follow. No panel. | Both pages work as before, each alone. |
| 4b-T2 | `extract` answers `tokens: [{ start, end, rowId }]`. `TextPanel` in the sidebar on "Choose words": ticked words with a light blue marker, common words grey and italic, a tap ticks and unticks. | The panel and the list agree. |
| 4b-T3 | Stage 3: one colour for each part of speech (light and dark), a legend; a tap scrolls to the card. | Colours show a wrong part of speech. |
| 4b-T4 | Stage 4: ready, to confirm, not found (and dropped); a tap opens the right tab, scrolls to the card and blinks it. | Read, tap, see the meanings. |
| 4b-T5 | Stage 5: new, existing, incomplete, not found; a tap scrolls to the row in its tab. | The panel works on all four stages. |

Rules for all five: colour is never the only signal (each state also has a text style and an accessible name); a word is a button with enough touch padding on a phone; the blink stops with `prefers-reduced-motion` (a steady outline instead); `05-components.md` section 0 gets the rows for `TextPanel` and the blink in the slice that adds them. Show the English strings before the five languages.

**As built (4b-T1, 2026-12-06).** One component, `IntakePage`, serves both pages (`AddWordsPage`, `AddWordsFromTextPage`); the state key is `storageKey(userId, mode)`; `useSaveBatch`, `handoffOf`, `completeRow`, `mergeHandoff` and `saveRowMerge` take the mode; `intakeKind.ts` has the context, `kindSearch`, `kindOfSearch` and `intakePath`. `WordActions`, `SummaryStage` and `HaveRow` add `kind=text` to their links through the context. The strings are the approved ones (`titleText`, `paste.toText`, `paste.toList`, group `startFromText`); `paste.mode*` are removed in the five languages. Privacy Policy: new row `ladu.intake.text.<id>`, `ladu.intake.mode` removed, the language row says "list or text". Tests: 2 handoff tests, 1 Add word card test, the text-mode flow tests now open the new route (5 changed, 1 new); no e2e change in this slice (the text e2e is 4b-5).

**As built (4b-T2, 2026-12-06).** `extract` answers `tokens` (`ExtractToken`, `ExtractAnswer` in `services/intake/types.ts`); the stored `extract` keeps `tokens` and `text` (both optional for an older stored state). `TextPanel` (new, approved) is in the `SidebarLayout` section "Your text" on stage `choose`, `id="intakeText"` (new `SidebarId`, open at first, wide). `blockedRows` in `chooseWords.ts` is the one limit rule for the list and the panel. Shared parts changed (approved): `SidebarLayout` puts `panelPx` and `wide` in its context and exports `useDockedPanel`; `StickyFooter` starts after the docked panel. The route `/add-words-from-text` has `staticData: { sidebar: true }`; the list page is unchanged. The strings are the approved ones (`textPanel.title`, and `textPanel.hint.choose`, a nested key for the later stages). The fake server (`intakeHandlers.ts`) finds the forms of its rows in the text to make `tokens` (`tokensFor`), or takes `extractTokens`. Tests: backend 4 new (`intakeExtract`: places, cut-off parts, UTF-16, none); frontend 5 `TextPanel`, 4 `StickyFooter`, 3 flow tests. Browser, test account (a German text of 281 characters): the panel, a tap, the rail with its badge, the phone sheet; light and dark; 1280 px and 375 px; no console error; no sideways scroll.

**As built (4b-T3, 2026-12-06).** The blink moved from T4 to T3 (it is needed here): `showCard.ts` and `data-flash` in `globals.css`. New tokens `--pos-*` (`tokens.css`, `design/02-colour.md`); `partOfSpeechColor.ts`; `PartOfSpeechLegend`; `TextPanelBody` (it closes the sheet on a phone before it shows the card); `TextPanel` has `ColoredMark` and `interactiveOf`. The cards of `PartOfSpeechStage` have `data-intake-row` and `tabIndex={-1}`. Strings: `textPanel.hint.partOfSpeech` and `textPanel.legend` in the five languages (French uses "classe grammaticale", as the app does). **The palette does not pass the all-pairs gate** (PT-23): the best of the 28 sets of six has normal-vision ΔE 12.4 light and 10.9 dark (gate 15) and colour-blind ΔE 3.6 and 0.4; the user chose colours only, with the title, the accessible name and the legend. Tests: 7 new in `TextPanel.test.tsx`, 3 in `showCard.test.ts`, 5 flow tests in `AddWordsPage.test.tsx` (colour, legend, a card change, tap and focus, dropped). Browser, test account (the German text): colours, legend, a tap to a card below the fold (focus and `data-flash`), the phone sheet closing before the scroll; light and dark; 1280 px and 375 px; no console error; no sideways scroll.

**As built (4b-T4, 2026-12-06).** `meaningTab(row, listPartOfSpeech)` in `intakeState.ts` is the one rule of the three tabs; `MeaningStage` uses it and takes `focusRequest` (it opens the tab, then `showCard`). `StageTextPanel` (new) holds the marks and taps of the stages 2 to 4 and replaces the block in `AddWordsPage`; `MarkLegend` replaces `PartOfSpeechLegend`; `TextPanelBody` takes `show`; `ColoredMark.border` is the line style. Marks: the status tokens (`--success` solid, `--warning` dashed, `--danger` dotted), no new token. Strings: `textPanel.hint.meaning` and `textPanel.legendStatus` in the five languages. **Found during the browser check (Moderate), and a second look.** At 1280 px with the panel open, all 8 Meaning cards scrolled sideways (card 833 px, table 848 px: the badge, up to 119 px in Spanish, and the menu need about 171 px in the header row). First fix: a strip above the table. The user rejected it (an empty row above every card; the whole page also scrolled sideways). Next fix (user direction): the mark and the menu stay in the header row with the flags; when the card is narrower than the table needs, the card is compact: the mark is its icon only (title and accessible name). **Final (user direction): the mark moves to the top left of the header row (the cell above the part of speech), the menu stays at the top right.** The first column is 144 px with the full mark and 104 px compact (88 px on a phone); the last column is 48 px (menu and caret). At 1280 px with the panel open the card is 833 px and the table needs 752 px, so the full "UNCONFIRMED" mark fits and no card scrolls; below 752 px the mark is its icon. With the meanings open, the part of speech sits under the mark in that cell. `useElementWidth` measures the card; `badge` of `MeaningCard` can be a function of `compact`. At 1280 px the card is compact, the table needs 752 px and fits. **The page-level sideways scroll had another cause (T2):** below about 1045 px with the panel open, the stepper (five steps in one row, chosen by the window width) was wider than its column (page 83 px too wide at 950 px). The stepper now chooses its layout by the width of its column (a container query, `@min-[640px]`). Also fixed: on a phone the title of the text page broke letter by letter, because the "Your text" button took its room; the title now keeps `min-w-56` when the button is there. Tests: 4 flow tests for the meaning panel, 2 `meaningTab` tests. Browser, test account (the German text): marks, legend, tap to a card in another tab, the phone sheet; light and dark; no console error; no sideways scroll on the page.

**As built (4b-T5, 2026-12-06).** `summaryTabOf(summary)` in `summary.ts` is the one rule of the four tabs (a corrected word stays in its first tab; a word that the user has is in "Existing"). `SummaryStage` takes `focusRequest` (it opens the tab, then `showCard`); the `tbody` of `NewWordsTable` (so also `IncompleteTable` and `NotFoundTable`) and the `li` of "Existing" have `data-intake-row`, `tabIndex={-1}` and a scroll margin. `StageTextPanel` has the summary marks and legend (`summary` and `onShow` props; `onShowMeaning` became `onShow`); `ColoredMark.border` has `double` (3 px) for "Existing". The blink also pulses the background (`globals.css`), because a table row group draws no shadow reliably; the keyframes leave the background of a card alone at 0% and 100%. Marks as approved: new green solid, existing blue (`--accent`) double, incomplete amber dashed, not found red dotted, corrected green solid ("Ready to save"), dropped or dismissed grey struck ("Not saved" for a dismissed word). String: `textPanel.hint.summary` in the five languages (the app's own word for the summary in each: Resumen, Übersicht, Kokkuvõte, Résumé). Tests: 3 `summaryTabOf` tests, 3 flow tests (marks and legend, tap to a row in another tab, a dismissed word). Browser, test account (the German text, 23 words with two that the account has): all four groups, a tap to a row in another tab (focus, blink), the phone sheet; 1280 px and 375 px; no console error; no sideways scroll on the page. **Observation, not changed:** with the panel open at 1280 px the Incomplete table has its own narrow columns (84 px, a table decision: "long words wrap"), so a long word such as "yesterday" breaks inside its cell.

#### Slice 4b-5: e2e for a pasted text, docs, PR 4b

**Overview for the user (say this first).** The e2e spec of PR 4b walks the headline journey: a short text with an inflected form, a stop word, a word the account has and an unknown name; choose; save with a tag. It seeds its own invented words. Then the feature docs and the full gate.

**Files.**
1. New `e2e/tests/paste-text.spec.ts` (header comment: why it seeds rows). Account languages English, German, Spanish. Seed `zzintakepet` (plural `zzintakepets`) and `zzintakehome` with real target nouns; `createNoun` gives the user `zzintakehome`. Text: "The zzintakepets and the zzintakehome of Zzqname." Check: New has "zzintakepet" (with "zzintakepets"), ticked; You have has "zzintakehome", not ticked; Common has "the", "and", "of"; Not in the dictionary has "zzqname". "Look up 1 word" → Part of speech → Meaning ("zzintakepets → zzintakepet") → Summary → save with a new tag → the tag page lists "zzintakepet". The spec walks both paths: (1) the automatic path: the text, "Find words", the cards, Save with a new tag, the tag page lists "zzintakepet"; (2) the step path: "Go through the steps", the step list to "Choose words", then as written.
2. Docs (below).

**Done check.** From the root: `npm run test:e2e` (full run). In `backend/` and `frontend/`: `npm test`, `npm run typecheck`, `npm run lint`.

**Docs.**
- `.context/features/word-intake.md`, "Paste a text": the decisions PT-1 to PT-10 and PT-14 to PT-16 (PT-11 to PT-13 are in "Paste a list"), the API, the stages, traps (the stop lists are written by us and not reviewed by a native speaker; an ambiguous form; common is checked before not-found; text mode sends `baseForm`). Summary and code map.
- `.context/backlog/deferred-ideas.md`: two ideas with the next free numbers: a personal "ignore these words" list (a table and an API; rejected for now, PT-4); multi-word forms (German separable verbs "stehe … auf", phrasal verbs, idioms).
- `.context/features/word-intake.md`, "Open items": the 5 stop lists and the new texts in Spanish, German, Estonian and French are not reviewed by a native speaker.

**Suggested commit message.**
```
Added the e2e spec paste-text: a text with an inflected form, a stop word, a word the user has and an unknown name; the user keeps the new word and saves it into a new tag. Docs: "Paste a text" in features/word-intake.md, two backlog ideas (an ignore list, multi-word forms) and the open review of the stop lists. Word intake step 4b, slice 5.
```

**As built (4b-5, 2026-12-08).** `e2e/tests/paste-text.spec.ts` has two tests. (1) The automatic path: "Get words automatically", the card "new word" shows 1, "Go through the steps" opens "Choose words", "Finish automatically" returns to the result with no call, save into a new tag, the tag page lists `zztextpet` (not the plural, not the owned word). (2) The manual path: the caret "Go through the steps", the four tabs ("New (1)" ticked; "Existing (1)", "Common (3)", "Not in the dictionary (1)" not ticked), "Look up 1 word", Part of speech, Meaning with "zztextpets → zztextpet", Build words, Summary, save into a new tag. Different from the plan: **the prefix is `zztext`, not `zzintake`** (Moderate, fixed directly): `paste-word-list.spec.ts` deletes every dictionary row with the prefix `zzintake` in its setup and cleanup, and the e2e files run in parallel. The tab "You have" is "Existing" (polish 10). Docs: `features/word-intake.md` (the step 4 line with the e2e spec; decisions PT-1 to PT-3, PT-7 and PT-18, PT-9 and PT-10, PT-16; the open item of the stop lists and the texts of "Paste a text"); `backlog/deferred-ideas.md` I-31 (an ignore list) and I-32 (multi-word forms). Gate: `npm run test:e2e` 162 passed (3.7 min); backend `npm test` 3376 tests in 97 files, typecheck green, lint 0 errors (33 old warnings); frontend `npm test` 2465 tests in 167 files (polish 30; no frontend change since), typecheck green, lint 0 errors (4 old warnings). Old, not changed: `npx tsc` in `e2e/` reports an unused `SIGNED_NAME` in `language-french-forms.spec.ts:423`.

#### Slice 4b-6: Close the step

**Overview for the user (say this first).** Step 4 is done. The lasting rules are in `features/`; this slice writes the short record, sets the roadmap status, and deletes this plan (`.context/README.md`, folder rules).

**Files.**
- New `.context/archive/2026-12-word-intake-4-paste-text.md` (30 lines or fewer): what was built, the two PRs, the measured numbers (rows and size of `lexeme_forms`, the extract time), the links to the feature sections.
- `.context/plans/word-intake-roadmap.md`: status row 4 → "Built <date> ([record](../archive/2026-12-word-intake-4-paste-text.md)). PR 4a (form index, list mode) and PR 4b (paste a text)"; the step 4 section becomes a short "Built" paragraph that points to `features/word-intake.md`, "Paste a text"; the header status line.
- `.context/README.md`: remove the row of this plan from "Plans in flight"; update the roadmap row (step 4 built).
- Delete `.context/plans/word-intake-4-paste-text.md`. Point any code comment that names this plan to the feature file.
- Also fold `word-intake-4b-auto-finish.md` into `features/word-intake.md`, name it in the archive record, and delete it.
- Also fold `word-intake-4b-limits.md` into `features/word-intake.md`, name it in the archive record, and delete it.

**Done check.** `grep -rn "word-intake-4-paste-text" .context backend frontend e2e` finds only the archive record and its links.

**Suggested commit message.**
```
Folded word intake step 4 into features/word-intake.md, set step 4 to Built in the roadmap, wrote the archive record and deleted the plan. Word intake step 4b, slice 6.
```

## Open points

| # | Severity | Closes in | Gap | Options (recommended first) |
|---|---|---|---|---|
| OP-1 | Moderate | 4a-1 | Which list filters the SQL of the form index. The notes say "filtered by the metadata list". | (a) **Recommended:** keep both lists in `formKeys.ts` and filter with `FORM_CASES` (an include list). A new, unknown case key is then not indexed: a missed form, never a wrong base form. (b) Filter with `METADATA_CASES` (an exclude list): a new metadata key would be indexed until someone adds it. |
| OP-2 | Moderate | 4a-3 | The order in `resolve` when a pasted word is a base form **and** a form of another word ("como", "saw"). | (a) **Recommended:** direct senses and parts of speech first; form senses after them; a form group counts for "To confirm" only with no direct sense. A base form keeps its old answer exactly. (b) Order all senses by frequency: "saw" would open as "see", but old answers change. |
| OP-3 | Moderate | 4b-2 (closed) | Text mode sends base forms to `resolve`; `resolve` would map "saw" (the noun the user chose) to "see" again. | (a) **Recommended:** an optional item field `baseForm: true` (an addition to the contract; old clients are not affected). (b) The browser removes the form groups from the answer (then `partOfSpeech`, `chosen` and `confidence` of the server are wrong). |
| OP-4 | Open | 4b-1 (review before merge of PR 4b) | The exact stop words. | The executor drafts the five lists; the user reviews each list before the merge. |
| OP-5 | Minor | 4b-2 | Rate limit of `extract`. There is none on `resolve` (correction 1). | (a) **Recommended:** none, as `resolve` (signed-in users only; one indexed query and one matcher query). (b) Add a limiter for the intake routes (a new dependency; a separate change). |
| OP-6 | Minor | 4b-1 | English possessive: "teacher's" is one word and is not found. | (a) **Recommended:** in English, cut a final "'s" ("teacher's" → "teacher"). (b) No rule; it shows in "Not in the dictionary". |
| OP-7 | Minor | 4b-4 (closed) | The user chooses an owned candidate in an ambiguous row of "New". | (a) **Recommended:** the row stays; an `IconTooltip` mark "You have this word." (b) The row moves to "You have" (the row jumps away from the pointer). |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Moderate | OP-1: which list filters the SQL of the form index. | `FORM_CASES`, an include list (user, 2026-12-05). |
| 2 | Minor | The plan named the branch `word-intake-4a-form-index`, but the plan commit was not in `main`. | PR 4a uses the current branch `word-intake-4-paste-text` (user, 2026-12-05). |
| 3 | Moderate | OP-2: the order in `resolve` when a pasted word is a base form and a form of another word. | The word itself first (user, 2026-12-05). |
| 4 | Moderate | Slice 4a-3 let the rank of a lemma pair count for a part of speech that has its own sense. English "saw": the verb (own rank 22,658; "see" 69) would move before the noun (270), against OP-2. More senses through a form would also change the tie-break. | A part of speech with a direct sense uses only its own rank and the number of its direct senses. The lemma ranks count only for a part of speech with no direct sense. |
| 5 | Moderate | Found on the dev database: German "schrieb" in lower case opened as the rare noun "Schrieb", marked "sure", because the word itself is first (OP-2). Up to 830 German noun spellings are also a form of a word that is not a noun. | German only: a word in lower case that is also a form of a word that is not a noun puts the noun after that meaning (user, 2026-12-05). Rejected: mark it "To confirm"; leave it. |
| 6 | Minor | OP-6: English possessive. | Cut a final "'s" in English (user, 2026-12-06). |
| 7 | Moderate | OP-3: `resolve` maps a base form again. | The item field `baseForm: true` (user, 2026-12-06). |
| 8 | Minor | OP-5: rate limit of `extract`. | None, as `resolve` (user, 2026-12-06). |
| 9 | Minor | OP-4: the stop lists. | The five lists are approved (user, 2026-12-06). |
| 10 | Minor | OP-7: the user chooses an owned candidate in an ambiguous row of New. | The row stays; an `IconTooltip` "You have this word." (user, 2026-12-06). |

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| PT-1 | 2026-12-05 | Approach A: a new server endpoint `extract` splits the text and classifies the words; the browser then calls the existing `resolve` for the chosen words. Steps 6 and 7 reuse `extract`. | Split in the browser with stop lists in the frontend (rules in two places; steps 6 and 7 would repeat them); send the whole text to `resolve` (meaning groups for hundreds of unwanted words; breaks the limit of 50). |
| PT-2 | 2026-12-05 | Two PRs: 4a (form index and list mode), 4b (text mode). Branches `word-intake-4-paste-text` (4a; changed on 2026-12-05) and `word-intake-4b-paste-text`. | One PR (a larger review). 4a is useful alone. |
| PT-3 | 2026-12-05 | A new stage "Choose words" in text mode, between Input and Part of speech. | Convert the text into the word box (no forms, counts or owned words); no choice stage (cannot pass the limit of 50). |
| PT-4 | 2026-12-05 | Stop words: a written JSON list for each language, function words only (articles, pronouns, auxiliary verbs, common prepositions and conjunctions; about 100 to 200 each), in `backend/lib/lexicon/stopwords/`, written by us. | A frequency-rank cutoff (hides content words such as "time"); a part-of-speech rule (articles are not in the lexicon; loses wanted prepositions); a personal ignore list now (a new table and API; backlog). |
| PT-5 | 2026-12-05 | Default ticks: every "New" word. Over 50: the 50 most relevant: higher count in the text, then the less frequent word in the dictionary (larger rank), then no rank, then text order. The list stays in text order. | None ticked; rarity only; count only. |
| PT-6 | 2026-12-05 | Input: `segmented-toggle` "Word list / Text" on the Input stage; Text shows `components/ui/textarea.tsx` with a character counter; the part-of-speech select is hidden (text mode = Auto-select). Approved exception in `05-components.md` section 0. | A separate link or page; auto-detection inside the word box. |
| PT-7 | 2026-12-05 | A text has 1 to 5,000 characters. Changed on 2026-12-08: 3,000 (`word-intake-4b-limits.md`, LM-5). | 2,000; 10,000. |
| PT-8 | 2026-12-05 | An ambiguous form is one row with a caret-only select of its base forms (the select of `PartOfSpeechStage`), the most frequent chosen, and an `IconTooltip` "This form can come from more than one word." In list mode every base form is a candidate in `resolve`. | One row for each base form; both ticked. |
| PT-9 | 2026-12-05 | Owned words (a one-language weak text match) go into their own group, not ticked. This is a pre-selection, not hiding or merging; the Summary runs the full matcher as in step 3. It clarifies WI-15: the weak-match rule is about hiding and merging, not about this pre-selection. | The main list unticked with a mark; the main list ticked with a mark. |
| PT-10 | 2026-12-05 | The groups are tabs with `CountTabsList` (the catalogue job "split one list into groups, each with a count"): New (opens first), You have, Common, Not in the dictionary. | Collapsible sections. |
| PT-11 | 2026-12-05 | A table `lexeme_forms` (WI-21): one row for each different (language, form key, lemma, part of speech), with the lemma row; index on (language, form key); reference data, skipped by the backup, no row ids. `load.js` fills it in the same transaction as the lexemes of a language; migration `0040` fills it from the existing rows; a test checks that both give the same rows. | A scan of the `lexemes.forms` jsonb; a separate fill script (an empty index after `--if-empty`); a fill outside the load transaction (the two tables could differ). |
| PT-12 | 2026-12-05 | Only word forms are indexed: the cases of `FORM_CASES` (one module, `lib/lexicon/formKeys.ts`, with a test against the fixtures). A value with white space is not indexed; a lemma with white space gives no lemma row; a paired conjunction gives no rows. | Index every case (metadata values such as "das" and "vor" give wrong base forms); multi-word forms now (backlog). |
| PT-13 | 2026-12-05 | `resolve` looks up a word by its own key and by the lemma keys of its forms, each only for the part of speech of its form row. A group through a form has `fromForm`; the screens show "wrote → write" in `MeaningCard` and `NewWordsTable`. | A new part for the change; a separate "base form" stage. |
| PT-14 | 2026-12-05 | `extract` answers one row for each base form (or each ambiguous or unknown form) with forms, count, first place, context and candidates; the group is the first that applies: common, not-found, owned, new. "Owned" uses `findMatches` with one-language drafts; no new matcher; no Ekilex call; no meaning groups. The context is not stored on the server. | Not-found before common (articles and pronouns would be "not found"); meanings in `extract`. |
| PT-15 | 2026-12-05 | Splitting: runs of letters and marks with an inner hyphen or apostrophe; digits, punctuation and symbols dropped; French elision cut; words compared by search key; the sentence of the first place, at most 500 characters, as `context`. | A language detector; a splitter library. |
| PT-16 | 2026-12-05 | The mode, the text, the extract rows, the ticks and the choices are in the stored state `ladu.intake.<user id>` (7 days); the last mode is remembered in `ladu.intake.mode`; an old stored state opens as "Word list". The Privacy Policy lists both. | A server-side batch; no remembered mode. |
| PT-17 | 2026-12-06 | (Changed on 2026-12-08: one run has 250 words, sent in groups of 100; the save takes 250. `word-intake-4b-limits.md`, LM-4.) The limit of one lookup, one "Build words" and one save is 100 words, not 50 (PL-6, PT-5 and the text of slice 4b-4 follow it). Measured: `resolve` 180 ms for 100; `drafts` 1.4 to 2.1 s for 50; the batch body is about 112 kB for 50. The cost grows in a straight line; the one risk is a slow Ekilex (about 43% of the words need a call). | Stay at 50; a higher limit than 100 (the `resolve` body of 100 kB would fail at about 160 items). |
| PT-18 | 2026-12-06 | Texts have their own page, `/add-words-from-text`, with its own stored state. The toggle "Word list \| Text" and the key `ladu.intake.mode` are removed; each Input stage has a link to the other page. | Keep the toggle on one page; `/words-from-text`; a nested `/add-words/text`. |
| PT-19 | 2026-12-06 | `extract` also answers `tokens: [{ start, end, rowId }]`, so the panel marks every place of a word and the server keeps the one splitter (PT-1, PT-15). | A second splitter in the browser. |
| PT-20 | 2026-12-06 | Two new parts: `TextPanel` (the pasted text, each word a button, in a `SidebarLayout` section) and the blink on a card (a short highlight; a steady outline with `prefers-reduced-motion`). | Only the panel, with no blink. |
| PT-21 | 2026-12-06 | The panel shows on stages 2 to 5. Stage 2: tap ticks and unticks. Stages 3, 4, 5: a tap scrolls to the card or row of the word (and opens its tab). | The panel on stage 2 to 4 only (stage 5 later). |
| PT-23 | 2026-12-06 | The part-of-speech colours of the text panel are six new tokens `--pos-*` (the validated hues with the best normal-vision separation) plus a neutral dashed mark for "no part of speech". They do not pass the all-pairs colour-blind gate; the user chose to ship colours with the title, the accessible name and the legend (not a letter after each word, not a legend that filters). The blink is built in T3. | A letter after each word; a legend that filters by part of speech; the dashboard colours (three similar blues). |
| PT-22 | 2026-12-06 | The way in to the text page is a card "Start from a text" on `/addWord`, in the right half of the row of the "Start from a word" card (stacked under it on a phone): a large icon, title, hint and an outline button that links to `/add-words-from-text`. The heading of the start card (icon column, title, hint, `--start-h`) moves to one shared part, `StartCardHeading`, used by both cards; `StartFromWord` gets an `aside` prop. The list link inside the start card stays. Title without a period. | A card with its own copy of the heading; a full-width card under the start card; a list card too. |
