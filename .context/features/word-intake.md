# Feature: Word intake (duplicates, merge, follow, lists)

## Summary

Word intake is the group of features that help a user add many words fast. Today it holds the duplicate warning, the merge, follow hiding and the clone review. While a user types on Add word, Ladu tells them that their dictionary already has the word; the warning never blocks the save. The user can join two of their own words into one, from that warning, the word list or the word page. A followed word that the user already has is hidden from the user's lists, and the tag page can show it again. Before a tag clone, Ladu shows the words that the user already has, and the user can skip them, clone them, or queue them for a merge. A user can also paste a list of words in one language and save them with one tag in one action. One matcher on the server decides what a duplicate is, and the later intake steps use it.

Step 1 of `../plans/word-intake-roadmap.md`; it replaces the step plan (record: `../archive/2026-11-word-intake-1-duplicates-merge.md`). Built 2026-11-30: the matcher and the warning (PR 1a, PR #178, in production since that day) and the merge (PR 1b). e2e: `e2e/tests/duplicate-warning.spec.ts`, `e2e/tests/word-merge.spec.ts`.

Step 2 was built 2026-12-01 to 2026-12-02 in two parts: follow hiding (PR 2a; e2e `e2e/tests/follow-hiding.spec.ts`) and the clone review with the merge queue (PR 2b; e2e `e2e/tests/tag-clone-review.spec.ts`). Record: `../archive/2026-12-word-intake-2-follow-clone.md`.

Step 3, first part (PR 3a: paste, review, save), was built 2026-12-03 (e2e `e2e/tests/paste-word-list.spec.ts`). The second part (PR 3b: to-do list and merge) is open: `../plans/word-intake-3-paste-list.md`.

Code map:
- Paste a list, backend: `services/intake/` (`types.ts` the item contract and the input checks, `resolve.ts`, `drafts.ts`), `controllers/intakeController.ts`, `services/words/create.ts` (`createWordInTx`, also used by `POST /api/words`), `lib/mapLimit.ts`, `services/dictionary/translate.ts` (`senseSortKey`), `tests/intakeResolve.test.js`, `tests/intakeDrafts.test.js`, `tests/wordBatch.test.js`.
- Paste a list, frontend (`frontend/src/features/intake/`): `pages/AddWordsPage.tsx`, `stages/` (one file for each stage), `intakeState.ts` (the reducer and the stored state), `summary.ts`, `saveBody.ts`, `components/` (`IntakeStepper`, `MeaningPicker`, `TargetWords`, `IntakeTagPicker`).
- Backend: `services/words/matcher.ts` (`classifyMatch`, `findCandidates`, `findMatches`, `toMatchResponse` with `MAX_MATCHES`), `controllers/wordMatchController.ts` (`POST /api/words/matches`), `services/dictionary/meaning.ts` (`draftMeaning`), `lib/baseForms.ts`, `lib/lexicon/searchKey.ts` (`searchKey`, `searchKeySql`), migration `0036_word_match_indexes.sql`.
- Frontend (`frontend/src/features/words/`): `hooks.ts` (`useWordMatches`), `matchDraft.ts`, `components/DuplicateNote.tsx`, `form-engine/WordForm.tsx`, `layout/WordEditorLayout.tsx` (`notice`).
- Follow hiding, backend: `services/words/hiding.ts` (`hiddenFollowedWords`, `matchHiddenIds`, `notHiddenByMatch`, `hidingOfTag`), `services/words/reveals.ts` (`addReveal`, `removeReveal`, `endFollow`), `services/words/matcher.ts` (`findOwnMatchesOf`, `loadBaseForms`), `controllers/followHidingController.ts`, migration `0037_followed_word_reveals.sql`, `scripts/bench-follow-hiding.ts`, `tests/followHiding.test.js`, `tests/followReveals.test.js`.
- Follow hiding, frontend: `features/tags/components/HiddenWordsPanel.tsx`, `features/tags/pages/TagViewPage.tsx` (the two tabs), `features/tags/hooks.ts` (`useHiddenWords`, `useRevealWord`, `useHideWordAgain`), `features/tags/search.ts` (`view`).
- Merge, backend: `services/words/merge.ts` (`pickSurvivor`, `loadMergePair`, `mergeWords`, `mergeInTransaction`), `controllers/wordMergeController.ts`, `tests/wordMerge.test.js`.
- Merge, frontend (`frontend/src/features/words/`): `pages/MergePage.tsx`, `merge/` (`mergeChoices.ts` holds the logic of the screen, `MergeRow.tsx`, `MergeTranslationCard.tsx`, `translationSummary.ts`), `components/MergeWithDialog.tsx`, `review/BulkActionBar.tsx` (`onMerge`), `hooks.ts` (`useMergePreview`, `useMergeWords`, `useMergedInto`, `useWordDuplicates`), `formsLabel.ts`.
- Clone review, backend: `services/words/cloneReview.ts` (`cloneMatches`, `choiceFor`, `planClone`), `services/words/copies.ts`, `controllers/tagController.ts` (`getClonePreview`, `cloneTag`, `cloneTagForUser`), `services/words/mergeQueue.ts` (`queuePairs`, `mergeQueued`, `dismissPair`), `controllers/mergeQueueController.ts`, migration `0038_merge_queue.sql`, `tests/tagCloneReview.test.js`, `tests/mergeQueue.test.js`.
- Clone review, frontend: `features/tags/` (`cloneReview.ts`, `pages/CloneReviewPage.tsx`, `hooks.ts`: `useStartClone`, `useClonePreview`), `features/words/` (`pages/MergeQueuePage.tsx`, `components/MergeQueueBanner.tsx`, `hooks.ts`: `useMergeQueue`, `useMergeQueued`), `pages/WordPage.tsx` (`CloneWordDialog`).

## Decisions

| ID | Decision | Rejected |
|---|---|---|
| WI-8 | Three match strengths: meaning, strong text (2 or more languages), weak text (1 language). One shared matcher. | A matcher per feature. |
| WI-9 | The warning never blocks. | Blocking duplicates. |
| WI-27 | The conflict rule: a language that both words have with a different base form cancels a text match. Related words are idea I-22 (`../backlog/deferred-ideas.md`). | No conflict rule (more false duplicates, for example two English words for "caminar"). |
| DM-1 | The warning is live, before the save, about 600 ms after the last key. | After the save only (the duplicate always exists first). |
| DM-2 | A meaning key with status `inferred_tie` counts as **no** key: the matcher compares the text. `chosen` and `inferred` are trusted. | Trust a tie (a wrong guess joins or splits words); a tie gives only a weak match. |
| DM-7 | One SQL query on the stored forms finds the candidates, with an expression index. | A table of base forms (a copy to keep true in every write path); load all words of the part of speech. |
| DM-9 | The rule order of `classifyMatch` (see "Matcher"). | — |
| DM-10 | `POST /api/words/matches` compares only the user's own words and answers with at most 5 duplicates. Words of followed tags are step 2. | — |
| O-1 | The SQL trim removes space, tab, line feed, carriage return and no-break space. The index is `(case_name, expression)`, not partial. | `btrim` with no list (misses tab and no-break space); a partial index. |
| O-3 | The frontend asks again when anything in the draft changes (trimmed, lower case; clue and tags do not count). | A copy of the base-form list in the frontend (two lists that can drift). |
| O-5 | "Open my word" asks first, then opens the word in a new tab, so the draft stays. | Navigate in the same tab (the draft is lost). |
| O-7 | A draft and a saved word get their meaning from the same function, `draftMeaning`. | A separate rule for the matcher (the note could promise a key that the save does not store). |
| HIDE | The note is hidden while the answer is not for the text on screen. | Keep the old note until the new answer (it describes text that changed). |
| O-2 | The foreign keys that the matcher and the merge read are indexed (migration `0036`). | Only the two of the first design. |
| DM-3 | The word that stays (the **kept** word) is the older one (`created_at`, then `id`). The server decides. The id decides only the `/word/:id` link and the created date. | The user picks (a question they cannot answer); the word with more history wins. |
| DM-4, WI-12 | Practice history follows the kept translation, for every user. Histories are never combined. The history of a deleted translation is deleted for every user, followers too. | Move it to the kept translation (knowledge decays; mixed records are not clean). |
| DM-5 | Clones of other users then point to the kept word. Saved practice sessions do not change: they handle a missing word (`saved-practice.md`). | — |
| DM-6, O-6 | Three ways into a merge: the duplicate note, the word list (two own words of one type) and the word page. The search of the word page uses `GET /api/words/simple`. | Only one way; a new search endpoint. |
| DM-11, DM-12 | One transaction that first locks both word rows. Each language of either word has exactly one choice; 2 or more languages stay. | — |
| DM-13 | The meaning: a **locked** key stays as it is, also when it does not fit (the kept word's first). Else the first key that fits: `chosen` before `inferred`, the kept word first. Else a new inference. A lock with no key is not kept. | Only a key that fits (it replaced a choice that the user had locked); a locked key only when it fits. |
| DM-14, WI-14 | One clue and one origin stay. The user chooses only when both words have one (clues: when they differ; "none" is possible). An origin moves as one set, and a word is never its own source. | A list of origins (a schema change for a rare case). |
| WI-11 | The kept word gets the tags of both words. | — |
| WI-13 | In the saved practice settings of every user, the kept word takes the place of the other, one time. | — |
| DM-16 | The preview shows this user's stored knowledge, the date of the last practice and the Mastered / Revise mark. | The value aged to now; no mark (a mastered translation can look weak). |
| DM-17 | A card of the merge screen is compact (base form, gender, number of forms, practice) and opens to all forms. | Always all forms (very long for a verb); never all forms. |
| DM-18 | A translation is chosen with "Keep" on its card; a second press drops the language. A card that goes is gray and says "(will be discarded)". The clue and origin rows use radios. | Radios under each row. |
| DM-19 | After "Save and merge", "Cancel" and Back show the page of the new word. | An empty Add word form (the user can type the saved word again). |
| DM-20 | The page of a word that a merge removed is skipped in the history of the session. | "This word could not be found" on Back. |
| WI-15, FC-3 | A followed word is hidden when the user has a copy of it, or an own word with a `meaning` or `strong` match. A weak or conflicting match never hides. Own words are never hidden. With a copy, the reason is the copy (the oldest). | Hide on a weak match. |
| FC-1 | "SQL finds the pairs, TypeScript decides", on each request. Nothing is stored. | The whole rule in SQL (a second matcher that can drift). A stored table of hidden words (about 8 write paths; stale data). |
| FC-2 | The pair finder is in `matcher.ts`. It loads only the base-form cases of the paired words. | Load whole words (every conjugation). |
| FC-4 | The lists keep the copy rule in SQL and add the match ids as **one** array parameter. | One parameter for each id (the limit of 65,535). |
| FC-5 | The words of a tag that turned Private leave the followed set: they are not shown and not hidden (D9). | — |
| FC-6 | A saved practice list uses the copy, or else the matching own word. A word is listed one time. | Rewrite the saved ids. |
| FC-7 | A speed check gated the rule: less than about 50 ms added at p95. | No measurement. |
| WI-16, FC-8 | A "Hidden" tab on a followed tag, with "Show anyway" on match rows and "Hide again". A revealed word stays listed when it no longer matches. | "Show anyway" for copies too. |
| FC-9 | `followed_word_reveals`, one row for each user and word, removed with the user or the word. It affects only the match rule. | — |
| FC-10, FC-11 | The API of "Follow hiding". A reveal refreshes the hidden lists, the word list, saved practice lists and the dashboard. | — |
| FC-24 | The end of a follow (unfollow, or a clone of the tag) removes the user's reveals of the tag's words, except a word that is on another followed tag. A tag delete by its owner removes none. | Keep the reveals. |
| FC-25 | A merge moves each reveal of the merged word to the kept word, one row for each user. | The follower selects "Show anyway" again. |
| WI-17, FC-12 | "Clone" first asks for the preview. With no match, the clone dialog opens; with 1 or more, the review page `/tag/:id/clone`. | A dialog for the review (a list can have dozens of words). |
| FC-13 | Each matched word has Skip, Clone or Merge (the buttons say "Clone" and "Merge"; they were "Clone anyway" and "Clone and merge" before). Default: Skip for a copy, `meaning` and `strong`; Clone for `weak`. A "Set all to" row. A word with no match is not listed and is always cloned. | Weak matches not listed. |
| FC-14 | With "Keep the tag", a checkbox (on) adds the own words of the skipped rows to the new tag. | Always link; never link. |
| FC-15 | The server finds the matches again inside the clone transaction. A request with no `choices` clones every word. | Trust the client's list. |
| FC-16, FC-17 | A "Clone and merge" choice writes a row into `merge_queue`; the app then opens the queue. | A queue computed live (it cannot tell "Clone and merge" from "Clone anyway"); URL or session state (lost on reload). |
| FC-18 | The queue is `/merge-queue`. "Merge" opens the merge screen, and **after that merge the app returns to the queue**: an exception to "after a merge: the kept word's page". "Not a duplicate" removes the pair and stores nothing. | A memory of "not a duplicate" pairs (a table that every matcher caller must read). |
| FC-19 | Bulk merge: in a language of both words the preferred side stays; a language of one word stays. Clue and origin: the preferred side, else the one that exists. | — |
| FC-20 | One bulk request merges at most 200 pairs, all or nothing. | — |
| FC-21 | The clone dialog of one followed word shows the duplicate note. It never blocks and writes no queue row. | — |
| FC-22 | Not built: duplicates between two followed tags, and a page of all duplicates of the dictionary. | — |
| FC-26 | `merge_queue.source_tag_id` is the **new** tag, null without "Keep the tag". The tag page counts its pairs; `/words` counts the pairs with no tag. | The original tag; `/words` counts all pairs. |
| FC-27 | The clone button of the review is disabled when there is no word to copy. | A tag of only the user's own words. |
| FC-28 | A merge points each queued pair of the merged word to the kept word. | Skip the pair; refuse the bulk merge. |
| FC-29 | "Merge all" sends every listed pair in requests of 200. When a later request fails, the earlier ones stay. | Merge only the first 200; a higher server limit. |

## Matcher

`services/words/matcher.ts` is the only matcher. Pasted lists, pasted text and the follow and clone rules call it too.

### Strengths

| Strength | Rule | Duplicate? |
|---|---|---|
| `meaning` | Both words have the same trusted meaning key. | Yes |
| `strong` | 2 or more languages have the same base form, and no language conflicts. | Yes |
| `weak` | 1 language has the same base form, and no language conflicts. | Possible |
| `conflict` | A language that both words have has a different base form. | No |
| `none` | No match. | No |

### Rules of `classifyMatch`, in order (DM-9)

1. A different part of speech: `none`.
2. Both words have a trusted key: the same lemma and sense give `meaning`, else `none`. The text does not count (homographs).
3. Else the text decides, for each language that both words have with a base form. The search key lists overlap (a paired conjunction has several spellings): a match. No overlap: a conflict.
4. Any conflict: `conflict`. Else 2 or more matches: `strong`; 1: `weak`; 0: `none`.

`matchedLanguages` and `conflictLanguages` are filled for each result of rules 2 to 4.

The base form is the one of the meaning inference (`lib/baseForms.ts`). It is compared as a search key (`searchKey`: Unicode NFC, trimmed, lower case; accents stay).

### Candidate query

`findCandidates` runs **one** query for a batch of drafts, so the server does not load the dictionary:
- by key: own words with the same part of speech, lemma and sense and a trusted status (index `words_meaning_idx`);
- by text: own words with a base-form case whose search key equals that of the draft (index `translation_cases_search_key_idx`). For a pair, the query looks for the first part; `classifyMatch` then compares the whole pair.

**Invariant:** the index, the query and `searchKey` give the same result. The SQL expression is written once, in `searchKeySql`. A change of it needs a new migration that rebuilds the index. `tests/wordMatches.test.js` compares the two functions.

`findMatches` loads the candidates with the executor that it receives (so it works inside a transaction) and returns, per draft, `matches` (meaning, strong, weak) and `conflicts`. Order: strength, then more matched languages, then the older word.

Migration `0036` also indexes the foreign keys `translations.word_id`, `translation_cases.translation_id`, `words.source_word_id` and `exercise_performances.translation_id`.

### API: `POST /api/words/matches`

Signed-in users. Body: `{ partOfSpeech, translations, meaning?, excludeWordId? }`. `translations` has the shape of `POST /api/words`. The draft can be incomplete: the mandatory fields are not checked.

Answer: `{ matches: [{ word: { id, partOfSpeech, forms, meaning }, strength, matchedLanguages }] }`. At most 5, only `meaning`, `strong` and `weak`, the best first. `forms` holds one display spelling of the base form per language.

Errors: 400 "Invalid draft" (unknown part of speech or language, more than 5 translations, a case that is not `{ caseName, word }` text, `excludeWordId` that is not a UUID), 400 "Invalid meaning", 401.

### The warning (Add word)

- Create mode only, for manual entry and for a "Start from a word" draft. Edit mode sends nothing.
- It asks only when a translation has a filled field. It shows nothing when the check fails, and it does not retry.
- The first match shows, with the forms in the account's language order. "+N more" lists the others. A weak match names the matching language.
- The form debounces the draft as text. The draft object is new on each render, so a debounce of the object never ends.

## Merge

Own words of one part of speech only. "Kept word" and "Merged word" are the screen's names: the merged word goes into the kept one and is deleted.

### API: `GET /api/words/merge-preview?a=&b=`

Changes nothing. Answer:

```
{ keptId,
  words: { a, b },   // the order of the request
  tags }             // the tags of both words, each one time
```

Each word is the `GET /api/words/:id` shape plus `origin` (`{ sourceWordId, originalCreatorId, originalCreatorName }`, null for a word that is not a clone; the name is the username) and `practice` (by translation id: `{ knowledge, lastPracticed, modifier }`, this user only; a translation never practised has no entry).

Errors, in this order: 400 "Invalid merge request" (an id that is not a UUID, or the same id two times, also in capitals), 404 "Word not found", 403 "User not authorized", 400 "Words have different parts of speech". 401 without a token.

### API: `POST /api/words/merge`

```
{ a, b,
  languages: { <language>: 'a' | 'b' | 'drop' },   // every language of either word, no other
  clue?:   'a' | 'b' | 'none',                     // needed when the two clues differ
  origin?: 'a' | 'b' }                             // needed when both words are clones
```

`'a'` means "from the word sent as `a`". The client never says which word stays. A choice that is not needed is ignored. A clue of only spaces is no clue; clues differ when their trimmed texts differ. The screen uses the same rule (`mergeChoices.ts`). Answer: the kept word.

Errors: those of the preview, 400 "Invalid merge choice", 400 "Please add 2 or more translations". After an error nothing has changed. The merge writes no form, so it does not run `lib/wordRules.ts` again: an old word that misses a field can be merged.

### The transaction, in order

0. Lock both word rows `FOR UPDATE`, in id order (no deadlock), and check again.
1. Delete each translation that does not stay. Move each translation of the merged word that stays to the kept word, then set `word_id` of its practice rows, **of every user**.
2. Copy the tag links to the kept word. A copied link keeps its date (the word list shows the newest link first).
3. Replace the id in `practice_configs.word_ids` of every user. `updated_at` does not change.
4. Point `source_word_id` of other users' clones to the kept word.
5. Give each "Show anyway" choice of the merged word to the kept word, one for each user (FC-25).
6. Point each queued pair that waits for the merged word to the kept word (FC-28).
7. Delete the merged word; write the clue, the origin and the meaning of the kept word. The delete removes the pair of these two words, and the pair whose new copy is the merged word.

### Screen and ways in

- `/merge?a=&b=`. Rows in the account's language order. Default: the kept word wins each row that it has. The summary lists everything that goes (translations, a clue, an origin). A confirm dialog comes first when practice history of this user would be deleted. A preview that fails shows its message and a way to the word list.
- After a merge: the kept word's page, or the merge queue when the merge started there (`from=queue`, FC-18). The refresh skips the preview query (one of its words is gone).
- "Save and merge" is disabled while "Save word" is. "Merge with…" asks the matcher at once and sends the meaning only when it is `chosen` (DM-2).

## Follow and clone

### Follow hiding

A **followed word** belongs to another user and is on a tag that the user follows and can view. It is **hidden** when the user already has it:

| Reason | Rule | Undo |
|---|---|---|
| `copy` | An own word has it as `source_word_id`. The oldest copy is named. | Delete the copy. |
| `match` | The best own match (`byMatchOrder`) is `meaning` or `strong`. | "Show anyway". |

`hiding.ts` computes this on each request, so a change of a word acts at once. Only reveals are stored. With no followed word it runs no query.

**Pair finder** (`findOwnMatchesOf`). One query finds the candidate pairs (followed word, own word): the same trusted meaning key, or a base form with the same search key in the same language and part of speech. A second query loads the base-form cases of the paired words. `classifyMatch` decides each pair. The work grows with the pairs, not with the followed words. The own side of the query uses `translation_cases_search_key_idx`.

**Where it applies**

| Place | How |
|---|---|
| `GET /api/words/simple` | Not with a `tag` filter and not with `owner=others` (`words-list.md`). `total` and the pages count the same rows. |
| `POST /api/exercises/generate` | Always, also for sent `wordIds`. |
| Dashboard coverage | `dashboard.md` §3. |
| Saved practice lists | The copy (also of an original that is no longer followed), else the matching own word (`saved-practice.md`). |
| The tag page | Never: the word table shows every word of the tag. |

**Speed** (2026-12-01; dev database of 3,254 words; a user with 2,000 own words who follows a 200-word tag, 40 words hidden). Added at p95: 14.9 to 15.4 ms on the word list, 13.8 to 21.8 ms on Practice start. The computation alone takes about 15 ms, 10 of them the pair query. Script: `backend/scripts/bench-follow-hiding.ts`. Production data is not measured.

**API**

| Route | Behaviour |
|---|---|
| `POST /api/words/:id/reveal`, `DELETE /api/words/:id/reveal` | No body, 204, idempotent. An own word: 400 "You already own this word". An unknown word, or one that is on no followed and viewable tag: 404 "Word not found". |
| `GET /api/tags/:id/hidden-words` | `{ hidden: [{ word, reason, ownWord, strength? }], shownAnyway: [{ word, ownWord }] }`. `word` and `ownWord` are `{ id, partOfSpeech, forms }`; `ownWord` of a revealed word is null when nothing matches now. A revealed word with a copy is only in `hidden`. Oldest word first. 404 "Tag not found" as `GET /api/tags/:id`; 403 for a tag that the user does not follow; two empty lists for a followed tag that turned Private. |

**Screen.** A followed tag has the tabs "Words" and "Hidden (N)"; the address keeps the tab (`view=hidden`). The Hidden tab has no filter menu. "Open my word" asks first, then opens a new tab. Other tags have no tabs and send no request.

### Clone review and merge queue

A tag word is **already there** for the user when the user has a copy of it (`copy`, the oldest copy is named), or an own word matches it with `meaning`, `strong` or `weak` (the best match is named). `conflict` and `none` do not count.

**API: the clone**

| Route | Behaviour |
|---|---|
| `GET /api/tags/:id/clone-preview` | Changes nothing. `{ wordCount, matches: [{ word, ownWord, reason: 'copy'\|'match', strength, historyLost: { tag, mine } }] }`; `historyLost` is the number of translations with this user's practice that each preference of a resolved merge deletes; `strength` is null for a copy. `word` and `ownWord` are `{ id, partOfSpeech, forms }`. Oldest tag word first. No follow is needed. Errors as the clone: 404 "Tag not found", 400 "You already own this tag", 403 for a tag that is not Public, 401. |
| `POST /api/tags/:id/clone` | Optional `choices` (tag word id → `'skip'`, `'clone'` or `'merge'`) and `linkMatches` (boolean). A listed word with no choice gets the default of FC-13. A word choice for a word with no match has no effect. A choice can also be a **resolved merge**, `{ ownWordId, prefer: 'tag'\|'mine' }` or `{ ownWordId, merge: { languages, clue?, origin? } }` (`a` own, `b` tag word): the clone merges the copy into the own word in the same transaction, the own word gets the new tag, nothing goes to the queue, and the merged word does not count for the demo cap. It is refused, and nothing is stored, with `Clone merge of word <tag word id>: <problem>`: 409 "Merge choice is out of date" (the match is gone or is another word), 400 "Another word merges into the same word", or an error of the merge. Answer shapes add `mergedCount`. Body up to 1 MB. Without `choices`, every word is copied and `linkMatches` has no effect. Both answer shapes add `skippedCount`, `linkedCount`, `mergeCount`. 400 "Invalid clone choices", "Invalid linkMatches value". |
| `GET /api/tags/:id/clone-merge-preview?word=<tag word>&own=<own word>` | Reads only. The shape of `GET /api/words/merge-preview`: `a` the own word, `b` the tag word as its copy will be (the user's own practice of it, its origin, no tags), `keptId` = `a`. The errors of the clone preview, 400 "Invalid merge request" or "Words have different parts of speech", 404 "Word not found", 403 for a word of another user. |

The clone is one transaction: find the matches, check the demo cap with the number of words that are **copied**, make the tag, copy the words, write the queue rows, link the own words, end the follow (D11).

**API: the merge queue.** `merge_queue`: `user_id`, `word_id` (the new copy, unique), `other_word_id` (the own word), `source_tag_id`, `created_at`. The delete of the user or of either word removes the row; the delete of the tag sets `source_tag_id` to null.

| Route | Behaviour |
|---|---|
| `GET /api/words/merge-queue?sourceTag=<id>\|none` | `{ pairs: [{ id, word, otherWord, creatorName, strength, historyLost: { tag, mine } }] }`, own pairs only, oldest first. Without the parameter, every pair. `strength` is computed now, so it can be `conflict` or `none`. 400 "Invalid merge queue request". |
| `POST /api/words/merge-queue/merge` | `{ items: [...] }`, 1 to 200 items; each item is `{ id, prefer: 'tag'\|'mine' }` or `{ id, merge: { languages, clue?, origin? } }` (the choices of a manual merge; `a` and `b` come from the pair, never from the item), or `{ id, keep: 'mine'|'both' }` (no merge: `mine` deletes the copy, `both` removes the pair). One pair two times, or two forms in one item, is a 400. Answer `{ mergedCount }`: only merges are counted. 400 "Invalid merge queue request", 404 "Merge pair not found" (also a pair of another user). The errors of the merge. After an error nothing has changed. |
| `DELETE /api/words/merge-queue/:id` | Removes a pair: 204, both words stay. 404 "Merge pair not found". The merge queue page does not use it now: it sends `keep: 'both'` in the bulk merge. |

**Bulk merge, in order.** One transaction: check that every id is a pair of the user, lock all words of all pairs in id order (no deadlock between two bulk merges), then for each pair, oldest first, read the row again and run the merge of "The transaction, in order". A pair that an earlier merge removed is not counted. `'tag'` means the copy, `'mine'` the own word.

`historyLost` is the number of translations with this user's practice rows that each merge deletes. The server follows the merges in the same order, because one own word can be in several pairs. It is right for a bulk merge of exactly the listed pairs.

**Screens.**
- `/tag/:id/clone`: summary, a card (`KeepTagSection`, also used by the clone dialog, where the visibility is under the checkbox) with a large tag icon (grey while "Keep the tag" is off, blue when on), "Keep the tag" (checkbox, label and hint) and, in the right half of the card, the visibility (a radio group of two buttons, Private and Public, with a hint under it that says what the chosen one means; it is hidden without "Keep the tag" and in a demo), one row above the list with the link checkbox at the left and the merge hint at the right end, one card for each matched word (same rows as the merge queue card: your word as "(You)", the tag's word as "(Tag)", each with a button that opens the word in a new tab, the reason and its info tooltip below), with three square buttons at the right as high as the two rows (a radio group: Skip, Clone, Merge; the chosen one has the dark fill and a check mark), in a column of their own, split from the table by a vertical line, with a hint under them that says what the chosen option does. The match reason is centred under the table, above a line. The words follow the choice as in the merge queue: with Skip the tag's words are struck through, its empty cells show a cross and your words are bold; with Clone all words are bold; with Merge the card has the result row of the merge queue, with "Use mine", "Use tag's" and "Manual merge" (`/merge?a=<own>&b=<tag word>&from=clone&tag=<id>`; "Save choices" returns to the review). The clone button waits until each Merge row has its merge; one tag word only can merge into one own word, and a copy whose part of speech changed cannot merge; a merge that deletes practice history asks first; a merge that the server refuses loses its choice, with a message. The footer "Merge" has a caret menu, "My version" or "Tag's version", for every Merge row that has no manual merge. The choices of the page are kept in `localStorage` (`ladu.cloneReview.<user>.<tag>`, 7 days) until the clone or "Cancel". A sticky footer (same component as the merge queue) with "Set all to" (Skip, Clone, Merge), Cancel and "Clone N words". It sends only the choices that differ from the default (the request body limit is 100 kB, about 2,000 choices). The refresh after the clone skips the preview query.
- After the clone: the new tag, or `/words`. The page no longer sends the word `'merge'`, so it adds nothing to the merge queue.
- `/merge-queue`: each pair is a card with three rows like `/words`: the user's word (badge of the user, "(You)"), the **result** (dashes until the pair has a decision, then what the merge will make) and the copy (badge of `creatorName`, "(Tag)"). The two word rows are in a smaller font; the result row is bold. A word that the result does not take is struck through in its row, and a word that it takes is in italics. The full part of speech is shown; each word row has a button that opens the word in a new tab. The 3-dot menu is in the header of the last column, above the buttons, and holds two more decisions, with no merge: "Keep only yours (no merge)" (the copy is removed at "Finish merge"; the card shows "Skipped", the own row is bold and in the darker green; the tag row and the result row are not used: the tag words are struck through, and the cells with no word show a cross instead of a dash) and "Keep both (no merge)" (not a duplicate: the pair is removed and both words stay; the card shows "Keep both", both word rows are bold and in the darker green; the result row is not used, and its cells show crosses). An info icon explains the match. **Nothing is merged before "Finish merge".** Each pair has one decision: "Use mine" and "Use tag's" (toggles beside the first and last row, with a person and a tag icon; a second press clears them), "Manual merge" (beside the result row, with a wrench icon), or one of the two "keep" decisions of the menu. A chosen button shows a check mark instead of its icon, and the manual button then reads "Merged manually". Any decision replaces the one before it, so the user can always change it until "Finish merge". In a merge decision the result row has a darker green, and a thin grey arrow in each result cell points from the middle of the word in the row that the translation comes from, to the middle of the word in the result row. On the merge screen opened from the queue (`from=queue`), the save button is "Save choices": it stores the choices as the decision of the pair and returns to the queue; the screen opens again with the saved choices. A toggle replaces a saved manual decision. A pair with a decision has a soft green card. Tabs: All, To do (no decision), Done (a decision, or the pair left the queue by a merge elsewhere; the card is then read-only). A sticky footer holds "Set all: tag's version", "Set all: my version" (with the tag and person icons of the cards; they set only the pairs that have no decision or a "use" decision: a manual merge and the two "keep" decisions stay) and "Finish merge", which is disabled until every pair in the queue has a decision; it asks first when the history that the decisions delete (`historyLost` of a preference, or the count that the merge screen stored) is more than 0, then merges all in batches of 200, ends the session and opens the tag (or `/words` when the queue has no tag) at once. The decisions and the pairs that the page has seen are kept in `localStorage` (`ladu.mergeQueue.<user>.<tag or all>`, `frontend/src/features/words/mergeQueueProgress.ts`), and ignored after 7 days. A pair that is not in the queue counts as merged (this includes a word deleted elsewhere). Between two batches the page reads the queue again, so it sends no pair that is gone.
- The banner "N words to merge" is on the page of an own tag (its pairs) and on `/words` (pairs with no tag).
- The clone dialog of one followed word asks `POST /api/words/matches` while it is open. A failed check shows nothing.

## Paste a list

The page `/add-words` ("Start from a list of words" on Add word). A learner pastes words in **one** language; Ladu finds the part of speech and the most likely meaning of each, and the learner corrects a row only where it is necessary.

### Decisions

| ID | Decision | Rejected |
|---|---|---|
| PL-1 | Ladu preselects the best sense group of every row. Senses with the same first word in each target language are one group. Only a real choice is marked "Check". | Never ask; ask for every word with more than one sense (only 17% to 18% of frequent DE, ES and FR words have one). |
| PL-2 | "Auto-select" or one part of speech for the whole list. With "Auto-select", a part-of-speech stage comes first. | One part of speech always. |
| PL-5 | The endpoints take **intake items** `{ text, partOfSpeech?, meaning?: { lemma, sense }, context? }`, the shared base of the later intake steps and of the LLM. A hint is used only when the dictionary has it (as M-7), so nothing outside can store a meaning that does not exist. `context` is not used yet. | A JSON paste box; plain words only. |
| PL-6 | At most 50 words. Target languages: the account languages minus the list language; the user can leave one out. | — |
| PL-7 | No Ekilex call in `resolve`; only for the chosen meaning, in `drafts`. | One call per word and part of speech. |
| PL-9 | The server keeps no list. The state of the wizard is in the browser: `localStorage`, `ladu.intake.<user id>`, 7 days. No database table. | A server-side batch table; one call that builds everything before the user confirms. |
| PL-11 | The target languages are fixed on the first stage. "Find words" again keeps the choice of a row whose chosen group still exists. | A change on a later stage. |
| PL-12 | A row with the same meaning as an earlier row is marked, and skipped by default. Client only. | — |
| PL-13 | A found word is saved with the dictionary spelling ("Haus" for "haus"). | The pasted text. |
| PL-14 | "Save N words" is disabled when N = 0, and while an incomplete or not-found word is not dropped (PL-20). | — |
| PL-20 | One save, at the end: every incomplete and not-found word is completed or dropped before it. | A to-do list after the save: finished words got no tag. |
| PL-21 | A word is completed in Add word in the same tab, in list mode; nothing is saved there. | A new tab with a `storage` event; a form in a dialog. |
| PL-22 | A batch item can carry a clue. | No clue field in list mode. |
| PL-23 | List mode has no tags, no "Save and merge", no "Change word type". A changed meaning or part of speech removes the completed word. | — |
| PL-24 | The words that the user has use the clone review cards, and a merge is resolved before the save. The batch save adds and merges in one transaction. | The merge queue after the save; always the full merge screen; an automatic merge. |
| PL-25 | One row only merges into one own word. A merge that deletes practice history asks at the save. | — |
| PL-15 | The "Check" rule: 2 or more groups list the pasted word first, **and** the English rank of the second one is less than 2 times the first one's. Marks 21% to 35% of rows (an English list about 70%). | Any 2 groups (53% to 86%); only one of the two tests. |
| PL-16 | A meaning with no word in a target language is saved without that language when 2 or more stay. | The row is incomplete. |
| PL-17 | The tag also goes on the user's own matching words of the skipped rows: a checkbox, on (as FC-14). | Never. |
| PL-18 | The save sends the cases that Add word would save from the same lookup: the two form functions run on an empty form; cases with no field (a Spanish conditional) stay. | The raw lookup (54 of 1040 tested words differ); the form rules written again on the server. |
| PL-19 | The sense order weights the English frequency rank by the position of the sense. Evidence: `../research/word-intake-sense-order.md`. | The raw rank ("Bank" gave "bed"). |

### API

All need a signed-in user. The intake routes and the batch take 1 to 50 items.

| Route | Behaviour |
|---|---|
| `POST /api/dictionary/intake/resolve` | Reads only. `{ language, targetLanguages, items: [IntakeItem] }` (`text` 1 to 100 characters, `context` up to 500). Answers per item, in order: `{ text, status: 'found'\|'not-found', partsOfSpeech, partOfSpeech, groups, chosen, confidence, confidenceByPartOfSpeech }`. A group: `{ id: 'Noun\|house\|human abode', partOfSpeech, lemma, sense, senseCount, source: { word, gender? }, words: { <language>: [{ word, gender? }] }, ekilexNeeded? }`. `groups` holds every part of speech, so a change needs no new call. 400 "Invalid intake request" (also for a target language that is not an account language). |
| `POST /api/dictionary/intake/drafts` | Reads only. `{ items: [{ partOfSpeech, meaning?, picks: [{ language, word, gender? }], ekilexFor?: 'Estonian' }] }`. Per item: `{ translations, problems: { <language \| _word>: [string] }, complete, matches }` (`matches` as `POST /api/words/matches`, at most 5). At most 4 items are looked up at the same time. A failed lookup makes only its row incomplete. |
| `POST /api/words/batch` | One transaction; body up to 1 MB. `{ tag?: { id } \| { label, visibility }, linkMatches?, items: [{ partOfSpeech, translations, meaning?, clue?, decision: 'add'\|'skip'\|'merge', mergeWith?, merge?: { languages, clue?, origin? } }] }` → `{ saved: [{ index, wordId }] (added words only), skipped, mergedCount, linkedCount, tag }`. Order: the demo cap with the totals; the tag (own, or new with the rules of `POST /api/tags`); the matcher for the `skip` items and the tag on the best own match (before the inserts, so a word of the batch is never found); the new words. A `merge` item: the word is added and then merged into the own word `mergeWith` with the rules of `POST /api/words/merge` (`a` own, `b` new); the own word stays and gets the tag; it does not count for the demo cap. All `mergeWith` words are locked first, in id order. Two items with one `mergeWith` are refused. 400 "Invalid batch request", "Invalid meaning" or "Item <index>: <problem>" (nothing written); 403 another user's tag or word, or a demo limit; 404 the `mergeWith` word is gone; 409 the label is used. A merge refusal writes nothing. |
| `POST /api/words/merge-preview` | Reads only. `{ a: <own word id>, draft: { partOfSpeech, translations, clue? } }` → the shape of `GET /api/words/merge-preview`, with the draft as `b` (id `draft`, translation ids `draft-<language>`, German nouns capitalized as the save writes them, no practice, tags or origin) and `keptId` = `a`. 400 "Invalid merge request", a word rule, or another part of speech; 403; 404. |

### Stages

1. **Input**: the list language, "Auto-select" or a part of speech, the target languages (`LanguagePicker`), the words (commas or new lines; one copy of each; an entry over 100 characters is named and blocks).
2. **Part of speech** (only "Auto-select"): not-found words on top; change or drop. No call.
3. **Meaning**: the chosen group per row; open a row for the others; "Check only (N)". "Build words" calls `drafts` only for the rows that changed since their last draft (each change of a row raises its `version`); an answer does not go to a row that changed after the request.
4. **Summary**: New, Already have, Incomplete, Not found. Already have: the cards of the clone review with Skip, Add or Merge, and "Set all to" (defaults: `meaning` and `strong` Skip, `weak` Add, as FC-13). **Merge** shows the result row of the merge queue: "Use mine", "Use new" (both read `POST /api/words/merge-preview`, so the choice covers every translation) or "Manual merge" (`/merge?a=<own>&from=list&row=<row id>`; "Save choices" returns to the list). "Save" waits until each Merge row has its choice; one row only can merge into one own word; "Save N words" counts Add and Merge; a merge that deletes practice history asks first; a merge that the server refuses loses its choice. Nothing is merged before the save, and no merge queue opens after it. Incomplete and not-found words are **not saved**, and "Save" waits until each one is dropped (Drop, Undo) or "Dismiss the incomplete words" is ticked. A new "Find words" or "Build words" answer removes the tick. The tag and the two ticks are part of the stored state. A not-found word has its part-of-speech select on its row (only with "Auto-select").
5. **Add word, list mode** (`/addWord/<part of speech>?intake=<row id>`, from "Complete in Add word" or "Edit"): the Add word form, filled from the row (an incomplete word: its drafted translations and meaning; a not-found word: the pasted word). No tags, no duplicate note, no "Change word type". "Add to list" asks `POST /api/words/matches`, writes the word (with clue and matches) into the stored row and returns; it saves nothing on the server. A completed word counts as a new word or one that the user has. A change of the part of speech or meaning of the row removes it; a new lookup keeps it when it keeps the row's choice. A row that is gone, dropped or complete by its draft opens the normal Add word page. Tag: new, existing or none. After the save: the tag page, or `/words`; the stored state is removed.

"Start over" clears the list after a confirm.

### Traps

- An English noun has no rule-based fallback: a pick that is not in the lexicon makes the row incomplete. Other languages can give a `partial` guess, which counts as complete, as in Add word.
- With a fixed part of speech, `resolve` still answers its best guess when the word has no such part of speech; the page marks the row not found.
- A case value is at most 500 characters in the database; a longer one answers 500 (also `POST /api/words`).
- The e2e spec seeds its own invented words, with an English dictionary entry for each, because a local e2e database and CI have different dictionaries.

## Known defects and traps

- A stored form with a rare Unicode space (not one of O-1) is not found as a candidate. This can miss a duplicate; it never makes a wrong match.
- A Postgres major upgrade can change the Unicode rules of `normalize()` and `lower()`: rebuild `translation_cases_search_key_idx` (`../plans/postgres-major-upgrade.md`).
- **Order in the merge:** the practice rows move before the merged word is deleted. Else the cascade deletes the history of every user.
- Reads inside the merge transaction use `tx`. `fetchTranslationsMap` and `fetchWordsWithRelations` read with `db`.
- The lock serializes merge against merge only. A merge and an edit can race, as two edits can. A first practice answer for a translation of the merged word, sent during the merge, can get a server error; a retry works when the translation stays.
- The pair join is per **language**, not per case name: a Spanish adjective has two base cases. Empty forms are dropped, or all of them would pair.
- `foreign_form` is `AS MATERIALIZED`. Without it Postgres does not use the search-key index on the own words.
- A bulk merge deletes translations with the practice history of **every** user (DM-4). The confirm counts only this user's.
- `cloneReview.ts` and `copies.ts` must not load a controller: `tagController.ts` loads them.
- A tag clone skips a word and ends the follow, so the user's practice history on that followed word is not shown. It returns with a new follow.
- `visibleWordCondition` does not hide: an answer for a word that is already in an exercise must save.
- An own word with the forms of a followed word hides it. A test that needs both words visible must give them other forms.
- `hiding.ts` loads `tagController.ts`, so that controller must not load `hiding.ts` (it loads `reveals.ts`).
- The preview shows only this user's practice. A deleted translation can also have the history of followers (DM-4).
- A tie is common (about 23% of a local backfill), for example "dog / Hund". Such words match by text only (DM-2).
- The base-form limits of the meaning inference apply (`autocomplete.md` §6, traps): for example, an English verb is compared by its "I" form.

## Open items

- The note texts and the merge screen texts in Spanish, German, Estonian and French are not reviewed by a native speaker.
- The Hidden tab texts in Spanish, German, Estonian and French are not reviewed by a native speaker.
- The clone review and merge queue texts in Spanish, German, Estonian and French are not reviewed by a native speaker.
- Whether a Private tag must keep its followers is deferred idea I-25.
- The French duplicate note says "vous". The other French texts say "tu".
- The "Paste a list" texts (`wordRelated.json`, `addWordsPage.*`) in Spanish, German, Estonian and French are not reviewed by a native speaker.
