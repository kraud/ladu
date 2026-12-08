# Plan: Word intake 4b, limits for a pasted text and a pasted list

Status: **In progress. Planned on 2026-12-08. Slices L1 to L4 built on 2026-12-08. Next: slices 4b-5 and 4b-6 of the step-4 plan.** This plan adds to PR 4b of `.context/plans/word-intake-4-paste-text.md` (branch `word-intake-4b-paste-text`, not merged; user decision, 2026-12-08). It runs after slice A5 of `.context/plans/word-intake-4b-auto-finish.md` and **before** slices 4b-5 (e2e, docs) and 4b-6 (close) of the step-4 plan, so the e2e and the docs of 4b-5 use the new limits. Slice 4b-6 also folds this plan into `features/word-intake.md` and deletes it.

Goal: a user can add more words from one text or one list, and the run stays safe and clear.

Success:
- (a) A text has 1 to 3,000 characters (now 5,000).
- (b) One run takes up to 250 different base forms (now 100), in text mode and in list mode.
- (c) The browser sends `resolve` and `drafts` in groups. The loading screen shows the real progress.
- (d) When Estonian is the language of the text or list, or a target language, and the run has more than 50 words, the page says that the run can be slow.
- (e) The automatic result says how many words were left out because of the limit.
- (f) The server still takes at most 100 items for each `resolve` and `drafts` request. Only the batch save takes 250.

## Branches and PRs

| PR | Branch | Slices | What the user gets |
|---|---|---|---|
| 4b (open, #188) | `word-intake-4b-paste-text` | L1 to L4 of this plan, then 4b-5 and 4b-6 of the step-4 plan | 250 words in one run, a 3,000-character text, real progress, the Estonian warning, the over-limit line. |

- Each slice is one commit. The user makes all commits. Never commit yourself.
- After each slice, give a suggested commit message. End it with the attribution line that the session gives.

## How to work through this plan

- First read `CLAUDE.md` ("How we work together"). All writing is in ASD-STE100 Simplified Technical English. Then read `.context/guides/testing-policy.md` and `.context/features/word-intake.md` ("Paste a list", "Paste a text", "The automatic result").
- Do one slice at a time. Start each slice with its "Overview for the user". Say it **before** you change a file. Stop at the end of each slice, give the commit message, and wait.
- At the start of a slice, present its open points together, sorted by severity, recommended option first. Record each answer in the Review log.
- Show the proposed English strings at the start of each UI slice. Write the approved strings in the five files `frontend/public/locales/{en,es,de,ee,fr}/wordRelated.json`.
- Before you add or change a UI part, check `.context/design/05-components.md`, section 0.
- After each slice, add an "As built" note under it.

## Concepts (plain language)

- **Per-request limit and total limit.** The server checks each request alone: "at most 100 items in this call". The browser holds the total: "at most 250 words in this run". The browser splits 250 words into calls of 100, 100 and 50. The server never sees more than 100 at a time.
- **Body limit.** Express refuses a request body that is larger than a set size. The default is 100 kB. `resolve` with about 160 items is larger than that (PT-17). With groups of 100, the default limit stays safe.
- **Proxy time limit.** Cloudflare, in front of the server, stops a request that takes more than about 100 s. A group must finish well before that.
- **Determinate progress bar.** A bar that shows a measured amount ("2 of 3 parts done"), not only that time passes.

## Facts from the code (checked on 2026-12-08)

### Limits
- Backend `backend/services/intake/types.ts`: `MAX_INTAKE_ITEMS = 100` (line 26) limits `parseIntakeItems` (resolve, line 100), `parseDraftItems` (drafts, line 122) **and** `parseBatch` (`/words/batch`, line 164). `MAX_EXTRACT_TEXT_LENGTH = 5000` (line 30).
- Frontend: `MAX_TEXT_CHARACTERS = 5000` and `MAX_SELECTED = 100` in `features/intake/chooseWords.ts` (lines 9, 12); `MAX_LIST_ITEMS = 100` in `features/intake/parseList.ts` (line 4).
- Body limits, `backend/app.js`: `/api/words/batch` has 1 MB (line 37); every other route has the default 100 kB (line 40), also `resolve` and `drafts`.
- Measured in PT-17 (2026-12-06): `resolve` 180 ms for 100 items; `drafts` 1.4 to 2.1 s for 50; the batch body about 112 kB for 50 (so about 560 kB for 250).

### Ekilex in `drafts`
- `drafts` runs 4 rows at a time (`services/intake/drafts.ts:20`, `DRAFT_CONCURRENCY`).
- Each Ekilex call has a 5 s timeout (`services/dictionary/eki.ts:49`). There is no cache ("Nothing is saved or cached", `services/dictionary/draft.ts:8`).
- One Estonian row can make several calls in sequence: the meaning search (`ekilexEstonian`, when the dictionary has no Estonian word), then `api/word/ids`, then up to 3 `api/paradigm/details` (`MAX_HOMONYMS`), and `api/word/details` for an adjective. Worst case about 5 calls × 5 s = 25 s for one row.
- Estonian nouns and verbs use the local lexicon first; adjectives, adverbs, conjunctions and prepositions always go to Ekilex (`services/dictionary/registry.ts:128-137`).
- A group of 100 is 25 rows on each of the 4 lanes. At 1 s for each row that is about 25 s. With a slow Ekilex it can pass 100 s.

### Rate limit
- There is no rate limiter on `extract`, `resolve` or `drafts` (`routes/dictionaryRoutes.js:8-10`). Only `lib/demo.ts` has its own limiter. The backend has no `express-rate-limit` package. OP-5 of the step-4 plan decided "none" for `extract`, when the limit was 100.

### Frontend calls
- The automatic run: `runPipeline` in `features/intake/useAutoFinish.ts` makes one `resolveIntake` and one `buildDrafts` call. The run is atomic (AF-3): one `autoFinished` at the end; a failure changes nothing, and `retry` starts again from the same stage.
- The steps view: "Look up" and "Build words" call `useResolveIntake` and `useBuildDrafts` (`features/intake/hooks.ts`, used in `pages/AddWordsPage.tsx:59-62`). They also need groups.
- `AutoRunScreen` (`components/AutoRunScreen.tsx`) uses `LoadingStory` with `endless`; `LoadingStory` has no progress value ("No value: the bar shows time passing", `components/common/LoadingStory.tsx:43`).

### Stored state
- `write` in `intakeState.ts:381-388` catches a failed `localStorage.setItem` and does nothing. About 0.5 MB for each 100 words (estimate of the brief): about 1.25 MB for 250. The common browser limit is 5 MB for each site. Measure it in L4.

### The over-limit count
- `autoSummary` counted the new base forms over the limit until commit `dbcf59c4` (2026-12-08). The user removed that line ("New base forms over the limit of 100 are not counted", `features/word-intake.md:371`). This plan brings back a way to show it (OP-6).

## Slices

### Slice L1: The new limits and the groups (no new UI)

**Overview for the user (say this first).** This slice changes the numbers and splits the calls. A text has at most 3,000 characters. One run has at most 250 words, in the text and in the list. The browser sends `resolve` and `drafts` in groups. The server still takes 100 for each call, and only the save takes 250. Explain "per-request limit" and "total limit", and the body limit. At the start, present OP-1, OP-2 and OP-5.

**Files.**
1. `backend/services/intake/types.ts`: `MAX_EXTRACT_TEXT_LENGTH = 3000`. New `MAX_BATCH_ITEMS = 250` for `parseBatch`. `MAX_INTAKE_ITEMS` stays 100 (comment: the browser sends groups; see this plan).
2. Frontend `chooseWords.ts`: `MAX_TEXT_CHARACTERS = 3000`, `MAX_SELECTED = 250`. `parseList.ts`: `MAX_LIST_ITEMS = 250`. New constant `GROUP_SIZE` (100 for `resolve`; the size for `drafts` comes from OP-2), with a comment that names `MAX_INTAKE_ITEMS`.
3. `features/intake/api.ts`: `resolveIntake` and `buildDrafts` split their items into groups and send them **one after the other**, and give the answers back in the order of the items. An optional `onGroup(done, total)` callback. One small pure helper `inGroups(items, size)`.
4. `useAutoFinish.ts`: the run uses the grouped calls; the retry follows OP-1.
5. `hooks.ts`: "Look up" and "Build words" use the same grouped calls.
6. The strings that name a number take it from the constant (`{{max}}`). Check every string with "100" or "5,000" in the five files.
7. Rate limit: as OP-5 decides.

**Tests.**
- Backend: `extract` with 3,001 characters answers 400; with 3,000, 200. `/words/batch` with 250 items is accepted, with 251 answers 400. `resolve` with 101 items still answers 400.
- Frontend unit: `inGroups` (empty, 100, 101, 250). Flow (MSW): a list of 250 words makes 3 `resolve` calls of 100, 100 and 50, and the rows are in the right order. A failure in the second group: as OP-1.
- Measure (write the numbers in "As built"): the batch body of 250 words; one `drafts` group with Estonian as a target language against the real Ekilex (local, test account).

**Done check.** In `backend/` and `frontend/`: `npm test`, `npm run typecheck`, `npm run lint`.

**Docs.** `features/word-intake.md`: PL-6 (250), PT-7 (3,000), PT-17 (100 for each request, 250 for the save, the groups); the API section.

**Suggested commit message.**
```
Word intake: a text has at most 3,000 characters and one run takes up to 250 words, in a text and in a list. The browser sends resolve and drafts in groups; the server still takes 100 items for each call, and the batch save takes 250 (MAX_BATCH_ITEMS). Word intake 4b, slice L1.
```

**As built (L1, 2026-12-08).** OP-1, OP-2 and OP-5 closed (Review log 4 to 6). Differences from the plan:
- OP-2 (user choice c): `drafts` uses groups of 25 only when a row has Estonian (a pick in Estonian or `ekilexFor`), else 100 (`api.ts`, `ESTONIAN_DRAFT_GROUP_SIZE`). The rule reads the request, not the account languages.
- OP-1 (resume): `GroupMemo` in `api.ts`, a map from the body of a group to its answer. The automatic run keeps one (`useAutoFinish`), and "Look up" and "Build words" keep one each (`hooks.ts`); a success clears it. `extract` is one call and is sent again on a retry.
- `onGroup(done, total)` is in `api.ts` already; L2 uses it for the progress.
- No string changed: every string with a limit takes it from the constant.
- The test fake (`test/msw/intakeHandlers.ts`) has a new option `failCalls` (fail the n-th call of one kind).
- Measured on the dev server (test account; 250 frequent English words; targets Spanish, German, French; nothing saved): `resolve` 65 to 104 ms for each group of 100; `drafts` 59 to 183 ms for each group of 100 (240 rows had a meaning); the batch body 483 kB for 240 words, so about 500 kB for 250 (the limit is 1 MB). **Not measured:** a `drafts` group with Estonian against the real Ekilex. The local `.env` has no `EKILEX_API_KEY`, so the local backend cannot call Ekilex.
Tests: backend: `extract` takes 3,000 characters and refuses 3,001; the batch saves 250 words and refuses 251 (`wordBatch.test.js`, 1 new test); `resolve` and `drafts` still refuse 101. Frontend: new `api.test.ts` (7 tests: `inGroups`; `resolve` in groups of 100, in order; the progress callback; a failed group and the resume; `drafts` in groups of 100, and of 25 with an Estonian pick or with `ekilexFor`); 1 new page test (a list of 120 words: 2 groups, Retry sends only the second); the tests at the old limits now use the constants or 250 and 3,000. `npm test`: backend 3376 tests in 97 files, frontend 2447 tests in 166 files, green. `npm run typecheck` green in both. `npm run lint`: 0 errors (old warnings: 33 backend, 4 frontend).

### Slice L2: Real progress and the Estonian warning

**Overview for the user (say this first).** The loading screen now shows how much of the run is done. When Estonian is in the run and the run has more than 50 words, the page says that it can be slow. Explain the determinate progress bar. `LoadingStory` is a shared part: it gets an optional value, and section 0 of `05-components.md` changes. At the start, present OP-3 and OP-4. Show the strings first.

**Files.**
1. `components/common/LoadingStory.tsx`: optional `value` (0 to 1). With a value, the bar shows it and has `aria-valuenow`; without it, the bar works as today. The demo start does not change.
2. `AutoRunScreen.tsx`: takes the progress of the run. One step for `extract`, one for each `resolve` group, and one for each `drafts` group (the `drafts` groups take the most time). The step line keeps the part ("Building words…") and adds the count, for example "Building words: 100 of 250".
3. The steps view: "Build words" shows the same count on its busy button (OP-3).
4. The warning, as OP-4 decides. Proposed string: "Estonian can make this slower, because Ladu also asks an online dictionary." Shown only when Estonian is the language or a target language and the run has more than 50 words.
5. `05-components.md` section 0: the `LoadingStory` row names the `value` prop.

**Tests.** Flow: a run of 250 words shows the count after each group (MSW with a delay). The warning shows with Estonian and 51 words; it does not show with Estonian and 50 words, or without Estonian.

**Docs.** `features/word-intake.md`, "The automatic result": the progress and the warning.

**Suggested commit message.**
```
Word intake: the loading screen of a run shows the real progress ("Building words: 100 of 250"), and LoadingStory takes an optional value. With Estonian in the run and more than 50 words, a line says that the run can be slow. Word intake 4b, slice L2.
```

**As built (L2, 2026-12-08).** OP-3, OP-4, the bar and the strings closed (Review log 7 to 10). Differences from the plan:
- The progress counts words, not groups: `GroupProgress` is `{ done, total, groups }` (`api.ts`); the count shows only with 2 or more groups.
- `LoadingStory` got two props, not one: `value` (the measured bar, `aria-valuenow`, no fill animation; a width transition, none with reduced motion) and `note` (a line that stays). Section 0 of `05-components.md` names both.
- OP-4 (user choice "both"): the Input view uses a rough count (`roughWordCount` in `chooseWords.ts`, runs of letters) for a text, and the list count for a list; while it builds, `isSlowBuild` (`api.ts`) gives the exact rule. On the steps view the line is next to the busy "Build words" button.
- The footer button of the Input view keeps "Finding words…" during the whole run (as A2); the progress line next to it counts the words.
Strings: `auto.step.resolveCount`, `auto.step.draftsCount`, `auto.estonianSlow`, `meaning.buildingCount`, in the five files.
Tests: `api.test.ts` (the progress counts words; `isSlowBuild`, +1); new `useAutoFinish.test.ts` (`autoRunValue`, 2); `AddWordsPage.test.tsx` +5: the Input warning for 51 words with Estonian, not 50, not without Estonian; "Build words" of 60 Estonian rows (groups 25, 25, 10; the busy button "Building words: 25 of 60"; the warning); the automatic run of 60 Estonian rows (the warning before the run; the loading screen "Building words: 25 of 60" with the bar at 59 and the warning). Frontend `npm test`: 2455 tests in 167 files, green; `npm run typecheck` green; `npm run lint` 0 errors (4 old warnings). The backend did not change.
Browser (test account, 1280 px, an English text of 2,239 characters to Spanish, German, Estonian and French, nothing saved): the Input view shows the warning; the bar went 0, 10, 18 (looking up 100 of 236), 30, 38, 45, 53, 61 (building in groups of 25 of 226); the warning stays under the changing line; the result had 224 new words; no console error. The local backend has no Ekilex key, so the Estonian calls failed fast; a real Ekilex is slower.

### Slice L3: The words over the limit in the result

**Overview for the user (say this first).** When a text has more than 250 new base forms, the run uses the 250 most relevant (PT-5). The result view does not say this now. This slice shows it, as OP-6 decides. Show the strings first.

**Files.** As OP-6 decides. For option (a): `autoSummary` in `summary.ts` counts again the new base forms that `defaultTicks` left out and that are not selected (rule R-1 of the auto-finish plan); `stages/AutoResultView.tsx` shows one line on the "Discarded words" card.

**Tests.** Unit: the count (0 with fewer than 250 new base forms; N over the limit; a word that the user unticked is not counted). Flow: the line shows with 260 new base forms.

**Docs.** `features/word-intake.md:371`: replace "not counted (user decision, 2026-12-08)" with the new rule.

**Suggested commit message.**
```
Word intake, text: the automatic result says how many new words were left out because of the limit of 250. Word intake 4b, slice L3.
```

**As built (L3, 2026-12-08).** OP-6 and the strings closed (Review log 11, 12). `autoSummary` has `more.overLimit` again (the code that commit `dbcf59c4` removed: rule R-1 of the auto-finish plan). The "Discarded words" card shows when `notFound + incomplete + overLimit > 0`; its big number stays the not-found words. Its lines are in one column: the incomplete translations, then the limit line; "Go through the steps to add them." shows only with no other line, because the limit line says it itself. Strings `auto.overLimit_one/_other` in the five files (Spanish and Estonian follow the wording of `moreHint`). Tests: `summary.test.ts` (the limit is counted, a word that the user unticked is not; 0 below the limit, +1); `AddWordsPage.test.tsx` +1 (252 new rows: the line on the "Discarded words" card, no hint). Frontend `npm test`: 2457 tests in 167 files, green; `npm run typecheck` green; `npm run lint` 0 errors (4 old warnings). Browser (test account, 1280 px, an English list-like text of 2,204 characters with 320 words): the card shows "5 discarded words", "And 37 incomplete translations can be added." and "And 45 more new words are over the limit of 250. Go through the steps to choose them."; no console error. Nothing saved.

### Slice L4: 250 words on a phone, and the stored state

**Overview for the user (say this first).** This slice measures. It does not add a feature unless a measure fails. It checks that the stages work with 250 words on a phone, and that the stored state fits. A failed write of the stored state is silent today. At the start, present OP-7. If a measure fails, report it by severity and ask before a fix.

**Steps.**
1. Browser (Playwright MCP, test account, the local dev server): a text with about 250 new base forms. At 375 px with 4× CPU slowdown: open "Choose words", tick and untick, change stages, open the result view. Write down the time of each step.
2. The size of `ladu.intake.text.<user id>` and `ladu.intake.<user id>` with 250 words (in the browser: `localStorage.getItem(key).length`).
3. A failed write, as OP-7 decides.

**Done check.** The numbers are in "As built". A slow stage (more than about 200 ms for one tick) is reported to the user, with options. A virtual list would be a new part: ask first.

**Suggested commit message.** Only if files change; write it then.

**As built (L4, 2026-12-08).** The measures found two older defects; the user chose a fix for each (Review log 13 to 15).
- Measured on a production build (`vite build` and `vite preview` against the dev backend; the dev build is 2 to 3 times slower), test account, a text of 2,204 characters with 310 new rows and about 250 selected, 375 px, CPU 4× slower. Before: one tick 0.7 to 0.9 s of blocking (desktop, no slowdown: about 0.2 s); "Look up" to "Part of speech" 1.2 s; "Next" to "Meaning" 1.0 s; "Build words" to "Summary" 0.47 s at most. After the fix: one tick 0.11 to 0.12 s; "Look up" to "Part of speech" 0.11 s; "Next" to "Meaning" 0.19 s. The columns stay as before (Part of speech: 2 on a phone, 3 on a desktop; Choose words: 3 on a desktop, 1 on a phone with a long word).
- `useWordColumns(list, words)`: a second argument, a key of the words; `ChooseWordsStage` passes the tab, the text and the choices, `PartOfSpeechStage` the tab and the part of speech of each row.
- The stored state: 1.63 million characters for one text with 254 words (the brief estimated about 0.5 MB for 100 words: it is about 3 times more). The limit measured about 5.2 million characters in Chromium and in WebKit (Playwright builds; a real iPhone was not tested). Writing takes about 18 ms on the slowed CPU. No size cut: not needed.
- The toast text is the one of OP-7 (a); it says "list" also on the text page.
- Known edge: `autoSummary` counts the words over the limit with `defaultTicks` of all rows (no kept ticks). After "Edit" with a text that shares words with the old one, the line of L3 can be off by the number of kept ticks. Not fixed (rare; the count is a hint).
Tests: `chooseWords.test.ts` +1 (a new text stays at the limit: the kept ticks count first, the least relevant new rows are left out); `AddWordsPage.test.tsx` +1 (a refused write shows one toast, not one for each change). The measure has no unit test (jsdom has no layout); the browser numbers above are its check. Frontend `npm test`: 2459 tests in 167 files, green; `npm run typecheck` green; `npm run lint` 0 errors (4 old warnings).

### After L4

Run slices 4b-5 and 4b-6 of `.context/plans/word-intake-4-paste-text.md`. The e2e of 4b-5 does not walk 250 words (the flow tests cover the groups). Slice 4b-6 also folds this plan into `features/word-intake.md`, names it in the archive record, and deletes it.

## Open points

| # | Severity | Closes in | Gap | Options (recommended first) |
|---|---|---|---|---|
| OP-1 | Moderate | L1 | A group fails in the middle of a run (for example group 3 of `drafts`). AF-3 says that a failure changes nothing. | (a) **Recommended:** the run stays atomic for the page, but the hook keeps the answers of the groups that are done in memory; "Try again" sends only the groups that failed or did not run. (b) "Try again" starts the whole run again (simple, but slow with Estonian). |
| OP-2 | Moderate | L1 | The size of a `drafts` group. With 100 and a slow Ekilex, one group can pass the 100 s of Cloudflare. | (a) **Recommended:** 25 rows for each `drafts` group (about 6 s each at 1 s for each row; 10 groups for 250; smoother progress). (b) 100, as `resolve`; measure first. (c) 25 only when Estonian is in the run, else 100. |
| OP-3 | Minor | L2 | The steps view has no loading screen; "Build words" is a busy button. | (a) **Recommended:** the busy button shows the count ("Building words: 50 of 250"). (b) No count in the steps view. |
| OP-4 | Minor | L2 | Where and when the Estonian warning shows. Before `extract`, the number of words in a text is not known. | (a) **Recommended:** on the loading screen and on the busy "Build words" button, under the progress line, when the `drafts` part has more than 50 rows. The number is then exact. (b) On the Input view, under the button, from a rough word count of the text and from the list count. (c) Both. |
| OP-5 | Minor | L1 | Rate limit. 250 words now make up to about 10 `drafts` calls, and each Estonian row can make several Ekilex calls with our API key. | (a) **Recommended:** none in this plan, as OP-5 of the step-4 plan; Part B (`word-intake-estonian-data.md`) caches the Ekilex answers. (b) A limiter for each user on the three intake routes (a new dependency). |
| OP-6 | Minor | L3 | How the result shows the words over the limit. | (a) **Recommended:** one line on the "Discarded words" card: "N more words are over the limit of 250. Go through the steps to choose them." (b) A muted mark on those words in the text, with a legend entry. (c) Both. |
| OP-7 | Minor | L4 | A failed write of the stored state is silent. | (a) **Recommended:** one toast, once for each page visit: "Ladu could not keep this list on this device. Finish it before you close the page." (b) Keep it silent (the size is far under 5 MB). |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Moderate | The brief raised `MAX_INTAKE_ITEMS` to 250, but it limits `resolve`, `drafts` and the batch save for each request. 250 in one `resolve` call passes the 100 kB body limit. | Keep 100 for each `resolve` and `drafts` request; a new `MAX_BATCH_ITEMS = 250` for the save (user, 2026-12-08). |
| 2 | Moderate | The steps view also calls `resolve` and `drafts` (`hooks.ts`), not only the automatic run. | L1 changes `api.ts`, so both paths get the groups. |
| 3 | Minor | Slices 4b-5 and 4b-6 of PR 4b were open. | This plan goes into PR 4b before 4b-5 (user, 2026-12-08). |
| 4 | Moderate | OP-1: a group fails in the middle of a run. | 2026-12-08, L1: resume. The page still changes only when every group succeeds; the browser keeps the answers of the finished groups, and the next call with the same group uses them (user). |
| 5 | Moderate | OP-2: the size of a `drafts` group. | 2026-12-08, L1: 25 rows when Estonian is in the request (a pick in Estonian or `ekilexFor`), else 100 (user). |
| 6 | Minor | OP-5: a rate limit on the intake routes. | 2026-12-08, L1: none now; Part B caches the Ekilex answers (user). |
| 7 | Minor | L2: how the bar of the automatic run fills. | 2026-12-08, L2: one bar for the whole run, by fixed shares: finding words 10%, looking up 20%, building 70%; each part fills its share group by group; the bar never goes back (user). |
| 8 | Minor | OP-3: a count on the busy "Build words" button. | 2026-12-08, L2: yes, "Building words: 50 of 250", only with 2 or more groups (user). |
| 9 | Minor | OP-4: where the Estonian warning shows. | 2026-12-08, L2, user chose (c), both: on the Input view before the run (a rough word count of the text, or the list count, when Estonian is the language or a target language), and while building (the loading screen and the busy "Build words" button, when the build has more than 50 rows and a row has Estonian). |
| 10 | Minor | L2 strings. | 2026-12-08: approved as proposed (`auto.step.resolveCount`, `auto.step.draftsCount`, `meaning.buildingCount`, `auto.estonianSlow`). |
| 11 | Minor | OP-6: how the result shows the words over the limit. | 2026-12-08, L3, user chose (b): one line on the "Discarded words" card. (Recommended was the "new words" card, as these words are not discarded.) |
| 12 | Minor | L3 strings. | 2026-12-08: approved as proposed (`auto.overLimit_one`, `auto.overLimit_other`). |
| 13 | Moderate | Found in L4: after "Edit" and a new text, the kept ticks of the rows in both texts and the default ticks of the new rows together passed the limit ("Look up 253 words"; `intakeState.ts`, case `extracted`). The lookup works in groups, but the save takes 250, so the save would fail. Older than this plan. | 2026-12-08, L4, user: cap the merge. `defaultTicks(rows, taken)`: the kept base forms count first, then the new rows by relevance up to 250. |
| 14 | Moderate | Found in L4: with 250 words one tick on "Choose words" blocked a slow phone for 0.7 to 0.9 s (production build, 4× CPU); the stage changes 1.0 to 1.2 s. A CPU profile: 1.5 s of 2.9 s in `measure` of `useWordColumns.ts` (a style write and a width read for each of 310 rows, after every render). | 2026-12-08, L4, user: fix the measure (one write pass, one read pass; measure only when the words or the width change). After: 0.11 to 0.19 s. A virtual list is not needed. |
| 15 | Minor | OP-7: a failed write of the stored state is silent. Measured: one text with 254 words is 1.63 million characters; the limit is about 5.2 million (Chromium, WebKit). | 2026-12-08, L4, user: one toast for each visit of the page (`addWordsPage.notStored`). |

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| LM-1 | 2026-12-08 | Part A (limits) and Part B (Estonian data) are two plans. Part B: `word-intake-estonian-data.md`. | One plan. |
| LM-2 | 2026-12-08 | This plan is part of PR 4b, before 4b-5. | Finish 4b first; a new PR after 4b. |
| LM-3 | 2026-12-08 | The pasted word list also takes 250 words. | Keep 100 for the list. |
| LM-4 | 2026-12-08 | 100 items for each `resolve` and `drafts` request; 250 for one batch save (one transaction, about 560 kB of the 1 MB limit). | 250 on all three; the save in groups of 100 (a failure in the middle saves only some words). |
| LM-5 | 2026-12-08 | A text has at most 3,000 characters. | 5,000. |
