# Plan: Word intake step 2, duplicates in tags (follow and clone)

Status: **planned on 2026-12-01. PR 2a is in progress: slices 2a-1 to 2a-6 are built (PR 2a is complete); the speed gate passed. The lasting rules of PR 2a are in `.context/features/word-intake.md`, "Follow and clone". PR 2a is merged and deployed. PR 2b is built: slices 2b-1 to 2b-6. The lasting rules are in `.context/features/word-intake.md`. Open: the fold (second commit of slice 2b-6), after the user's approval.** It is linked in the roadmap status table (`.context/plans/word-intake-roadmap.md`, step 2 row) and listed in `.context/README.md` under "Plans in flight". This is step 2 of `.context/plans/word-intake-roadmap.md` ("Step 2: Duplicates in tags (follow and clone)", lines 136 to 152). It needs step 1, which is built (`.context/features/word-intake.md`; record `.context/archive/2026-11-word-intake-1-duplicates-merge.md`).

Goal: a learner follows or clones a public tag. Ladu does not fill the learner's dictionary with words that the learner already has.

Success:
- (a) A followed word that matches an own word (a meaning match or a strong text match) does not show in `/words`, in Practice or on the dashboard. On the tag page, the user can undo the hide for each word.
- (b) Before a tag clone, Ladu shows a review of the matches. By default, Ladu skips the duplicates. Ladu can link the user's matching words to the new tag. A merge queue with a bulk merge lets the user merge dozens of duplicates with a few clicks.

## Branches and PRs

Step 2 has two PRs (roadmap "Branches and PRs", line 46; WI-28).

| PR | Branch | Slices | Useful alone because |
|---|---|---|---|
| 2a: follow hiding and the Hidden tab | `word-intake-2-duplicate-in-tags` | 2a-1 to 2a-6 | A followed tag no longer shows words that the user already has. |
| 2b: clone review and merge queue | `word-intake-2b-clone-review` (the user makes it **after** PR 2a is merged to `main` and is on staging) | 2b-1 to 2b-6 | A tag clone no longer copies words that the user already has. |

- Each slice is one commit. The user makes all branches and all commits.
- End each suggested commit message with the attribution line that the session gives (`.context/README.md`, "Conventions", line 62). End a PR description with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Each PR ends with a green Playwright e2e spec and a green `npm run test:e2e`.

## How to work through this plan

- First read `CLAUDE.md` ("How we work together"), `.context/README.md`, `.context/guides/testing-policy.md`, the roadmap, and `.context/features/word-intake.md`.
- Do one slice at a time. Start each slice with its plain-language overview. Say the overview to the user **before** you change a file. Stop at the end of each slice. Give the commit message and wait for the user.
- Write tests and docs in the same slice as the code. Write functional tests (testing policy §2). A backend integration test uses `require('./request')`, never `supertest` directly, with one server per file (`backend/tests/request.js`). A backend mock uses `mockModule` (testing policy §8), never `vi.mock`.
- Never pipe a test command through `tail` or `head`.
- "Check during slice N" means: verify the fact in the code before you build on it. If the fact is wrong, stop and tell the user.
- "Open points" lists the gaps that the user has not decided. Each point names the slice where it must close. At the start of that slice, present the point to the user by severity, with the recommended option first (CLAUDE.md, "Present issues by severity"). Record the answer in the Review log.
- Read `.context/design/README.md` before you build any UI (slices 2a-5, 2b-2, 2b-4, 2b-5).
- Slice 2a-3 is a **gate**. If the speed check fails, stop and ask the user. Do not start slice 2a-4.
- After each slice, add an "As built" note under the slice: what differed from the plan, what you found, and the test counts.

## Concepts

- **Own word, followed word.** An own word belongs to the user. A followed word belongs to another user and is on a tag that the user follows. The user can read a followed word but cannot change it.
- **Copy.** An own word that a clone made from a followed word. The copy stores its source in `words.source_word_id`. Today Ladu hides a followed word when the user has a copy of it (W-10).
- **Match.** The step 1 matcher (`backend/services/words/matcher.ts`) compares two words and answers `meaning`, `strong`, `weak`, `conflict` or `none`. Step 2 hides a followed word only on `meaning` or `strong`. A `weak` or `conflict` result never hides a word.
- **Candidate pair.** A pair (followed word, own word) that **can** match: the same trusted meaning key, or a base form with the same search key in the same language. One SQL query finds the pairs. Then `classifyMatch` decides in TypeScript what each pair really is. Most followed words have no candidate pair, so the work grows with the number of pairs, not with the number of followed words.
- **Hidden, revealed.** A **hidden** followed word does not show in `/words`, in Practice or on the dashboard. The tag page still shows it. A **revealed** word is a match-hidden word that the user chose to see again ("Show anyway"). Ladu stores a reveal in a table (one row for each user and word), until the user selects "Hide again". A reveal affects only the match rule. A word that the user has a copy of stays hidden.
- **Nothing stored for hiding.** Ladu computes the hidden words on each request, from the current data. So when the tag owner changes a word, or the user deletes an own word, the result is correct at once. Only reveals and the merge queue are stored.
- **Array parameter and the bind limit.** A query sends its values to Postgres as **bind parameters** (`$1`, `$2`, …). One query can have at most 65,535 of them. A list with one parameter for each id can break that limit. An array parameter sends the whole list as **one** value: `words.id <> ALL($1::uuid[])`. The matcher already does this (`matcher.ts:127`, `:137`).
- **p95.** Run the same request many times and sort the times. The p95 is the time that 95% of the runs are faster than. It shows the slow cases that an average hides.
- **Git worktree.** A second folder with another branch of the same repository. The speed check uses one to run the `main` code ("before") next to the branch code ("after"). It does not make a commit.
- **Clone review.** A page that shows the tag's words that the user already has, before the clone runs. For each word, the user chooses Skip, Clone anyway, or Clone and merge.
- **Merge queue.** A stored list of pairs (a new copy, the user's matching word) that the user wants to merge later. A "Clone and merge" choice writes one row. A merge, "Not a duplicate", or the delete of a word removes the row.
- **Preferred side.** In a bulk merge, the user chooses one side for all pairs: "the tag's version" (the new copy) or "my version" (the own word). In each language that both words have, Ladu keeps the translation of the preferred side.
- **All or nothing.** The bulk merge runs all pairs in one transaction. If one pair fails, nothing changes.
- **Idempotent.** The same request sent two times gives the same result as one time. A second "Show anyway" gives no error and makes no second row.
- **ON DELETE CASCADE.** When Postgres deletes a row, it also deletes the rows that point to it with this kind of foreign key.

## Facts from the code (checked on 2026-12-01)

### Matcher and base forms

- `backend/services/words/matcher.ts`: `matchShape` (`:45`), `trustedKey` (`:49`, an `inferred_tie` key is no key), `classifyMatch` (`:52`; two trusted keys decide alone at `:70`), `MatchDraft` (`:78`), `CandidateWord` (`:84`), `WordMatch` (`:92`), `findCandidates` (`:105`; VALUES CTEs `key_wanted` and `form_wanted`; it searches **every** base case name of the language at `:120`; the excluded ids go as one array parameter at `:127`), `loadCandidates` (`:159`, private; it loads **all** cases of a word), `STRENGTH_ORDER` (`:196`), `byMatchOrder` (`:199`, **not exported**; it reads `word.createdAt` and `word.id`), `findMatches` (`:210`).
- `backend/lib/baseForms.ts`: `BASE_FORM_CASES` (`:12`). Spanish adjectives have **two** base cases (`maleSingularES`, `neutralSingularES`, `:23`). `plainBaseFormOf` (`:53`, the first filled base case). `baseFormsOf` (`:61`; a paired conjunction reads `secondPart<suffix>` and `correlative<suffix>` at `:66` to `:72`).
- `backend/lib/lexicon/searchKey.ts`: `searchKey` (`:13`), `searchKeySql` (`:26`). The expression index `translation_cases_search_key_idx` is on `(case_name, searchKeySql(word))` (migration `0036`).
- `backend/controllers/wordMatchController.ts`: `toResponse` (`:29`) builds `forms` (the first spelling of each base form, for display). `POST /api/words/matches` (`:46`).

### Hiding today

- `backend/services/wordService.ts`: `cloneWordsForUser` (`:341`; answers the new rows in the order of the source words), `notHiddenByOwnCopy` (`:492`; SQL; hides a followed word when **any** own copy exists), `ownCopyIdsBySource` (`:508`; the **oldest** copy; it reads with `db` only, at `:515`), exports (`:606`).
- `backend/controllers/tagController.ts`: `canViewTag` (`:99`), `getWordsIdFromFollowedTagsByUserId` (`:148`; the words of followed tags that the user can still view; a tag that turned Private leaves the set, D9).
- `backend/controllers/wordController.ts`: `getWordsSimplified` starts at `:406`. The followed ids go into `inArray(words.id, followedTagWordIds)` (one bind parameter for each id). The copy rule is pushed at `:486` to `:492`, only when there is no `tag` filter and `owner` is not `others`. `total` (count) and the page use the same `conditions`. `canReadOthersWord` (`:615`), `cloneWord` (`:676`, answers 201).
- `backend/services/exerciseService.ts`: `visibleWordCondition` (`:69`; must stay without the hiding rule, so an answer for a word that is already in an exercise still saves), `rankCandidateWords` (`:94`; the copy rule at `:107`). Practice start is `POST /api/exercises/generate` (`routes/exerciseRoutes.js:6`).
- `backend/controllers/metricController.ts`: `calculatePracticeCoverage` (`:50` to `:60`; `inScope` = own or followed, and `notHiddenByOwnCopy`).
- `backend/services/practiceConfigService.ts`: `swapForCopies` (`:38`; it removes a repeated id), `missingCounts` (`:46`, calls `ownCopyIdsBySource` at `:52`), `getConfigWords` (`:166`, calls `ownCopyIdsBySource`). A copy of an original that is **no longer** followed is still swapped, because `ownCopyIdsBySource` does not look at follows.

### Tag clone

- `backend/controllers/tagController.ts`: `getTagById` (`:451`; 404 when the caller does not follow the tag and cannot view it), `assertOwnsTagsAndWords` (`:478`), `followTag` (`:544`), `cloneTagForUser` (`:624`; `keepTag`; it reads the source words with `fetchWordsWithRelations` (reads with `db`); D11 auto-unfollow at the end), `cloneTag` (`:683`; 404 unknown, 400 own tag, 403 not Public, 400 bad `keepTag` or visibility; the demo cap counts **all** tag words at `:714` to `:716`). `acceptTagShare` also calls `cloneTagForUser` (`:845`; shares are deferred, so do not change its behaviour).
- The clone answer with a tag is the **tag summary itself** (`buildTagSummary`), not `{ tag, … }`. Without a tag it is `{ tag: null, clonedWordCount }` (`:724` to `:728`). The frontend maps both shapes in `frontend/src/features/tags/api.ts:102` to `:109` to `CloneTagResult { tag, wordCount }` (`types.ts:121`).
- `backend/routes/tagRoutes.js`: `GET /:id`, `POST /:id/clone`, `POST /:id/follow`.

### Merge (step 1)

- `backend/services/words/merge.ts`: `pickSurvivor` (`:18`, the older word), `loadMergePair` (`:28`), `keptTranslations` (`:75`; 2 or more languages must stay), `mergedClue` (`:96`; a choice is read only when both clues are non-empty and differ), `mergedOrigin` (`:108`; a choice is read only when both words are clones), `mergeWords` (`:173`). **`mergeWords` opens its own transaction** (`:177`). A bulk merge in one transaction needs the body of the transaction as its own function.
- `backend/controllers/wordMergeController.ts`: `getMergePreview` (`:60`), `mergeWordsHandler` (`:95`).
- `backend/routes/wordRoutes.js`: `GET /merge-preview` (`:20`) comes before `GET /:id` (`:22`). `POST /matches` (`:26`), `POST /merge` (`:28`), `POST /:id/clone` (`:30`), `DELETE /:id` (`:37`).

### Schema and migrations

- `backend/src/db/schema.ts`: `users` (`:188`), `words` (`:367`), `translations` (`:419`), `translationCases` (`:439`), `tags` (`:460`), `tagWords` (`:492`), `userFollowingTags` (`:513`; composite primary key and an index on the follower, a pattern to copy), `exercisePerformances` (`:668`), `practiceConfigs` (`:726`).
- The latest migration is `backend/src/db/migrations/0036_word_match_indexes.sql`. PR 2a adds `0037`, PR 2b adds `0038`.

### Frontend

- Routes: `frontend/src/app/router.tsx`. `wordRoute` (`:210`), `mergeRoute` (`:217`, `validateSearch` `{ a?, b? }` at `:220`), `reviewRoute` `/words` (`:229`), `tagsRoute` (`:270`), `tagRoute` `/tag/$tagId` (`:287`, `validateTagSearch` from `features/tags/search.ts:27`). The protected children list starts at about `:306`.
- Clone has **two** entry points: `features/tags/pages/TagsPage.tsx` (card `onClone` at `:256`, `CloneTagDialog` at `:294`) and `features/tags/pages/TagViewPage.tsx` (buttons at `:396` and `:411`, `CloneTagDialog` at `:523`). `TagViewPage` gets the relation with `tagRelation(tag)` (`:266`): `owned`, `followed`, `discover` or `unavailable`.
- `features/tags/components/CloneTagDialog.tsx`: "Keep the tag" checkbox (`:94`), visibility radios (`:105`, hidden for a demo), the "ends the follow" note (`:128`), `useCloneTag` (`features/tags/hooks.ts:159`).
- Merge screen: `features/words/pages/MergePage.tsx`. After a merge it goes to `/word/<kept id>` with `replace` (`:95`). "Cancel" goes back in history or to `/words` (`:86`, `:87`). `useMergeWords` (`features/words/hooks.ts:157`) invalidates `wordKeys.all` (not the open preview), `tagKeys.all` and `metricsKeys.all`.
- The rule "after a merge: the kept word's page" is in `features/word-intake.md`, "Screen and ways in" (`:143`). DM-19 is a different rule: "Cancel" after "Save and merge" (`:45`).
- Single-word clone: `features/words/pages/WordPage.tsx`: `handleClone` (`:184`), the "Clone" button (`:225` to `:228`), the confirm `ConfirmDialog` (`:338` to `:349`). `components/common/ConfirmDialog.tsx` has a `children` slot (`:27`).
- `features/words/components/DuplicateNote.tsx`: props `matches`, `onSaveAndMerge` (required), `saveDisabled`. "Open my word" opens a new tab after a confirm (O-5 of step 1).
- `features/words/hooks.ts`: `useWordDuplicates(word)` (`:190`; sends the meaning only when it is `chosen`). `features/words/formsLabel.ts`: `formsLabel(forms, userLanguages)` ("dog / Hund" in the account's language order).
- Query keys: `wordKeys` (`features/words/keys.ts`), `tagKeys` (`features/tags/keys.ts`), `metricsKeys.all = ['metrics']` (`features/metrics/keys.ts`), `practiceKeys.configs` (`features/practice/keys.ts`).
- `components/ui/tabs.tsx` exists.
- MSW: `frontend/src/test/msw/tagHandlers.ts`, `wordHandlers.ts`. An unhandled request fails a test.
- UI strings: `frontend/public/locales/{en,es,de,ee,fr}/tags.json` and `wordRelated.json`.

### Tests, scripts, e2e

- Backend tests about the copy rule: `tests/wordClone.test.js` (`:253` to `:335`), `tests/exercises.test.js` (`:357`), `tests/metrics.test.js` (`:282`), `tests/practiceConfigs.test.js` (`:389`). Matcher tests: `tests/wordMatches.test.js` (loads the translation fixture with `loadLexiconFile`, `:14`, `:24`; `registerAndLogin` at `:31`).
- `backend/scripts/bench-exercises.ts`: a benchmark pattern (seed with direct inserts, time, delete the user).
- `backend/scripts/seed-pagination-words.ts`: the seed account with a 200-word Public tag (local only). Steps: `.context/guides/infrastructure-guide/02-environments-and-databases.md` (`:50` to `:70`).
- e2e: specs in `e2e/tests/`. Helpers `registerAndVerify`, `loginForToken`, `authHeader`, `createNoun(request, token, english, german)` (`e2e/fixtures/practice.ts:85`), `signIn`, `seedTag` (`e2e/fixtures/db.ts:277`), `backdateWordsCreatedAt` (`:122`), `deleteUsersByEmail`, `closePool`. Reference specs: `duplicate-warning.spec.ts`, `word-merge.spec.ts`.

### Corrections to the brainstorm notes

1. **The pair join is per language, not per case name.** A Spanish adjective has two base cases. A word with only `neutralSingularES` filled and a word with only `maleSingularES` filled can still match in `classifyMatch`. Step 1 searches every base case of the language (`matcher.ts:120`). So the pair finder joins on "any base case of the same part of speech and language", not on "the same case name".
2. **Empty forms.** A stored case can hold an empty text. Two empty base cases have the same search key `''`. The pair finder must drop rows where the search key is `''`.
3. `byMatchOrder` is not exported (`matcher.ts:199`). Export it.
4. `ownCopyIdsBySource` reads with `db` only. `hiding.ts` takes an executor, so it does its own copy query.
5. `mergeWords` opens its own transaction (`merge.ts:177`). The bulk merge needs a split (slice 2b-3).
6. The clone answer with a tag is the summary itself (`tagController.ts:728`). The new counts are top-level fields of both answer shapes.
7. Clone starts in two places (TagsPage and TagViewPage), not only on the tag page.
8. The "return to the queue after a merge" is an exception to "after a merge: the kept word's page" (`word-intake.md:143`, `MergePage.tsx:95`). DM-19 is about "Cancel" after "Save and merge". Record the exception as FC-18 and cite both.
9. The demo cap of a tag clone counts all tag words (`tagController.ts:714`). With skips, it must count the words that the clone really copies (slice 2b-1).

## Today vs Target

| Topic | Today | Target |
|---|---|---|
| Followed word that the user also has | Hidden only when the user has a copy (`source_word_id`). | Also hidden on a `meaning` or `strong` match with an own word. `weak` and `conflict` never hide. |
| Where the rule applies | `/words` (no Tags filter, not `owner=others`), Practice pool, dashboard coverage, saved lists (copy swap). | The same places, the same exceptions. A saved list uses the copy, or else the matching own word. |
| Undo a hide | Delete the copy. | "Show anyway" on a new Hidden tab of a followed tag; "Hide again". |
| Tag clone | Copies all words. | A review page when 1 or more words match: Skip, Clone anyway, Clone and merge; link the matching own words to the new tag. |
| Many merges | One at a time on `/merge`. | A merge queue page with "Merge all, keep the tag's version" and "Merge all, keep my version". |
| Single-word clone | A confirm dialog. | The same dialog, with the duplicate note when the user has a matching word. |
| Docs | `features/word-intake.md` has "Matcher" and "Merge". | It also has "Follow and clone". |

## Decisions

All decisions are in the **Decisions log** at the end (FC-1 to FC-23, and the earlier decisions that apply). Read it before slice 2a-1.

## Open points

Each open point closes in the named slice. Ask the user at the start of that slice. Record the answer in the Review log. O-2 and O-4 are **closed** (Review log 17 and 16). O-3 is **closed** (Review log 10). O-5 and O-6 are **closed** (Review log 5 and 6). O-7 is **closed** (Review log 8). O-1 is **closed for slice 2a-5** (Review log 9); show the English strings again at the start of each later UI slice. The other points are **open**.

| # | Severity | Closes in | Gap | Options (recommended first) |
|---|---|---|---|---|
| O-1 | Minor | 2a-5, 2b-2, 2b-4, 2b-5 | The exact English text of the new strings (tab names, reasons, buttons, summary, banner, confirm). The brainstorm gave draft texts. | (a) **Recommended:** use the draft texts of this plan in STE100; show the English strings to the user at the start of each UI slice; write ES, DE, EE and FR; add "not reviewed by a native speaker" to the open items of `features/word-intake.md`. (b) The user writes the English texts first. |
| O-2 | Minor | 2b-3 | "Not a duplicate" removes the queue row and keeps both words. The pair can still show again elsewhere (the duplicate note on Add word, "Merge with…", a later clone review). | (a) **Recommended:** no memory. The row goes; nothing else changes. Same as the design. (b) Store "not a duplicate" pairs and hide them from the matcher (a new table; every matcher caller must read it; more scope). |
| O-3 | Moderate | 2b-1 | Which tag `merge_queue.source_tag_id` holds, and what the `/words` banner counts. The design asks for a banner on "the new tag's page", and on `/words` "when keepTag was off". | (a) **Recommended:** the column holds the **new** tag (the clone), `ON DELETE SET NULL`; it is null when `keepTag` is off. The tag-page banner counts the rows of that tag. The `/words` banner counts the rows with no tag (`?sourceTag=none`). When the user deletes the new tag, its rows move to the `/words` banner. (b) Same column, but `/words` counts all rows of the user (two banners can count the same rows). (c) The column holds the original tag (the tag page must then look up the rows through `tags.source_tag_id`). |
| O-4 | Moderate | 2b-3 | A bulk merge can delete a word that a later pair needs. Example: the user clones tag A with "Clone and merge" (row copyA → X), then clones tag B, and copyB matches copyA (row copyB → copyA). "Merge all" merges copyA into X; the cascade deletes the row copyB → copyA; the next pair then gets 404, and the whole merge rolls back. | (a) **Recommended:** inside the transaction, read each row again just before its merge. Skip a row that is gone. `mergedCount` counts only the merged pairs. The page reads the queue again after the answer. (b) Refuse the whole request (409) and ask the user to merge one by one. |
| O-5 | Minor | 2a-4 | A reveal row stays after the user unfollows the tag. On a new follow, the word shows at once. | (a) **Recommended:** keep the row (no change in the unfollow path; the "Shown anyway" list shows it again). (b) Delete the user's reveals of the tag's words on unfollow. |
| O-6 | Minor | 2a-4 | `GET /api/tags/:id/hidden-words` for a tag that the user follows but cannot view now (D9, the tag turned Private). `GET /api/tags/:id` answers 200 in this case. | (a) **Recommended:** 200 with `{ hidden: [], shownAnyway: [] }`. The words left the followed set, so nothing is hidden (D9). The page does not show the tab for an unavailable tag. (b) 404. |
| O-7 | Minor | 2a-6 | Found in slice 2a-4. A tag owner merges two words that a follower reaches. The cascade removes the follower's reveal of the merged word, so the kept word can be hidden again. | (a) **Recommended:** the merge moves each reveal to the kept word, one time for each user (as saved practice lists, WI-13). (b) No change: the follower selects "Show anyway" again. |

## PR 2a: follow hiding and the Hidden tab

The branch is `word-intake-2-duplicate-in-tags`, made by the user from `main`.

### Slice 2a-1: The pair finder and `hiding.ts` (backend only)

**Overview for the user (say this first).** This slice adds the logic that finds the hidden words. Nothing in the app changes yet. Explain approach C (FC-1): one SQL query finds the candidate pairs; then the step 1 matcher decides each pair in TypeScript, so there is still one matcher (WI-8). Explain why the cost grows with the pairs and not with the followed words. Explain why a second query loads only the base-form cases, not whole conjugation tables. Explain the copy rule and the match rule, and that own words always win. Explain the two corrections (a join per language; drop empty forms).

**Files.**

1. `backend/services/words/matcher.ts`:
   - Export `byMatchOrder` (`:199`). No behaviour change.
   - Add the pair finder, next to `findCandidates`:
     ```ts
     /** A word of another user with the user's own words that match it (meaning, strong, weak), best first. */
     export interface ForeignMatches { word: CandidateWord; matches: WordMatch[] }
     /** One SQL query for the candidate pairs, one for their base forms, then classifyMatch per pair. */
     export async function findOwnMatchesOf(executor: MeaningExecutor, userId: string, wordIds: string[]): Promise<Map<string, ForeignMatches>>;
     ```
   - Pair query (build it with drizzle `sql`; send `wordIds` as **one** array parameter, `= ANY(${sql.param(ids)}::uuid[])`):
     ```sql
     WITH base_case(part_of_speech, language, case_name) AS (VALUES ...),   -- every row of BASE_FORM_CASES
     foreign_form AS (
       SELECT w.id AS foreign_id, w.part_of_speech, t.language, <searchKeySql(tc.word)> AS search_key
         FROM words w
         JOIN translations t ON t.word_id = w.id
         JOIN translation_cases tc ON tc.translation_id = t.id
         JOIN base_case b ON b.part_of_speech = w.part_of_speech AND b.language = t.language AND b.case_name = tc.case_name
        WHERE w.id = ANY($ids) AND w.user_id <> $user)
     SELECT DISTINCT f.foreign_id, own.id AS own_id
       FROM foreign_form f
       JOIN base_case ob ON ob.part_of_speech = f.part_of_speech AND ob.language = f.language
       JOIN translation_cases otc ON otc.case_name = ob.case_name AND <searchKeySql(otc.word)> = f.search_key
       JOIN translations ot ON ot.id = otc.translation_id
       JOIN words own ON own.id = ot.word_id AND own.user_id = $user AND own.part_of_speech = f.part_of_speech
      WHERE f.search_key <> ''
     UNION
     SELECT fw.id, own.id
       FROM words fw
       JOIN words own ON own.user_id = $user AND own.part_of_speech = fw.part_of_speech
                     AND own.meaning_lemma = fw.meaning_lemma AND own.meaning_sense = fw.meaning_sense
                     AND own.meaning_status IN ('chosen', 'inferred')
      WHERE fw.id = ANY($ids) AND fw.user_id <> $user AND fw.meaning_status IN ('chosen', 'inferred')
     ```
     The own side must write `searchKeySql(otc.word)` and `otc.case_name`, so that Postgres uses `translation_cases_search_key_idx`. Check this with `EXPLAIN` during the slice. A pair conjunction matches on its first part; `classifyMatch` then compares the whole pair (as step 1).
   - Base-form query (one query for all words of all pairs): the word rows (id, user id, part of speech, created date, meaning columns) and only the cases whose name is a base case, or starts with `secondPart` or `correlative`. Read with the executor. Build `CandidateWord` objects; do not call `loadCandidates` (it loads every case).
   - Classify each pair with `classifyMatch(matchShape(foreign), matchShape(own))`. Keep `meaning`, `strong` and `weak`. Sort with `byMatchOrder`.
2. New `backend/services/words/hiding.ts`. Header comment: what the file is, the rule (FC-3), "nothing stored except reveals", D9, and that the list exceptions are in the callers.
   ```ts
   export interface HiddenWord { wordId: string; reason: 'copy' | 'match'; ownWordId: string; strength?: 'meaning' | 'strong' }
   export async function hiddenFollowedWords(executor: MeaningExecutor, userId: string,
       options?: { tagIds?: string[]; followedIds?: string[] }): Promise<HiddenWord[]>;
   /** Only the ids hidden by the match rule: the copy rule stays in SQL (notHiddenByOwnCopy). */
   export async function matchHiddenIds(executor: MeaningExecutor, userId: string, followedIds?: string[]): Promise<string[]>;
   ```
   - The followed set: `options.followedIds`, or else `getWordsIdFromFollowedTagsByUserId(userId)`. With `tagIds`: only the followed words that are on those tags. A tag that the user cannot view gives nothing (D9).
   - Copies: one query, `SELECT source_word_id, id FROM words WHERE user_id = $user AND source_word_id = ANY($followed) ORDER BY created_at, id`. The oldest copy wins (as `ownCopyIdsBySource`). A word with a copy reports `copy` only.
   - Matches: `findOwnMatchesOf` on the followed words that have no copy. The best match decides. Only `meaning` and `strong` hide.
   - Reveals: the table comes in slice 2a-4. In this slice, leave a clear place for it (one function `revealedIds` that returns an empty set), so slice 2a-4 changes one line.
   - Followed set empty: answer `[]` at once, with no query. Most users follow no tag.

**Tests (backend integration, new `backend/tests/followHiding.test.js`; load the translation fixture as `wordMatches.test.js` does; call `hiddenFollowedWords` with `db` directly, as the batch test of `findMatches` does).** Set-up: an author with a Public tag; a follower who follows it.
- Meaning hides: the own word and the followed word have the same trusted key and a different English text → `match`, `meaning`.
- Strong hides: own "dog / Hund", followed "dog / Hund" (a tie in the fixture, so the text decides; DM-2) → `match`, `strong`.
- Weak does not hide: own "Hund / dog", followed "Hund / perro".
- Conflict does not hide: own "house / casa", followed "home / casa".
- A copy: the follower clones the word → `copy` only, `ownWordId` = the copy.
- The best of several own words: a meaning match and a strong match → the meaning match.
- D9: the author makes the tag Private → `[]`.
- A paired conjunction: an invented pair (as step 1, Review log "As built" of 1a-2) matches the same pair and not the first part alone.
- A Spanish adjective: own word with `maleSingularES`, followed word with only `neutralSingularES` and the same text, plus one more equal language → `strong` (correction 1).
- `tagIds`: only the words of that tag.

**Done check.** `npx vitest run tests/followHiding.test.js` in `backend/`; `npx tsc --noEmit`; then `npm test`. Run `EXPLAIN (ANALYZE)` of the pair query on the dev database for the seed tag and show the plan to the user: the own side must use `translation_cases_search_key_idx`.

**Docs.** None yet (slice 2a-6). Write "As built" under this slice.

**As built (2026-12-01).**
- `foreign_form` is `AS MATERIALIZED` (Review log 2). The pair conjunction, `loadBaseForms` (one query, with the query builder) and `findOwnMatchesOf` are in `matcher.ts`.
- `canViewTag` is now exported from `tagController.ts`; `hiding.ts` uses it for `tagIds` (Review log 1).
- `EXPLAIN (ANALYZE, BUFFERS)` of the pair query, dev database (1,254 words, 31,160 cases), the 200 words of the seed tag, an account with 136 words: the own side uses `translation_cases_search_key_idx`; median of 15 runs: 6.7 ms execution and 1.3 ms planning (23 ms and 12 ms without `MATERIALIZED`); 39 candidate pairs, 33 followed words with a match. Slice 2a-3 measures the full requests.
- No test is special to empty forms: an empty form changes no answer (`classifyMatch` ignores it), only the number of pairs.
- Tests: `tests/followHiding.test.js`, 11 cases. Backend suite before the `MATERIALIZED` change: 3157 passed in 88 files.

**Suggested commit message.**
```
Added the pair finder (findOwnMatchesOf in services/words/matcher.ts: one SQL query finds the candidate pairs between other users' words and the user's own words, a second loads only their base forms, and classifyMatch decides each pair) and services/words/hiding.ts: a followed word is hidden when the user has a copy of it, or an own word with a meaning or strong match. Weak and conflict matches never hide. Nothing in the app uses it yet. Word intake step 2a, slice 1.
```

### Slice 2a-2: The rule in the word list, Practice, the dashboard and saved lists

**Overview for the user.** This slice turns the rule on. The followed words that the user already has leave `/words`, the Practice pool and the dashboard numbers. Explain the array parameter (one value for the whole list, far from the 65,535 limit). Explain the exceptions that stay: a Tags filter, `owner=others` and `/tag/:id` show everything; `visibleWordCondition` stays the same, so an answer for a word that is already in an exercise still saves. Explain W-12: a saved list uses the copy, or else the matching own word, and never lists one word two times.

**Files.**

1. `backend/services/words/hiding.ts`: add `notHiddenByMatch(ids: string[]): SQL` = `` sql`${words.id} <> ALL(${sql.param(ids)}::uuid[])` ``. With an empty list, answer `` sql`true` ``.
2. `backend/controllers/wordController.ts`, `getWordsSimplified`: in the branch at `:486`, after `notHiddenByOwnCopy`, push `notHiddenByMatch(await matchHiddenIds(db, req.user.id, followedTagWordIds))`. Only when `followedTagWordIds.length > 0`. Update the comment (cite this plan; slice 2a-6 changes it to the feature file).
3. `backend/services/exerciseService.ts`, `rankCandidateWords` (`:94`): push `notHiddenByMatch(...)` after `notHiddenByOwnCopy` (`:107`). Do **not** change `visibleWordCondition` (`:69`).
4. `backend/controllers/metricController.ts`, `calculatePracticeCoverage`: add `notHiddenByMatch(await matchHiddenIds(db, userId, followedIds))` to `inScope`. Update the doc comment.
5. `backend/services/practiceConfigService.ts`: a new helper `replacementsBySource(userId, ids)` = the map of `ownCopyIdsBySource` (copies first; it also covers originals that the user no longer follows), plus, for each id that is not in it, the `ownWordId` of a `match` row of `hiddenFollowedWords(db, userId)`. `missingCounts` (`:52`) and `getConfigWords` (`:166`) use it in place of `ownCopyIdsBySource`. `swapForCopies` already removes a repeated id. Rename it `swapForOwnWords` and update its comment.
6. Docs comments: `notHiddenByOwnCopy` (`wordService.ts:480` to `:491`) says that the match rule is in `hiding.ts`.

**Tests (backend integration, `backend/tests/followHiding.test.js`, a second `describe`; one case per rule).**
- `/words/simple`, offset mode: a strong-matched followed word is not listed; `total` and the pages count the same rows (two pages of size 1).
- The exceptions: with `tag=<id>` and with `owner=others` the word is listed.
- Practice: `POST /api/exercises/generate` never picks the hidden word, also when its id is in `wordIds`. An answer for that word's translation still saves (`POST /api/exercises/answers`, `visibleWordCondition`).
- Dashboard: `unpracticedWordsCount` leaves the hidden word out (pattern of `metrics.test.js:282`).
- Saved list: a list with the followed original gives the matching own word in the same place; a list with both gives the own word one time; `missingCount` is 0.
- A weak match is still listed (one case is enough; slice 2a-1 owns the strengths).

**Done check.** `npx vitest run tests/followHiding.test.js`, then `npm test` (the copy tests in `wordClone.test.js`, `exercises.test.js`, `metrics.test.js`, `practiceConfigs.test.js` must stay green).

**As built (2026-12-01).**
- `getWordsSimplified` also skips the matching for `owner=me`: that list has no followed word.
- `replacementsBySource` matches only the followed words that are in the saved lists, not all followed words.
- Three old tests gave the follower an own word with the forms of the followed word, so the match rule hid it. Their own words now have other forms (Review log 3).
- Tests: 7 new cases in `tests/followHiding.test.js`. Backend suite: 3164 passed in 88 files.

**Suggested commit message.**
```
Turned the follow hiding rule on: a followed word that matches an own word (meaning or strong) leaves the word list, the Practice pool and the dashboard coverage, as a copy already did. The ids go as one array parameter. A Tags filter, owner=others and the tag page still show every word, and an answer for a word already in an exercise still saves. A saved practice list uses the copy or the matching own word, one time. Word intake step 2a, slice 2.
```

### Slice 2a-3: Speed check (a gate)

**Overview for the user.** The rule now runs on each word list request and each Practice start. This slice measures the extra time on realistic data, before we build more on it. Explain p95, why "before" and "after" run on the same database, and the git worktree. Say the target: less than about 50 ms added at p95. Say the rule of the gate: if it fails, we stop and decide together (the fallback is a short cache for each user).

**Files.**

1. New `backend/scripts/bench-follow-hiding.ts` (not a test; header comment like `bench-exercises.ts`). Refuse to run unless `DATABASE_URL` and the API point at this machine (copy the guard of `seed-pagination-words.ts`). Commands:
   - `--setup`: needs the seed account and its 200-word Public tag (run `seed-pagination-words.ts` first). Create the bench account `follow-bench@ladu.test` the same way the seed script creates its account (read it). Insert about 2,000 own words with direct inserts (pattern of `bench-exercises.ts`): random nouns and verbs, plus about 40 words with the same base forms as 40 seed-tag words (so about 40 pairs hide), and about 20 weak ones. Follow the seed tag.
   - `--run --api=<url> --label=<before|after>`: sign in; 5 warm-up calls, then 50 timed calls of `GET /api/words/simple?page=1&limit=50` and of `POST /api/exercises/generate` (use the default body of the Practice page; read `frontend/src/features/practice/` for it). Print p50, p95 and max for each.
   - `--explain`: print `EXPLAIN (ANALYZE, BUFFERS)` of the pair query for the bench account.
   - `--cleanup`: delete the bench account (the cascade removes its words).
2. Run:
   - "Before": `git worktree add ../keelapp-v2-main main`; start that backend on port 5002 with the same `.env` (same dev database); `--run --api=http://localhost:5002 --label=before`.
   - "After": the branch backend on 5001; `--run --api=http://localhost:5001 --label=after`.
   - Then `git worktree remove ../keelapp-v2-main` and `--cleanup`. Tell the user before you make the worktree.
3. Write the results into this plan under "As built" of this slice (a table: endpoint, before p50/p95, after p50/p95, added p95), with the database size (rows of `words` and `translation_cases`) and the `EXPLAIN` summary.

**Gate.** Added p95 under about 50 ms for both endpoints: go on to slice 2a-4. Else **stop**. Show the numbers and the plan to the user and ask. The fallback is a short per-user cache of `matchHiddenIds` (FC-7). Do not build it without the user's answer.

**Tests.** None (a script, not a feature).

**As built (2026-12-01). The gate passed: 14 to 22 ms added at p95.**
- Data: dev database with 3,254 rows in `words` and 114,183 in `translation_cases`. The bench account has 2,000 own words (1,940 that match nothing, 40 copies of the forms of tag words, 20 with one language of a tag word) and follows the 200-word seed tag. The rule hid 40 words (list total 2,200 before, 2,160 after).
- Method: `main` (git worktree, port 5002) and the branch (port 5003), both new and started in the same way, alternated 3 times, 5 warm-up and 50 timed calls each.

| Endpoint | Before p50 / p95 (ms) | After p50 / p95 (ms) | Added p95 (ms) |
|---|---|---|---|
| `GET /api/words/simple?page=1&limit=50` | 11.5 to 12.8 / 13.3 to 15.3 | 25.7 to 27.0 / 28.2 to 30.7 | 14.9 to 15.4 |
| `POST /api/exercises/generate` | 20.8 to 21.1 / 22.7 to 23.0 | 35.0 to 36.2 / 36.8 to 44.5 | 13.8 to 21.8 |

- `matchHiddenIds` alone: 15 ms (median of 30 runs): followed words 1.0, copies 0.9, pair query 9.5, base forms 2.6.
- `EXPLAIN` of the pair query: 9.9 ms execution, 2.0 ms planning; both sides use their indexes (`translation_cases_search_key_idx` on the own side).
- A first run used the running `npm run dev` server for "after" (the method of this plan). It gave 39 to 49 ms added for the list and 48 to 56 ms for Practice, at the limit. The same code on a new server did not repeat this. The cause is not known (Review log 4).
- Not measured: production data, where more users have the same common words (see Risks).

**Suggested commit message.**
```
Added scripts/bench-follow-hiding.ts and measured the follow hiding rule on the seed account's 200-word Public tag, followed by an account with about 2,000 own words: GET /api/words/simple and Practice start, before and after, p50 and p95 (results in the step 2 plan). Word intake step 2a, slice 3.
```

### Slice 2a-4: Reveals (migration and API) and `GET /api/tags/:id/hidden-words`

**Overview for the user.** This slice stores "Show anyway". A new table keeps one row for each user and revealed word. The match rule skips a revealed word; the copy rule does not. Explain `ON DELETE CASCADE`: when the user or the word goes, the row goes. Explain "idempotent". Explain the access rules of the three endpoints. Present O-5 and O-6.

**Files.**

1. `backend/src/db/schema.ts`: new table after `userFollowingTags`:
   ```ts
   export const followedWordReveals = pgTable('followed_word_reveals', {
       userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
       wordId:    uuid('word_id').notNull().references(() => words.id, { onDelete: 'cascade' }),
       createdAt: timestamp('created_at').defaultNow().notNull(),
   }, (table) => [
       primaryKey({ columns: [table.userId, table.wordId] }),
       // A word delete cascades into this table: the primary key starts with user_id.
       index('followed_word_reveals_word_id_idx').on(table.wordId),
   ]);
   ```
   Comment: what a reveal is, "affects only the match rule", cite this plan.
2. `npm run db:generate -w backend -- --name followed_word_reveals`. Check the file `0037_followed_word_reveals.sql`, its snapshot and the journal entry. Apply with `npm run db:migrate -w backend` and `npm run db:migrate:test -w backend`.
3. `backend/services/words/hiding.ts`: `revealedIds` reads the table. A revealed word is never reported as `match`.
4. New `backend/controllers/followHidingController.ts`:
   - `revealWord` (`POST /api/words/:id/reveal`) and `hideWordAgain` (`DELETE /api/words/:id/reveal`). No body. Order of checks: not a UUID or no such word → 404 "Word not found"; an own word → 400 "You already own this word"; not in the followed set (`getWordsIdFromFollowedTagsByUserId`) → 404 "Word not found". Then `INSERT … ON CONFLICT DO NOTHING`, or `DELETE`. Answer 204. Both are idempotent. A demo cannot follow, so it always gets 404.
   - `getHiddenWords` (`GET /api/tags/:id/hidden-words`): no such tag, or the caller does not follow it and cannot view it → 404 "Tag not found" (same rule as `getTagById`, `tagController.ts:451`). Viewable but not followed (own tag, Discover) → 403 "You do not follow this tag". Followed but not viewable (D9) → per O-6. Else:
     ```
     { hidden:      [{ word, reason: 'copy' | 'match', ownWord, strength? }],
       shownAnyway: [{ word, ownWord | null }] }   // word, ownWord = { id, partOfSpeech, forms }
     ```
     `hidden` comes from `hiddenFollowedWords(db, userId, { tagIds: [id] })`. `shownAnyway` lists this user's reveals of the words of this tag (only words that are still followed), each with its best current `meaning` or `strong` own match, or `null`. A revealed word stays listed when it no longer matches. `forms`: move the forms code of `wordMatchController.ts:33` to `lib/baseForms.ts` as `displayFormsOf(partOfSpeech, translations)` and use it in both places.
5. Routes: `backend/routes/wordRoutes.js`: `router.post('/:id/reveal', …)` and `router.delete('/:id/reveal', …)`, before `router.delete('/:id', …)` (`:37`). `backend/routes/tagRoutes.js`: `router.get('/:id/hidden-words', …)`.

**Tests (backend integration, new `backend/tests/followReveals.test.js`).**
- Normal path: a strong-matched word is in `hidden`; `POST reveal` → 204; the word is back in `/words/simple` and in the Practice pool; it is in `shownAnyway` with its own word; `DELETE reveal` → hidden again.
- Idempotent: two POSTs → one row; two DELETEs → 204 both.
- A copy row stays hidden after a reveal (the reveal affects only the match rule).
- A revealed word that no longer matches (the own word is deleted) stays in `shownAnyway` with `ownWord: null`.
- `hidden-words` shape: `reason`, `strength`, `forms`.
- Errors: reveal of an own word → 400; of a word on no followed tag → 404; of an unknown id → 404; `hidden-words` of an own tag → 403; of a Discover tag → 403; of a Private tag of another user (no follow) → 404; D9 per O-6; 401 with no token.
- Cascade: the author deletes the followed word → the reveal row is gone.
- Unfollow (FC-24): the reveals of the tag's words are removed.

**Done check.** `npm run db:migrate:test -w backend`; `npx vitest run tests/followReveals.test.js`; `npm test`.

**As built (2026-12-01).**
- `services/words/reveals.ts` (new) holds the table access and `endFollow`. It loads no controller, so `tagController.ts` can use it without a circular require. Unfollow and the clone auto-unfollow (D11) both call `endFollow` (FC-24).
- `hiding.ts`: the new `hidingOfTag` answers `hidden` and `shownAnyway` with one comparison. It replaces the `tagIds` option of `hiddenFollowedWords`, which had no other caller.
- `loadBaseForms` of `matcher.ts` is exported for the forms of the answer. `displayFormsOf` is in `lib/baseForms.ts`.
- Both lists are sorted by the age of the word, so a reload keeps the order.
- Migration `0037_followed_word_reveals.sql`, applied to the dev and test databases.
- Tests: `tests/followReveals.test.js`, 17 cases. Backend suite: 3181 passed in 89 files.

**Suggested commit message.**
```
Added "show anyway" for hidden followed words: the table followed_word_reveals (migration 0037; one row per user and word, removed with the user or the word, and when the user ends the follow), POST and DELETE /api/words/:id/reveal (idempotent; only a word on a followed tag), and GET /api/tags/:id/hidden-words (the tag's hidden words with the reason and the user's matching word, and the words shown anyway). A reveal affects only the match rule, not a copy. Word intake step 2a, slice 4.
```

### Slice 2a-5: The Hidden tab (frontend)

**Overview for the user.** This slice shows the hidden words on the page of a followed tag. Two tabs: "Words" (the table of today) and "Hidden (N)". Each hidden word shows the reason and the user's word, with "Open my word". A match row has "Show anyway". Below, "Shown anyway" lists the revealed words with "Hide again". Present O-1 with the English strings.

**Files.**

1. `features/tags/types.ts`, `api.ts`: `HiddenWordsResponse`, `getHiddenWords(id)`. `features/words/api.ts`: `revealWord(id)`, `hideWordAgain(id)`.
2. `features/tags/keys.ts`: `hiddenWords: (id) => ['tags', 'hidden-words', id] as const` (under `tagKeys.all`).
3. `features/tags/hooks.ts`: `useHiddenWords(tagId, { enabled })`; `useRevealWord()` and `useHideWordAgain()`. On success, invalidate `tagKeys.hiddenWords(tagId)`, `wordKeys.all`, `practiceKeys.configs` and `metricsKeys.all` (FC-11).
4. `features/tags/search.ts`: add `view?: 'hidden'` to `TagSearch` and `validateTagSearch`, so a reload keeps the tab.
5. New `features/tags/components/HiddenWordsPanel.tsx`:
   - Empty state: "No word of this tag is hidden."
   - A row: the part of speech and `formsLabel(word.forms, userLanguages)`; the reason "You have a copy:" or "You have a matching word:" with the own word's forms; "Open my word" (`OpenWordDialog`, then a new tab, as `DuplicateNote` does); "Show anyway" on match rows only.
   - "Shown anyway" section: each revealed word, its own word (or nothing when `ownWord` is null), "Hide again".
6. `features/tags/pages/TagViewPage.tsx`: only when `relation === 'followed'`, render `Tabs` ("Words", "Hidden (N)") above the table. N = `hidden.length`. The table and its filters are unchanged. Other relations: no tabs and no request.
7. i18n: a `hidden` group in `tags.json`, five locale files (O-1).
8. `test/msw/tagHandlers.ts`: `GET */api/tags/:id/hidden-words` (default: empty lists) and `POST`/`DELETE */api/words/:id/reveal`, in the factory style of the file. Put the word handlers before `*/api/words/:id` in `wordHandlers.ts` if the order matters.

**Tests (frontend flow, `features/tags/pages/TagViewPage.test.tsx`, MSW).**
- A followed tag shows "Hidden (2)"; the tab lists a copy row (no "Show anyway") and a match row.
- "Show anyway" sends `POST /words/<id>/reveal`; the list is read again; the word moves to "Shown anyway"; "Hide again" sends `DELETE`.
- An own tag and a Discover tag show no tabs and send no `hidden-words` request.
- The empty state.
- `?view=hidden` opens the tab.
- One phone test: the rows stack and the buttons stay reachable (structure only).

**Done check.** `npm test -w frontend` (includes the test that all locale files have the same keys). In the browser (`npm run dev`, the seed tag followed by an account that owns some of its words): the tab, "Show anyway", the word back on `/words`; desktop and 375 px.

**As built (2026-12-01).**
- The reveal and hide mutations invalidate the hidden words of **every** tag (`tagKeys.hiddenWordsAll`), because a word can be on two followed tags.
- The Hidden tab has no side menu: its filters change only the word table.
- Before the count loads, the tab says "Hidden".
- The row buttons use the `outline` style: in the browser, `secondary` looked like plain text.
- Tests: 8 new cases in `TagViewPage.test.tsx`. Frontend: 2210 passed in 150 files.
- Browser check on the dev servers (temporary account, deleted after): desktop, 375 px, dark, German; "Show anyway" put the word back in the `/words` total.

**Suggested commit message.**
```
Added the Hidden tab on the page of a followed tag: it lists the tag's words that Ladu hides because the user has a copy or a matching word, with that word and "Open my word". A match row has "Show anyway", and the words shown anyway have "Hide again". Strings in all five UI languages. Word intake step 2a, slice 5.
```

### Slice 2a-6: Docs and the e2e spec

**Overview for the user.** This slice writes the follow rules into the feature file and proves the headline journey in a real browser.

**Files.**

1. `.context/features/word-intake.md`: a new section **"Follow and clone"** with the subsection "Follow hiding": the rule (FC-3), approach C, the pair finder and its index, the exceptions, D9, W-12, reveals, the API contracts of slice 2a-4, the speed-check numbers, traps (the pair join per language; empty forms; `visibleWordCondition` unchanged). Add FC-1 to FC-11 to its Decisions table. Add "Clone review" as a heading with "Planned in PR 2b". Update the Summary and the code map.
2. `.context/features/words-list.md`: W-10 and W-11 lines and the API note (`:37`) say that a match also hides, with a link to `word-intake.md`. `.context/features/dashboard.md` (`:32`): the scope line also leaves out a matched followed word. `.context/features/saved-practice.md` (`:43`): the swap also uses the matching own word. `.context/features/tags.md`: one line about the Hidden tab.
3. Code comments that cite this plan for PR 2a now cite `features/word-intake.md`.
4. Merge (O-7, FC-25): `services/words/merge.ts` moves each reveal of the merged word to the kept word, one row for each user. A test in `tests/wordMerge.test.js`. Add the open item of O-1 ("the Hidden tab texts in ES, DE, EE and FR are not reviewed by a native speaker") to `features/word-intake.md`.
5. New `e2e/tests/follow-hiding.spec.ts`. Journey: register an author and a follower (English and German). The author: `createNoun(…, 'Knife', 'Messer')`, a Public tag with it (API `POST /api/tags` and `POST /api/tags/links`). The follower: `createNoun(…, 'knife', 'Messer')` and follows the tag (API). Sign in as the follower; `/words` does not list the author's word (only one "Messer" row); open the tag page; tab "Hidden (1)"; the row says "You have a matching word"; "Show anyway"; `/words` now lists two "Messer" rows. `afterAll`: `deleteUsersByEmail(createdEmails)` and `closePool()`.

**Done check.** `npm test`, `npm test -w frontend`, `npm run test:e2e` all green. Then the user opens PR 2a.

**As built (2026-12-01).**
- Merge step 5 moves the reveals (FC-25), with one test in `tests/wordMerge.test.js`.
- The feature file is `features/word-intake.md`, "Follow and clone"; the code comments cite it.
- Gate: backend 3182 passed (89 files), frontend 2210 passed (150 files), `npm run test:e2e` 153 passed. Backend and frontend type check and lint: no errors. The e2e type check reports one unused variable in `tests/language-french-forms.spec.ts:423`, a file that this PR does not change.

**Suggested commit message.**
```
Wrote the Follow hiding part of features/word-intake.md, pointed words-list.md, dashboard.md, saved-practice.md and tags.md to it, and added the e2e spec follow-hiding.spec.ts: a user who owns knife / Messer follows a tag with the same word, does not see it in the word list, finds it on the Hidden tab, and shows it again. Word intake step 2a, slice 6.
```

## PR 2b: clone review and merge queue

Start only after PR 2a is merged to `main` and is on staging. The user makes the branch `word-intake-2b-clone-review` from `main`.

### Slice 2b-1: Clone preview, clone choices, links and the merge queue table (backend)

**Overview for the user.** Before a clone, the server now tells which tag words the user already has. The clone takes a choice for each of these words: skip, clone, or clone and merge. The server checks the matches again inside the clone transaction, so an old choice cannot do harm. A "Clone and merge" choice writes a row into a new table, the merge queue. Explain why the queue is stored (FC-17: the user can merge later; a live computation cannot tell "Clone and merge" from "Clone anyway"). Explain that old clients still work: no `choices` means today's clone. Present O-3.

**Files.**

1. `backend/src/db/schema.ts`: new table `mergeQueue` (`merge_queue`): `id` uuid primary key; `user_id` (cascade); `word_id` (the new copy; cascade; **unique**); `other_word_id` (the user's matching word; cascade; indexed); `source_tag_id` (per O-3; `ON DELETE SET NULL`); `created_at`. Index `(user_id, source_tag_id)`. `npm run db:generate -w backend -- --name merge_queue` → `0038_merge_queue.sql`. Apply to dev and test.
2. New `backend/services/words/cloneReview.ts`:
   ```ts
   export type CloneChoice = 'skip' | 'clone' | 'merge';
   export interface CloneMatch { wordId: string; ownWordId: string; reason: 'copy' | 'match'; strength: 'meaning' | 'strong' | 'weak' | null }
   export async function cloneMatches(executor, userId, tagWordIds: string[]): Promise<Map<string, CloneMatch>>;
   export function choiceFor(match: CloneMatch | undefined, sent: unknown): CloneChoice;
   ```
   - Copy: the oldest own copy (`source_word_id`), `strength: null`. Else the best `findOwnMatchesOf` match, weak included. A tag word with no copy and no meaning, strong or weak match is not in the map.
   - `choiceFor`: no match → `clone` (a sent choice is ignored). A valid sent choice → it. Else the default: `skip` for copy, meaning and strong; `clone` for weak.
3. `backend/controllers/tagController.ts`:
   - New `getClonePreview` (`GET /api/tags/:id/clone-preview`): the same checks and errors as `cloneTag` (404, 400 own tag, 403 not Public). Answer `{ wordCount, matches: [{ word, ownWord, reason, strength }] }` (`word`, `ownWord` = `{ id, partOfSpeech, forms }`, `displayFormsOf`). It works for a tag that the user does not follow.
   - `cloneTag`: read `choices` (optional object; each value `skip`, `clone` or `merge`; else 400 "Invalid clone choices") and `linkMatches` (optional boolean; else 400 "Invalid linkMatches value"). Pass them to `cloneTagForUser`.
   - `cloneTagForUser(tx, sourceTag, recipientId, visibility, keepTag, review?: { choices, linkMatches })`. With no `review` (old clients, `acceptTagShare`): today's behaviour. With `review`: `cloneMatches(tx, …)`; the words to copy are those with `clone` or `merge`; copy them with `cloneWordsForUser`; map each source id to its copy id (the order is kept, `wordService.ts:330`). For each `merge` with a match: insert a `merge_queue` row (`word_id` = copy, `other_word_id` = own word, `source_tag_id` per O-3). With `keepTag` and `linkMatches`: link the own word of each skipped match to the new tag (`ON CONFLICT DO NOTHING`; D10 holds, both are the user's). D11 auto-unfollow stays.
   - The demo cap (`:714`) counts the words that the clone really copies (correction 9). Compute the choices first, inside the transaction.
   - Answer: add `skippedCount`, `linkedCount` (distinct own words linked) and `mergeCount` as top-level fields to both shapes (the summary, and `{ tag: null, clonedWordCount }`).
4. `backend/routes/tagRoutes.js`: `router.get('/:id/clone-preview', protect, getClonePreview)`.

**Tests (backend integration, new `backend/tests/tagCloneReview.test.js`).**
- Preview: a tag with a copy, a strong, a weak and a new word → three matches with the right reasons and strengths; `wordCount` 4. A Discover tag (no follow) works. Errors 404, 400, 403, 401.
- Defaults: a clone with `choices: {}` skips the copy and the strong word, clones the weak and the new word.
- The server checks again: a choice for a word that no longer matches (the own word was deleted after the preview) is ignored; the word is cloned. A choice for an unmatched word is ignored.
- Links: with `keepTag` and `linkMatches`, the own words of the skipped rows are on the new tag; `linkedCount` is right. Without `keepTag`: no link.
- Merge rows: two `merge` choices → two rows with the copy and the own word; `mergeCount` 2. A word delete removes its row (cascade).
- An old request (no `choices`) copies every word and writes no row.
- 400 for a bad `choices` value or `linkMatches`.
- A demo clone with skips counts only the copied words (one case, `demoCaps.test.js` pattern).

**Done check.** `npm run db:migrate:test -w backend`; `npx vitest run tests/tagCloneReview.test.js`; `npm test`.

**Suggested commit message.**
```
Added the clone review on the server: GET /api/tags/:id/clone-preview lists the tag's words that the user already has (a copy, or a meaning, strong or weak match), and POST /api/tags/:id/clone takes a choice per word (skip, clone, merge) and linkMatches. The server finds the matches again inside the transaction; a word with no choice is skipped for a copy, meaning or strong match and cloned for a weak one. Skipped words' own words can join the new tag, and "Clone and merge" writes a row into the new merge_queue table (migration 0038). An old request clones as before. Word intake step 2b, slice 1.
```

**As built (2026-12-01).**
- New file `services/words/copies.ts` (`oldestCopiesOf`), used by `hiding.ts` and `cloneReview.ts` (Review log 11).
- `cloneReview.ts` also has the pure `planClone` and `isCloneChoices`. `cloneTag` builds the plan inside the transaction, before the demo cap. `cloneTagForUser` takes `review?: { plan, linkMatches }`, not the sent choices.
- `loadWordSummaries` in `matcher.ts` gives the `{ id, partOfSpeech, forms }` of the preview. `followHidingController.ts` uses it too.
- `assertCloneableTag` holds the checks of the preview and the clone. A tag id that is not a UUID now gives 404.
- One old assertion in `tests/tags.test.js` has the three new count fields.

### Slice 2b-2: The clone review page (frontend)

**Overview for the user.** "Clone" now asks the server first. With no match, today's dialog opens. With matches, a page opens: the summary, one row for each matched word with Skip, Clone anyway, or Clone and merge, a bulk row, and the checkbox that adds the user's matching words to the new tag. Present O-1 with the English strings.

**Files.**

1. `features/tags/types.ts`, `api.ts`: `ClonePreview`, `getClonePreview(id)`; `CloneTagBody` gains `choices?` and `linkMatches?`; `CloneTagResult` gains `skippedCount`, `linkedCount`, `mergeCount`.
2. `features/tags/hooks.ts`: `useClonePreview(id)`; a shared `useStartClone()` that fetches the preview (`queryClient.fetchQuery`) and answers "dialog" or "review". `TagsPage.tsx` (`:256`) and `TagViewPage.tsx` (`:396`, `:411`) use it: "dialog" opens `CloneTagDialog` as today; "review" navigates to `/tag/$tagId/clone`.
3. `app/router.tsx`: `tagCloneRoute`, path `/tag/$tagId/clone`, under `protectedLayoutRoute`; add it to the children list.
4. New `features/tags/pages/CloneReviewPage.tsx` and `features/tags/cloneReview.ts` (pure: defaults, the bulk "Set all to", the counts, the request body):
   - Header: the tag; "Keep the tag" and the visibility radios (moved from the dialog; hidden for a demo, as `CloneTagDialog.tsx:102`); the "ends the follow" note (`:128`).
   - Summary: "38 words: 26 new, 12 you already have".
   - Rows: the tag word, the own word with "Open my word" (new tab), the reason (copy, same meaning, strong, weak), and three choices. Defaults per FC-13.
   - Bulk row: "Set all to: Skip / Clone anyway / Clone and merge".
   - Checkbox (only with "Keep the tag"; on by default): "Add my N matching words to the new tag". N = the distinct own words of the rows set to Skip; it changes live.
   - Button "Clone N words" (N = unmatched words + rows set to clone or merge).
   - After success: `mergeCount > 0` → `/merge-queue?sourceTag=<new tag id>` (or `/merge-queue` per O-3 when there is no tag); else the new tag page, or `/words` with no tag, with the toast of today.
   - A preview that fails: the mapped error and a way back.
5. `CloneTagDialog.tsx`: unchanged for the "no match" case.
The request holds only the choices that differ from the default (Review log 13).
6. i18n: a `cloneReview` group in `tags.json`, five files. MSW: `GET */api/tags/:id/clone-preview`; the clone handler accepts the new body.

**Tests.**
- Unit `features/tags/cloneReview.test.ts`: defaults; "Set all to"; the live N of the checkbox (two rows with one own word count one); the body.
- Flow `CloneReviewPage.test.tsx` (MSW): the defaults show; a change and "Clone N words" send the expected `choices` and `linkMatches`; the checkbox hides when "Keep the tag" is off and then `linkMatches` is not sent; `mergeCount > 0` goes to the queue page; else to the new tag.
- Flow `TagViewPage.test.tsx`: Clone with an empty preview opens the dialog; with matches it navigates to `/tag/<id>/clone`. One case in `TagsPage.test.tsx` for the card.

**Done check.** `npm test -w frontend`. In the browser: clone the seed tag from an account that owns some of its words; desktop and 375 px.

**Suggested commit message.**
```
Added the clone review page /tag/:id/clone: when a tag has words that the user already has, Clone shows them first, with Skip, Clone anyway or Clone and merge for each (skip by default, clone for a weak match), a "Set all to" row, and a checkbox that adds the user's matching words to the new tag. With no match the clone dialog opens as before. Strings in all five UI languages. Word intake step 2b, slice 2.
```

**As built (2026-12-01).**
- New: `features/tags/cloneReview.ts`, `pages/CloneReviewPage.tsx`, `useClonePreview` and `useStartClone` in `hooks.ts`, the route `/tag/$tagId/clone`. The `cloneReview` strings are in five files.
- After a clone the page opens the new tag, or `/words` with no tag, also with merges. The jump to the queue moved to slice 2b-4 (Review log 14).
- The clone refresh skips the preview query. The row choices are radio buttons. The clone button is disabled when there is no word to copy (Review log 15).
- Browser check on the seed tag (4 matched words), 1440 px and 375 px: no horizontal scroll. No clone was sent, so the test account did not change. Dark mode and the other UI languages were not checked in the browser.
- Gate: frontend 2227 passed (152 files), type check clean, lint 0 errors; `e2e/tests/phase-4-tags.spec.ts` 2 passed.

### Slice 2b-3: Merge queue API and bulk merge (backend)

**Overview for the user.** This slice lets the server merge many pairs at once. All pairs run in one transaction: all succeed, or nothing changes. The bulk merge uses the step 1 merge for each pair, with choices made from one preference: the tag's version or my version. Explain the bulk rules (FC-19), the lock order, the 200 limit, and the history count that the confirm dialog shows. Present O-2 and O-4.

**Files.**

1. `backend/services/words/merge.ts`: split `mergeWords`. New `mergeInTransaction(tx, userId, body)` holds the body of the transaction (the lock, the checks, steps 1 to 5). `mergeWords` = `loadMergePair` + `db.transaction(tx => mergeInTransaction(tx, …))`. No behaviour change (`tests/wordMerge.test.js` must stay green).
2. New `backend/services/words/mergeQueue.ts`:
   - `queuePairs(userId, sourceTag?)`: the rows with both words (`displayFormsOf`), the strength now (`classifyMatch`, may be `none` after edits), and `historyLost: { tag, mine }`: the number of translations with this user's practice rows that a merge with `prefer: 'tag'` (the own word's translations in shared languages) or `prefer: 'mine'` (the copy's translations in shared languages) deletes.
   - `bulkBody(pair, prefer)`: `a` = own word, `b` = copy. `languages`: a language that both have → the preferred side; one side only → that side. `clue` and `origin` = the preferred side (the step 1 rules read them only when needed: a preferred side with no clue keeps the other clue, `merge.ts:96`; an origin choice only when both are clones).
   - `mergeQueued(userId, ids, prefer)`: one transaction. Check: 1 to 200 ids, all UUIDs, all rows of this user → else 400 "Invalid merge queue request" or 404 "Merge pair not found". Lock all words of all pairs `FOR UPDATE` in id order (no deadlock between two bulk merges). Then, for each pair in order: read the row again (per O-4), build `bulkBody`, call `mergeInTransaction`. One own word in two pairs works: each merge reads its words again inside the transaction. Answer `{ mergedCount }`.
3. New `backend/controllers/mergeQueueController.ts`: `GET /api/words/merge-queue?sourceTag=`, `POST /api/words/merge-queue/merge` (`{ ids, prefer: 'tag' | 'mine' }`), `DELETE /api/words/merge-queue/:id` ("Not a duplicate"; 204; a row of another user → 404).
4. `backend/routes/wordRoutes.js`: the three routes **before** `router.get('/:id', …)` (`:22`) and `router.delete('/:id', …)` (`:37`).

**Tests (backend integration, new `backend/tests/mergeQueue.test.js`).**
- GET: the rows of this user only; `sourceTag` filters; `historyLost` counts this user's practised translations (insert `exercise_performances` rows directly, pattern `exercisePerformanceIntegrity.test.js:67`).
- Bulk, `prefer: 'mine'`: the own word stays (older, DM-3) with its translations in shared languages; a language that only the copy has moves to it; the rows are gone (cascade).
- Bulk, `prefer: 'tag'`: the copy's translations win in shared languages; clue and origin rules (both clones → the copy's origin; a copy with an empty clue keeps the own clue).
- All or nothing: one pair that fails (make it fail, for example one word deleted in the middle with a direct delete before the request, then a forced error) → nothing changed. Use a real refusal, not a mock.
- One own word in two pairs: both copies merge into it.
- O-4 case per the answer.
- Limits: 201 ids → 400; an empty list → 400; a row of another user → 404 and nothing changed; 401.
- DELETE: removes the row, keeps both words; another user's row → 404.

**Done check.** `npx vitest run tests/mergeQueue.test.js tests/wordMerge.test.js`; `npm test`.

**Suggested commit message.**
```
Added the merge queue API: GET /api/words/merge-queue lists the pairs that a clone queued, with the practice history each choice would delete; POST /api/words/merge-queue/merge merges up to 200 pairs in one transaction (all or nothing), keeping the tag's version or the user's version in each shared language; DELETE /api/words/merge-queue/:id removes a pair as "not a duplicate". The step 1 merge now runs inside a given transaction. Word intake step 2b, slice 3.
```

**As built (2026-12-01).**
- `merge.ts` exports `mergeInTransaction` and `lockWords`. New merge step 6 points each waiting pair to the kept word, also from the merge screen (FC-28).
- New `services/words/mergeQueue.ts` (`queuePairs`, `mergeQueued`, `dismissPair`) and `controllers/mergeQueueController.ts`.
- The bulk merge works oldest pair first, whatever the order of `ids`. A repeated id counts one time. The limit of 200 counts the sent ids.
- `historyLost` follows the merges in that order (Review log 18). It is right for a bulk merge of exactly the listed pairs.
- `GET` accepts `sourceTag=none` (Review log 19). The page of slice 2b-4 sends the ids of the list that it shows.
- Slice 2b-6 adds merge step 6 to "The transaction, in order" of `features/word-intake.md`.

### Slice 2b-4: The merge queue page, the banner and the confirm (frontend)

**Overview for the user.** This slice shows the queue. Each pair has "Merge" (the step 1 screen; after it, Ladu comes back to the queue) and "Not a duplicate". Two bulk buttons merge all pairs. A confirm dialog comes first when this user's practice history would be deleted. A banner on the new tag's page (or on `/words`) shows "N words to merge" while rows remain. Explain the exception to "after a merge: the kept word's page" (FC-18).

**Files.**

1. `features/words/types.ts`, `api.ts`, `keys.ts` (`mergeQueue: (sourceTag?) => ['words', 'merge-queue', sourceTag ?? 'all']`, under `wordKeys.all`, so a merge or a delete refreshes it), `hooks.ts` (`useMergeQueue`, `useMergeQueued`, `useDismissQueuePair`; the bulk invalidates `wordKeys.all`, `tagKeys.all`, `metricsKeys.all`, `practiceKeys.configs`).
2. `app/router.tsx`: `mergeQueueRoute`, path `/merge-queue`, `validateSearch` `{ sourceTag?: string }`. `mergeRoute` (`:220`) gains `from?: 'queue'` and `sourceTag?: string`.
3. New `features/words/pages/MergeQueuePage.tsx`: the rows (both words with `formsLabel`, the strength); "Merge" → `/merge?a=<own>&b=<copy>&from=queue&sourceTag=…`; "Not a duplicate"; above the list "Merge all, keep the tag's version" and "Merge all, keep my version". Confirm (`ConfirmDialog`) only when the sum of `historyLost[prefer]` is more than 0: "Your practice history of N translations will be deleted." Empty state with a link back. After a bulk merge: a toast with `mergedCount`.
4. `features/words/pages/MergePage.tsx` (`:95`): with `from === 'queue'`, after success go to `/merge-queue?sourceTag=…` with `replace`.
5. `features/tags/pages/CloneReviewPage.tsx`: after a clone with `mergeCount > 0`, go to `/merge-queue?sourceTag=<new tag id>`, or to `/merge-queue` with no tag (from slice 2b-2, Review log 14). One flow test.
6. Banner: `TagViewPage.tsx` for `relation === 'owned'` → `useMergeQueue(tagId)`; `ReviewPage.tsx` → per O-3. "N words to merge" with a link to the queue. No banner when N is 0.
7. i18n: a `mergeQueue` group in `wordRelated.json`, five files. MSW handlers for the three endpoints (before `*/api/words/:id`).

**Tests (frontend flow, MSW).**
- `MergeQueuePage.test.tsx`: the rows show; "Merge all, keep my version" with history → the confirm with the number, then the request `{ ids, prefer: 'mine' }`; with no history → no confirm; "Not a duplicate" sends `DELETE`; "Merge" navigates with `from=queue`.
- `MergePage.test.tsx`: with `from=queue`, success goes to `/merge-queue`.
- `TagViewPage.test.tsx`: an owned tag with rows shows the banner; with no rows, no banner.

**Done check.** `npm test -w frontend`. In the browser: a clone with two "Clone and merge" rows; one merge through the step 1 screen and back; a bulk merge; desktop and 375 px.

**Suggested commit message.**
```
Added the merge queue page /merge-queue: each queued pair has Merge (the merge screen, which then comes back to the queue) and Not a duplicate, and two buttons merge all pairs keeping the tag's version or the user's version, with a confirm when the user's practice history would be deleted. A banner on the new tag's page shows how many words are left to merge. Strings in all five UI languages. Word intake step 2b, slice 4.
```

**As built (2026-12-01).**
- New: `features/words/pages/MergeQueuePage.tsx`, `components/MergeQueueBanner.tsx` (used by `TagViewPage` for an owned tag and by `ReviewPage` with `none`), the route `/merge-queue`, three hooks. The strings are in five files.
- `/merge` takes `from=queue` and `sourceTag`. A clone with merges opens the queue of the new tag, or `sourceTag=none`.
- "Merge all" sends batches of 200 (Review log 21). Between two batches the page reads the queue again, so a pair that is gone is not sent. When a later batch fails, a toast says how many pairs merged, then the error (`BulkMergeError`). The confirm counts all listed pairs.
- Browser check with a temporary spec on the e2e database (not kept): clone, queue, one merge through the merge screen and back, "Not a duplicate", bulk merge, both banners; 1440 px and 375 px with no horizontal scroll. Dark mode and the other UI languages were not checked in the browser.
- Gate: frontend 2238 passed (153 files), type check clean, lint 0 errors; the e2e specs `phase-4-tags`, `word-merge`, `follow-hiding` and `duplicate-warning`: 5 passed.

### Slice 2b-5: The note in the single-word clone dialog

**Overview for the user.** On the page of a followed word, "Clone" opens a confirm dialog. Now the dialog also says "You already have: …" when the user has a matching word, with "Open my word". It never blocks the clone. No queue row is written; the user can merge later with "Merge with…" on the word page.

**Files.**

1. `features/words/hooks.ts`: `useWordDuplicates(word, { enabled })` (add the option; default true).
2. `features/words/components/DuplicateNote.tsx`: `onSaveAndMerge` becomes optional; no "Save and merge" button without it.
3. `features/words/pages/WordPage.tsx` (`:338`): pass `DuplicateNote` as `children` of the clone `ConfirmDialog`, only when the query has matches; `enabled` only while the dialog is open. A failed check shows nothing.
4. i18n: none, unless O-1 gives a new string for this place.

**Tests (frontend flow, `WordPage.test.tsx`).** A followed word with a match: the dialog shows the note and "Open my word"; "Clone" still sends the clone. A 500 from the matches request: no note; the clone still works.

**Done check.** `npm test -w frontend`. In the browser: a followed word that the user has revealed (slice 2a-4), then "Clone".

**Suggested commit message.**
```
The clone dialog of a followed word now shows the duplicate note ("You already have: …", "Open my word") when the user has a matching word. It never blocks the clone. Word intake step 2b, slice 5.
```

**As built (2026-12-01).**
- `DuplicateNote` shows "Save and merge" only with `onSaveAndMerge`. `useWordDuplicates` takes `enabled`. The clone dialog is `CloneWordDialog` in `WordPage.tsx`.
- No new string. The note uses the Add word texts.
- Browser check with a temporary spec on the e2e database (not kept), 375 px and 1440 px: the note shows, "Open my word" asks and opens a new tab, the dialog stays, and Clone works.
- Gate: frontend 2240 passed (153 files), type check clean, lint 0 errors.

### Slice 2b-6: Docs, the e2e spec, and the fold

**Overview for the user.** This slice writes the clone rules into the feature file and proves the clone review in a browser. Then step 2 is done: the plan is folded and archived.

**Files.**

1. `.context/features/word-intake.md`, "Follow and clone": the subsection "Clone review and merge queue": the rules, the defaults, the API contracts of slices 2b-1 and 2b-3, the bulk rules, the transaction and lock order, the exception FC-18, traps. FC-12 to FC-23 into its Decisions table. Update the Summary and the code map.
2. `.context/features/tags.md` D11 (`:26`) and the API row (`:48`): the review and the new body fields, with a link. `.context/features/words-list.md`: W-10 to W-12 point to the section. `.context/features/dashboard.md`: the scope line points to it.
3. New `e2e/tests/tag-clone-review.spec.ts`. Journey: an author with a Public tag of three nouns (A, B, C). A follower who owns A and B (same English and German). Sign in as the follower; open the tag; "Clone"; the review page lists A and B; set B to "Clone and merge"; keep A on Skip with the checkbox on; "Clone 2 words"; the merge queue opens with B; "Merge all, keep my version"; the queue is empty; open the new tag: it lists A (the follower's own word), B and C. `afterAll` cleanup.
4. The fold, as a second commit: `.context/archive/2026-12-word-intake-2-follow-clone.md` (30 lines or fewer; `archive/README.md` format); roadmap step 2 status "Built <date> ([record](…))" and the step 2 section shortened with a link to `features/word-intake.md`; `.context/README.md` "Plans in flight": remove the row; delete this plan; code comments that cite this plan cite `features/word-intake.md`.

**Done check.** `npm test`, `npm test -w frontend`, `npm run test:e2e` all green. Then the user opens PR 2b.

**Suggested commit messages.**
```
Wrote the Clone review and merge queue part of features/word-intake.md, pointed tags.md, words-list.md and dashboard.md to it, and added the e2e spec tag-clone-review.spec.ts: a user clones a tag with two words they already have and one new word, skips one with the checkbox on (their own word joins the new tag), queues the other, and merges it with "Merge all, keep my version". Word intake step 2b, slice 6.
```
```
Folded word intake step 2 into features/word-intake.md, set step 2 to Built in the roadmap, wrote the archive record, pointed the code comments to the feature file and deleted the plan.
```

**As built (2026-12-01), first commit.**
- `features/word-intake.md` has "Clone review and merge queue", the decisions FC-12 to FC-29, merge step 6, the code map, two traps and the open item of the new texts. `tags.md`, `words-list.md` and `.context/README.md` point to it. `dashboard.md` is unchanged: its scope line already links to "Follow hiding", and a clone changes no dashboard rule.
- New `e2e/tests/tag-clone-review.spec.ts`.
- Gate: backend 3218 passed (91 files), frontend 2240 passed (153 files), `npm run test:e2e` 157 passed. Backend and frontend type check and lint: no errors. The e2e type check reports the same unused variable as in slice 2a-6 (`tests/language-french-forms.spec.ts:423`, a file that this PR does not change).

## Risks

| Risk | Where | Why it matters | First answer |
|---|---|---|---|
| The hiding query is slow | 2a-2, 2a-3 | It runs on each word list page and each Practice start. | Approach C; the expression index; no query with no follow; the gate of slice 2a-3; the cache fallback only after the user's answer. |
| The dev database is small | 2a-3 | The index lookup returns the rows of **every** user with the same form. Production has more users who own common words. | Print the database size with the results; repeat the check on staging data if the user asks. |
| The pair join misses a match | 2a-1 | A join on the same case name misses the two Spanish adjective cases. | Join per language (correction 1); a test. |
| Empty forms pair up | 2a-1 | Two empty base cases have the same search key. | `search_key <> ''`. |
| A second matcher grows | 2a-1 | SQL that decides the strength would drift from `classifyMatch` (WI-8). | The SQL finds candidates only; `classifyMatch` decides. |
| Total and pages disagree | 2a-2 | The count and the page must use the same conditions. | One `conditions` list; a test with two pages. |
| An answer for a hidden word fails | 2a-2 | A word in a running exercise can become hidden. | `visibleWordCondition` unchanged; a test. |
| A tag owner's edit changes what is hidden | 2a | Followers see a word appear or go. | Expected: computed live (FC-1). |
| A stale clone choice | 2b-1 | The words change between the preview and the clone. | The server finds the matches again in the transaction. |
| Bulk merge deletes history | 2b-3 | A shared language drops one translation with the history of every user (DM-4). The confirm shows only this user's count. | The confirm; same rule as step 1. |
| Deadlock between two bulk merges | 2b-3 | Two requests lock the same words in another order. | Lock all words in id order first. |
| A pair needs a word that an earlier pair deleted | 2b-3 | The whole bulk merge rolls back. | O-4. |
| The demo cap counts skipped words | 2b-1 | A demo user cannot clone a tag that fits after skips. | Count the copied words (correction 9). |
| Strings not reviewed | 2a-5, 2b-2, 2b-4 | ES, DE, EE and FR texts may be wrong. | The open item in `features/word-intake.md` (O-1). |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Minor | Slice 2a-1: with `tagIds`, an intersection with the followed words is not enough for D9. A word of a tag that turned Private can also be on another followed tag, so the Private tag would still answer. | Applied: `hiding.ts` asks `canViewTag` for each requested tag. A test covers it. |
| 2 | Moderate | Slice 2a-1: `EXPLAIN` showed that Postgres inlined `foreign_form` and did not use `translation_cases_search_key_idx` on the own side. | Applied: `foreign_form AS MATERIALIZED`. |
| 3 | Minor | Slice 2a-2: the plan expected the copy tests to stay green. Two in `metrics.test.js` and one in `wordClone.test.js` failed, because the follower's own word and the followed word had the same forms. The new result is correct. | Applied: the own words in these tests have other forms. The assertions did not change. |
| 4 | Moderate | Slice 2a-3: the planned method compared a new `main` server with the long-running dev server. It gave 39 to 56 ms added at p95, a result at the gate limit that the query times (15 ms) did not explain. | Applied: measured again with both servers new and started in the same way: 14 to 22 ms added. The script header says to do so. Gate passed. |
| 5 | Minor | O-5: what happens to the reveals on unfollow. | The user chose: delete them on unfollow (not the recommended option). Built as FC-24. |
| 6 | Minor | O-6: `hidden-words` of a followed tag that turned Private. The user asked if a follower can still reach such a tag. | Yes, by D9: the follow stays and the tag shows as "unavailable", without its words. The user chose (a), empty lists, and a deferred idea to review D9 (I-25). |
| 7 | Minor | Slice 2a-4: a reveal of a word that the user has a copy of is in neither the plan's "shown" nor "hidden" rule clearly. | Applied: such a word is listed only in `hidden` (reason `copy`), because it is not shown. |
| 8 | Minor | O-7: a merge by the tag owner deletes a follower's reveal of the merged word. | The user chose (a): the choice moves to the kept word (FC-25). Built in slice 2a-6. |
| 9 | Minor | O-1: the English texts of the Hidden tab. | The user approved the draft texts. ES, DE, EE and FR are written; a native speaker has not reviewed them. |
| 10 | Moderate | O-3: which tag a queue row holds, and what the `/words` banner counts. | The user chose (a): the new tag (FC-26). |
| 11 | Minor | Slice 2b-1: `cloneReview.ts` needs the "oldest own copy" query of `hiding.ts`, which the tag controller cannot load (the two files would load each other). | Applied: the query is in `services/words/copies.ts`. |
| 12 | Minor | Slice 2b-1: the plan did not say what `linkMatches` does with no `choices`. | Applied: it has no effect (FC-15); a value that is not a boolean is still 400. |
| 13 | Minor | A request body is limited to 100 kB (`backend/app.js:36`), about 2,000 choices. | Slice 2b-2 sends only the choices that differ from the default. |
| 14 | Minor | Slice 2b-2: the plan sends the user to `/merge-queue`, which does not exist until slice 2b-4. | Applied: the jump and its test are in slice 2b-4. |
| 15 | Minor | O-1 for slice 2b-2, and the clone button with no word to copy. | The user approved the English texts. The button is disabled when there is nothing to copy (not the recommended option, "Create the tag"). ES, DE, EE and FR are written; a native speaker has not reviewed them. |
| 16 | Moderate | O-4: a merge removes a word that a later pair needs. The merge screen has the same effect. | The user chose to move the pair to the kept word (FC-28), a new option. |
| 17 | Minor | O-2: what "Not a duplicate" remembers. | The user chose (a): nothing. |
| 18 | Moderate | Slice 2b-3: a history count for each pair alone is wrong when one own word is in two pairs (counted two times, and the second loss missed). | Applied: the server follows the merges in order. A test covers it. |
| 19 | Minor | Slice 2b-3: the `/words` banner needs the pairs with no tag, and the slice text gave no filter. | Applied: `sourceTag=none` (the option of O-3). |
| 20 | Minor | O-1 for slice 2b-4. | The user approved the English texts. ES, DE, EE and FR are written; a native speaker has not reviewed them. |
| 21 | Moderate | Slice 2b-4: a queue can hold more pairs than one bulk request merges (200), and the plan did not say what the page does. | The user chose "all, in batches" (FC-29), not the recommended option. |
| 22 | Minor | Slice 2b-4: after a clone with no tag the plan opens `/merge-queue` (all pairs), and the banner counts only the pairs with no tag. | Applied: `/merge-queue?sourceTag=none`. |

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| FC-1 | 2026-12-01 | The hiding computation is approach C, "SQL finds the pairs, TypeScript decides": one query for the candidate pairs, one for their base forms, then `classifyMatch`. Nothing stored. | A: the whole rule in SQL (a second matcher that can drift from `classifyMatch`, against WI-8; the slowest). B: a stored table of hidden words refreshed on writes (about 8 write paths, also the tag owner's edit for all followers; stale data; W-10 chose "nothing stored"). |
| FC-2 | 2026-12-01 | The pair finder lives in `matcher.ts` next to `findCandidates`. It joins the base-form cases of the other user's words with the base-form cases of the user's words on the search key (same part of speech and language) and the trusted meaning key. The second query loads only base cases and the pair parts (`secondPart*`, `correlative*`). | Loading whole words (`loadCandidates`: every conjugation). |
| FC-3 | 2026-12-01 | `hiddenFollowedWords` answers `{ wordId, reason: 'copy' \| 'match', ownWordId, strength? }`. Copy = the `source_word_id` rule, oldest copy; a word with a copy reports `copy` only. Match hides only on `meaning` or `strong`; weak and conflict never hide; own words always win. A revealed word is not a `match`. With several own words, the best by `byMatchOrder`. | Hiding on a weak match (WI-15). |
| FC-4 | 2026-12-01 | The list, Practice and dashboard queries keep `notHiddenByOwnCopy` and add `words.id <> ALL($1::uuid[])` with one array of match-hidden ids. The exceptions stay: Tags filter, `owner=others`, `/tag/:id`. `visibleWordCondition` does not change. | One parameter per id (the 65,535 bind limit). |
| FC-5 | 2026-12-01 | D9 holds: the words of a tag that turned Private leave the followed set; they are neither shown nor hidden. | — |
| FC-6 | 2026-12-01 | W-12: a saved followed original is replaced by the user's copy or, with no copy, by the matching own word. A word already in the list is not added two times. Nothing stored. | Rewriting saved ids. |
| FC-7 | 2026-12-01 | A speed check gates PR 2a: `GET /api/words/simple` (offset mode) and Practice start on the seed account's 200-word Public tag, followed by a user with about 2,000 own words, before and after. Target: less than about 50 ms added at p95. If it fails: stop and ask the user (fallback: a short per-user cache). | No measurement. |
| FC-8 | 2026-12-01 | A "Hidden" tab on `/tag/:id`, only for a tag that the user follows. Tabs "Words" and "Hidden (N)". Rows: the followed word, the reason ("You have a copy:" or "You have a matching word:") with the own word and "Open my word" (new tab). Match rows have "Show anyway"; copy rows have no button. A "Shown anyway" section with "Hide again"; a revealed word stays listed when it no longer matches. Show anyway lasts until the user undoes it. | Show anyway for copies too; listing only the match-hidden words. |
| FC-9 | 2026-12-01 | A table `followed_word_reveals(user_id, word_id, created_at)`, primary key (user_id, word_id), both foreign keys `ON DELETE CASCADE`. It affects only the match rule. | — |
| FC-10 | 2026-12-01 | API: `GET /api/tags/:id/hidden-words` → `{ hidden, shownAnyway }` (404 when the tag is not viewable, as `GET /api/tags/:id`; 403 when not followed). `POST` and `DELETE /api/words/:id/reveal`: idempotent, no body; a word not on a followed viewable tag → 404; an own word → 400. | — |
| FC-11 | 2026-12-01 | After a reveal or a hide: invalidate the hidden-words query, the word list, the practice configurations and `['metrics']`. Texts in five languages; a native review is an open item. | — |
| FC-12 | 2026-12-01 | Clone first calls `GET /api/tags/:id/clone-preview`. No match: today's dialog. 1 or more matches: a review **page** `/tag/:id/clone`, with the visibility and "Keep the tag" moved from the dialog. | A dialog (lists can have dozens of words). |
| FC-13 | 2026-12-01 | Rows: tag word, own word with "Open my word", reason (copy, same meaning, strong, weak), choices Skip / Clone anyway / Clone and merge. Default Skip for copy, meaning and strong. Weak matches are listed too, with the default "Clone anyway". A bulk row "Set all to". Unmatched words are not listed and are always cloned. Button "Clone N words". | Not listing weak matches. |
| FC-14 | 2026-12-01 | A checkbox, only with "Keep the tag", on by default: "Add my N matching words to the new tag"; N = rows set to Skip, live. | Always link; never link. |
| FC-15 | 2026-12-01 | `POST /api/tags/:id/clone` gains optional `choices` and `linkMatches`. The server finds the matches again inside the transaction. No choice: skip for copy, meaning, strong; clone for weak; an unmatched word is cloned; a choice for an unmatched word is ignored. No `choices` = the old behaviour. The answer adds `skippedCount`, `linkedCount`, `mergeCount`. D11 auto-unfollow stays. | Trusting the client's list of matches. |
| FC-16 | 2026-12-01 | After the clone: 1 or more "Clone and merge" → the merge queue; else the new tag as today. | — |
| FC-17 | 2026-12-01 | A table `merge_queue(id, user_id, word_id /* new copy */, other_word_id /* own matching word */, source_tag_id, created_at)`; word foreign keys `ON DELETE CASCADE`; one row per tag word (best match); written by the clone transaction. | Computing the queue live (cannot tell "Clone and merge" from "Clone anyway"); URL or session state (lost on reload; "later" must work). |
| FC-18 | 2026-12-01 | Page `/merge-queue?sourceTag=<id>` (no parameter: all rows). "Merge" opens the step 1 screen; **after that merge Ladu returns to the queue**. This is an exception to "after a merge: the kept word's page" (`word-intake.md` "Screen and ways in"; the brainstorm called it DM-19, which is the Cancel rule after "Save and merge"). "Not a duplicate" removes the row and keeps both words. "Merge all, keep the tag's version" and "Merge all, keep my version". Ways in: right after the clone; a banner "N words to merge" on the new tag's page, or on `/words` when "Keep the tag" was off. | — |
| FC-19 | 2026-12-01 | Bulk rules per pair: a language both have → the preferred side; a language one has → it stays. Clue: the preferred side's, or the other when the preferred one is empty. Origin: when both are copies, the preferred side's; else the one origin stays. The kept word (DM-3) and the meaning (DM-13) follow step 1. One confirm when this user's practice history would be deleted, with the number from the server. | — |
| FC-20 | 2026-12-01 | API: `GET /api/words/merge-queue?sourceTag=` → `{ pairs: [{ id, word, otherWord, strength, historyLost: { tag, mine } }] }`; `POST /api/words/merge-queue/merge` `{ ids, prefer }` runs all pairs in one transaction with the step 1 merge (all or nothing), at most 200 pairs, answer `{ mergedCount }`; `DELETE /api/words/merge-queue/:id`. Only own rows; others 404. One own word in two pairs merges in turn. | — |
| FC-21 | 2026-12-01 | Single-word clone (W-9): the confirm dialog asks `POST /api/words/matches` and shows `DuplicateNote` ("You already have: …", "Open my word"). It never blocks. No queue row; merge later with "Merge with…". | — |
| FC-22 | 2026-12-01 | Out of scope: duplicates between two followed tags (no own word); a page of all duplicates in the dictionary; any LLM use. | — |
| FC-29 | 2026-12-01 | "Merge all" merges every listed pair, in requests of 200. Each request is all or nothing; when a later one fails, the earlier ones stay. This narrows "all or nothing" (FC-20) to one request. | Merge only the first 200; raise the server limit. |
| FC-28 | 2026-12-01 | A merge points each queued pair of the merged word to the kept word. A pair of these two words, and the pair whose new copy is the merged word, are removed. | Skip the pair that is gone; refuse the bulk merge. |
| FC-27 | 2026-12-01 | The review page needs 1 or more words to copy: else the clone button is disabled. | "Create the tag" (a tag of only the user's own words); an active "Clone 0 words". |
| FC-26 | 2026-12-01 | `merge_queue.source_tag_id` holds the **new** tag (`ON DELETE SET NULL`); null without "Keep the tag". The new tag's page counts its rows; `/words` counts only the rows with no tag. | `/words` counts all rows (two banners count the same words); the original tag. |
| FC-25 | 2026-12-01 | A merge moves each reveal of the merged word to the kept word, one row for each user. | The follower selects "Show anyway" again. |
| FC-24 | 2026-12-01 | The end of a follow (unfollow, or a clone of the tag, D11) removes the user's reveals of the words of that tag. A word that is also on another followed tag keeps its reveal, because the user still follows it. A tag delete by its owner removes no reveal. | Keeping the reveals (the recommended option of O-5). |
| FC-23 | 2026-12-01 | Two PRs: 2a (slices 2a-1 to 2a-6, e2e `follow-hiding.spec.ts`) and 2b (slices 2b-1 to 2b-6, e2e `tag-clone-review.spec.ts`). 2b starts after 2a is merged and on staging. | One PR (a large review; WI-28). |
| WI-15 | 2026-11-28 | Applies: same key hides; with no key only a strong text match hides; a weak match never hides; own words have priority. | — |
| WI-16 | 2026-11-28 | Applies: a "Hidden" tab with "show anyway" stored per user. | — |
| WI-17 | 2026-11-28 | Applies: clone review, per word skip (default), clone anyway, or merge. | — |
| D9, D11 | — | Apply (`features/tags.md`). | — |
| W-10 to W-12 | — | Apply, extended by FC-3, FC-4 and FC-6 (`features/words-list.md`). | — |
| DM-2, DM-3, DM-4, DM-13 | — | Apply (`features/word-intake.md`). | — |

## Test review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| | | | |
