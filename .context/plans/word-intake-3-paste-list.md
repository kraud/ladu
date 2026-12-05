# Plan: Word intake step 3, paste a word list (no LLM)

Status: **PR 3a built 2026-12-03** (slices 3a-1 to 3a-6; full e2e green); PR 3b: slices 3b-1 to 3b-5 built; **re-planned 2026-12-04**: one save at the end, and the merge is resolved before it (PL-20 to PL-25). The roadmap status table links this plan (`.context/plans/word-intake-roadmap.md`, step 3 row), and `.context/README.md` lists it under "Plans in flight". This is step 3 of the roadmap ("Step 3: Paste a word list (no LLM)", `word-intake-roadmap.md:140`). It needs step 1, which is built (`.context/features/word-intake.md`, "Matcher"). It also uses the merge queue of step 2, which is built (`word-intake.md`, "Clone review and merge queue").

Goal: a learner pastes a list of words in **one** language and saves them with one tag, in one action. Ladu finds the part of speech and the most likely meaning of each word. The learner corrects a row only where it is necessary.

Success:
- (a) The user pastes up to 50 words and saves the correct words, with the correct meanings, into a tag (new, existing or none).
- (b) Ladu asks only about the rows that it is not sure of (`check` rows). All other rows have a preselected best guess.
- (c) Ladu marks the words that the user already has and skips them by default (step 1 matcher, defaults as FC-13).
- (d) Incomplete and not-found words do not block the list. In PR 3a they show as "Not saved". In PR 3b the user completes each one in Add word, or drops it, **before** the one save (PL-20).
- (e) No LLM in this step. The API takes **intake items** that can carry a part of speech, a meaning hint and a context sentence. Steps 4 to 7, and the LLM of step 5, use the same endpoints with no API change (WI-30).

## Branches and PRs

Step 3 has two PRs (roadmap "Branches and PRs"; WI-28; PL-8).

| PR | Branch | Slices | Useful alone because |
|---|---|---|---|
| 3a: paste, review, save | `word-intake-3a-paste-list` | 3a-1 to 3a-6 | The user saves a list of complete words into a tag. Incomplete and not-found words show as "Not saved". |
| 3b: complete and merge | `word-intake-3b-todo-merge` (made after PR 3a was merged) | 3b-1 to 3b-6 | The user completes or drops the words that are not ready, and saves all words with one tag. An "already have" word can be merged into the user's word by the same save. |

- Each slice is one commit. The user makes all branches and all commits.
- End each suggested commit message with the attribution line that the session gives (`.context/README.md`, "Conventions", line 62). End a PR description with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Each PR ends with a green Playwright e2e spec and a green `npm run test:e2e` (from the repository root).

## How to work through this plan

- First read `CLAUDE.md` ("How we work together"; all communication follows STE100 Simplified Technical English: short sentences, active voice, simple words), `.context/README.md`, `.context/guides/testing-policy.md`, the roadmap (step 3, WI-29, WI-30), `.context/features/word-intake.md` (Matcher; Clone review and merge queue, FC-13 to FC-29) and `.context/features/autocomplete.md` (§1 Routes; §6 Meaning key, M-1 to M-18).
- Do one slice at a time. Start each slice with its plain-language overview. Say the overview to the user **before** you change a file. Explain each new concept in it. Stop at the end of each slice. Give the suggested commit message and wait for the user.
- Write tests and docs in the same slice as the code. Write functional tests by default (testing policy §2). A backend integration test uses `require('./request')`, never `supertest` directly (`backend/tests/request.js`: one server for each file). A backend mock uses `mockModule` or `mockModuleFactory` (testing policy §8), never `vi.mock`.
- Never pipe a test command through `tail` or `head`.
- "Check during slice N" means: verify the fact in the code before you build on it. If the fact is wrong, stop and tell the user.
- "Open points" lists the gaps that the user has not decided. Each point names the slice where it closes. At the start of that slice, present the point to the user by severity, with the recommended option first (CLAUDE.md, "Present issues by severity"). Record the answer in the Review log.
- Read `.context/design/README.md` (and the documents it lists, especially `05-components.md` and `07-agent-checklist.md`) before you build any UI: slices 3a-4, 3a-5, 3a-6, 3b-1, 3b-2, 3b-5.
- Show the English UI strings to the user at the start of each UI slice. Write the strings in all 5 UI languages. The locale folders are `frontend/public/locales/{en,es,de,ee,fr}` (Estonian is `ee`).
- After each slice, add an "As built" note under the slice: what was different from the plan, what you found, and the test counts.
- Do not add scope that is not in this plan. Do not drop a decision of the Decisions log.

## Concepts

- **Intake item.** One word that comes into Ladu from outside: `{ text, partOfSpeech?, meaning?: { lemma, sense }, context? }`. A pasted list gives only `text`. Step 4 (paste text) adds `context`, the sentence that the word came from. Step 5 (LLM) adds `partOfSpeech` and `meaning`. All intake steps send items to the same endpoints, so this step is the shared base of steps 4 to 7. There is no JSON paste for users (PL-5).
- **Hint.** A `partOfSpeech` or a `meaning` in an item is a **hint**, not an order. Ladu uses a hint only when the dictionary has it as a candidate (the same rule as M-7 for `POST /api/words`). Otherwise Ladu uses its best guess, with no error. So an outside source (a user, an LLM) can never store a meaning that the dictionary does not have. A meaning hint that Ladu uses makes the row `sure`.
- **Sense.** One numbered meaning of an English Wiktionary entry, with its translations (a set of `lexeme_translations` rows with the same `english_lemma`, `entry_order` and `sense_order`). English is the hub. "Haus" is in 4 senses of "house" (full lexicon).
- **Candidate.** A sense that a pasted word can have. Its **id** is the meaning key (M-2): `partOfSpeech|lemma|sense`. The id stays the same after a lexicon rebuild, and an LLM can answer with it (through a number, WI-25). Two senses with the same key (M-2: 26 senses) count as one candidate.
- **Sense group.** The candidates of one part of speech that give **the same first word in each target language**. The "house" senses of "Haus" give casa / maison / maja, so they are one group. The user chooses between groups, not between fine Wiktionary senses. A group has the meaning key of its first (best) sense as its id, and the words of that first sense.
- **Best guess.** The first group, in the order of `translate()`: first the senses where the pasted word is listed first, then the more frequent English word, then the Wiktionary order.
- **Confidence.** `sure` or `check`. Only a `check` row is marked on the meaning stage. The exact rule is measured in slice 3a-1 (OP-1).
- **Target languages.** The account languages minus the list language. The user can untick a language for the whole batch on stage 1. They are fixed after stage 1; a change on stage 1 calls `resolve` again (PL-11).
- **Complete, incomplete, not found.** A row is **complete** when its draft has 2 or more languages and no translation has a `lib/wordRules.ts` problem. It is **incomplete** when a translation misses a required field, a lookup failed, or fewer than 2 languages stay. It is **not found** when the dictionary has no sense for the word (in any part of speech, or in the fixed part of speech of the list).
- **Open row (PR 3b).** An incomplete or not-found row that is not completed and not dropped. The save waits until there is no open row (PL-20). Each open row can open in Add word in **list mode** (the **handoff**): Add word gives the word back to the list and saves nothing (PL-21). The checkbox "Dismiss the incomplete words" leaves all open rows out of the save.
- **Wizard.** A page with stages in a fixed order, one stage visible at a time, with Back and Next and a stepper at the top. The state of the whole wizard is kept in the browser (`localStorage`, key `ladu.intake.<user id>`, 7 days), so a reload or a second tab does not lose it. The server keeps no batch state (PL-9).
- **Concurrency limit.** At most N tasks run at the same time; the next task starts when one ends. The drafts endpoint looks up at most 4 rows at the same time (each row has up to 5 lookups, so at most 20 lookups). This protects Ekilex (the Estonian dictionary service) and the database from a burst of 250 lookups.
- **Request body limit.** Express reads a JSON body only up to a maximum size; the default is 100 kB (`backend/app.js:36`). A larger body gets 413 before the handler runs. A batch of 50 words with full verb conjugations in 5 languages can be larger, so the batch save route gets 1 MB (PL-10), as the practice sessions route does (`app.js:35`).

## Order of operations

The user's order (decided 2026-12-03), with the stage where each status is found.

| # | Stage (screen) | Ladu | User |
|---|---|---|---|
| 1 | **Paste** | Splits on commas and new lines, trims, keeps one copy of each word (search key), limit 50. | Pastes; picks the list language, "Auto" or one part of speech, and the target languages. "Find words" calls `resolve`. |
| 2 | **Part of speech** (only with "Auto") | The part of speech of the best guess for each row. A word with no sense: **not found** (on top). | Changes a part of speech (only the ones with candidates); gives a not-found word a part of speech by hand (all six), or drops a row. Next makes no call. |
| 3 | **Meaning** | The best guess in each row; `check` rows marked. | 3.1: picks another group in any row. "Check only (N)" filter. "Build words". |
| — | *(no screen)* | `drafts`: the forms in each language, `wordRules` → **incomplete**; matcher → **already have**. | — |
| 4 | **Summary** | Counts: new words (total and per part of speech), already have, incomplete, not found. Each group opens. | Skip or Add for "already have" (in PR 3b also Merge, resolved here). Sees "Same meaning as" rows. In PR 3b: completes or drops each open row. |
| 5 | **Save** (bottom of the summary) | `POST /api/words/batch`, one transaction. | Picks a tag (new, existing, none), "Add the tag to the words you already have", "Save N words" (PR 3b: disabled while a row is open). |
| 4.1 | **Add word, list mode** (PR 3b) | Fills the form from the row. Gives the word back to the list. Checks it for duplicates. | Completes the word and presses "Add to list". |

With a fixed part of speech, stage 2 is skipped, and the not-found rows are on top of stage 3.

## Facts from the code (checked on 2026-12-03)

### Dictionary

- `backend/services/dictionary/translate.ts`:
  - `TRANSLATE_PARTS_OF_SPEECH` (`:33`, the six parts of speech), `MAX_SENSES = 20` (`:37`), `TranslationWord` (`:39`), `senseId` (`:59`, private), `compareOrder` (`:63`, private).
  - `translate` (`:71`): **one** word and **one** part of speech. Query 1 (`:76`): the rows that list the word (reverse lookup on `language`, `part_of_speech`, `search_key`; from English on `english_search_key`). Query 2 (`:96`): all rows of those English entries. Query 3 (`:108`): the English frequency rank from `lexemes` (only for a list language that is not English). The sort key is built inline at `:126`: `[ownOrder, rank, entryOrder, senseOrder]`; the sort is at `:132`. The English word of a sense is `englishLemma` (`:124`). Ekilex is asked when no sense has an Estonian word (`:136`).
  - `ekilexEstonian` (`:146`, **private**): never throws; it answers `{ estonian: [...] }` or `{ unavailable: true }`.
  - `SenseKey` (`:158`), `senseWords` (`:288`; it asks Ekilex with `ekilexEstonian(key.englishLemma, 'English', partOfSpeech)` at `:310`).
  - A batch needs a set-based version (all words, all parts of speech in one query) and the sort key as an exported function, so that `translate` and `resolve` use the same order.
- `backend/services/dictionary/draft.ts`: `DraftPick` (`:14`), `DraftTranslation` (`:21`), `draft(partOfSpeech, picks)` (`:30`): one lookup per pick, all in parallel (`Promise.all`), `status: 'error'` for a failed lookup. No concurrency limit. A lookup case has the save shape `{ caseName, word }` (`services/dictionary/types.ts:12`).
- `backend/controllers/dictionaryController.ts`: `MAX_QUERY_LENGTH = 100` (`:13`), `MAX_PICKS` (`:163`), `draft` (`:174`; the pick check at `:176` to `:185`, inline). `module.exports` at `:193`.
- `backend/routes/dictionaryRoutes.js`: `POST /draft` (`:6`), GET routes (`:8` to `:13`). The GET patterns do not catch a POST, so `POST /intake/resolve` and `POST /intake/drafts` are safe anywhere in the file.
- `backend/services/dictionary/meaning.ts`: `MeaningExecutor` (`:22`), `MeaningKey` (`:26`), `inferMeanings` (`:132`, takes many items in one call), `fitsMeaning` (`:161`), `findSense` (`:166`, one query per key), `isPickedMeaning` (`:210`), `draftMeaning` (`:223`; M-7: a picked key is stored as `chosen` only when it is one of the inference winners and the dictionary has it), `meaningColumns` (`:242`), `meaningOf` (`:253`).
- Indexes on `lexeme_translations` (`backend/src/db/schema.ts:1041` to `:1047`): `(part_of_speech, english_search_key)` and `(language, part_of_speech, search_key)`. Both batch queries can use them with `= ANY(array)`.
- `backend/lib/lexicon/searchKey.ts:13`: `searchKey` = NFC, trim, lower case; accents stay.
- Measured on the local lexicon (frequent words, rank ≤ 3000): 17% to 18% of German, Spanish and French words have one sense; 16% to 19% have one English translation; 16% to 24% have 2 or more parts of speech (English 44%). Estonian: 45% one sense. Samples (`translate()` order): Haus → house "human abode"; Bank → bank "institution"; laufen → run "to move quickly"; schnell → adjective and adverb.
- **No concurrency library in the backend.** `p-limit` is in `node_modules` only as a dependency of admin and frontend tools (3.1.0), not in `backend/package.json`. Use a small own helper (slice 3a-2), not a new dependency.

### Words and tags

- `backend/controllers/wordController.ts`: `assertSavableWord` (`:711`, uses `wordProblem`), `setWord` (`:722`): part of speech check (`:723`), word rules (`:727`), the meaning shape check (`:730` to `:734`, 400 "Invalid meaning"), German noun capitals (`:737`, `capitalizeGermanNouns`), the tag ownership check (`:744` to `:755`, 403), `draftMeaning(db, …)` **outside** the transaction (`:757`), the transaction (`:762`) with `assertDemoRoom(tx, req.user, { words: 1 }, res)` (`:764`), and the word, translation, case and tag rows (`:766` to `:812`). It answers 200 with `fetchWordWithRelations` (`:818`). `wordController.ts` requires `tagController.ts` (`:30`), so `tagController.ts` must never require `wordController.ts`.
- `backend/lib/wordRules.ts`: `translationProblems` (`:41`, the problems of one translation `{ language, cases }`), `wordProblems` (`:78`, adds "Please add 2 or more translations" and repeated languages), `wordProblem` (`:93`), `assertValidWord` (`:97`, throws `HttpError` 400).
- `backend/lib/demo.ts`: `assertDemoVisibility` (`:73`, a demo may use only `Private`), `assertDemoRoom(tx, user, { words, tags }, res)` (`:92`; locks the user row; 403 `demo_word_limit` / `demo_tag_limit`). Call it once, inside the transaction, with the batch totals.
- `backend/lib/httpError.ts`: `HttpError(status, message)` and `withStatus(res)`. The error middleware sends `{ message, code? }` only (`middleware/errorMiddleware.js:34`). A body that is too large gets the body parser's 4xx with a generic message (`:17`).
- `backend/controllers/tagController.ts`: `createTag` (`:1041`): label trimmed and required (400 "Please specify label for tag"), visibility in `Public`, `Private`, `Friends-Only` (400 "Invalid visibility status"), `assertDemoVisibility` (`:1051`), label pre-check `labelAlreadyUsedByAuthor` (`:1026`, **case-insensitive**, per author) → **409 "You already have a tag with this label."** (`:1054`), `assertDemoRoom(tx, …, { tags: 1 })` (`:1074`), and `rethrowAsLabelConflict` (`:1017`) for the race (unique index `tags_author_label_unique`). Both helpers are **private**. `module.exports` at `:1169`.
- The merge queue rows of a clone are written in `cloneTagForUser` (`tagController.ts:628`), at `:681`: `tx.insert(mergeQueue).values([{ userId, wordId: <new copy>, otherWordId: <own word>, sourceTagId: <new tag id or null> }])`. Not in `services/words/cloneReview.ts` (that file has the choice types and `planClone`). The skipped own words are linked with `onConflictDoNothing()` (`:690`).
- `backend/services/words/matcher.ts`: `MatchDraft` (`:80`, `{ partOfSpeech, translations, meaning }`), `MatchOptions.excludeWordIds` (`:100`), `findCandidates` (`:107`, one query for a batch of drafts), `byMatchOrder` (`:201`), `findMatches(executor, userId, drafts, options)` (`:212`; answers `matches` and `conflicts` per draft, best first).
- `backend/controllers/wordMatchController.ts`: `MAX_MATCHES = 5` (`:18`), `toResponse` (`:29`, private; the answer shape `{ word: { id, partOfSpeech, forms, meaning }, strength, matchedLanguages }`), `findWordMatches` (`:46`; computes the draft meaning with `draftMeaning` and then calls `findMatches`).
- `backend/routes/wordRoutes.js`: `POST /` (`:28`), `POST /matches` (`:30`), `POST /merge` (`:32`), `POST /:id/clone` (`:34`). There is no `POST /:id`, so `POST /batch` does not collide with a route.
- `backend/app.js`: `app.use('/api/practice/sessions', express.json({ limit: '1mb' }))` (`:35`), then the global `express.json()` (`:36`, 100 kB). A parser that is registered first wins (body-parser skips a parsed body). `/api/words` (`:63`), `/api/dictionary` (`:72`).
- `req.user.languages` is loaded by `protect` (`middleware/authMiddleware.ts:20`).

### Frontend

- `frontend/src/features/autocomplete/types.ts:106`: `WordDraft { partOfSpeech, translations: DraftTranslation[], meaning? }`.
- `frontend/src/features/words/pages/AddWordPage.tsx`: `draft` state (`:35`), `handleDraft` (`:55`), the meaning is sent with the save (`:63`), `initialDraft={draft}` (`:102`). The route API is `getRouteApi('/_protected/addWord/{-$partOfSpeech}')` (`:21`).
- `frontend/src/app/router.tsx`: `addWordRoute` (`:205`, path `/addWord/{-$partOfSpeech}`, no `validateSearch`), `mergeRoute` with `validateSearch` (`:219`; a pattern to copy), `mergeQueueRoute` (`:234`, path `/merge-queue` at `:236`, `sourceTag`), the protected children list (`:328`).
- `frontend/src/features/words/mergeQueueProgress.ts`: the `localStorage` pattern: `MAX_AGE_MS` 7 days (`:11`), `storageKey` (`:21`), `read` (`:23`, ignores old or broken data), `write` (`:33`, catches a full storage), `useQueueProgress` (`:46`).
- `frontend/src/features/words/start-from-word/StartFromWord.tsx`: the "Start from a word" header (`:136` to `:145`, title and hint), `REMEMBERED_LANGUAGE_KEY = 'ladu.startFromWord.language'` with load and save helpers (`:52` to `:68`; a pattern for "last list language"). `WordForm.tsx:178` renders it only at the create-mode part-of-speech gate.
- `frontend/src/features/words/start-from-word/SenseTypeAhead.tsx`: the sense line text (`:36`, `english — sense`, or only `sense` from English) and the flags (`FlagIcon`, `:114`).
- `frontend/src/features/tags/hooks.ts`: `useTags` (`:68`), `useCreateTag` (`:139`).
- `frontend/src/features/tags/components/TagCombobox.tsx`: `mode="add"` lists only own tags as pickable, and offers a quick "Create new tag" row that **writes the tag at once** (`:139`). `KeepTagSection.tsx` has the visibility radios (props `:15`; `canChooseVisibility` false for a demo). `components/common/StickyFooter.tsx:8`. `features/tags/pages/CloneReviewPage.tsx` uses both (`:144`, `:201`) and `useIsDemo` (`features/demo/hooks`).
- `frontend/src/features/words/review/search.ts:164`: `accountLanguageOrder(userLanguages)`. `frontend/src/stores/authStore.ts`: the user has `id` and `languages`.
- API client pattern: `features/autocomplete/api.ts` (thin functions over `apiClient`), hooks in `hooks.ts`. MSW handlers: `frontend/src/test/msw/` (`handlers.ts` registers them; an unhandled request fails a test).

### Tests and e2e

- `backend/tests/dictionary.test.js`: loads lexicon fixtures with `loadLexiconFile(pool, file)` (`:13`, `:41`), the translations fixture at `:708`. Ekilex is faked by replacing `global.fetch` (`fakeMeaningSearch`, `:715`; restore it after each test).
- `backend/tests/wordMatches.test.js` (matcher), `tests/words.test.js` (setWord), `tests/demoCaps.test.js`, `tests/tags.test.js`, `tests/tagCloneReview.test.js` (link and queue patterns).
- e2e: the webServer command loads the committed lexicon fixtures with `--if-empty` (`e2e/playwright.config.ts:93` to `:96`): CI gets the fixtures; a local e2e database keeps the full lexicon. The translations fixture (`backend/scripts/lexicon/fixtures/translations-en-fixture.jsonl`, 346 lines) **has** "house" (8 senses) and "bank" (12 senses), but its groups and labels differ from the full lexicon.
- **No e2e spec seeds `lexeme_translations` rows today.** `meaning-key.spec.ts` reads the sense labels from the page instead (its header, `:10` to `:13`). Slice 3a-6 adds the first seed helper.
- e2e helpers: `registerAndVerify`, `signIn`, `createNoun(request, token, english, german)` (`e2e/fixtures/practice.ts:85`), `deleteUsersByEmail`, `closePool` (`e2e/fixtures/db.ts`).
- Required noun fields (`lib/wordRulesData.json`): English `singularEN`; German `genderDE` (der/die/das) and `singularNominativDE`; Spanish `genderES` and `singularES`.

### Corrections to the brainstorm notes

1. The queue insert to reuse is in `tagController.ts:681` (`cloneTagForUser`), not in `services/words/cloneReview.ts`.
2. `meaning-key.spec.ts` does not seed its own `lexeme_translations` rows. The e2e spec of 3a-6 is the first that does (Review log 4).
3. The e2e translations fixture has "house" and "bank"; the reason to seed is that a local e2e run keeps the full lexicon, so the groups differ (Review log 4).
4. `setWord` checks the rules with `wordProblem` (`assertSavableWord`, `:711`), not `assertValidWord`. Both give the same first problem.
5. `draftMeaning` runs outside the transaction in `setWord` today (`:757`). `createWordInTx` runs it with `tx`. The result is the same.
6. `labelAlreadyUsedByAuthor` and `rethrowAsLabelConflict` are private in `tagController.ts`; slice 3a-3 exports them.
7. `toResponse` of the matcher answer is private in `wordMatchController.ts`; slice 3a-2 moves it to `matcher.ts` so that two controllers share it.
8. The Estonian locale folder is `ee`, not `et`.

## API

All three routes need a signed-in user (`protect`). Shared limits: 1 to 50 items; `text` 1 to 100 characters after trim; `context` up to 500 characters; `partOfSpeech` is one of the six; `meaning` has the shape of `isPickedMeaning`.

### `POST /api/dictionary/intake/resolve` (reads only)

```
body   { language, targetLanguages: [<language>], items: [IntakeItem] }
answer { items: [{
           text,                                   // trimmed, as sent
           status: 'found' | 'not-found',
           partsOfSpeech: [<part of speech>],      // the ones with a candidate, best first
           partOfSpeech,                           // the hint when it has candidates, else the best; null when not found (or the hint)
           groups: [{
             id,                                   // the meaning key of the first sense: 'Noun|house|human abode'
             partOfSpeech, lemma, sense,           // of the first sense
             senseCount,                           // senses in the group ("+N similar senses" = senseCount - 1)
             source: { word, gender? },            // the dictionary spelling of the pasted word in the first sense (PL-13)
             words: { <target language>: [{ word, gender? }] },   // the words of the first sense; [] when it has none
             ekilexNeeded?: true }],               // Estonian is a target and the group has no Estonian word
           chosen,                                 // a group id: the group of the meaning hint when it is a candidate, else the best; null when not found
           confidence: 'sure' | 'check',           // for `partOfSpeech`
           confidenceByPartOfSpeech: { <part of speech>: 'sure' | 'check' } }] }
```

- `groups` holds the groups of **every** part of speech of the word, in `translate()` order inside each part of speech. A part-of-speech change on stage 2 needs no new request; `confidenceByPartOfSpeech` gives the mark for the new part of speech (Review log 10).
- English as a target language: the word is the group's `lemma` (as `translate.ts:124`). English as the list language: `source.word` is the lemma.
- A meaning hint is a candidate when a group of the hinted (or chosen) part of speech contains a sense with that key. `chosen` is then that group, and `confidence` is `sure`.
- No Ekilex call here (PL-7). `context` is accepted and not used in step 3.
- 400 "Invalid intake request": a bad shape; an unknown `language`; `targetLanguages` empty, with an unknown language, a language that is not in `req.user.languages`, a repeated language, or the list language; 0 or more than 50 items; a bad item.

### `POST /api/dictionary/intake/drafts` (reads only)

```
body   { items: [{ partOfSpeech, meaning?: { lemma, sense }, picks: [{ language, word, gender? }], ekilexFor?: 'Estonian' }] }
answer { items: [{
           translations: [DraftTranslation],       // the draft() shape, one per pick (+ the Ekilex one)
           problems: { <language>: [string] },     // translationProblems, per translation; '_word' for word-level problems
           complete: boolean,                      // no problem and 2 or more translations
           matches: [WordMatch] }] }               // the POST /api/words/matches shape, at most 5, best first
```

- The client builds `picks` from the chosen group: the source word (`group.source`, dictionary spelling) and the first word (with gender) of each ticked target language that has one. A not-found row is not sent.
- `ekilexFor: 'Estonian'` (only with `meaning`): the server first asks Ekilex for the Estonian words of the meaning (`ekilexEstonian(meaning.lemma, 'English', partOfSpeech)`) and adds the first one as a pick. Ekilex unavailable: an Estonian translation with `status: 'error'`, so the row is incomplete. Ekilex has no word: no Estonian translation (OP-3).
- At most 4 items are looked up at the same time.
- The meaning of each draft is computed once for the batch (M-7 rule), then the matcher runs **once** for the whole batch (`findMatches`).
- Errors: 400 "Invalid intake request" (bad shape, 0 or more than 50 items, picks as `POST /draft`). One failed lookup gives that translation `status: 'error'` and the row is incomplete; the other rows do not change. A matcher failure gives 500 (the client shows "Could not check your words" and Retry).

### `POST /api/words/batch` (writes; body limit 1 MB)

```
body   { tag?: { id } | { label, visibility },
         linkMatches?: boolean,
         items: [{ partOfSpeech, translations, meaning?, decision: 'add' | 'skip' }] }    // PR 3b adds clue?, and 'merge' (with mergeWith and merge choices)
answer { saved: [{ index, wordId }], skipped: number, linkedCount: number, tag: { id, label } | null }   // + mergedCount in PR 3b
```

One transaction, in this order:
1. `assertDemoRoom(tx, user, { words: <add count>, tags: <1 for a new tag, else 0> }, res)`.
2. The tag: an existing tag must be the user's own (else 403 "User not authorized to apply one or more of these tags", nothing written). A new tag: the rules of `createTag` (label trimmed and required; visibility; `assertDemoVisibility`; label used → 409 "You already have a tag with this label."; the race → `rethrowAsLabelConflict`).
3. With `linkMatches` and a tag: the matcher runs again for the `skip` items (as FC-15), **before** the inserts, so it can never find a word of this batch. The best own match of each `skip` item is linked to the tag (`onConflictDoNothing`, one link for each own word).
4. `createWordInTx` for each `add` item, in order: German capitals, word rules (400 `Item <index>: <problem>`), `draftMeaning(tx, …)` (`chosen` only when it fits, M-7), the word, translation and case rows, and the tag link.

- 400 "Invalid batch request": a bad shape, 0 or more than 50 items, an unknown decision, a bad `tag` or `linkMatches`. 400 "Invalid meaning" as `POST /api/words`. Any invalid `add` item: 400 `Item <index>: <first problem>`, nothing written. 403 demo codes as today. The client sends only complete rows as `add`.

## Slices

### PR 3a: paste, review, save

The branch is `word-intake-3a-paste-list`, made by the user from `main`.

#### Slice 3a-1: Resolve a batch (backend)

**Overview for the user (say this first).** This slice adds the first intake endpoint, `POST /api/dictionary/intake/resolve`. Nothing in the app uses it yet. For each pasted word, it answers the parts of speech, the sense groups, the best guess and the confidence. Explain the intake item and the hint (and why a hint is checked: an LLM or a user cannot store a meaning that the dictionary does not have). Explain the sense group: the user chooses between groups with different target words, not between fine Wiktionary senses. Explain "set-based": two or three queries for all 50 words, not 50 calls of `translate()`. Explain that `translate()` and `resolve` share one sort function, so the order is the same in "Start from a word" and in the paste. At the start, present OP-1 and say that this slice measures it.

**Files.**
1. `backend/services/dictionary/translate.ts`: export the sort rule with no change of behaviour:
   ```ts
   /** The sort key of a sense (see the file header): own word order, English frequency rank, entry, sense. */
   export function senseSortKey(ownOrder: number, rank: number | undefined, entryOrder: number, senseOrder: number): number[];
   export function compareOrder(a: number[], b: number[]): number;   // now exported
   ```
   `translate` uses `senseSortKey` at `:126`. Also export `ekilexEstonian` (used in slice 3a-2; export it now, it is one word).
2. New `backend/services/intake/types.ts` (header comment: the contract of steps 3 to 7, WI-30):
   ```ts
   export const MAX_INTAKE_ITEMS = 50;
   export const MAX_TEXT_LENGTH = 100;
   export const MAX_CONTEXT_LENGTH = 500;
   export interface IntakeItem { text: string; partOfSpeech?: string; meaning?: MeaningKey; context?: string }
   /** null for any problem; the caller answers 400 "Invalid intake request". Trims `text`. */
   export function parseIntakeItems(value: unknown): IntakeItem[] | null;
   /** The list language and the target languages (see API). */
   export function parseLanguages(language: unknown, targets: unknown, accountLanguages: string[]): { language: Language; targetLanguages: Language[] } | null;
   export interface SenseGroup { id: string; partOfSpeech: string; lemma: string; sense: string; senseCount: number;
       source: TranslationWord; words: Partial<Record<Language, TranslationWord[]>>; ekilexNeeded?: true }
   export interface ResolvedItem { text: string; status: 'found' | 'not-found'; partsOfSpeech: string[]; partOfSpeech: string | null;
       groups: SenseGroup[]; chosen: string | null; confidence: 'sure' | 'check'; confidenceByPartOfSpeech: Record<string, 'sure' | 'check'> }
   export const meaningId = (partOfSpeech: string, lemma: string, sense: string) => `${partOfSpeech}|${lemma}|${sense}`;
   ```
3. New `backend/services/intake/resolve.ts`:
   ```ts
   export async function resolveItems(language: Language, targetLanguages: Language[], items: IntakeItem[]): Promise<ResolvedItem[]>;
   export function confidenceOf(groups: SenseGroup[], firstListed: Set<string>): 'sure' | 'check';   // the OP-1 rule, in one place
   ```
   - Query 1: the rows that list the pasted words, all parts of speech at once: `language = L AND search_key = ANY($keys)` (English list: `english_search_key = ANY($keys)`). Keep `word`, `gender` and `word_order` of the pasted word in each sense (for `source` and for OP-1 rule (a)).
   - Query 2: every row of those senses in the target languages: `part_of_speech = ANY(...) AND english_search_key = ANY(...) AND language = ANY($targets)`, ordered by entry, sense, word order. Keep only the senses of query 1 (by `senseId` and part of speech).
   - Query 3: one `lexemes` query for the English ranks (as `translate.ts:108`, only when the list language is not English) **and** the rank of each pasted word in the list language for each part of speech (for the part-of-speech order). Ranks are `min(frequency_rank)` per key.
   - Per word and part of speech: sort the senses with `senseSortKey`; merge senses with the same meaning key (M-2); build groups: a sense joins the first earlier group whose first sense has the same first word in every target language where **both** have a word, and at least one such language; else it starts a new group (Review log 9). The group takes the id, label, `source` and `words` of its first sense. `ekilexNeeded` when Estonian is a target and `words.Estonian` is empty.
   - Parts of speech, best first: the pasted word's rank in the list language (unranked last), then more senses, then the order of `TRANSLATE_PARTS_OF_SPEECH`. Hints: as the API section says. Not found: no row in query 1.
   - Until OP-1 closes, implement rule (a) in `confidenceOf`.
4. New `backend/controllers/intakeController.ts`: `resolveIntake` (validate with `parseLanguages` and `parseIntakeItems`; 400 "Invalid intake request"; answer `{ items }`).
5. `backend/routes/dictionaryRoutes.js`: `router.post('/intake/resolve', protect, resolveIntake)` next to `POST /draft`.

**Close OP-1 (measurement).** Write a one-off script in the session scratchpad (not in the repository) that calls `resolveItems` on the dev database for 3 lists of about 30 frequent words: German, Spanish, Estonian (`SELECT DISTINCT lemma FROM lexemes WHERE language = $1 AND frequency_rank IS NOT NULL ORDER BY …`; check during the slice that Estonian rows have a rank; if not, pick 30 common Estonian words by hand and say so). Account languages: all five. For each rule option, report the share of `check` rows, and list 5 sample rows of each list with their groups. Present the numbers to the user, ask for the rule, record it in the Review log, and set `confidenceOf`.

**Tests (backend integration, new `backend/tests/intakeResolve.test.js`; load the translation fixture and the lexicon fixtures as `dictionary.test.js` does; one user with English, German, Spanish, French, Estonian).**
- One sense: a word with one sense gives one group, `sure`.
- Groups that join: "Haus" (German list) gives one group for the "human abode" senses with the same first words; `senseCount` counts them; `source` is `{ word: 'Haus', gender }`.
- A real choice: "Bank" gives 2 or more groups ("institution" first), `check` under the chosen rule.
- Two parts of speech: a fixture word with two parts of speech (check during the slice: "schnell" is in the fixture, else pick one and say so) gives both in `partsOfSpeech` and groups of both; `confidenceByPartOfSpeech` has both.
- A hint that is a candidate: `partOfSpeech` and `meaning` hints are used, `sure`. A hint that is not a candidate: the best guess, no error.
- Not found: an invented word gives `not-found`, no groups, `chosen: null`.
- English as the list language: "house" gives groups; `source.word` is "house".
- The pasted spelling "haus" gives `source.word` "Haus" (PL-13).
- 400s: 51 items; empty text after trim; text of 101 characters; context of 501 characters; the list language in `targetLanguages`; a target language that is not an account language; an unknown part of speech in an item; 401 with no token.
- The existing `translate` tests in `dictionary.test.js` stay green with no change.

**Done check.** In `backend/`: `npx vitest run tests/intakeResolve.test.js tests/dictionary.test.js`, `npx tsc --noEmit`, `npm run lint`, then `npm test`.

**Docs.** `.context/features/autocomplete.md` §1 Routes: add `POST /intake/resolve` (one line; contract in `features/word-intake.md` after 3a-6). Add the code map line for `services/intake/`.

**Suggested commit message.**
```
Added POST /api/dictionary/intake/resolve (services/intake/resolve.ts): for up to 50 pasted words in one language, it answers the parts of speech, the sense groups (senses with the same first word in each target language), the best guess in the order of translate() and a confidence (sure or check). Three queries for the whole batch, no Ekilex call. A part of speech or meaning hint is used only when it is a candidate. translate.ts now exports its sort key, so both use the same order. Word intake step 3a, slice 1.
```

**As built (2026-12-03).** As planned, with these differences:
- OP-1 is closed with a new rule (d), not (a) (Review log 11). `confidenceOf` has a third argument: the English frequency rank of a group.
- A sense with no word in any target language gives no group, unless the word has no other sense (Review log 12).
- `translate.ts` also exports `senseId`.
- No fixture word has two parts of speech, so those tests (and the `check` tests) insert invented rows and ranks.
- Measured on the dev database: the 50 most frequent German words resolve in 130 ms; the answer is 132 kB. Groups of the chosen part of speech: median 2 to 4, 90th percentile 3 to 11, most 25.
- Tests: `intakeResolve.test.js` 25; backend suite 3246 passed.

#### Slice 3a-2: Drafts with forms, rules and matches (backend)

**Overview for the user (say this first).** This slice adds the second endpoint, `POST /api/dictionary/intake/drafts`. For the chosen meaning of each row, Ladu looks up the forms in each language with the same lookup chain as "Start from a word", checks the required fields, and asks the matcher once for the whole batch. The answer tells which rows are complete and which words the user already has. Explain the concurrency limit (at most 4 rows at the same time, so at most 20 lookups) and why the backend gets a small own helper and not `p-limit` (it is not a backend dependency; versions 4 and later load only with `import`, and the backend uses `require`). Explain the Ekilex step for Estonian. At the start, present OP-3.

**Files.**
1. New `backend/lib/mapLimit.ts`:
   ```ts
   /** Runs fn on each item, at most `limit` at the same time. The results keep the order of `items`. A rejection rejects the whole call. */
   export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]>;
   ```
2. `backend/services/dictionary/draft.ts`: move the pick check of `dictionaryController.ts:176` to `:185` into an exported `isValidPicks(partOfSpeech, picks): boolean` (no behaviour change); `draft` controller uses it.
3. `backend/services/dictionary/meaning.ts`: add a batch form of `draftMeaning`, with the same rule:
   ```ts
   /** draftMeaning for many drafts: one inferMeanings call, then findSense only for the picked keys that fit. */
   export async function draftMeanings(executor: MeaningExecutor, drafts: { partOfSpeech: string; translations: …; picked?: MeaningKey }[]): Promise<ReturnType<typeof meaningColumns>[]>;
   ```
   `draftMeaning` becomes `draftMeanings` with one item. Existing tests stay green.
4. `backend/services/words/matcher.ts`: move `toResponse` and `MAX_MATCHES` from `wordMatchController.ts` (`:18`, `:29`) and export them as `toMatchResponse` and `MAX_MATCHES`; `wordMatchController.ts` imports them.
5. New `backend/services/intake/drafts.ts`:
   ```ts
   export interface DraftRequestItem { partOfSpeech: string; meaning?: MeaningKey; picks: DraftPick[]; ekilexFor?: 'Estonian' }
   export interface DraftedItem { translations: DraftTranslation[]; problems: Record<string, string[]>; complete: boolean; matches: MatchResponse[] }
   export async function buildDrafts(userId: string, items: DraftRequestItem[]): Promise<DraftedItem[]>;
   export const DRAFT_CONCURRENCY = 4;
   ```
   - Per row, with `mapLimit(items, DRAFT_CONCURRENCY, …)`: the Ekilex step (see API), then `draft(partOfSpeech, picks)`.
   - Problems: `translationProblems(partOfSpeech, { language, cases })` for each translation with cases; a translation with `status: 'error'` or `'not-found'` has the problem "lookup failed" or "not found"; the word-level problems of `wordProblems` (fewer than 2, a repeated language) go under `_word`. `complete` = no problem at all.
   - Meanings: `draftMeanings(db, rows)` once. Then `findMatches(db, userId, drafts)` once (only the rows with 1 or more filled translations), and `toMatchResponse` on the first `MAX_MATCHES`.
6. `backend/controllers/intakeController.ts`: `draftIntake` (1 to 50 items; `isValidPicks` per item; `meaning` with `isPickedMeaning`; `ekilexFor` only `'Estonian'` and only with `meaning`; 400 "Invalid intake request").
7. `backend/routes/dictionaryRoutes.js`: `router.post('/intake/drafts', protect, draftIntake)`.

**Check during slice 3a-2.** A "Start from a word" draft saves its lookup cases as they are (the form engine adds no required field of its own, for example a noun gender from the pick). Compare the cases that `draft()` answers for a German noun with a gender pick (`genderDE` present?) with what Add word saves. If a field is added only by the form, tell the user before you build on it.

**Tests (backend integration, new `backend/tests/intakeDrafts.test.js`; fixtures as in 3a-1; Ekilex faked through `global.fetch` as `dictionary.test.js:715`; restore `fetch` after each test).**
- Complete: a German noun with an English and a Spanish pick from the fixture → `complete: true`, no problems.
- Incomplete: a pick whose lookup misses a required field (an invented German noun with no gender) → that language has a problem, `complete: false`.
- A failed lookup: a stubbed adapter error (use `mockModuleFactory` on `../services/dictionary/registry` to make one adapter throw) → that translation `status: 'error'`, the row is incomplete, the other rows are complete.
- Ekilex: `ekilexFor: 'Estonian'` with a faked meaning search → an Estonian translation is added; Ekilex down → Estonian `status: 'error'`.
- A match: the user has "dog / Hund"; a row "dog / Hund / perro" → `matches[0].strength` is `strong` or `meaning`, with the `POST /api/words/matches` shape.
- One matcher query for the batch: two rows that both match → both have matches (one call; no spy needed).
- 400s: 51 items; a repeated pick language; `ekilexFor` without `meaning`; 401.
- `tests/mapLimit.test.ts` (unit, `backend/tests/unit/`): the result order; never more than `limit` running at the same time; a rejection rejects.
- `tests/wordMatches.test.js` stays green with no change.

**Done check.** In `backend/`: `npx vitest run tests/intakeDrafts.test.js tests/wordMatches.test.js tests/wordMeaning.test.js`, `npx tsc --noEmit`, `npm run lint`, then `npm test`.

**Docs.** `autocomplete.md` §1: add `POST /intake/drafts`.

**Suggested commit message.**
```
Added POST /api/dictionary/intake/drafts (services/intake/drafts.ts): for the chosen meaning of each row it looks up the forms in each language with the lookup chain of "Start from a word", at most 4 rows at the same time (lib/mapLimit.ts), asks Ekilex for the Estonian word when the sense has none, checks the required fields (wordRules) and runs the matcher once for the batch. One failed lookup makes only its row incomplete. The matcher answer shape and a batch form of draftMeaning are now shared. Word intake step 3a, slice 2.
```

**As built (2026-12-03).** As planned, with these differences:
- The check of the slice: the form adds no required field. But the form saves some values differently from the raw lookup (Review log 16; the work is in slice 3a-6).
- `types.ts` has `parseDraftItems`. `ekilexFor` is also refused when a pick already is Estonian.
- `draft.ts` also exports `cleanPicks` and `MAX_PICKS`; `wordRules.ts` exports `MIN_TRANSLATIONS`.
- The `mapLimit` test is `tests/unit/mapLimit.test.js` (the other unit tests are `.js`; a `.ts` test fails the type check).
- A lookup with status `partial` (a rule-based guess, for example a Spanish noun with no entry) counts as complete when its required fields are there, as in Add word.
- Measured on 50 words per list language (English, German, Spanish, French; no Estonian): 86% to 96% of rows complete, 74 to 126 ms, answer 82 to 110 kB. Most incomplete rows have a target word with no dictionary entry, often a phrase ("de bonne heure", "ojalá (que/y)").
- Tests: `intakeDrafts.test.js` 17, `mapLimit.test.js` 2; backend suite 3265 passed.

#### Slice 3a-3: Batch save (backend)

**Overview for the user (say this first).** This slice adds `POST /api/words/batch`: one request saves many words with one tag, in one transaction. First, the body of `setWord` moves into a shared function `createWordInTx`, so the single save and the batch save follow the same rules (German capitals, word rules, the meaning check, the rows). The existing `setWord` tests must stay green with no change; that proves the move changed nothing. Explain the request body limit (Review log 3) and the demo cap with the batch totals. Explain why the matcher for the skipped rows runs before the inserts. At the start, present OP-2.

**Files.**
1. New `backend/services/words/create.ts`:
   ```ts
   export interface NewWordInput { partOfSpeech: string; translations: TranslationInput[]; clue?: string | null; meaning?: MeaningKey; tagIds?: string[] }
   /** One word with its translations, cases and tag links, inside the caller's transaction. Throws HttpError 400 for a word-rule problem. The caller checks tag ownership and the demo cap. */
   export async function createWordInTx(tx: MeaningExecutor, userId: string, input: NewWordInput): Promise<string>;
   ```
   It applies `capitalizeGermanNouns`, `assertValidWord`, `draftMeaning(tx, …)`, then the inserts of `wordController.ts:766` to `:812`.
2. `backend/controllers/wordController.ts` `setWord`: keep the part of speech check, `assertSavableWord`, the meaning shape check and the tag ownership check; then one transaction with `assertDemoRoom(tx, req.user, { words: 1 }, res)` and `createWordInTx` (`.catch(withStatus(res))`). Same answers.
3. `backend/controllers/tagController.ts`: export `labelAlreadyUsedByAuthor` and `rethrowAsLabelConflict`. Do not require `wordController.ts` from it.
4. `backend/controllers/intakeController.ts`: `saveWordBatch`, as the API section says. Use `isUuid` for `tag.id`; the visibility values of `createTag`; `draftMeanings` and `findMatches(tx, …)` for the `skip` items when `linkMatches` is on and there is a tag; then `createWordInTx` for each `add` item with `tagIds: tag ? [tag.id] : []`. Wrap an `HttpError` from item `i` as 400 `Item <i>: <message>`.
5. `backend/routes/wordRoutes.js`: `router.post('/batch', protect, saveWordBatch)` next to `POST /`.
6. `backend/app.js`: `app.use('/api/words/batch', express.json({ limit: '1mb' }))` next to `:35`, before the global parser, with a comment (50 words × 5 languages of verb forms can pass 100 kB; Review log 3).

**Check during slice 3a-3.** Time one batch of 50 verbs with 5 languages on the dev database (create and delete a throw-away user in the script, as `backend/scripts/bench-exercises.ts` does; run it from the scratchpad). Report the time. If it is more than 2 seconds, tell the user before you continue (an option is to compute the meanings with `draftMeanings` before the transaction).

**Tests (backend integration, new `backend/tests/wordBatch.test.js`).**
- New tag: two `add` items and `{ label, visibility: 'Private' }` → 2 words, the tag has both, answer `saved` with indexes and word ids.
- Existing own tag: the words are linked.
- Another user's tag: 403, nothing written (word count unchanged).
- No tag: words saved, `tag: null`.
- New tag with a label that the user already has (other case): 409 "You already have a tag with this label.", nothing written.
- Demo cap: a demo with room for 1 word sends 2 → 403 `demo_word_limit`, nothing written; a demo sends a Public new tag → 403 `demo_restricted`.
- One invalid item (the second has no German gender) → 400 `Item 1: …`, nothing written.
- `linkMatches`: a `skip` item that matches an own word → the own word is on the new tag, `linkedCount: 1`; with `linkMatches: false` → not linked.
- Meaning: a fitting `meaning` is stored as `chosen`; a meaning that does not fit is stored as inferred.
- Body larger than 100 kB (50 verbs with many cases) → 200, not 413.
- 400 "Invalid batch request": 0 items; 51 items; an unknown decision; `decision: 'merge'` (not in PR 3a).
- `tests/words.test.js` and `tests/demoCaps.test.js` stay green with **no change**.

**Done check.** In `backend/`: `npx vitest run tests/wordBatch.test.js tests/words.test.js tests/demoCaps.test.js tests/tags.test.js`, `npx tsc --noEmit`, `npm run lint`, then `npm test`.

**Docs.** None in features yet (slice 3a-6). Add a comment in `create.ts` that names both callers.

**Suggested commit message.**
```
Added POST /api/words/batch: one transaction saves up to 50 words with one tag (new, existing own, or none), checks the demo cap with the batch totals, and can add the tag to the user's own matching words of the skipped rows. Moved the body of setWord into services/words/create.ts (createWordInTx), so a single save and a batch save follow the same rules; the setWord tests did not change. The batch route reads bodies up to 1 MB. Word intake step 3a, slice 3.
```

**As built (2026-12-03).** As planned, with these differences:
- `createWordInTx` checks the word rules first and then capitalizes (as `setWord` did).
- The body parser of the batch is `parseBatch` in `services/intake/types.ts`. A `skip` row must have the shape that the matcher reads.
- The tag rules of a new tag answer with the messages of `POST /api/tags`; "Invalid batch request" is for a wrong shape only.
- `linkedCount` counts the words that get the tag now: a word that already has it does not count.
- Shared and moved: `TAG_VISIBILITIES` (tagController), `isMatchTranslations` (matcher).
- Timing on the dev database (rolled back): 50 verbs in 5 languages (374 kB, 6961 cases) in 350 to 430 ms. No change needed.
- Tests: `wordBatch.test.js` 23; `words.test.js` and `demoCaps.test.js` unchanged and green; backend suite 3288 passed.

#### Slice 3a-4: The page, the paste stage and the part-of-speech stage (frontend)

**Overview for the user (say this first).** This slice adds the new page `/add-words` with the wizard frame (stepper, Back and Next) and its first two stages, and a "Paste a list" link on Add word next to "Start from a word". Explain the wizard and why its state lives in the browser and not on the server (PL-9: no database table, no stored pasted text, nothing to clean up). Explain the one reducer: every change of the wizard goes through one function, so the storage and the tests see one shape. Explain the 7-day expiry and why the key contains the user id. Show the English strings first.

**Files.**
1. `frontend/src/features/intake/parseList.ts`:
   ```ts
   export const MAX_LIST_ITEMS = 50;
   /** Splits on commas and new lines, trims, drops empty parts, keeps the first copy of each search key (NFC, trim, lower case, as backend searchKey). */
   export function parseList(text: string): { words: string[]; overLimit: number };   // words: at most 50; overLimit: how many more
   ```
2. `frontend/src/features/intake/types.ts`: the API types (mirror of the backend types) and the state types.
3. `frontend/src/features/intake/intakeState.ts`:
   ```ts
   export type Stage = 'paste' | 'partOfSpeech' | 'meaning' | 'summary' | 'todo';
   export interface IntakeRow { id: string; text: string; version: number; draftedVersion?: number; dropped?: boolean;
       resolved?: ResolvedItem; partOfSpeech?: string; chosen?: string; drafted?: DraftedItem; decision?: 'add' | 'skip' | 'merge'; done?: boolean }
   export interface IntakeState { v: 1; stage: Stage; text: string; language: string; listPartOfSpeech: 'Auto' | string;
       targetLanguages: string[]; rows: IntakeRow[]; savedAt: number }
   export function intakeReducer(state: IntakeState, action: IntakeAction): IntakeState;
   export const storageKey = (userId: string) => `ladu.intake.${userId}`;
   export function read(key: string): IntakeState | null;    // null: missing, older than 7 days, or not v: 1
   export function write(key: string, state: IntakeState | null): void;
   export function useIntakeState(userId: string): [IntakeState, (action: IntakeAction) => void];
   ```
   - Every change of a row's part of speech or chosen group adds 1 to `version`.
   - Actions in this slice: `setText`, `setLanguage`, `setListPartOfSpeech`, `toggleTarget`, `resolved` (applies the answer; keeps the part of speech and choice of a row whose search key and chosen group id still exist, else the best guess, PL-11), `setPartOfSpeech`, `drop`, `goTo`, `reset`.
   - Copy the pattern of `mergeQueueProgress.ts` (`read`, `write`, `try`/`catch`).
4. `frontend/src/features/intake/api.ts` and `hooks.ts`: `resolveIntake(body)`, `useResolveIntake()` (a mutation; no cache).
5. `frontend/src/features/intake/pages/AddWordsPage.tsx`: the header (back link to `/addWord`), the stepper (Paste, Part of speech, Meaning, Summary; "Part of speech" is skipped with a fixed part of speech), and one stage at a time.
6. `frontend/src/features/intake/stages/PasteStage.tsx`:
   - The list language: a select of the account languages. Remember the last choice (`ladu.intake.language`, the pattern of `StartFromWord.tsx:52`).
   - The part of speech: "Auto" or one of the six.
   - Target languages: checkboxes with flags, all ticked, the list language hidden. At least one must stay ticked.
   - The text box with a live count ("12 words") and the limit message ("Only the first 50 words are used. Remove 7 words.").
   - "Find words": disabled with 0 words; calls `resolve` with the fixed part of speech as each item's `partOfSpeech` hint (when not Auto); on success goes to stage 2 (Auto) or 3 (fixed). On failure: the stage stays, the text stays, an error with Retry.
7. `frontend/src/features/intake/stages/PartOfSpeechStage.tsx`: one row per word: the word, a part-of-speech select (only `partsOfSpeech`; all six for a not-found row), and Drop (Undo on a dropped row). Not-found rows on top, marked "Not found". Next makes no call.
8. With a fixed part of speech: a row with no group of that part of speech counts as not found (client rule; `resolve` still answers all groups).
9. `frontend/src/app/router.tsx`: `addWordsRoute` (`/add-words`, `staticData: { wide: true }`) in the protected children.
10. `StartFromWord.tsx`: a "Paste a list" link to `/add-words` next to the "Start from a word" title or hint (follow `.context/design/README.md` for a text link).
11. `frontend/src/test/msw/intakeHandlers.ts`, registered in `handlers.ts`.
12. Strings: `wordRelated.json` under `addWordsPage.*` in en, es, de, ee, fr (check during the slice that a new namespace is not needed).

**Tests.**
- `parseList.test.ts` (unit): commas and new lines; trim; empty parts; "Haus, haus" keeps one; 55 words → 50 and `overLimit: 5`.
- `intakeState.test.ts` (unit): `version` grows on a change; `resolved` keeps the choice of a row whose group still exists and resets the others (PL-11); `read` ignores data older than 7 days, a wrong `v`, and broken JSON; the key has the user id.
- `AddWordsPage.test.tsx` (flow, MSW): paste 3 words, untick one language, "Find words" sends the right body; the part-of-speech stage shows the not-found row on top; change a part of speech; Drop and Undo; a failed resolve keeps the text and shows Retry; a fixed part of speech skips stage 2; a reload (new render with the same storage) shows the same stage.
- `StartFromWord.test.tsx`: the "Paste a list" link goes to `/add-words` (one assertion added).

**Done check.** In `frontend/`: `npx vitest run src/features/intake src/features/words/start-from-word`, `npm run typecheck`, `npm run lint`, then `npm test`. Open the page in the browser with the account of `.dev-accounts.json` and show it to the user.

**Docs.** None yet (slice 3a-6).

**Suggested commit message.**
```
Added the page /add-words with its first two stages. Paste: the list language, "Auto" or one part of speech, the target languages and the text box with a live count and the 50-word limit; "Find words" asks the resolve endpoint. Part of speech: one row per word with a select of the parts of speech that the dictionary has, not-found words on top, and Drop. The wizard state is kept in the browser for 7 days, per user. Add word has a "Paste a list" link. Strings in all five UI languages. Word intake step 3a, slice 4.
```

**As built (2026-12-03).** As planned, with these differences:
- The user changed 4 English strings and the name of stage 1 (Review log 19) and added "Start over" with a confirm (Review log 20).
- The link is a slot: `WordForm` takes `startAction` and `StartFromWord` takes `action`, because the form tests have no router. The link test is in `AddWordPage.test.tsx`, not in `StartFromWord.test.tsx`.
- `useIntakeState(userId, accountLanguages)`; `isNotFound` is the one not-found rule (Review log 13).
- A row's `id` is the search key of its word. A word that stays in a new list also stays dropped.
- New files that the plan did not name: `components/IntakeStepper.tsx` (a new pattern, recorded in `design/05-components.md`), `test/msw/intakeHandlers.ts` (not registered in `handlers.ts`: each test opts in, as the other feature handlers do).
- `StartFromWord` exports `DRAFT_PARTS_OF_SPEECH`.
- The strings are `wordRelated.json` `addWordsPage.*`; no new namespace.
- Checked in the browser with the test account: light, dark, 375 px with no horizontal scroll, no console error. `npm run test:e2e` was not run (it is the gate of slice 3a-6).
- Tests: intake 3 files, `AddWordPage.test.tsx` one more; frontend suite green.

#### Slice 3a-5: The meaning stage (frontend)

**Overview for the user (say this first).** This slice adds stage 3. Each row shows the word, its part of speech, the chosen meaning ("house — human abode") and the words in the target languages, with flags in the account's language order. A `check` row is marked, and "Check only (N)" shows only those rows. Each row opens a picker with the groups. "Build words" asks the drafts endpoint only for the rows that changed since the last call. Explain the version number of a row: an answer that comes late is applied only to the rows that did not change after the request.

**Files.**
1. `frontend/src/features/intake/components/MeaningPicker.tsx`: the groups of the row's part of speech as radios: the sense line (`lemma — sense`, as `SenseTypeAhead.tsx:36`), "+N similar senses" when `senseCount` > 1, and the target words with `FlagIcon`. Keyboard: the radio group pattern of the design system.
2. `frontend/src/features/intake/stages/MeaningStage.tsx`:
   - A row: the word, the part of speech, the chosen meaning, the target words (account order, `accountLanguageOrder`), a check mark for `check` (from `confidenceByPartOfSpeech` of the row's part of speech), and "Change" that opens the picker.
   - A not-found row: "Not saved" (PR 3a), with no picker.
   - "Check only (N)": a toggle filter.
   - "Build words": builds the drafts body from the rows where `draftedVersion !== version` (picks: `group.source` + the first word with gender of each ticked target language; `ekilexFor: 'Estonian'` when the group has `ekilexNeeded`; `meaning: { lemma, sense }` of the group); a spinner; on success it stores `drafted` and `draftedVersion` only on rows whose `version` is still the one sent, then goes to the summary. On failure: the stage and the choices stay; "Could not check your words" with Retry.
3. `intakeState.ts`: actions `choose(rowId, groupId)`, `drafted(answers, sentVersions)`.
4. `api.ts`, `hooks.ts`: `buildDrafts(body)`, `useBuildDrafts()`.

**Tests (flow, MSW, in `AddWordsPage.test.tsx` or `MeaningStage.test.tsx`).**
- Change a group: the row shows the new meaning and target words; the next "Build words" sends that row with the new picks and meaning.
- The filter: "Check only (2)" shows 2 rows.
- Only changed rows: after a first build, change one row; the second request has only that row.
- A late answer: change a row while the request runs (delay the MSW answer); the answer does not set `drafted` on that row.
- A failed build keeps the stage and shows Retry.

**Done check.** In `frontend/`: `npx vitest run src/features/intake`, `npm run typecheck`, `npm run lint`, then `npm test`. Show the stage in the browser.

**Docs.** None yet.

**Suggested commit message.**
```
Added the meaning stage of /add-words: each row shows the chosen meaning ("house — human abode") and the words in the target languages, rows that need a check are marked and can be filtered with "Check only", and a picker changes the sense group. "Build words" asks the drafts endpoint only for the rows that changed, and an answer that comes late does not change a row that the user changed after the request. Strings in all five UI languages. Word intake step 3a, slice 5.
```

**As built (2026-12-03).** As planned, with these differences:
- A row opens with a caret and radio buttons, as the "Start from a word" preview; there is no "Change" button (Review log 24).
- "Build words" with no changed row goes to the summary with no call.
- The summary opens only when every answer fits its row and the user is still on the stage; else the stage stays, and the next "Build words" sends the changed rows (Review log 25).
- Dropped words do not show on this stage. A found word shows its dictionary spelling.
- New: `components/TargetWords.tsx`, `features/words/start-from-word/senseText.ts` (`senseLine`, `wordWithGender`, moved from `SenseTypeAhead` and `SensePreview`).
- The languages are in the order of `targetLanguages`, which is the account order.
- Checked in the browser with the test account (German list, 4 target languages): the drafts call took 1.6 s for 6 words with Ekilex, all complete; 375 px with no horizontal scroll; no console error.

#### Slice 3a-6: Summary and save (frontend), e2e 3a, docs

**Added by Review log 16:** the save sends the cases that Add word would save, not the raw lookup cases: for each translation, `applyLookup` on an empty form, then `fieldsToCases`, plus `casesWithoutField` of the lookup cases. Test it with a Spanish verb (the conditional stays) and one derived degree form.

**Overview for the user (say this first).** This slice adds the summary and the save. The summary counts the new words (in total and per part of speech), the words the user already has, the incomplete words and the not-found words; each group opens. An "already have" row shows the user's word with Skip (default for `meaning` and `strong`) or Add (default for `weak`). Two rows with the same chosen meaning show "Same meaning as row N". At the bottom: the tag (new, existing, none), "Add the tag to the words you already have", and "Save N words". Explain why the e2e spec seeds its own dictionary rows (Review log 4). Then the docs section "Paste a list".

**Files.**
1. `frontend/src/features/intake/stages/SummaryStage.tsx`:
   - Totals and per-part-of-speech counts; open and close groups: New, Already have, Incomplete (each row names what is missing, from `problems`), Not found, Not saved in PR 3a.
   - Already have: the user's word (`formsLabel` of the first match, account order) with Skip / Add; defaults as FC-13 (`meaning`, `strong` → Skip; `weak` → Add).
   - Same meaning (PL-12, client only): a row whose chosen group id equals the one of an earlier row that is not dropped and not skipped shows "Same meaning as row N", default Skip; the user can change the meaning (back to stage 3) or choose Add.
2. `frontend/src/features/intake/components/IntakeTagPicker.tsx`: three choices: New tag (label + visibility radios as in `KeepTagSection`; Private only, no radios, for a demo, `useIsDemo`), Existing tag (`TagCombobox mode="add"` with one tag kept; add a prop to hide its quick-create row, because the new tag is made in the save transaction), No tag.
3. The bottom section in a `StickyFooter`: the checkbox "Add the tag to the words you already have" (as decided in OP-2; shown only with a tag), and "Save N words" (N = complete rows with Add; disabled when N = 0, PL-14).
4. Save: `POST /api/words/batch` with the complete `add` rows (translations mapped to `{ language, cases }`), the `skip` rows (for `linkMatches`), the tag and `linkMatches`. A loading toast, then success: invalidate `wordKeys.all`, `tagKeys.all`, `metricsKeys.all`; clear the wizard state; open the tag page, or `/words` with no tag. Failure: the summary stays, an error toast; a retry sends the same body (safe: nothing was written). 409 label: the message under the label field. 403 demo: the existing demo message (`wordErrorKey` / `tagErrorKey`).
5. `api.ts`, `hooks.ts`: `saveBatch(body)`, `useSaveBatch()`.
6. e2e: `e2e/fixtures/db.ts`: `seedLexemeTranslations(rows)` and `deleteLexemeTranslations(englishLemmaPrefix)` (insert with `source 'e2e'`, `licence 'test'`, `source_version 'e2e'`; `search_key` and `english_search_key` = NFC, trim, lower case, as `backend/lib/lexicon/searchKey.ts`).
7. e2e `e2e/tests/paste-word-list.spec.ts` (header comment: why it seeds rows). Account languages English, German, Spanish. Seed invented **English** lemmas (prefix `zzintake`) whose target words are real nouns with forms in the lexicon fixtures (German Hund, Buch, Haus, Stadt; Spanish perro, libro, casa, ciudad):
   - `zzintakepet`: sense "e2e dog" → Hund (der) / perro (el); sense "e2e book" → Buch (das) / libro (el). Two groups.
   - `zzintakehome`: one sense → Haus (das) / casa (la). The user owns "zzintakehome / Haus" (`createNoun`), so the row is "already have" (strong).
   - `zzintakecity`: one sense → Stadt (die) / ciudad (la).
   - `zzintakenothing`: no rows (not found).
   Journey: sign in, open Add word, "Paste a list", list language English, paste the 4 words, "Find words", the part-of-speech stage (not found on top), Next, change the meaning of `zzintakepet` to "e2e book", "Build words", the summary counts (2 new, 1 already have, 1 not found), new tag "Pasted words", "Save 2 words", the tag page lists `zzintakepet` and `zzintakecity` and not `zzintakehome`. `afterAll`: delete the users and the seeded rows, `closePool`.
   **Check during the slice:** an English noun that is not in the lexicon (`zzintakepet`) gets `singularEN` from the English fallback (so the row can be complete), and the German lookups fill `genderDE`. If not, tell the user before you change the words.
8. Docs: `.context/features/word-intake.md`: a new section "Paste a list" (after "Follow and clone"): the routes and their contract (from the API section above), the stages, the rules (PL-1 to PL-14 that hold after 3a), the storage key, the limits. Add the new strings to "Open items" as not reviewed by a native speaker.

**Tests.**
- Flow (`AddWordsPage.test.tsx`, MSW): the counts; Skip and Add change the save body; "Same meaning as row N" with Skip by default; the save request body (tag, `linkMatches`, only complete `add` rows, `skip` rows); "Save 0 words" is disabled; a failed save keeps the summary; a 409 label shows under the field; after save the state is cleared and the app goes to the tag page.
- e2e as above. Then the full `npm run test:e2e` from the repository root must be green.

**Done check.** In `frontend/`: `npx vitest run src/features/intake src/features/tags`, `npm run typecheck`, `npm run lint`, `npm test`. In `backend/`: `npm test`. From the root: `npx playwright test tests/paste-word-list.spec.ts` in `e2e/`, then `npm run test:e2e`.

**Suggested commit message.**
```
Added the summary and the save of /add-words: counts of new words (in total and per part of speech), words you already have (Skip or Add, defaults as the clone review), incomplete and not-found words (not saved yet), and rows with the same meaning as an earlier row. The save puts the complete words into a new or existing tag, or none, in one request. Added the e2e spec paste-word-list.spec.ts, which seeds its own dictionary rows, and the section "Paste a list" in features/word-intake.md. Strings in all five UI languages. Word intake step 3a, slice 6.
```

**As built (2026-12-03).** As planned, with these differences:
- Strings and components were approved before the build (Review log 27). A row with the same meaning names the other **word**, not "row N": the rows have no numbers.
- The check of the slice failed: an invented English noun has no fallback, so it would be incomplete. The words did not change; the e2e helper `seedDictionaryNouns` also adds the English entry of each (Review log 28).
- The e2e tag page lists the word that the user already had too, because the checkbox is on by default (OP-2, decided after the journey was written).
- The tag choice and the checkbox are in the page's own state, not in the stored state: a reload starts them again ("No tag").
- The checkbox shows only with a tag and when a skipped row has a match.
- New: `summary.ts`, `saveBody.ts`, `components/IntakeTagPicker.tsx`, `features/tags/components/TagVisibilityRadios.tsx` (moved out of `KeepTagSection`); `TagCombobox` takes `allowCreate`.
- The e2e helpers are `seedDictionaryNouns` and `deleteDictionaryNouns`.
- The docs are in `features/word-intake.md`, "Paste a list" (the decisions there include PL-15 to PL-19, from the Review log).
- Tests: backend 3289, frontend 2290, e2e 158 passed.

### PR 3b: complete and merge

The branch is `word-intake-3b-todo-merge`. Re-planned on 2026-12-04 (Review log 29 to 33): **nothing is saved before the end**. There is no to-do stage after the save.

#### Slice 3b-1: Open rows block the save (frontend)

**Overview for the user (say this first).** The summary gets the rule "complete or drop before you save". This slice gives the drop part: a Drop button on each incomplete and not-found row, and the checkbox "Dismiss the incomplete words". "Save N words" is disabled while a row is open. The tag choice moves into the stored list, so it is not lost when the user leaves the page (slice 3b-2 needs this).

**Files.**
1. `types.ts`, `intakeState.ts`: the state gets `tag: TagChoice`, `linkMatches: boolean` and `dismissOpen: boolean` (a stored state without them gets the defaults). Remove the stage `todo` and the row field `done`.
2. `summary.ts`: a dropped incomplete or not-found row stays in its group, marked as dropped, with Undo.
3. `SummaryStage.tsx`: Drop and Undo on each open row (the pattern of `PartOfSpeechStage`); the checkbox "Dismiss the incomplete words" (shown when a row is open); "Save N words" disabled while a row is open and the checkbox is off, with a line that says why; the badge "Not saved" only on rows that stay out.
4. `AddWordsPage.tsx`: the tag and the checkboxes come from the state.
5. Strings in all five UI languages.

**Tests (flow).** Save is disabled with an open row; Drop on each open row, or the checkbox, enables it; Undo disables it again; a reload keeps the tag choice.

**Done check.** In `frontend/`: `npx vitest run src/features/intake`, `npm run typecheck`, `npm run lint`, `npm test`.

**Suggested commit message.**
```
The summary of /add-words saves only when no word is left to complete or drop: Drop and Undo on each incomplete and not-found word, and the checkbox "Dismiss the incomplete words". The tag choice is part of the stored list. Strings in all five UI languages. Word intake step 3b, slice 1.
```

**As built (2026-12-04).** As planned, with these differences:
- A new answer of `resolve` or `drafts` removes the tick "Dismiss the incomplete words", so an old tick never leaves out new words.
- A found word that was dropped before "Build words", or with a complete draft, does not show on the summary.
- A group with an undropped word is open at first.
- The e2e spec paste-word-list.spec.ts drops its not-found word before the save.
- Checked in the browser (test account): 1280 px and 375 px, no horizontal scroll, no console error.
- Tests: frontend 2292, e2e 158 passed.

#### Slice 3b-2: Complete a word in Add word (frontend, small backend change)

**Overview for the user (say this first).** An open row gets "Complete in Add word". The same tab opens Add word with the word filled in. In this **list mode**, the main button is "Add to list": it saves nothing, keeps the word in the stored list, and returns to the summary. The word then counts as a new word, or as a word that the user already has. The batch save stores it with the other words. A not-found row with no part of speech has a type select first. The backend change: a batch item can carry a clue.

**Files.**
1. `app/router.tsx`: `addWordRoute` gets `validateSearch` for `intake?: string` (the pattern of `mergeRoute`).
2. `features/intake/handoff.ts`: `handoffDraft(state, rowId): WordDraft | undefined` (an incomplete row: its drafted translations and meaning; a not-found row: the source word with status `not-found` and no cases); `completeRow(userId, rowId, completed)` writes into the stored state. `completed` = `{ partOfSpeech, translations, clue?, meaning?, matches }`.
3. `AddWordPage.tsx` and `WordForm.tsx`, list mode (when `intake` names an open row of the stored list; else the normal page): opens on the draft; no "Change word type", no tag picker, no duplicate note; the primary button is "Add to list"; Back returns to `/add-words` and changes nothing. "Add to list" asks `POST /api/words/matches` first; on failure it shows an error and stays.
4. `intakeState.ts`: a change of the meaning or part of speech of a row removes `completed`; a new `resolve` keeps it when it keeps the choice of the row.
5. `summary.ts`, `saveBody.ts`: a completed row goes to "New words" or "Words you already have" by its matches. It can have no sense group. Its translations go to the save as they are (they are form output already).
6. `SummaryStage.tsx`: "Complete in Add word" on each open row; the type select (`components/ui/select.tsx`) on a not-found row with no part of speech, required before the button works.
7. Backend: `intakeController.ts` accepts `clue?: string` on a batch item and gives it to `createWordInTx` (it takes a clue already, `services/words/create.ts:35`). Check during the slice: the length rule of the clue in `POST /api/words`, and use the same one.
8. Strings in all five UI languages.

**Tests.** `handoff.test.ts` (both drafts; a completed row); `AddWordPage.test.tsx` (list mode: no tag picker; "Add to list" writes the row, calls no create, returns); `AddWordsPage.test.tsx` (a completed row is in the save body with its clue; a meaning change removes it); backend `wordBatch.test.js` (a clue is stored; a clue that is not a string gives 400).

**Done check.** In `frontend/`: `npx vitest run src/features/intake src/features/words`, `npm run typecheck`, `npm run lint`, `npm test`. In `backend/`: `npm test`.

**Docs.** `word-intake.md`, "Paste a list": open rows, the handoff, list mode.

**Suggested commit message.**
```
A word of a pasted list that is incomplete or not found can be completed in Add word before the save: "Add to list" keeps it in the list and saves nothing, and the one batch save stores it, with its clue. Strings in all five UI languages. Word intake step 3b, slice 2.
```

**As built (2026-12-04).** As planned, with these differences:
- Review of the slice (user decision): a completed row has "Edit", which opens list mode with the completed word (`initialValues` of the Word form). The type select stays on a not-found row with "Auto-select".
- List mode is its own page (`features/intake/pages/CompleteWordPage.tsx`); `AddWordPage` chooses it.
- The clue has no length rule, as in `POST /api/words`.
- After "Edit" with no change, "Add to list" is disabled (as in the edit of a saved word) and Back asks nothing.
- The meaning stage does not say "Not saved" on a completed word.
- Tests: frontend 2299, backend 3290.


#### Slice 3b-3: e2e for the completion flow

**Overview for the user (say this first).** This slice adds the e2e spec. It proves, with the real backend and a real browser, that a word that is completed in Add word is saved by the batch save, with the tag.

**Files.** `e2e/tests/paste-word-list-complete.spec.ts`: seed rows as in 3a-6 (own prefix, for example `zzcomplete`), with one row whose German target word is invented (no lexicon forms, so `genderDE` is missing; check during the slice), and one word with no rows. Journey: paste, build, "Save" is disabled, complete the incomplete word in Add word, drop the not-found word, "Save N words" with a new tag, the tag page lists both saved words.

**Done check.** `npx playwright test tests/paste-word-list-complete.spec.ts` in `e2e/`, then `npm run test:e2e` from the root.

**Suggested commit message.**
```
Added the e2e spec paste-word-list-complete.spec.ts: an incomplete pasted word is completed in Add word and saved with the other words and the tag. Word intake step 3b, slice 3.
```

**As built (2026-12-04).** As planned, with these differences:
- The check of the slice passed: an invented German word gets no gender, so its row is incomplete and "Add to list" waits for it.
- The spec also checks that the tag choice made before the completion is still there, and that the clue of the completed word is saved. The word with no rows is the dropped one.
- Tests: e2e 159 passed.

#### Slice 3b-4: Merge in the batch save (backend)

**Overview for the user (say this first).** The batch save learns to merge. For a merge item, the server adds the new word and then merges it into the user's word, in the same transaction, with the rules of `/merge`. The user's word is older, so it stays, with its practice history. The merge screen also needs a preview of a merge with a word that is not saved yet.

**Files.**
1. `intakeController.ts` `saveWordBatch`: an item can have `decision: 'merge'`, `mergeWith: <uuid>` and `merge: { languages, clue?, origin? }` (the body of `POST /api/words/merge`; `a` is the user's word, `b` the new word). Inside the batch transaction: `createWordInTx`, then `mergeInTransaction(tx, userId, { a: mergeWith, b: <new id>, ...merge })` (`services/words/merge.ts`). The tag of the new word moves to the user's word with the merge. Any refusal of the merge: `Item <index>: <message>`, nothing written.
2. Two items with the same `mergeWith` → 400 "Invalid batch request".
3. Demo room: count only the `add` items (a merge adds no word).
4. The answer adds `mergedCount`.
5. `POST /api/words/merge-preview` (reads only): body `{ a: <own word id>, draft: { partOfSpeech, translations, clue? } }`; answer: the shape of `GET /api/words/merge-preview`, with the draft as `b` (no practice, no tags, no origin). Check during the slice: which fields of `b` the screen reads (ids of the translations).

**Tests (`wordBatch.test.js`).** A merge keeps the user's word, with the chosen translations and the new tag, and adds no word; a changed own word (its languages differ from the choices) writes nothing at all; `mergeWith` of another user → 403; two items with one `mergeWith` → 400; the draft preview: ownership, part of speech.

**Done check.** In `backend/`: `npm test`.

**Suggested commit message.**
```
POST /api/words/batch can merge a new word into a word of the user in the same transaction, with the rules of POST /api/words/merge, and POST /api/words/merge-preview previews a merge with a word that is not saved yet. Word intake step 3b, slice 4.
```

**As built (2026-12-04).** As planned, with these differences:
- All `mergeWith` words are locked first, in id order, so two batches cannot wait for each other.
- `saved` lists only the added words; a merged word is in `mergedCount`.
- The preview checks the draft with the word rules and shows German nouns as the save writes them.
- Tests: backend 3298.

#### Slice 3b-5: Resolve the merge on the summary (frontend)

**Overview for the user (say this first).** "Words you already have" looks like the clone review: one card for each word, with your word, the new word, and Skip, Add or Merge. Merge shows the result row of the merge queue: "Use mine", "Use new" or "Manual merge". Manual merge opens the merge screen and returns to the list. Nothing is merged before "Save".

**Files.**
1. Extend the shared parts, do not copy them: `CloneMatchCard` (the labels of the choices and of the second row as props; no "Open" link for a word that is not saved) and the result row of `MergeQueuePairCard` (`ResultRow`).
2. `SummaryStage.tsx`: the cards in "Words you already have", with "Set all to" as on the clone page. A Merge card with no resolution counts as open: "Save" is disabled. Two rows with the same match: only one can be Merge.
3. `intakeState.ts`: a row stores its merge resolution (a `QueueDecision` of kind `mine`, `tag` or `manual`, with the choices and the count of lost practice histories). A change of the meaning, the part of speech or the completed word removes it.
4. `MergePage.tsx`: a list mode (as `from=queue`, `saveForQueue`): it reads the draft preview, and its button stores the choices in the list and returns to `/add-words`. It merges nothing.
5. "Use mine" and "Use new" become choices with `sidesOfPreference` (`merge/queueDecision.ts`).
6. "Save": when a resolution removes a translation with practice history, confirm first (as the merge queue). After the save, no merge queue opens.
7. Strings in all five UI languages.
8. e2e: extend `paste-word-list-complete.spec.ts` with one Merge ("Use mine"): after the save, the user's word has the added language.

**Tests (flow).** The default choices stay (FC-13); Merge with no resolution disables Save; "Use mine" sends the choices; the manual merge returns its choices to the row; the history confirm; one Merge for each own word.

**Done check.** In `frontend/`: `npx vitest run src/features/intake src/features/tags src/features/words`, `npm run typecheck`, `npm run lint`, `npm test`. Then `npm run test:e2e`.

**Suggested commit message.**
```
The words that you already have on the summary of /add-words use the cards of the clone review, with Skip, Add or Merge. A merge is resolved before the save ("Use mine", "Use new" or the merge screen), and the one save does it. Strings in all five UI languages. Word intake step 3b, slice 5.
```

**As built (2026-12-04).** As planned, with these differences (user decisions at the start of the slice):
- On a phone the clone card puts the choice buttons under the words; the clone review page gets the same.
- "Use mine" and "Use new" read the draft preview first (the list has only the base forms of the own word).
- "Save N words" counts Add and Merge. A merge that the server refuses loses its choice, with a message.
- New: `components/HaveRow.tsx`, `rowMerge.ts`.
- Checked in the browser (test account): 1280 px and 375 px, no console error.
- Tests: frontend 2303, e2e 159 passed.

#### Slice 3b-P: UI polish

**Overview for the user (say this first).** Change requests of the user to the screens of this feature, in iterations, until the user approves. Each iteration lists the requests, the changes and the checks.

**Iteration 1 (2026-12-04): merge on the clone page, before the clone**

Request: `/tag/:id/clone` shows the result row and its buttons on a Merge card, as the summary of `/add-words`. The merge is resolved before the clone, and one save does everything.

Decisions of the user:
- Remove the merge queue now (page, banner, routes, code). The table `merge_queue` stays for the expand/contract rule; ask about its removal at the start of step 1c.
- The footer button "Merge" gets a caret button with a menu, "my version" or "tag's version". The button itself keeps its function.
- Only one tag word can merge into one own word.

Steps, one commit each:
- **1a (backend).** `POST /api/tags/:id/clone` does resolved merges; `GET .../clone-merge-preview`; `historyLost` in the clone preview. The old page continues to work.
- **1b (frontend).** The result row, the buttons, the footer menu, the choices stored in the browser, the manual merge and the history confirm.
- **1c.** Remove the merge queue.

As built, 1a: the merge preview helpers moved to `services/words/mergePreview.ts`, and `languageSides` to `merge.ts`. Backend typecheck and lint pass; 3311 tests (one assertion of `tags.test.js` changed after the full run, and that file passed again: 87).

As built, 1b: new `features/tags/cloneStorage.ts` and `components/common/SplitButton.tsx` (listed in `05-components.md`); the merge screen has the mode `from=clone`. Frontend typecheck and lint pass, 2312 tests; the e2e spec `tag-clone-review.spec.ts` now follows the one-step journey. Checked at 1280 px and 375 px.

As built, 1c: the merge queue page, banner, routes, services and tests are gone. The shared rows moved to `features/words/components/CompareRows.tsx`, and the kept strings from `mergeQueue` to `compare` in `wordRelated.json`. The server now refuses the word `'merge'` as a clone choice ("Invalid clone choices"), so an old browser tab cannot make a duplicate in silence. The table `merge_queue` stays (I-26): pairs that waited are not shown, and both words of each pair stay. Backend typecheck and lint pass, 3291 tests; frontend typecheck and lint pass, 2291 tests; full e2e 159 passed.

**Iteration 2 (2026-12-04): merge buttons on a phone**

- Request: on a phone, "Use mine", "Manual merge" and "Use tag's" ("Use new" on `/add-words`) were off the right edge of a Merge card. → Change: at 920 px and below they are in one column below the table (`CloneMatchCard`, so both pages). Desktop is unchanged.

Checks: frontend typecheck and lint pass, 2292 tests; e2e `tag-clone-review` and `paste-word-list-complete` pass; screenshots of both pages at 375 px.

**Iteration 3 (2026-12-04): one row on a phone**

- Request: the three merge buttons on one row. → Change: three equal columns below the table; a long label takes two lines. It replaces the column of iteration 2. The icon is above its label, so that the German and Spanish labels fit at 320 px.

Checks: frontend typecheck and lint pass; the tags and intake tests pass (314); e2e `tag-clone-review` passes; screenshots at 375 px and 320 px.

**Iteration 4 (2026-12-04): the part-of-speech and meaning stages of `/add-words`**

Requests:
- Part of speech: 3 columns on a large screen, 2 when a word wraps; check 2 columns on a phone; a narrower select.
- Meaning: a table for each word, as on the summary; filters for all and not found too; no title on a found word (its list-language word is bold in the table); the mark always at the top right; the caret on the row of the words, and none for one meaning; each meaning over the whole width of the table; a shorter Estonian text with an information icon.

Decisions of the user: "Drop" and "Undo" are icon buttons with a tooltip (the page keeps the normal width, Review log 22); the words of each meaning are aligned under the flags; on a phone the table scrolls sideways; a tap opens the Estonian tooltip.

Changes: `stages/useWordColumns.ts` (3 or 2 columns; on a phone 2 or 1); the select is as wide as its longest label in the 5 languages (`w-33`); `components/MeaningCard.tsx` and `EstonianLater.tsx` replace `MeaningPicker` and `TargetWords`; the filters are chips as on `/tags`. On a phone the mark is above the table and the definitions do not scroll sideways.

Found: on a phone (375 and 320 px) a row needs about 250 px and 2 columns give about 165 px or less, so a phone shows 1 column. One long word (for example "Geschwindigkeitsbegrenzung") makes a large screen use 2 columns for the whole list.

Checks: frontend typecheck and lint pass, 2295 tests; e2e `paste-word-list` and `paste-word-list-complete` pass; checked in the browser at 1440 px and 375 px, light and dark. The full e2e run was not repeated.

**Iteration 5 (2026-12-04): the open list of meanings**

- Requests: the radio button on the row of the translations; each meaning as the closed card (words, then definition); the chosen meaning not twice; the radio button where the part of speech is, which moves to the top left cell; the choice of another meaning closes the list.
- Changes (`MeaningCard`): as requested. The meanings keep their order, so the chosen one is not always first. The arrow keys, which choose as they move, leave the list open; Space or Enter on the chosen one closes it. The focus goes to the caret.

Checks: frontend typecheck passes, lint has no errors, 2296 tests; both `paste-word-list` e2e specs pass; keyboard and 1440 px and 375 px checked in the browser. The full e2e run was not repeated.

**Iteration 6 (2026-12-04): the new words on the summary**

- Request: the new words as tables, as the other sections, not as one line of translations.
- Changes: `components/NewWordTable.tsx` (part of speech and one column for each language, the list language in bold); "Edit" and "Same meaning as" with Skip and Add are in a line below. The three word tables share `LanguageHeadings`.

Checks: frontend typecheck passes, lint has no errors, 2297 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass; checked in the browser at 1440 px and 375 px. The full e2e run was not repeated.

**Iteration 7 (2026-12-05): one header for the new words**

- Request: one table with a single header, not a header on each new word. And a note to review the wrong best guess of "Gurke" later (backlog I-27).
- Changes: `components/NewWordsTable.tsx` replaces `NewWordTable.tsx`: one row (one `tbody`) for each word; the line of "Edit" and "Same meaning as" is below the row of its word and stays in place when a phone scrolls the table sideways.

Checks: frontend typecheck passes, lint has no errors, 2297 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass; checked in the browser at 1440 px and 375 px, with a "Same meaning as" line. The check found dark lines between the words; fixed. The "Edit" line was not seen in the browser (unit tests only). The full e2e run was not repeated.

**Iteration 8 (2026-12-05): group icons and "Keep as is"**

- Requests: (a) an icon in the accent colour next to the number of each counter card, and the same icon next to the title of its list; (b) a button next to Drop that saves an incomplete word as it is.
- **User decision (PL-26):** the button saves the good languages only. Rejected: save the empty required fields (a change of the server rules).
- Changes: `StatCard` got the prop `icon` and moved to `components/common/`. Row field `asIs` and action `keepAsIs`; `summary.ts` treats a kept word as ready, without the languages with a problem. Strings in all five UI languages. No server change.

Checks: frontend typecheck passes, lint has no errors, 2298 tests; e2e `paste-word-list`, `paste-word-list-complete`, `tag-clone-review` and `phase-3-5-dashboard` pass (the full run was not repeated); checked in the browser at 1440 px and 375 px, with a real save of 2 kept words (200; the two test words were deleted).

**Iteration 9 (2026-12-05): tag card, tabs, clickable steps**

- Requests: (a) the tag of the summary as the tag card of `/tag/:id/clone`, under the "Summary" title; (b) the four lists as tabs (as "Words" and "Hidden" of a followed tag), with icons and counts, with no header on their card and not collapsible; (c) the second tab is "Existing words"; (d) the steps are clickable.
- Changes: `TagSectionCard` (new, taken out of `KeepTagSection`; both use it). The tag choice keeps its three buttons in that card. Tabs from `components/ui/tabs.tsx`; the open tab is stored (`summaryTab`), because a return from the merge screen opened the first tab again. `IntakeStepper`: a done step goes back; a later step is not a button. The counter cards stay, between the tag card and the tabs. Only the tab has the new name; the counter card still says "Words you already have". Strings in all five UI languages.

Checks: frontend typecheck passes, lint has no errors, 2299 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was not repeated); checked in the browser at 1440 px and 375 px. The clone review page was not looked at in the browser.

**Iteration 10 (2026-12-05): visibility texts in the buttons, tag hint, no counter cards**

- Requests: (a) each visibility button holds its text under its title, everywhere the block is used; the title stands out; (b) no "Tag" title on `/add-words`: a hint that changes with the option; (c) remove the counter cards.
- Changes: `RadioButton` got the prop `description` (name = title, description = text); `TagVisibilityRadios` uses it (clone review, clone dialog, list summary). `IntakeTagPicker` has the hint in the place of the title. The counter cards and the count per part of speech are gone; `StatCard` is as before iteration 6 (its icon and move are no longer needed).

Checks: frontend typecheck passes, lint has no errors, 2300 tests; e2e `paste-word-list`, `paste-word-list-complete`, `tag-clone-review` and `phase-3-5-dashboard` pass (the full run was not repeated); checked at desktop and phone width on the list summary and on the clone review page. The clone dialog was not looked at in the browser (unit tests only).

**Iteration 11 (2026-12-05): meaning stage tabs and texts, steps forward, tag line**

- Requests: (a) the meaning description in italics, then also in quote marks; (b) forward again to reached steps while nothing changed; (c) the visibility texts in italics; (d) next to "Save", a line for a tag that is not ready, in place of the words line; (e) the filters of the meaning stage as tabs; (f) the hint of the meaning stage under the tabs, one for each tab.
- Changes: `reached` in the stored state: the reducer compares what the later stages are made from, and a change brings it back to the current stage. `CountTabsList` is shared by the meaning stage and the summary; the meaning stage always shows its three tabs. Strings in all five UI languages.

Checks: frontend typecheck passes, lint has no errors, 2301 tests (after the quote marks only the 55 intake tests ran again); e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was not repeated); checked in the browser at desktop and phone width.

**Iteration 12 (2026-12-05): a "Ready" tab in place of "All"**

- Request: replace the "All" tab of the meaning stage with a tab for the words that are correct (one meaning found); Claude proposes the title.
- **User decision:** the tab "Ready" holds every word without the "Check" mark (one meaning, or one clear best meaning), so each word is in exactly one tab. Rejected: four tabs; "One meaning" with all other words in "Check only".
- Second request: a better name than "Check only". **User asked for a proposal** ("validate", "confirm", "select"): "To confirm", also on the mark of each card (was "Check").
- Changes: tabs Ready, To confirm, Not found; the first tab with words opens; a new line for "Ready". Strings in all five UI languages.

- The user found a sideways scroll bar on the "To confirm" cards: the longer mark did not fit the right column of `MeaningCard` (104 px). The column is 144 px now (widest mark: 119 px, Spanish and German).

Checks: frontend typecheck passes, lint has no errors, 2300 tests (after the column fix only the intake tests ran again); e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was not repeated); checked in the browser: no scroll bar on the "To confirm" card in the five languages at 921, 960 and 1440 px.

**Iteration 13 (2026-12-05): the part-of-speech stage in groups**

- Request: the words grouped by part of speech under a title, the columns kept; each word has only a caret/select button to change its part of speech, or to give one to a word with none.
- Changes: one grid for each group, "No part of speech" first; the select trigger is only the caret; a word with one possible part of speech has no caret (as a word with one meaning on the meaning stage); Drop stays; the focus follows a moved word. `useWordColumns` measures all grids. Strings in all five UI languages.

- Second request: the page subtitle becomes the hint of the first step, with the title "Begin"; the other steps do not show it.

- The browser check found the "Not found" mark broken into two lines in 2 columns on a phone; it has a line of its own now.

Checks: frontend typecheck passes, lint has no errors, 2301 tests (after the mark fix only the intake tests ran again); e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was not repeated); checked in the browser at 320, 375 and 1440 px.

**Iteration 14 (2026-12-05): one row on the input stage, confirmation on the meaning stage**

- Requests: (a) the target languages on the row of the list language and the part of speech; the selects take what they need, the languages the rest, with a wrap; (b) "To confirm" opens first; each of its words has an "Unconfirmed" mark (disabled style) that a press changes to "Confirmed", as the choice of another meaning does; "Confirm all" at the end of the hint line; "Build words" waits, with a line that says why; not-found words need nothing (PL-27).
- Changes: `ConfirmMark`; row field `confirmed` and action `confirm`; a confirmation counts as a change for the step list. A second press takes a confirmation back (not asked). Strings in all five UI languages.

Checks: frontend typecheck passes, lint has no errors, 2302 tests; e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was not repeated); checked in the browser at 375, 960 and 1440 px; no scroll bar from the marks in the five languages at 921 and 1440 px.

**Iteration 15 (2026-12-05): a line above each meaning description, the input row as wide as the card**

- Requests: (a) a soft separator above the meaning description, 30% wide and centred; (b) the two selects of the input stage grow until the row, with the languages, fills the card (this replaces "as much space as they need" of iteration 14); the hint of "Auto-select" on its own row.
- Changes: `MeaningCard` (closed and open lists); `PasteStage`.

Checks: frontend typecheck passes, lint has no errors, 2302 tests; e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was not repeated); checked in the browser: the input row ends at the card edge at 320, 375, 960 and 1440 px; the line shows on the closed card and in the open list.

**Iteration 16 (2026-12-05): "Confirm all" is a toggle; a research of the separator**

- Requests: (a) a second press of "Confirm all" takes the confirmations back, only when all are confirmed; (b) is there a finer separator than a flat line above the meaning description? Explore and suggest.
- Changes: (a) `aria-pressed` on the button, with a soft pressed look. (b) No change yet. In typography the finer form of such a line is the swelled (tapered, "French") rule; dinkus, asterism and fleuron mark section breaks, which is another job.

Checks: frontend typecheck passes, lint has no errors, 2302 tests; e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was not repeated). Five separators were drawn on a real card for the user to compare (no code change).

**Iteration 17 (2026-12-05): the incomplete words as cards**

- Requests: the rows of "Incomplete" with their 3 actions as on "Existing words", and as much of the word as we have, in a table, so that the user sees what the system found in the other languages. Also: keep the flat separator for now.
- Changes: `IncompleteCard`; `NewWordsTable` can mark a language (`flags`) and is used with no line below. "Keep as is" is now always shown, off when fewer than 2 languages are good, with a line that says why. "Not found" words keep their row.

- The browser check found a sideways scroll of the table at 960 px; its language columns are at least 92 px now (112 px in the table of the new words).

Checks: frontend typecheck passes, lint has no errors, 2303 tests (after the width fix only the intake tests ran again); e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was not repeated); checked in the browser: no sideways scroll of the card tables at 921, 960 and 1440 px.

**Iteration 18 (2026-12-05): a smaller card for an incomplete word**

- Requests: on the "Incomplete" tab, remove the header of each card (the table has the word and the part of speech), and the line with the problems (the table marks them).
- Changes (`IncompleteCard`): both removed. A dropped or dismissed card is faded and struck through, with "Dropped" or "Not saved" for a screen reader only. "A word needs 2 or more languages" was partly only in the removed line: it is now under the buttons each time "Keep as is" is off. No change of the strings.
- The reason of a mark ("no entry found", "the lookup failed", "required fields are missing") was then only the accessible name of its icon (iteration 19).
- Found with "resume": `ekilexEstonian` selects the Estonian word by the English word and the part of speech, not by the meaning. For "to take back possession of something" it gave "uuesti alustama" (to start again), which has no Ekilex forms.

Checks: frontend typecheck passes, lint has no errors, 2304 tests; e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was not repeated); checked in the browser at 375, 960 and 1440 px.

**Iteration 19 (2026-12-05): the reason of a warning icon**

- **User decision:** a tooltip on the icon gives the reason, on hover, focus and tap. Rejected: the colour and the icon only.
- Changes: the tooltip of `EstonianLater` moved to `components/common/IconTooltip.tsx` (listed in `05-components.md`); it and the marks of `NewWordsTable` use it.
- The browser check found the flags of the table header on top of the tooltip: the positioner of `components/ui/tooltip.tsx` has a z-index now, as the combobox. This is true for each tooltip of the app.
- **User decision, for the finding of iteration 18 (Major):** an Ekilex word that has forms but another meaning would be saved with no mark. Mark an Estonian word from Ekilex on the summary, in this polish phase; the design comes first. Rejected: backlog only; research of the match first.

Checks: frontend typecheck passes, lint has no errors, 2305 tests; e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was not repeated); checked in the browser: hover at 1440 px and tap at 375 px.

**Iteration 20 (2026-12-05): the mark of an Estonian word from Ekilex**

- Design approved by the user (PL-29). No server change: the client knows that the chosen meaning had no Estonian word (`ekilexNeeded`), so the Estonian word of its draft is from Ekilex.
- Changes: `EkilexMark` on "New" and "Existing"; "Edit" on such a word opens Add word in list mode (`handoffOf` now opens a complete draft with `ekilexNeeded`). "Save" does not wait.
- Seen in the browser check: for "bank" as "device used to store coins", Ekilex gave "jõekallas" (a river bank); "light" as "having light" shows the mark.

**Iteration 21 (2026-12-05): the tables of the summary**

- Requests: (a) no header with word and part of speech on the cards of "Existing words"; (b) "Dismiss" in the first row of "Incomplete" and of "Not found", each for its own tab; (c) one table header for all incomplete words.
- Changes: the notes of an "Existing" word ("Edit", "Same meaning as" and the like) are in a line below its card, only when there is one. The stored state has `dismissIncomplete` and `dismissNotFound` in place of `dismissOpen`. `IncompleteTable` replaces `IncompleteCard`; `NewWordsTable` got a column of actions (`aside`; below the row on a phone).

**Iteration 22 (2026-12-05): short tab names and the meaning of each word**

- Requests: "New" and "Existing" as tab names; in each table of the summary, an icon after the part of speech that shows the meaning in a tooltip.
- Changes: `MeaningMark`; `CloneMatchCard` got `meaningMarks`. A word with no stored meaning (or a guess between two equal senses) has no icon.

**Iteration 23 (2026-12-05): the step list on a desktop**

- Request: the full width, with something between the steps; research what is usual.
- Research (web): other design systems use a connector line, coloured for the part that is passed and grey for the rest. Dotted lines and arrows were not used.
- Changes: `IntakeStepper`, from 921 px. A phone is as before.

**Iteration 24 (2026-12-05): the not-found words as a table**

- Request: the part-of-speech select first, one column for the list language, "Complete in Add word" (off with no part of speech) and Drop at the right, as on "Incomplete".
- Changes: `NotFoundTable`; the two buttons are shared with `IncompleteTable` (`WordActions`).
- The browser check found a sideways scroll of the "Existing" cards at 921 px, which hid the "open word" button. It was older: `.dtable` has a least width of 640 px. The card tables have none on a desktop now (the clone review page too).

Checks for iterations 20 to 24: frontend typecheck passes, lint has no errors, 2310 tests; full e2e 159 passed; checked in the browser at 1440, 921 and 375 px.

**Iteration 25 (2026-12-05): all languages of the list on "Not found"**

- Request: the other languages in the table header of "Not found", with a dash in their cells, as the other tables.
- Changes: the columns are the list language and the target languages of "Input". The least width of a language column of a table with actions (84 px) is now in `NewWordsTable`, for "Incomplete" and "Not found".

Checks: frontend typecheck passes, lint has no errors, 2310 tests; e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was in iteration 24); checked in the browser at 1440, 921 and 375 px.

**Iteration 26 (2026-12-05): the part of speech in the tables**

- Requests: (a) "Existing": keep the row of flags of each card, remove the column of the part of speech and show the label in the top left cell; (b) "New": the space between the label and the meaning icon as the space between the icon and the first language.
- Changes: `CloneMatchCard` got `partOfSpeechInHeader` (the clone review does not change). `NewWordsTable` uses an automatic layout when it has icons of meaning: the column is as wide as its longest label, the labels are at its right, and the languages share the rest. "Incomplete" uses the same table. The question about one header on "Existing" is closed: the cards keep theirs.

Checks: frontend typecheck passes, lint has no errors, 2310 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); measured in the browser: 24 px on both sides of the icon at 1440, 921 and 375 px.

**Iteration 27 (2026-12-05): the meaning icon at the end, a narrower select**

- Requests: (a) "Not found": a narrower part-of-speech select; (b) "New": the labels of the part of speech at the left again, and the meaning icon at the end of the row.
- Changes: the select is small and 120 px wide (was 144). `NewWordsTable` has the column of the meaning after the languages and a fixed layout again; this replaces item (b) of iteration 26. "Incomplete" uses the same table, so its icon moved too (before the buttons).

Checks: frontend typecheck passes, lint has no errors, 2310 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser at 1440, 921 and 375 px.

**Iteration 28 (2026-12-05): one icon on "Existing", a row menu on "New"**

- Requests: (a) "Existing": the meaning icon next to the part of speech on the header row; "Incomplete" stays; (b) "New": "Edit" in a three-dots menu left of the meaning icon, with no second line.
- Changes: `CloneMatchCard` got `headerMark` in place of the column of meanings. `MeaningMark` takes one or two meanings: with two different ones it says whose each is ("(You)", "(New)"). New part `components/common/RowMenu.tsx`. "Same meaning as" and the note of a kept word still have a line below the row. "Edit" on "Existing" is as before.

Checks: frontend typecheck passes, lint has no errors, 2311 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser at 1440, 921 and 375 px.

**Iteration 29 (2026-12-05): "Dismiss all" in the table header**

- Requests: the checkbox in the header cell of the button column on "Incomplete" and "Not found"; the label "Dismiss all".
- Changes: `NewWordsTable` got `asideHeader`.
- Second request: no empty button column when all words are dismissed. **User decision:** the checkbox stays at the end of the language-header row, in a narrow header cell; the last cell of each row takes the room under it. Rejected: a thin row above the table. A phone has no button column: the checkbox keeps a row above the table. One string `dismissAll` replaces the two labels.

Checks: frontend typecheck passes, lint has no errors, 2312 tests; e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was in iteration 24); checked in the browser at 1440, 921 and 375 px.

**Iteration 30 (2026-12-05): "Set all to" above its columns, a thicker line between words**

- Requests, "Existing": a bolder line between two words; "Set all to" at the right, each button above its button on the cards.
- Changes (`SummaryStage`): a 2 px line in the strong border colour between two cards; the right part of the first row is as wide as the button column. Long labels (German) take two lines, hyphenated by the page language.

Checks: frontend typecheck passes, lint has no errors, 2312 tests; e2e `paste-word-list` and `paste-word-list-complete` pass (the full run was in iteration 24); measured in the browser at 1440, 921 and 375 px: same position and width as the card buttons.

**Iteration 31 (2026-12-05): the merge menu of "Set all to"**

- Request: the caret of "Merge" with "mine" or "new", as on `/tag/:id/clone`.
- Changes: `SetAllRow` (taken out of `SummaryStage`) uses `SplitButton`, which got `side`, `disabled`, `className` and `buttonClassName`. A choice sets every card to Merge and asks the draft preview of each, 4 at a time; a manual merge stays; a failed preview leaves its card without a choice, with one message. The labels exist already ("My version", "New version").

Checks: frontend typecheck passes, lint has no errors, 2314 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); tried against the local server, and measured at 1440, 921 and 375 px.

**Iteration 32 (2026-12-05): a corrected word stays in its tab**

- Requests: (a) a word of "Incomplete" or "Not found" stays in that tab after it is corrected, with a green tint or another mark; (b) the label of "Complete in Add word" is "Complete".
- **User decisions (PL-30):** the word shows only in its first tab, not also on "New"; a word kept as is stays too, green; a corrected word that matches a word of the user moves to "Existing", with a toast that has a text button to that tab. Rejected: show it on "New" too; an amber mark for a kept word; a line in the first tab for a duplicate.
- Changes: `SummaryRow.origin` is the first tab of a corrected word (derived: the stored row keeps its first draft). `NewWordsTable` got `done` (green tint and a check icon with "Ready to save"); the button column goes over the line below a row. A corrected row has "Edit" ("Complete" when kept as is) and "Drop" (`components/correctedWord.tsx`). `movedSeen` on a row: one toast for each move. `toastWithAction` in `lib/toast.tsx`. The aria label of "Complete" still says "Complete in Add word: …".
- Applied with no question: "Dismiss all" does not touch corrected words; a dropped corrected word stays, faded, with what the user wrote, until Undo; a corrected word that is "Same meaning as" an earlier one has Skip and Add below its row, and no green while it is skipped.

Checks: frontend typecheck passes, lint has no errors, 2315 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser at 1440, 921 and 375 px, and in the dark theme (the incomplete words and the match there were made in the stored list).

**Iteration 33 (2026-12-05): the buttons keep their places, the active one is selected**

- Requests: "Keep as is" shows as selected, with no change of the button area; on a completed word "Complete" shows as selected with the label "Edit", and "Keep as is" is "Keep original", which goes back to the kept word without what Add word added.
- **User decisions (PL-31):** "Keep original" asks for a confirm, then discards what the user wrote. "Drop" stays in place too and shows as selected. Rejected: discard at once; remember the text unsaved; a single "Undo" button for a dropped word.
- Changes: `WordActions` is one part for all states and both tabs (it replaces `CompleteAction`, `DropAction` and `wordAction.ts`). The selected look is the one of the choice buttons (dark fill, check mark). A second press takes back "Keep as is" or "Drop"; the other buttons of a dropped word are off. New action `keepOriginal`. `SummaryRow.canKeep`: "Keep original" is off, with its reason, with fewer than 2 good languages. A completed "Not found" word has "Edit" and "Drop".
- Applied with no question: the line below a kept word has no "Undo" link on "Incomplete" (the button takes it back); "Existing" keeps the link.
- Found in the browser check: the German label of iteration 32 ("Vervollständigen") made its button wider and the table scrolled sideways. The buttons have equal widths now, with hyphenation and a smaller German text, as "Set all to".

Checks: frontend typecheck passes, lint has no errors, 2316 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser in English and German at 1440, 921 and 375 px (the states were made in the stored list).

**Iteration 34 (2026-12-05): open words in the tab counts, no "Back", the tag hint**

- Requests: (a) the counts of "Incomplete" and "Not found" show only the words that are not finished; (b) no "Back" in the footer of the summary (the step list does it); (c) the hint of "No tag" and "Existing tag" on the row of the buttons on a desktop and under them on a phone, and no hint for "New tag".
- Changes: the count of the two tabs is the number that the footer waits for (not corrected, not dropped, not dismissed), so a tab with words can show 0; the tab that opens first still counts all its words. The hint is beside the buttons from 921 px (`IntakeTagPicker`; the clone review does not change). The string `tagHint.new` is gone in five languages.

Checks: frontend typecheck passes, lint has no errors, 2316 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser at 1440, 921 and 375 px.

**Iteration 35 (2026-12-05): a check mark for a count of 0, an icon for a word that was not found**

- Requests: (a) on the summary, a tab count of 0 shows as a check mark between the parentheses; (b) on the part-of-speech stage, the "Not found" mark is only an icon with its label on hover and tap, on the same row as the word.
- Changes: `CountTabsList` got `checkAtZero` (all four tabs of the summary; the meaning stage does not change; a screen reader still gets "(0)"). `PartOfSpeechStage` uses `IconTooltip` with the warning icon in place of the badge line.

Checks: frontend typecheck passes, lint has no errors, 2316 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser at 1440 and 375 px.

**Iteration 36 (2026-12-05): a word box in place of the text area**

- Request: a new part for the words of "Input", like a tag field with a comma as separator (`codemyui.com/tag-like-text-field-input-separator-using-comma`), where an earlier word can be corrected without the removal of the words after it.
- **User decisions (PL-32):** a word turns into text at once (← or Backspace at the start of the field, → at its end, or a click); each box has a ×; a repeated word stays, marked. Rejected: select a box first; × on a selected box only or no ×; do not add a repeated word.
- Changes: new part `components/WordListInput.tsx` (comma, Enter and paste finish a word; a space does not; capital letters stay; marks for a repeated word, one over 50 and one over 100 characters). Enter on an opened word goes to the end; a comma there starts a new word at that place. `parseList.markWords`. The stored text stays plain text, now with ", " between the words. The field is a textarea of one row: an input drops new lines that come with no paste event (found by e2e `paste-word-list`).

Checks: frontend typecheck passes, lint has no errors, 2324 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser at 1440 and 375 px, with a paste from the clipboard. Not tried on a real phone keyboard.

**Iteration 37 (2026-12-05): an opened word stays a box**

- Request: a middle state between normal text and a finished box for a word of the list that is edited; only a new word is normal text.
- Changes (`WordListInput`): an opened word is a box with a dotted border in the accent colour and a lighter background, with the cursor inside it. It keeps its × and its mark. → past the last word leaves the box and goes on to a new word. This changes PL-32 in the look only.

Checks: frontend typecheck passes, lint has no errors, 2326 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser at 1440 px in both themes.

**Iteration 38 (2026-12-05): the separator hint**

- Request: a hint next to the title "Words" that says that a comma separates the words.
- Changes: "Separate the words with a comma." next to the title, in five languages; it is the accessible description of the field.
- Found in the browser check: the placeholder of iteration 36 was cut off on a phone (the field does not wrap). It is shorter now ("Type or paste your words").

Checks: frontend typecheck passes, lint has no errors, 2326 tests; e2e `paste-word-list`, `paste-word-list-complete` and `tag-clone-review` pass (the full run was in iteration 24); checked in the browser at 375 px.

#### Slice 3b-6

**Overview for the user (say this first).** The lasting rules move into `features/word-intake.md`, a short record goes to `archive/`, and this plan is deleted.

**Steps.**
- Move the lasting rules into `.context/features/word-intake.md`, "Paste a list" (routes, stages, defaults, limits, storage, decisions PL-1 to PL-32 as a table, with their rejected options).
- Write `.context/archive/2026-12-word-intake-3-paste-list.md` (30 lines or fewer; see `archive/README.md`).
- Roadmap: step 3 Built in the status table; update the step 3 section.
- Point code comments that cite this plan to the feature file.
- Delete this plan. Update the "Plans in flight" table in `.context/README.md`.

**Suggested commit message.**
```
Folded word intake step 3 into features/word-intake.md, set step 3 to Built in the roadmap, wrote the archive record, pointed the code comments to the feature file and deleted the plan.
```

**As built.** (Write after the slice.)

## Open points

Each open point closes in the named slice. Ask the user at the start of that slice. Record the answer in the Review log. OP-1, OP-2 and OP-3 are **closed** (Review log 11, 17 and 15); OP-4 is **closed** (Review log 29).

| # | Severity | Closes in | Gap | Options (recommended first) |
|---|---|---|---|---|
| OP-1 | Moderate | 3a-1 (closed) | The `check` rule. "2 or more groups" can still mark many rows ("Haus" has house and floor). | (a) **Recommended:** count only the groups whose first sense lists the pasted word first (`word_order = 0`); `check` when 2 or more such groups. (For an English list every sense counts, so it is the same as (b).) (b) `check` for 2 or more groups. (c) A frequency gap: `check` when 2 or more groups and the second group's English lemma rank is less than 2 times the first one's. Decide on the measured share of `check` rows. |
| OP-2 | Minor | 3a-3 (closed) | Add the tag to the user's own matching words of the skipped rows. | (a) **Recommended:** a checkbox, on by default (as FC-14). (b) Never. |
| OP-3 | Moderate | 3a-2 (closed) | A sense has no word in a target language. | (a) **Recommended:** save the word without that language when 2 or more languages stay; the row says "No German word". (b) The row is incomplete. |
| OP-4 | Minor | closed | After a save with both Merge rows and to-do rows, what opens first. | Neither exists: the user completes the words and resolves the merges before the save (PL-20, PL-24). |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Moderate | The roadmap assumed that most words have one meaning. Measured: 17% to 18% of frequent DE, ES and FR words have one sense. "Ask when more than one" would ask about 80% of the rows. | Best guess for every row; sense groups by target words; `check` only for a real choice (PL-1). |
| 2 | Moderate | A pasted list has no part of speech, and 16% to 44% of frequent words have 2 or more. | A list-level select ("Auto" or one), with a part-of-speech stage before the meaning stage (PL-2). |
| 3 | Blocker | The batch body can pass the default 100 kB limit of `express.json` (`app.js:36`): 50 words with full conjugations in 5 languages. The save would fail with 413. | The batch route gets `express.json({ limit: '1mb' })`, registered before the global parser, as `app.js:35` (PL-10). |
| 4 | Moderate | The e2e lexicon differs between CI (the committed fixtures) and a local run (the full lexicon is kept, `--if-empty`). The groups and labels of "Haus" and "Bank" differ, so a spec that pastes real words is not stable. (Checked while writing: the fixture has "house" and "bank"; `meaning-key.spec.ts` does not seed rows, it reads the labels from the page.) | Each paste spec seeds its own invented rows in `lexeme_translations` and deletes them after the run (new helpers in `e2e/fixtures/db.ts`, slice 3a-6). |
| 5 | Moderate | Two rows of one batch can have the same meaning (two spellings, or two words for one meaning). Both would be saved. | The summary marks "Same meaning as row N", default Skip; the user can change the meaning or add anyway. Client only (PL-12). |
| 6 | Minor | A change of the target languages after `resolve` changes the groups. | The target languages are fixed after stage 1; a change on stage 1 calls `resolve` again and keeps the choices of rows whose chosen group still exists (PL-11). |
| 7 | Minor | A pasted word can be in lower case ("haus"); a German noun must be saved with its dictionary spelling. | A found word uses the dictionary spelling of its chosen group (`group.source`); a not-found word keeps the pasted text (PL-13). |
| 8 | Minor | "Save" with 0 words does nothing useful. | "Save N words" is disabled when N = 0 (PL-14). |
| 9 | Minor | Found while writing the plan: a sense can have no word in a target language (fixture: "house", "archetypal structure" has no Estonian word). "The same first word in each target language" does not say what a missing word does. | A missing word does not split a group: a sense joins an earlier group when all languages that both have agree, and they share at least one language (slice 3a-1). The measurement of OP-1 shows if this joins too much; then tell the user. |
| 10 | Minor | Found while writing the plan: `confidence` is for one part of speech, but stage 2 can change the part of speech with no new request. | The answer adds `confidenceByPartOfSpeech`. A group adds `source` (the dictionary spelling of the pasted word) for PL-13. |
| 11 | Moderate | OP-1, measured on 200 frequent words per list language (ranks 100 to 3000, four targets). Rows marked, German / Spanish / Estonian / French / English: (a) 64 / 66 / 45 / 73 / 70%; (b) 86 / 82 / 53 / 85 / 70%; (c) 41 / 32 / 28 / 42 / 70%. Two targets change (a) by 1 to 4 points. No option marks only a few rows. | **User decision 2026-12-03: rule (d)**, (a) and (c) together: 2 or more groups list the pasted word first, and the English rank of the second one is less than 2 times the first one's. Marks 30 / 25 / 21 / 35 / 70%. For an English list the groups are one English word, so (d) marks every ranked word with 2 or more groups. |
| 12 | Minor | A sense with no word in any target language would be a group with nothing to choose. | Left out, unless the word has no other sense (applied). |
| 13 | Minor | With a fixed part of speech, `resolve` answers its best guess when the word has no such part of speech (the hint rule). | Slice 3a-4: the page marks the row not found when `partsOfSpeech` does not have the fixed one. |
| 14 | Moderate | The best guess is sometimes odd (Spanish "real" gets the former currency first). It is the order of `translate()`. ("Start from a word" does **not** use that order: it has its own.) | No change then; the learner can pick another group. See Review log 26. |
| 15 | Moderate | OP-3, measured on 200 frequent words per list language: the best guess has no word in a non-Estonian target language for 16% to 18% of words (43% to 52% lack some language before Ekilex). None had fewer than 2 languages. | **User decision 2026-12-03: (a)**, save the word without that language when 2 or more stay; the row says which language is missing. The client sends no pick for it. |
| 16 | Moderate | Found in the check of 3a-2, on 1040 real lookups: the Add word form saves 54 of them differently from the raw lookup. Spanish verbs (all 40): 11 conditional and imperative cases have no field. Others: some words in lower case; derived degree forms added ("le meilleur", "more okay"). The form adds no required field. | **User decision 2026-12-03:** slice 3a-6 runs each draft through the form functions before the save (`applyLookup`, then `fieldsToCases`), and keeps the cases that have no field (`casesWithoutField`). No rule is written again, and the backend does not change. |
| 17 | Minor | OP-2: the tag on the user's own matching words of the skipped rows. | **User decision 2026-12-03: (a)**, a checkbox, on by default (as FC-14). The API field is `linkMatches`. |
| 18 | Minor | Found in 3a-3: a case value longer than 500 characters (`translation_cases.word`) answers 500, in `POST /api/words` today and so in the batch too. The form values and the dictionary values are much shorter. | Not changed in step 3. |
| 19 | Minor | UI strings of slice 3a-4. | **User decision 2026-12-03:** link "Start from a list of words"; title "Add all words from a list"; subtitle "Select a language, input the words and Ladu will do the rest."; stage 1 is "Input"; the choice is "Auto-select". |
| 20 | Minor | The plan had no visible way to clear a stored list; it would come back for 7 days. | **User decision 2026-12-03:** a "Start over" button with a confirm. |
| 21 | Moderate | Found in 3a-4: one pasted entry of more than 100 characters (a sentence with no comma) makes `resolve` refuse the whole list, and the page could only say that the lookup failed. | **User decision 2026-12-03:** the page names the entry under the text box and disables "Find words". |
| 22 | Minor | Found in 3a-4: with the wide column, the Back and Next buttons of the bottom bar sit inside the edges of the content. | **User decision 2026-12-03:** `/add-words` uses the normal column; no `staticData.wide`. |
| 23 | Minor | User review of slice 3a-4: the target languages were checkboxes; the rest of the app uses chips (`LanguagePicker`). | **User decision 2026-12-03:** the page uses `LanguagePicker` (new `options` prop), and a rule "one job, one part" is in `CLAUDE.md` and the design documents: a different control needs the user's approval. |
| 24 | Minor | The components of slice 3a-5, the step indicator of 3a-4 (a new part that was not approved) and the second set of language chips in the practice settings, under the new rule of Review log 23. | **User decision 2026-12-03:** a caret with radio buttons for the meanings (not "Change"), a chip for "Check only", the existing badge for the marks. Keep `IntakeStepper`. The practice settings use `LanguagePicker` (done). |
| 25 | Minor | Found in 3a-5: if a row changes while "Build words" runs, the summary would open with a row that has no draft. | The stage stays in that case (applied). |
| 26 | Moderate | Found in the browser check of 3a-5: the best guess for German "Bank" was "bed: area where a large number of shellfish is found", before "bank: institution". The order put the more frequent English word first. Three other rules were measured. | **User decision 2026-12-03: rule D** (the English rank multiplied by the position of the sense), built in `senseSortKey`. The reasoning, the other rules, the samples and the script: `research/word-intake-sense-order.md`. |
| 27 | Minor | Components and strings of slice 3a-6. | **User decision 2026-12-03:** approved: `StatCard` for the counts, a caret group, `RadioButton` for Skip/Add and the tag choice, the visibility radios as their own part, `TagCombobox` without its "create" row; "Same meaning as "Haus"". |
| 28 | Minor | The check of 3a-6: an English noun that is not in the lexicon gets no `singularEN` (no English noun fallback). | The e2e spec seeds the English entry of each invented word (applied; the words did not change). |
| 29 | Moderate | Re-check of 3b before slice 3b-1: a word that is finished in Add word after the save does not get the tag of the list, and with 0 complete words "Save" is disabled (PL-14), so the to-do list cannot open. | **User decision 2026-12-04:** move the save to the end. The user completes or drops every open row on the summary, then one save stores all words with the tag (PL-20). |
| 30 | Moderate | A not-found row can have no part of speech; a draft needs one, so Add word would lose the word. | **User decision 2026-12-04:** a type select on the row, required before "Complete in Add word". |
| 31 | Minor | Where Add word opens, now that it gives the word back to the list. | **User decision 2026-12-04:** the same tab (PL-21). No `storage` event and no two-tab cases. |
| 32 | Minor | The batch item has no clue, but Add word has the field. | **User decision 2026-12-04:** a batch item can carry a clue (PL-22). |
| 33 | Minor | Follows from 29: the tag choice is only in page state; list mode has actions that belong to the summary (tags, "Save and merge", "Change word type"); a completed word needs the duplicate check; a changed meaning makes a completed word stale. | Applied: the tag choice is stored; list mode hides the three actions; matches are asked at "Add to list"; a changed meaning or part of speech removes the completed word (PL-23). |
| 34 | Moderate | The plan sent a merge to the merge queue after the save, against "one save at the end". | **User decision 2026-12-04:** resolve the merge before the save, with the cards of the clone review and the result row of the merge queue (PL-24). |
| 35 | Minor | Follows from 34: two rows can match one own word; the merge screen needs two stored words; a merge can delete practice history. | Applied: one Merge for each own word; a draft preview route; the confirm of the merge queue (PL-25). |

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| PL-1 | 2026-12-03 | Ladu preselects the best sense group of every row. Senses with the same first word in each target language are one group. Only a real choice is marked `check`. Changes WI-19 (WI-29). Reason: only 17% to 18% of frequent DE, ES and FR words have one sense (16% to 19% one English translation; Estonian 45%), and the `translate()` order gives good first senses (Haus → house "human abode", Bank → bank "institution", laufen → run "to move quickly"). | Never ask; ask for every multi-sense word. |
| PL-2 | 2026-12-03 | The paste stage has "Auto" or one part of speech for the whole list. With "Auto", a part-of-speech stage comes before the meaning stage. Reason: 16% to 24% of frequent DE, ES and FR words (English 44%) have 2 or more parts of speech. | One part of speech always; ask for every word with 2 or more. |
| PL-3 | 2026-12-03 | ~~Save the complete words; incomplete and not-found words stay on a to-do list after the save.~~ Replaced by PL-20 (2026-12-04). | A word form in a dialog; drop an incomplete language silently. |
| PL-4 | 2026-12-03 | A new page `/add-words`, with a "Paste a list" link on Add word next to "Start from a word". | A tab on Add word; a menu entry. |
| PL-5 | 2026-12-03 | The endpoints take intake items `{ text, partOfSpeech?, meaning?: { lemma, sense }, context? }`. Hints are used only when they are candidates (as M-7). A candidate id is the meaning key (`partOfSpeech|lemma|sense`). `context` is accepted and not used in step 3. No JSON paste for users (WI-30). | A JSON paste box; plain words only (an API change in step 5). |
| PL-6 | 2026-12-03 | Batch limit 50. Target languages = the account languages minus the list language; the user can untick one. Duplicate defaults as FC-13 (`meaning` and `strong` Skip, `weak` Add). | — |
| PL-7 | 2026-12-03 | No Ekilex call in `resolve`; Ekilex only for the chosen group, in `drafts`. | One Ekilex call per word and part of speech. |
| PL-8 | 2026-12-03 | Two PRs: 3a (paste, review, save; slices 3a-1 to 3a-6) and 3b (complete, merge; 3b-1 to 3b-6). Branches `word-intake-3a-paste-list` and `word-intake-3b-todo-merge` (3b after 3a is merged and on staging). | One PR (12 slices). |
| PL-9 | 2026-12-03 | Approach A: stateless server calls; the wizard state is in the browser (`localStorage`, `ladu.intake.<user>`, 7 days). No database migration. | B: a server-side batch table (a migration, a cleanup job, stored pasted text is a GDPR note; not needed for a 50-word batch that takes minutes). C: one call that builds everything (it builds forms before the user confirms the part of speech and the meaning, against the user's order, and repeats work for each changed row). |
| PL-10 | 2026-12-03 | The batch save route reads bodies up to 1 MB (`express.json({ limit: '1mb' })`, registered as `app.js:35`). Review log 3. | The default 100 kB. |
| PL-11 | 2026-12-03 | The target languages are fixed on stage 1. A change calls `resolve` again and keeps the choices of rows whose chosen group still exists. | Change target languages on a later stage. |
| PL-12 | 2026-12-03 | A row with the same chosen meaning key as an earlier row shows "Same meaning as row N", default Skip; the user can change the meaning or add anyway. Client only. | — |
| PL-13 | 2026-12-03 | A found word is saved with the dictionary spelling of its chosen group ("Haus"), not the pasted text ("haus"). A not-found word keeps the pasted text. | — |
| PL-14 | 2026-12-03 | "Save N words" is disabled when N = 0, and (PL-20) while a row is open. | — |
| PL-20 | 2026-12-04 | One save, at the end. The user completes or drops every incomplete and not-found row before it; "Dismiss the incomplete words" drops all of them. | A to-do list after the save (the old PL-3): finished words got no tag. |
| PL-21 | 2026-12-04 | "Complete in Add word" opens in the same tab, in list mode. "Add to list" saves nothing. | A new tab with a `storage` event; a form in a dialog. |
| PL-22 | 2026-12-04 | A batch item can carry a clue. | Hide the clue field in list mode. |
| PL-23 | 2026-12-04 | List mode has no tag picker, no "Save and merge" and no "Change word type". A change of the meaning or part of speech removes the completed word. | — |
| PL-24 | 2026-12-04 | "Words you already have" uses the cards of the clone review (Skip, Add, Merge). Merge is resolved before the save: "Use mine", "Use new" or the merge screen. The batch save adds and merges in one transaction. | The merge queue after the save; always the full merge screen; an automatic merge. |
| PL-25 | 2026-12-04 | Only one row can merge into one own word. A merge that deletes practice history asks for a confirm at the save. | — |
| PL-26 | 2026-12-05 | "Keep as is" saves an incomplete word without the languages that have a problem (polish iteration 8). The server rules do not change. | Save the languages with empty required fields. |
| PL-27 | 2026-12-05 | "Build words" waits until the user confirms each doubtful word (polish iteration 14). A word that was not found needs nothing. | Only the "To confirm" tab and the mark. |
| PL-28 | 2026-12-04 | The tag clone resolves its merges before the clone, as PL-24, and the merge queue is removed (polish iteration 1; `features/word-intake.md`, FC-30). The table `merge_queue` stays for one release. | Keep the queue page for old pairs; drop the table in the same PR. |
| PL-29 | 2026-12-05 | An Estonian word from Ekilex has a mark on the summary and an "Edit" link; "Save" does not wait for it (polish iteration 20). Reason: Ekilex selects the word by the English word, not by the meaning. | "Save" waits until the user confirms each one; record it in the backlog only. |
| PL-30 | 2026-12-05 | A corrected word stays in "Incomplete" or "Not found", marked as ready, and is not listed on "New". One that the user already has moves to "Existing", with a toast (polish iteration 32). | Show it on "New" too; leave a kept word as before; keep a duplicate in its first tab with its own choice. |
| PL-31 | 2026-12-05 | The buttons of an incomplete or not-found word keep their places, and the active one is selected, "Drop" too. "Keep original" asks for a confirm, then discards what the user wrote in Add word (polish iteration 33). | Discard at once; remember the text unsaved; one "Undo" button for a dropped word. |
| PL-32 | 2026-12-05 | The words of "Input" are boxes that behave as normal text: a word opens at once with the arrows, Backspace or a click; each box has a ×; a repeated word stays, marked (polish iteration 36). | Select a box first, then open it; × only on a selected box; do not add a repeated word. |
