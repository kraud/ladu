# Feature: Word intake (duplicates, merge, follow, lists)

## Summary

Word intake is the group of features that help a user add many words fast. Today it holds the duplicate warning, the merge, follow hiding and the clone review. While a user types on Add word, Ladu tells them that their dictionary already has the word; the warning never blocks the save. The user can join two of their own words into one, from that warning, the word list or the word page. A followed word that the user already has is hidden from the user's lists, and the tag page can show it again. Before a tag clone, Ladu shows the words that the user already has, and the user can skip them, clone them, or merge them into their own words in the same step. A user can also paste a list of words in one language and save them with one tag in one action; a pasted list finds the base form of an inflected word ("wrote" → "write"). One matcher on the server decides what a duplicate is, and the later intake steps use it.

Step 1 of `../plans/word-intake-roadmap.md`; it replaces the step plan (record: `../archive/2026-11-word-intake-1-duplicates-merge.md`). Built 2026-11-30: the matcher and the warning (PR 1a, PR #178, in production since that day) and the merge (PR 1b). e2e: `e2e/tests/duplicate-warning.spec.ts`, `e2e/tests/word-merge.spec.ts`.

Step 2 was built 2026-12-01 to 2026-12-02 in two parts: follow hiding (PR 2a; e2e `e2e/tests/follow-hiding.spec.ts`) and the clone review (PR 2b, with a merge queue that was removed on 2026-12-04, FC-30; e2e `e2e/tests/tag-clone-review.spec.ts`). Record: `../archive/2026-12-word-intake-2-follow-clone.md`.

Step 3 was built 2026-12-03 to 2026-12-05 in two parts: paste, review and save (PR 3a, PR #184; e2e `e2e/tests/paste-word-list.spec.ts`) and the completion of words before the save, with the merge (PR 3b, PR #185, with 38 UI polish iterations; e2e `e2e/tests/paste-word-list-complete.spec.ts`). Record: `../archive/2026-12-word-intake-3-paste-list.md`.

Step 4 is in progress (`../plans/word-intake-4-paste-text.md`). Its first part, PR 4a, adds the form index and the base forms in a pasted list (e2e `e2e/tests/paste-word-list-forms.spec.ts`).

Code map:
- Paste a list, backend: `services/intake/` (`types.ts` the item contract and the input checks, `resolve.ts`, `drafts.ts`), `controllers/intakeController.ts`, `services/words/create.ts` (`createWordInTx`, also used by `POST /api/words`), `lib/mapLimit.ts`, `services/dictionary/translate.ts` (`senseSortKey`), `tests/intakeResolve.test.js`, `tests/intakeDrafts.test.js`, `tests/wordBatch.test.js`. The form index: `lib/lexicon/formKeys.ts` (the form and metadata cases), `lib/lexicon/lexemeForms.ts` (builds `lexeme_forms`), `scripts/lexicon/load.js`, migration `0040_lexeme_forms.sql`, `tests/lexiconLoad.test.js`, `tests/unit/lexiconFormKeys.test.js`; the table is described in `autocomplete.md`, §2.
- Paste a list, frontend (`frontend/src/features/intake/`): `pages/` (`AddWordsPage.tsx`; `CompleteWordPage.tsx`, Add word in list mode), `stages/` (one file for each stage, and `useWordColumns.ts`), `intakeState.ts` (the reducer and the stored state), `parseList.ts`, `handoff.ts` (list mode), `summary.ts`, `rowMerge.ts`, `saveBody.ts`, `components/` (`WordListInput`, `IntakeStepper`, `MeaningCard`, `ConfirmMark`, `EstonianLater`, `IntakeTagPicker`, `CountTabsList`, `NewWordsTable`, `IncompleteTable`, `NotFoundTable`, `correctedWord`, `WordActions`, `HaveRow`, `SetAllRow`, `MeaningMark`, `EkilexMark`). Tests: the `*.test.ts(x)` files of the folder.
- Backend: `services/words/matcher.ts` (`classifyMatch`, `findCandidates`, `findMatches`, `toMatchResponse` with `MAX_MATCHES`), `controllers/wordMatchController.ts` (`POST /api/words/matches`), `services/dictionary/meaning.ts` (`draftMeaning`), `lib/baseForms.ts`, `lib/lexicon/searchKey.ts` (`searchKey`, `searchKeySql`), migration `0036_word_match_indexes.sql`.
- Frontend (`frontend/src/features/words/`): `hooks.ts` (`useWordMatches`), `matchDraft.ts`, `components/DuplicateNote.tsx`, `form-engine/WordForm.tsx`, `layout/WordEditorLayout.tsx` (`notice`).
- Follow hiding, backend: `services/words/hiding.ts` (`hiddenFollowedWords`, `matchHiddenIds`, `notHiddenByMatch`, `hidingOfTag`), `services/words/reveals.ts` (`addReveal`, `removeReveal`, `endFollow`), `services/words/matcher.ts` (`findOwnMatchesOf`, `loadBaseForms`), `controllers/followHidingController.ts`, migration `0037_followed_word_reveals.sql`, `scripts/bench-follow-hiding.ts`, `tests/followHiding.test.js`, `tests/followReveals.test.js`.
- Follow hiding, frontend: `features/tags/components/HiddenWordsPanel.tsx`, `features/tags/pages/TagViewPage.tsx` (the two tabs), `features/tags/hooks.ts` (`useHiddenWords`, `useRevealWord`, `useHideWordAgain`), `features/tags/search.ts` (`view`).
- Merge, backend: `services/words/merge.ts` (`pickSurvivor`, `loadMergePair`, `mergeWords`, `mergeInTransaction`), `controllers/wordMergeController.ts`, `tests/wordMerge.test.js`.
- Merge, frontend (`frontend/src/features/words/`): `pages/MergePage.tsx`, `merge/` (`mergeChoices.ts` holds the logic of the screen, `MergeRow.tsx`, `MergeTranslationCard.tsx`, `translationSummary.ts`), `components/MergeWithDialog.tsx`, `review/BulkActionBar.tsx` (`onMerge`), `hooks.ts` (`useMergePreview`, `useMergeWords`, `useMergedInto`, `useWordDuplicates`), `formsLabel.ts`.
- Clone review, backend: `services/words/cloneReview.ts` (`cloneMatches`, `choiceFor`, `planClone`, `mergeHistoryLost`), `services/words/copies.ts`, `services/words/mergePreview.ts`, `controllers/tagController.ts` (`getClonePreview`, `getCloneMergePreview`, `cloneTag`, `cloneTagForUser`, `mergeResolved`), `tests/tagCloneReview.test.js`. The table `merge_queue` (migration `0038_merge_queue.sql`) is not used by any code (`../backlog/deferred-ideas.md`, I-26).
- Clone review, frontend: `features/tags/` (`cloneReview.ts`, `cloneStorage.ts`, `pages/CloneReviewPage.tsx`, `components/CloneMatchCard.tsx`, `hooks.ts`: `useStartClone`, `useClonePreview`), `features/words/components/CompareRows.tsx`, `components/common/SplitButton.tsx`, `pages/WordPage.tsx` (`CloneWordDialog`).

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
| FC-13 | Each matched word has Skip, Clone or Merge (the buttons say "Clone" and "Merge"; they were "Clone anyway" and "Merge" before). Default: Skip for a copy, `meaning` and `strong`; Clone for `weak`. A "Set all to" row. A word with no match is not listed and is always cloned. | Weak matches not listed. |
| FC-14 | With "Keep the tag", a checkbox (on) adds the own words of the skipped rows to the new tag. | Always link; never link. |
| FC-15 | The server finds the matches again inside the clone transaction. A request with no `choices` clones every word. | Trust the client's list. |
| FC-30 | A merge of a clone is chosen on the review page and done by the clone, in one transaction. There is no merge queue (it replaces FC-16 to FC-20, FC-26, FC-28 and FC-29). One tag word only merges into one own word. A merge that the server cannot do refuses the whole clone. | A merge queue after the clone (two saves); several merges into one word (the second result row is then wrong). |
| FC-21 | The clone dialog of one followed word shows the duplicate note. It never blocks. | — |
| FC-22 | Not built: duplicates between two followed tags, and a page of all duplicates of the dictionary. | — |
| FC-27 | The clone button of the review is disabled when there is no word to copy. | A tag of only the user's own words. |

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
6. Delete the merged word; write the clue, the origin and the meaning of the kept word.

### Screen and ways in

- `/merge?a=&b=`. Rows in the account's language order. Default: the kept word wins each row that it has. The summary lists everything that goes (translations, a clue, an origin). A confirm dialog comes first when practice history of this user would be deleted. A preview that fails shows its message and a way to the word list.
- After a merge: the kept word's page. The refresh skips the preview query (one of its words is gone).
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

### Clone review

A tag word is **already there** for the user when the user has a copy of it (`copy`, the oldest copy is named), or an own word matches it with `meaning`, `strong` or `weak` (the best match is named). `conflict` and `none` do not count.

**API: the clone**

| Route | Behaviour |
|---|---|
| `GET /api/tags/:id/clone-preview` | Changes nothing. `{ wordCount, matches: [{ word, ownWord, reason: 'copy'\|'match', strength, historyLost: { tag, mine } }] }`; `historyLost` is the number of translations with this user's practice that each preference of a resolved merge deletes; `strength` is null for a copy. `word` and `ownWord` are `{ id, partOfSpeech, forms }`. Oldest tag word first. No follow is needed. Errors as the clone: 404 "Tag not found", 400 "You already own this tag", 403 for a tag that is not Public, 401. |
| `POST /api/tags/:id/clone` | Optional `choices` (tag word id → `'skip'`, `'clone'` or a resolved merge) and `linkMatches` (boolean). A listed word with no choice gets the default of FC-13. A word choice for a word with no match has no effect. A **resolved merge** is `{ ownWordId, prefer: 'tag'\|'mine' }` or `{ ownWordId, merge: { languages, clue?, origin? } }` (`a` own, `b` tag word): the clone merges the copy into the own word in the same transaction, the own word gets the new tag, and the merged word does not count for the demo cap. It is refused, and nothing is stored, with `Clone merge of word <tag word id>: <problem>`: 409 "Merge choice is out of date" (the match is gone or is another word), 400 "Another word merges into the same word", or an error of the merge. Answer shapes add `mergedCount`. Body up to 1 MB. Without `choices`, every word is copied and `linkMatches` has no effect. Both answer shapes add `skippedCount`, `linkedCount`, `mergeCount`. 400 "Invalid clone choices", "Invalid linkMatches value". |
| `GET /api/tags/:id/clone-merge-preview?word=<tag word>&own=<own word>` | Reads only. The shape of `GET /api/words/merge-preview`: `a` the own word, `b` the tag word as its copy will be (the user's own practice of it, its origin, no tags), `keptId` = `a`. The errors of the clone preview, 400 "Invalid merge request" or "Words have different parts of speech", 404 "Word not found", 403 for a word of another user. |

The clone is one transaction: find the matches, check the demo cap with the number of words that are **copied**, make the tag, copy the words, link the own words, do the resolved merges, end the follow (D11).

**Screens.**
- `/tag/:id/clone`: summary, a card (`KeepTagSection`, also used by the clone dialog, where the visibility is under the checkbox) with a large tag icon (grey while "Keep the tag" is off, blue when on), "Keep the tag" (checkbox, label and hint) and, in the right half of the card, the visibility (a radio group of two buttons, Private and Public, with a hint under it that says what the chosen one means; it is hidden without "Keep the tag" and in a demo), one row above the list with the link checkbox at the left and the merge hint at the right end, one card for each matched word (rows of `CompareRows`: your word as "(You)", the tag's word as "(Tag)", each with a button that opens the word in a new tab, the reason and its info tooltip below), with three square buttons at the right as high as the two rows (a radio group: Skip, Clone, Merge; the chosen one has the dark fill and a check mark), in a column of their own, split from the table by a vertical line, with a hint under them that says what the chosen option does. The match reason is centred under the table, above a line. The words follow the choice: with Skip the tag's words are struck through, its empty cells show a cross and your words are bold; with Clone all words are bold; with Merge the card has a result row (what the merge will make; a taken word is in italics, one that is not taken is struck through), with "Use mine", "Use tag's" and "Manual merge" (`/merge?a=<own>&b=<tag word>&from=clone&tag=<id>`; "Save choices" returns to the review). On a phone the three merge buttons are in one row below the table. The clone button waits until each Merge row has its merge; one tag word only can merge into one own word, and a copy whose part of speech changed cannot merge; a merge that deletes practice history asks first; a merge that the server refuses loses its choice, with a message. The footer "Merge" has a caret menu, "My version" or "Tag's version", for every Merge row that has no manual merge. The choices of the page are kept in `localStorage` (`ladu.cloneReview.<user>.<tag>`, 7 days) until the clone or "Cancel". A sticky footer has "Set all to" (Skip, Clone, Merge), Cancel and "Clone N words". It sends only the choices that differ from the default (the request body limit is 1 MB). The refresh after the clone skips the preview query.
- After the clone: the new tag, or `/words`.
- The clone dialog of one followed word asks `POST /api/words/matches` while it is open. A failed check shows nothing.

## Paste a list

The page `/add-words` ("Start from a list of words" on Add word). A learner pastes words in **one** language; Ladu finds the part of speech and the most likely meaning of each, and the learner corrects a row only where it is necessary.

### Decisions

| ID | Decision | Rejected |
|---|---|---|
| PL-1 | Ladu preselects the best sense group of every row. Senses with the same first word in each target language are one group. Only a real choice is marked "To confirm". | Never ask; ask for every word with more than one sense (only 17% to 18% of frequent DE, ES and FR words have one). |
| PL-2 | "Auto-select" or one part of speech for the whole list. With "Auto-select", a part-of-speech stage comes first. | One part of speech always; ask for every word with 2 or more. |
| PL-3 | Replaced by PL-20 (2026-12-04). It saved the complete words and kept the others on a to-do list. | — |
| PL-4 | The list has its own page, `/add-words`, with a link on Add word next to "Start from a word" (the text has `/add-words-from-text` and a card; see "Paste a text"). | A tab on Add word; a menu entry. |
| PL-5 | The endpoints take **intake items** `{ text, partOfSpeech?, meaning?: { lemma, sense }, context? }`, the shared base of the later intake steps and of the LLM. A hint is used only when the dictionary has it (as M-7), so nothing outside can store a meaning that does not exist. `context` is not used yet. | A JSON paste box; plain words only. |
| PL-6 | At most 100 words (50 until 2026-12-06; user decision after a measurement, see "Paste a text", Traps). Target languages: the account languages minus the list language; the user can leave one out. | — |
| PL-7 | No Ekilex call in `resolve`; only for the chosen meaning, in `drafts`. | One call per word and part of speech. |
| PL-8 | Step 3 was two PRs: 3a (paste, review, save) and 3b (complete, merge). | One PR with 12 slices. |
| PL-9 | The server keeps no list. The state of the wizard is in the browser: `localStorage`, `ladu.intake.<user id>`, 7 days. No database table. | A server-side batch table; one call that builds everything before the user confirms. |
| PL-10 | The batch save reads bodies up to 1 MB (`app.js`, registered before the global parser): 100 words with full conjugations pass 100 kB (about 112 kB for 50 words). | The default 100 kB (a 413 at the save). |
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
| PL-26 | "Keep as is" saves an incomplete word without the languages that have a problem. The server rules do not change. | Save the languages with empty required fields: the rules of V-1 to V-4 would change, and exercises, edit and clone of such a word could fail. |
| PL-27 | "Build words" waits until the user confirms each doubtful word: a press on its mark, "Confirm all", or the choice of another meaning. A word that was not found needs nothing. | Only the "To confirm" tab and the mark: a user could build without a look. |
| PL-15 | The "To confirm" rule: 2 or more groups list the pasted word first, **and** the English rank of the second one is less than 2 times the first one's. Marks 21% to 35% of rows (an English list about 70%). | Any 2 groups (53% to 86%); only one of the two tests. |
| PL-16 | A meaning with no word in a target language is saved without that language when 2 or more stay. | The row is incomplete. |
| PL-17 | The tag also goes on the user's own matching words of the skipped rows: a checkbox, on (as FC-14). | Never. |
| PL-18 | The save sends the cases that Add word would save from the same lookup: the two form functions run on an empty form; cases with no field (a Spanish conditional) stay. | The raw lookup (54 of 1040 tested words differ); the form rules written again on the server. |
| PL-19 | The sense order weights the English frequency rank by the position of the sense (PL-33 comes before it). Evidence: `../research/word-intake-sense-order.md`. | The raw rank ("Bank" gave "bed"). |
| PL-28 | The tag clone also resolves its merges before the clone, and the merge queue is removed (FC-30). The table `merge_queue` stays for one release. | Keep the queue page for old pairs; drop the table in the same PR. |
| PL-29 | An Estonian word from Ekilex has a mark on the summary and an "Edit" link; "Save" does not wait. Ekilex selects it by the English word of the meaning, not by the meaning, so it can be a word of another meaning ("bank" as a money box gave "jõekallas", a river bank). | "Save" waits until each one is confirmed; only a backlog record. |
| PL-30 | A corrected word stays in "Incomplete" or "Not found", marked as ready, and is not listed on "New". One that the user already has moves to "Existing", with a toast. | Show it on "New" too; leave a kept word as before; keep a duplicate in its first tab with its own choice. |
| PL-31 | The buttons of an incomplete or not-found word keep their places, and the active one is selected, "Drop" too. "Keep original" asks for a confirm, then discards what the user wrote in Add word. | Discard at once; remember the text unsaved; one "Undo" button for a dropped word. |
| PL-32 | The words of "Input" are boxes that behave as normal text: a word opens at once with the arrows, Backspace or a click (it stays a box, dotted); each box has a ×; a repeated word stays, marked. | Select a box first, then open it; × only on a selected box; do not add a repeated word. |
| PT-11 | A table `lexeme_forms` (WI-21): one row for each different (language, form key, base form, part of speech), with the base form itself. Reference data. `load.js` fills it in the same transaction as the lexemes of a language; migration `0040` filled it from the existing rows, and a test checks that both give the same rows. | A scan of the `lexemes.forms` jsonb; a separate fill script (an empty index after `--if-empty`); a fill outside the load transaction. |
| PT-12 | Only word forms are indexed: the cases of `FORM_CASES`. A value with white space is not indexed, a base form with white space has no row of itself, and a paired conjunction has no rows. | Every case (a metadata value such as "das" or "vor" gives wrong base forms); a filter by the metadata list (a new metadata case would be indexed). |
| PT-13 | `resolve` looks a word up as itself and as the base forms of its form rows, each only for the part of speech of its row. A group through a form has `fromForm`; the screens show "wrote → write". **The word itself comes first** ("saw" opens as the tool, not as "see"), with its old order and confidence, so a base form of another word never moves it. German only: a word in lower case that is also a form of a word that is not a noun puts the noun after it ("schrieb" is "schreiben", not "Schrieb"). | Order all senses by frequency (old answers change); for "schrieb": mark it "To confirm", or leave it; a separate "base form" stage. |
| PL-33 | A slang, vulgar, derogatory, offensive or slur sense goes after every other sense ("Gurke" gave "lemon", a bad car, before "cucumber"). The tag is that of the English sense, found by the words that the translation table label and the gloss share (`senseTagsByLabel`, `lib/lexicon/translations.ts`). When every sense has such a tag, the order does not change. The review screen does not show the tag. Evidence: `../research/word-intake-sense-order.md`, "Sense labels". | Also informal and colloquial ("Papa" would give "pope"); archaic, rare and the like (changes about 10% of German and French words, many doubtful); a penalty factor in rule D; the same rule in "Start from a word". |

PL-1 is WI-29 of the roadmap, and PL-5 is WI-30.

### The forms of the index

The index holds the forms that a field of the word form shows, and the **index-only cases** (`INDEX_ONLY_CASES`, `lib/lexicon/formKeys.ts`): forms that a text needs and no field shows. The autofill, the stub filter and the "nothing beyond the lemma" skip of the ingest ignore them (`isFieldCase`).

| Language | Index-only forms |
|---|---|
| English | present and past participle of verbs |
| Spanish | present subjunctive, both imperfect subjunctives (`-ra`, `-se`), the vosotros forms |
| French | conditional, present subjunctive, imperative, passé simple |
| German | verbs: subjunctive I and II, imperative, present participle; adjectives: one strong form for each ending (-e, -er, -es, -em, -en) of each degree |
| Estonian | none (idea I-29) |

- **Last choice.** A base form that a word reaches only through an imperative, a subjunctive or the French passé simple (`LAST_CHOICE_CASES`, column `lexeme_forms.last_choice`) goes after the other base forms: "Haus" is the noun before "hausen", "tardes" is "tarde" before "tardar". It stays in the list. `extract` and `resolve` sort by it, and such a form does not move a German noun after the verb (PT-13).
- A form that Wiktionary tags as rare, archaic, obsolete, dialectal, nonstandard, alternative or misspelled is not taken, nor a form of more than one word, a Spanish verb with a joined pronoun, or a `suppletive` participle ("able" for "can").
- One source: the forms are in `lexemes.forms`. A second table for text forms was not chosen.

### API

All need a signed-in user. The intake routes and the batch take 1 to 100 items (`MAX_INTAKE_ITEMS`).

| Route | Behaviour |
|---|---|
| `POST /api/dictionary/intake/resolve` | Reads only. `{ language, targetLanguages, items: [IntakeItem] }` (`text` 1 to 100 characters, `context` up to 500). Answers per item, in order: `{ text, status: 'found'\|'not-found', partsOfSpeech, partOfSpeech, groups, chosen, confidence, confidenceByPartOfSpeech }`. A group: `{ id: 'Noun\|house\|human abode', partOfSpeech, lemma, sense, senseCount, source: { word, gender? }, words: { <language>: [{ word, gender? }] }, ekilexNeeded?, fromForm? }`. `groups` holds every part of speech, so a change needs no new call. **Forms:** a word is looked up as itself and as the base forms that `lexeme_forms` gives for it ("wrote" → "write"), each only for the part of speech of its form row. A group through a form has `fromForm` (the pasted text), and `source.word` is the base form. The word itself comes first: its parts of speech and senses keep their order and their `confidence`, and the meanings through a form follow them. Exception, German only: a word in lower case that is also a form of a word that is not a noun ("schrieb") puts the noun ("Schrieb") after that meaning. 400 "Invalid intake request" (also for a target language that is not an account language). |
| `POST /api/dictionary/intake/drafts` | Reads only. `{ items: [{ partOfSpeech, meaning?, picks: [{ language, word, gender? }], ekilexFor?: 'Estonian' }] }`. Per item: `{ translations, problems: { <language \| _word>: [string] }, complete, matches }` (`matches` as `POST /api/words/matches`, at most 5). At most 4 items are looked up at the same time. A failed lookup makes only its row incomplete. |
| `POST /api/words/batch` | One transaction; body up to 1 MB. `{ tag?: { id } \| { label, visibility }, linkMatches?, items: [{ partOfSpeech, translations, meaning?, clue?, decision: 'add'\|'skip'\|'merge', mergeWith?, merge?: { languages, clue?, origin? } }] }` → `{ saved: [{ index, wordId }] (added words only), skipped, mergedCount, linkedCount, tag }`. Order: the demo cap with the totals; the tag (own, or new with the rules of `POST /api/tags`); the matcher for the `skip` items and the tag on the best own match (before the inserts, so a word of the batch is never found); the new words. A `merge` item: the word is added and then merged into the own word `mergeWith` with the rules of `POST /api/words/merge` (`a` own, `b` new); the own word stays and gets the tag; it does not count for the demo cap. All `mergeWith` words are locked first, in id order. Two items with one `mergeWith` are refused. 400 "Invalid batch request", "Invalid meaning" or "Item <index>: <problem>" (nothing written); 403 another user's tag or word, or a demo limit; 404 the `mergeWith` word is gone; 409 the label is used. A merge refusal writes nothing. |
| `POST /api/words/merge-preview` | Reads only. `{ a: <own word id>, draft: { partOfSpeech, translations, clue? } }` → the shape of `GET /api/words/merge-preview`, with the draft as `b` (id `draft`, translation ids `draft-<language>`, German nouns capitalized as the save writes them, no practice, tags or origin) and `keptId` = `a`. 400 "Invalid merge request", a word rule, or another part of speech; 403; 404. |

### Stages

The stages are listed at the top (`IntakeStepper`; always one row: when its column is at least 640 px wide, every name with a solid line between two stages, else only the current name, a badge for each other stage with dashed lines, and a finished badge with a check mark and its number; the width is the one of the column, not of the window, because the text panel takes room); a reached stage is a button, back or forward. A change on a stage (the pasted text or its settings, a part of speech, a drop, a meaning, a confirmation) makes the stages after it not reached: they are passed again with the footer buttons. "Find words" again does the same. The stored state has the furthest reached stage (`reached`).

1. **Input** (the line "Select a language, input the words and Ladu will do the rest."): the list language, "Auto-select" or a part of speech, the target languages (`LanguagePicker`), the words, in a word box (`WordListInput`, PL-32): a comma, Enter or a paste finishes a word, a space does not; ← or Backspace at the start of the field, → at its end, or a click opens a word as text (a dotted box); × removes it; a repeated word, one over the 100th word and one over 100 characters have a mark. A repeated word is looked up once; a word over 100 characters is named under the box and blocks "Find words". A hint next to the title "Words" says that a comma separates the words. The list language, the part of speech and the target languages are on one row as wide as the card: the two selects grow, the languages are as wide as their chips and go below when they do not fit. The hint of "Auto-select" is on its own line under the row.
2. **Part of speech** (only "Auto-select"): one tab for each part of speech that has words (`CountTabsList`, no icons); first "No part of speech" (the words that the dictionary does not have, until the user gives them one), with the line that says so under the tabs. The count of a tab has no dropped word. A word that moves to another part of speech leaves the open tab; the view follows it only when the tab is then empty. A not-found word has a warning icon on its row (its tooltip says "Not found"). A word with 2 or more possible parts of speech has a caret-only select that moves it to another tab; the focus goes with it. Drop and Undo are icon buttons. The words of a tab are a grid of 3 columns on a large screen, 2 when a word would wrap; on a phone 2, or 1 when a word would wrap (`useWordColumns`). No call.
3. **Meaning**: a card for each word (`MeaningCard`): a table with the words of the chosen group, the list language in bold, and the definition below, in italics and quote marks, after a short centred line. A word with 2 or more groups has a caret on that row; open, the table lists every group once, in the same form (words, then definition), with a radio button in the first column; the part of speech moves to the top left cell. The choice of another group closes the list; the arrow keys leave it open, and Space or Enter on the chosen group closes it. The mark of a doubtful word, or "Not found", is at the top right. Tabs: **Ready** (no mark: one meaning, or one clearly the most likely), **To confirm** (the doubtful words), **Not found**; each word is in one tab. "To confirm" opens when it has words, else the first tab with words. Each doubtful word has the mark "Unconfirmed" (`ConfirmMark`, grey); a press makes it "Confirmed" and a second one takes it back; the choice of another meaning confirms it too; "Confirm all" is at the end of the line of the tab: a toggle that confirms all, and takes all back only when all are confirmed. "Build words" is off while a word is unconfirmed, with the line "Confirm N words to continue." (PL-27); the stored row has `confirmed`. Each tab has its count (`CountTabsList`, as on the summary). The count of "To confirm" has only the words that are not confirmed yet, and shows a check mark at 0 (the words stay in the tab); no count has a dropped word. A word with 2 or more parts of speech has a select in the top left cell of its card: another part of speech moves the word to the tab that fits it, and it starts unconfirmed. Each card has a three-dots button (`RowMenu`) at the top right, after the mark, with one item, "Drop" (the same drop as on the part of speech stage; "Undo" takes it back). A dropped word stays in its tab, grey and struck through, with "Dropped" in place of the mark; "Build words" does not wait for it and does not send it. A line under the tabs says what the list of the tab holds, and an empty tab says "No words here.". The mark of a doubtful word is in the header row at the left (the cell above the part of speech) and the menu at the right, with the flags between them (never in a row of their own); with the meanings open the part of speech moves to the cell of the mark. When the card is narrower than its table needs with the full mark (752 px for five languages), the card is compact: the mark is only its icon (the state is its title and its accessible name) and the first column is 104 px instead of 144 px (`MeaningCard`, `useElementWidth`; `ConfirmMark compact`); the last column (menu and caret) is 48 px. Next to the text panel at 1280 px the card has the full mark and fits. A card can still scroll sideways inside itself on a narrow window; the page never does. On a phone the table scrolls sideways. An Estonian word that Ekilex gives later shows "Added later" with an information tooltip (a tap opens it). A meaning that came through a form shows "wrote → write" in the list-language cell (the form grey; a screen reader hears "from “wrote”" after the word; `formOrigin`). "Build words" calls `drafts` only for the rows that changed since their last draft (each change of a row raises its `version`); an answer does not go to a row that changed after the request.
4. **Summary**: the tables of the new, incomplete and not-found words (`NewWordsTable`) show "wrote → write" in the list-language cell too; the cards of the words that you have (Existing) do not. The tag is in the bottom bar, at the left (`FooterTagPicker`, 2026-12-07): a tag icon (grey with no tag), a split button that says the choice ("No tag": the button is off, its caret works) with a menu of New tag, Existing tag, No tag and the tick of PL-17; for a new tag a visibility button inside it (none for a demo) and the name field; for an existing tag its search; an icon that says what "No tag" or "Existing tag" does. On a phone, with a new or existing tag, the icon, the button, the field and the hint icon are one row above "Save", which fills its row (the warning icon at its right, under the hint icon); with "No tag" they share the row of "Save". Under the title, one tab for each group: **New, Existing, Incomplete, Not found**, each with its count and an icon in the accent colour; an empty tab says so. The count of Incomplete and of Not found has only the unfinished words (not corrected, dropped or dismissed); a count of 0 shows as a check mark. The footer has no "Back": the stage list does it. The first tab with words opens; the chosen tab is part of the stored state, so a return from Add word or the merge screen opens it again, and a new build removes it.
   - **Marks.** In each table, an icon gives the meaning in a tooltip (`MeaningMark`); a word with no stored meaning has none. In New and Incomplete it is in the last column of the words (before the buttons). A card of Existing has one, next to the part of speech in its top left cell: two different meanings are both listed, as "(You)" and "(New)". A card of Existing has no column of the part of speech: the label is in its top left cell, on the row of the flags. An Estonian word from Ekilex has an information icon, and the word can be edited (PL-29). A tooltip opens on hover, focus and tap.
   - **New**: one table with one header (`NewWordsTable`), one row for each word, the list language in bold. "Edit" (a word with an Estonian word from Ekilex, or such a word after it was completed) is in a three-dots menu (`RowMenu`) before the meaning icon, so a word has one line; only "Same meaning as" with Skip and Add takes a line below the row.
   - **Existing**: "Set all to" at the right, each button above its button column on the cards (the caret of Merge has "My version" and "New version": every card goes to Merge with that preview; a manual merge stays), then, with a thicker line between two words, the cards of the clone review with Skip, Add or Merge (defaults: `meaning` and `strong` Skip, `weak` Add, as FC-13); a line below a card holds "Edit" and the notes. **Merge** shows the result row: "Use mine", "Use new" (both read `POST /api/words/merge-preview`, so the choice covers every translation) or "Manual merge" (`/merge?a=<own>&from=list&row=<row id>`; "Save choices" returns to the list). "Save" waits until each Merge row has its choice; one row only can merge into one own word; "Save N words" counts Add and Merge; a merge that deletes practice history asks first; a merge that the server refuses loses its choice. Nothing is merged before the save.
   - **Corrected words** (PL-30). A word of Incomplete or Not found that is completed or kept as is stays in its tab, with a green tint and a check icon ("Ready to save"), and its buttons. It is not listed on New. When the user already has it, it moves to Existing, with a toast that opens that tab (one toast for each move, `movedSeen`).
   - **Incomplete**: one table with one header, with "Dismiss all" in the header cell of the button column (on a phone in a row above the table); with no button in any row, that column goes and only a narrow header with the tick stays at the end of the header row; (`IncompleteTable`): the word that the lookup gave in each language, the languages with a problem marked with a warning icon (its tooltip gives the reason), and large buttons in a last column (below the row on a phone): "Complete", "Keep as is" and "Drop" (`WordActions`, PL-31). The buttons keep their places, and the active one is selected. On a completed word "Complete" reads "Edit", and "Keep as is" reads "Keep original": after a confirm it discards what was written in Add word. A second press takes back "Keep as is" or "Drop"; the other buttons of a dropped word are off. **"Keep as is"** is off while fewer than 2 languages have no problem (a line under the buttons says so); else the word is saved without the other languages (PL-26) and has the line "Will be saved without …" (with Undo on Existing). A new draft of the row, or another meaning or part of speech, removes the choice.
   - **Not found**: "Dismiss all" as on Incomplete, and a table (`NotFoundTable`): the part-of-speech select (only with "Auto-select"), one column for each language of the list (the pasted word in the list language, a dash in the others), "Complete" (off with no part of speech) and "Drop". A completed word of this tab has "Edit" and "Drop".
   - **The save.** "Save" waits until each incomplete and not-found word is completed, kept as is, dropped, or left out by the "Dismiss all" tick of its tab (which does not touch corrected words). Dropped and dismissed words are not saved. The tag is new (made inside the save), existing or none; with a tag and a skipped duplicate, a tick in the menu of the tag button adds the tag to the words that the user has (PL-17). After the save: the tag page, or `/words`, and the stored state is removed. A dropped or dismissed word is faded and struck through. A new "Find words" or "Build words" answer removes both ticks. The tag and the ticks are part of the stored state. Next to "Save", one line says why it waits (a warning icon with that text on a phone, or in a bar under 800 px): first what the tag needs ("Name the new tag to save.", "Choose a tag to save."), then the words to complete or drop, then the merges.
5. **Add word, list mode** (`/addWord/<part of speech>?intake=<row id>`, from "Complete" or "Edit"): the Add word form, filled from the row (an incomplete word: its drafted translations and meaning; a not-found word: the pasted word). No tags, no duplicate note, no "Change word type". "Add to list" asks `POST /api/words/matches`, writes the word (with clue and matches) into the stored row and returns; it saves nothing on the server. A completed word counts as a new word or one that the user has. A change of the part of speech or meaning of the row removes it; a new lookup keeps it when it keeps the row's choice. A row that is gone, dropped or complete by its draft opens the normal Add word page; a complete draft with an Estonian word from Ekilex opens in list mode (PL-29).

"Start over" clears the list after a confirm. The page uses the normal column, not the wide one. The remembered list language is `ladu.intake.language`.

### Traps

- The `ladu.intake.<user id>` list is not removed at sign-out. A list older than 7 days is not used, and is deleted when that user opens the page again. The Privacy Policy says so (`landing/privacy.html`, storage table): a change of a storage key or its life changes that table.
- The word box is a textarea of one row: an `input` drops the new lines of a list that comes with no paste event, and two words become one.
- A pasted word that is vulgar itself can get an odd meaning first, because its own meanings go after the others (PL-33): French "pute" gives "bike". The user chooses another meaning. The review screen does not show the labels (idea I-28).
- An English noun has no rule-based fallback: a pick that is not in the lexicon makes the row incomplete. Other languages can give a `partial` guess, which counts as complete, as in Add word.
- With a fixed part of speech, `resolve` still answers its best guess when the word has no such part of speech; the page marks the row not found.
- A case value is at most 500 characters in the database; a longer one answers 500 (also `POST /api/words`).
- The e2e specs seed their own invented words, with an English dictionary entry and form rows for each, because a local e2e database and CI have different dictionaries. Each spec needs a prefix that no other spec's cleanup matches.
- A form maps only to what the lexicon has: Estonian adjectives and adverbs (Ekilex only), German separable verbs that are split in a text ("stelle … vor") and idioms are not mapped.
- A new case in `FORM_CASES` needs a new lexicon file and its load. A change of the list for cases that a database already has needs a migration that fills `lexeme_forms` again.

## Paste a text

Step 4b. The learner pastes a text of up to 5,000 characters in one language. The server finds the words and their base forms. "Get words automatically" runs all stages with automatic rules and shows the result: a learner who trusts it saves in one step; a careful learner goes through the five steps, where every automatic choice can change ("Automatic result"). The text has its own page, `/add-words-from-text` (PT-18); a card "Start from a text" on Add word leads to it (PT-22). Plan: `plans/word-intake-4-paste-text.md`.

### API

All need a signed-in user. There is no rate limit (as `resolve`; OP-5).

| Route | Behaviour |
|---|---|
| `POST /api/dictionary/intake/extract` | Reads only; nothing is stored; no Ekilex call; no meanings. `{ language, text }`: `language` is an account language; `text` has 1 to 5,000 characters (`text.length`) and is not only white space. Answers `{ rows, tokens }`: `rows` in text order, and `tokens` (PT-19) the place of every word of the text, `[{ start, end, rowId }]` in text order (`start`/`end`: UTF-16 offsets in the text that was sent, `end` not included; a cut-off French "l'" or English "'s" is not in the span; `rowId` is the row that owns the word). A row: `{ id, forms, count, firstIndex, context, candidates, group }`. `id` is `lemma:<lemma key>` (one base form: all forms of it join the row; `forms` are the first spellings, `count` adds up) or `form:<form key>` (a form with 2 or more base forms, or with none). `context` is the sentence of the first place (at most 500 characters). `candidates` is `[{ lemma, partsOfSpeech, formPartsOfSpeech, rank, owned, own? }]` (`formPartsOfSpeech`: what every form of the row can be, as this base form; `own`: the user's best match, when `owned`, as the `word` of a match of `POST /api/words/matches`), the most frequent first (no rank last); `[]` when not found. `group` is the first that applies: `common` (every form of the row is a stop word, or every candidate is), `not-found` (no candidate), `owned` (the first candidate is owned: the step 1 matcher with a one-language draft for each part of speech, one `findMatches` call), `new`. 400 "Invalid extract request". |
| `POST /api/dictionary/intake/resolve` | Gets the item field `baseForm: true` (only `true` or absent; else 400). The item is looked up by its own key only, with no form mapping. Text mode sends it, because the user chose a base form ("saw" the noun must not become "see"). |

### Stages

Text mode has five stages: Input, **Choose words**, Part of speech, Meaning, Summary. The last three are as in "Paste a list".

- **The page and the way in.** `/add-words-from-text` is the same component as `/add-words` (`IntakePage`) with `mode="text"`; there is no toggle. The Input stage has a link to the other page ("Paste a text instead" / "Paste a word list instead"). On Add word, the card "Start from a text" (`start-from-word/StartFromTextCard.tsx`, heading `StartCardHeading`) sits in the right half of the row of "Start from a word" (under it on a phone) and has a button that links to the page. Add word (`/addWord?intake=<row id>`) and Merge (`from=list&row=<row id>`) get `kind=text` for a row of a text, and use it to read the right stored state and to return to the right page (`intakeKind.ts`, `kindSearch`, `intakePath`).
- **Input.** The text page shows `components/ui/textarea.tsx` with the counter "n / 5,000 characters" (`text.length`) and hides the part-of-speech select (a text always uses "Auto-select"). Over 5,000 characters, or only white space: the button is off. The button is a `SplitButton`. "Get words automatically" (a sparkle icon) runs the automatic pipeline ("Automatic result" below): it calls `extract`, `resolve` and `drafts`, and opens the result. Its caret has "Go through the steps", the manual path: it calls only `extract` and opens "Choose words" with the step list, with no automatic choice. After a failure, "Try again" takes the path that failed. The Input view has no step list.
- **The text panel (PT-19 to PT-21; slice 4b-T2).** The text page is a `sidebar` route: it draws its own column in `SidebarLayout` (`id="intakeText"`, wide, open at first; the choice to collapse is for the session). On stage 2 the layout has one section, "Your text" (`TextPanel`): the text that `extract` got (`extract.text`), each word of `extract.tokens` a button. A ticked row's words have a light blue marker and a bottom border. A word that is not ticked shows its group: Existing light blue and dotted, Not in the dictionary amber and dashed, Common grey and dotted (a title and an accessible name say the group, and the word stays a toggle with `aria-pressed`); a New word that is not ticked is plain. A legend lists the marks that the text has (Selected, Existing, Common, Not in the dictionary). A word that is not a button has no hover. A tap does what the checkbox of the row does (`toggleTick`); at the limit of 100 a word with a new base form is off (`blockedRows`, one rule for the list and the panel). The word buttons have `tabindex="-1"` (a keyboard user uses the checkboxes of the list). The rail shows the number of selected words. On a phone the panel is a sheet that a button "Show text" in the page header opens. **Stage 3 (4b-T3):** each word of a ticked row has a marker in the colour of the part of speech of its card (`--pos-*`; "no part of speech" is grey and dashed; a dropped word is struck through). The colour follows a change on the card at once. On the text page, the bottom line of the open tab of stages 2 to 5 has the colour and style of its words, and a tap on a word opens the tab of its card. A legend lists the parts of speech in the text. The title and the accessible name of a word say its part of speech ("wrote, Verb"). A tap leads to the card (`showCard`: scroll, focus, blink; on a phone the sheet closes first); a word with no card is text. Colours alone cannot be told apart by every reader (see `design/02-colour.md`). **Stage 4 (4b-T4):** each word of a ticked row has the status of its card: ready and confirmed green and solid, to confirm amber and dashed, not found red and dotted, dropped grey and struck through (the status tokens, and the line style as a second signal; a title and an accessible name say it). It follows a confirmation or a drop at once. The legend lists the statuses that the words have (`MarkLegend`). A tap opens the tab of the card (`MeaningStage` gets a `focusRequest`; `meaningTab` is the one rule of the tabs) and shows it. **Stage 5 (4b-T5):** each word of a ticked row has the group of its row in the summary: new green and solid, existing blue and double, incomplete amber and dashed, not found red and dotted, a corrected word ("Ready to save") green and solid, a dropped word or one dismissed with "Dismiss all" grey and struck through. The name says it ("wrote, Incomplete, Not saved"); the legend lists the groups that the words have, in the order of the tabs. A tap opens the tab of the row (`SummaryStage` gets a `focusRequest`; `summaryTabOf` in `summary.ts` is the one rule of the tabs) and shows the row (a `tbody` of a table, or the card of "Existing"; the blink is an outline and a background pulse). `StageTextPanel` holds the marks and taps of the four stages; the Input stage has no panel. `StickyFooter` starts after the docked panel (`useDockedPanel`). A stored state without `extract.tokens` shows no panel.
- **Choose words** (`stages/ChooseWordsStage.tsx`). Four tabs with counts: New (opens first), Existing, Common, Not in the dictionary. A row is a box in a grid (all boxes have the same height): a checkbox, the base form in bold, the other forms from the text in grey, "×3". Only the New rows are ticked at first; the user can tick a row of any tab. "Select all" is a toggle (`aria-pressed`) for the open tab, up to the limit. The footer says "Max 100" next to "Look up N words"; N counts different base forms (a limit of 100, as `resolve`); at 100, an unticked box with a new base form is off, and an icon in the footer says "Remove a word to add another." Over 100 new rows, the default ticks are the 100 most relevant (PT-5): higher count in the text first, then the rarer word (larger rank), then a word with no rank, then text order. A form with 2 or more base forms (PT-8) has an `IconTooltip` and a caret select of its base forms, the most frequent first; the choice is in `extract.choices`. When the chosen base form is owned (OP-7), a mark "You have this word." shows and the row stays in its tab. "Look up N words" sends one item for each different base form to `resolve`: `{ text: <base form>, context, baseForm: true }`, with `partOfSpeech` when the forms of the text allow only one ("swollen" opens "swell" as a verb, not as the more frequent noun; Ladu does not read the sentence, so "walk" alone says nothing) (a not-found row: `{ text: <first form>, context }`). A stage has no title on the screen: the stage list names it (the heading is for a screen reader). On a phone, "Start over" has its own row under the title, at full width; with "Show text" (the button of the panel) the two share it, half each. A `resolve` failure shows an alert with "Try again" on this stage. No words at all: "No words found in this text." The pure rules are in `chooseWords.ts`.
- **"wrote → write".** A word from a text shows all its forms of the text before the base form ("wrote, writes → write"): `formOrigin` reads `IntakeRow.textForms` (the server sent `baseForm`, so it gives no `fromForm`).
- **State.** `IntakeState` has `mode`, `pasteText` and `extract: { rows, ticked, choices }`; `IntakeRow.textForms` has the spellings of the text. The text has its own stored state, `ladu.intake.text.<user id>` (7 days; the list keeps `ladu.intake.<user id>`), so a list and a text can wait at the same time. A stored state without `mode` is a list; a state of the other mode under a key is ignored. The Privacy Policy lists both keys. `ladu.intake.mode` is gone.

### Automatic result

Plan: `plans/word-intake-4b-auto-finish.md` (slices A1 to A4 built 2026-12-07).

- **Three views** (`viewOf` in `intakeState.ts`, field `IntakeState.view`): the Input view (stage 1 with no step list, no `view`); the automatic result (`view: 'auto'`, stage `summary`; `stages/AutoResultView.tsx`); the steps (`view: 'steps'`, today's stages with the step list). "Go through the steps" sets `steps` and opens the summary. "Get words automatically" on stage 1 of the steps view runs again and opens the result. The manual path of the caret sets `view: 'steps'`. "Start over" clears `view`. A stored state with no `view` after stage 1 shows the steps. A reload with `view: 'auto'` shows the result from the stored state with no call.
- **The way between the views.** "Go through the steps" (the bottom bar of the result) opens the summary with the step list; the user can go back to any stage, also stage 1. "Finish automatically" (the header of the steps view, text page only, an outline button with a sparkle icon; not on stage 1, where "Get words automatically" does the same) runs the pipeline from the current stage and opens the result: from "Choose words" it looks up and builds, from stages 3 to 5 it builds only the changed rows (no call when nothing changed). It keeps every choice of the user (ticks, parts of speech, meanings, confirmations, drops, "Keep as is", Skip/Add, merges) and fills the rest. While it runs, the button is off, a line under the header says the part, and no control of the stages works. "Get words automatically" on stage 1 of the steps view runs from the start. "Start over" (every view) opens the Input view. On a phone, "Finish automatically" has its own full-width row under the title; "Show text" and "Start over" share the next row. The page title has a minimum width (20rem), so in a narrow column the header buttons go under it.
- **The run** (`useAutoFinish.ts`, `runPipeline`): from a stage, on a local copy of the state: `extract` (from stage 1, or with no `extract`), `resolve` with `lookupRequest` (from stages 1 and 2; no ticked word: no call, `resolved` with `[]`), the meaning rule, `drafts` with `draftRequest` (only changed rows; no call when it is empty), the summary rule, then `finished` (stage and `reached` `summary`, `view: 'auto'`, first tab). The server refuses an empty list, so the run skips a call with no items. While it runs, the button of the Input card is busy, a line (`role="status"`) says the part ("Finding words in your text…", "Looking up meanings…", "Building words…"), and no control works (the fieldset of the Input card and of the steps is disabled).
- **The rules** (`autoFinish.ts`, pure; a rule only touches what the user did not decide): stage 2: no rule (the default ticks, "New" only, the 100 most relevant; the user's ticks stay); stage 3: no rule (a word with no part of speech ends in "Not found"); stage 4 (`meaningRule`): each doubtful row that is not confirmed and not dropped gets `autoConfirm` (`confirmed` and `autoConfirmed`, the meaning that is chosen now); stage 5 (`summaryRule`): today's defaults for a duplicate (FC-13; no merge, no `decide`), "Keep as is" for an incomplete row with 2 good languages (`canKeep`) that is not kept already and not dropped, then the two "Dismiss all" ticks.
- **The counts** (`autoSummary` in `summary.ts`): words to add (Add or Merge), by part of speech; guesses (of those, `autoConfirmed`); words you already have (Skip, with a match); "Discarded words": the big number is the words not found or with no part of speech (not-found rows of the text that are not ticked, and looked-up rows in "Not found"); the line "And N incomplete translations can be added." is the sum of the incomplete rows that cannot be kept (fewer than 2 languages) and the translations left out of the words to add; with N = 0 the line is "Go through the steps to add them.". New base forms over the limit of 100 are not counted (user decision, 2026-12-08). A dropped or unticked word, and a new row with Skip (the same meaning as an earlier row, or the user's Skip), are in no count. `saveGate` in `summary.ts` is the one rule of "Save" (summary and result).
- **The guess mark.** `IntakeRow.autoConfirmed`. `confirm`, `choose` of another meaning and `setPartOfSpeech` remove it; a new `resolved` that keeps the choice keeps it. On the Meaning stage of the steps the mark of such a row is "Guess" (`ConfirmMark`, warning colours, a question icon); a press makes it the user's confirmation. The stage opens on "To confirm" when a guess is there, and "Confirm all" confirms the guesses first. The text panel shows a guess as "Confirmed".
- **The view** (`stages/AutoResultView.tsx`; slice A3). From 921 px: two columns, the text (60%) on the left (`components/AutoTextPanel.tsx`, in the page column), the counts on the right; no side panel. On a phone: one column, the counts first (page order), then the text. **The cards:** each count card has two columns, the number and its label on the left, the details on the right. An icon in the accent colour is at the top right of each number: words to add `TranslateIcon` (as "words" in the header), guesses `QuotesIcon`, words you have `CheckCircleIcon`, discarded words `FunnelXIcon`. On the first card each part of speech is a bar with the mark of its words in the text, as long as its share of the largest one, with the name and the number inside; on the guess card the number and its label have the dashed line of a guess. The text on the right of the guess card and of "discarded words" is in italics. The text card has the legend and then the hint in its header. The edit button (top right of the text, over it) opens the Input view with the same text and settings; "Get words automatically" then runs again. While the text, its language and the selected languages are as the result has them, "Back to summary" (top right of the card) returns to the result with no call (`canReturnToResult`). **Loading:** every automatic run (also "Finish automatically" and "Try again") shows `AutoRunScreen` for 2 s or longer. **Height (from 921 px):** the text card is no higher than the window; its header and edit button stay, and only the text scrolls. It covers the page content only: the app header, the page title with its back arrow, and the bottom bar stay. **The marks:** a word that the save adds or merges has the colour of its part of speech (`--pos-*`); a guess has the same colour with a dashed line; any other word is plain text. The name of the part of speech (and ", Guess") is the title and the accessible name; a legend (`MarkLegend`) lists the parts of speech, and "Guess" (no colour, dashed) when there is a guess. **Discarded and existing:** the words of the count "discarded words" always have a dotted line, with "Discarded" in the legend before "Guess". The checkbox "Show existing words" (after the hint; off at first; only when there is something to mark) marks in light grey the words that the user has (the skipped duplicates, and the "Existing" words of the text that were not looked up); their pop-up is that of a new word, from the user's word (`extract` answers it as `candidates[].own`), with all its languages. The pop-up of a discarded word says "No part of speech found." (the dictionary has no base form) or "No meaning found.". Both are neutral: the colours are for the new words (`RESULT_MARKS`). **The pop-up** (`TextPanel` `detailsOf`, `components/ui/popover.tsx`; hover, tap, Enter; Escape goes back to the word): the base form in bold and the part of speech, the target languages as flags (the language name is the flag's alt text), with "(more)" that shows the word of each one and becomes "(less)"; it starts hidden each time, and the meaning (`senseLine`, as `MeaningMark`). The meaning of a guess has a dashed line, with no other text about it. The first place of each marked word is in the tab order (at most 100 stops; OP-2). **The cards** (`StatCard`, `components/common/`): words to add, with one line for each part of speech ("Noun: 28"); meanings that are a guess (only > 0); words you already have (only > 0), "Ladu skips them and adds the tag to them." with a tag and the tick on, else "Ladu skips them."; more words are possible (the sum, a line for each count > 0, and "Go through the steps to add them."). Nothing to add: the first card says "Ladu found no words to add automatically." and "Save" is off. **The bottom bar:** `FooterTagPicker`, "Go through the steps" (outline) and "Save N words"; on a phone the tag has its own row and the two buttons share the next. The save, the tag rules, the merge confirm and the refused merge are the ones of the summary (the page gives the same `onTagChange`, `labelError`, `saving` and `onSave` to both); "Save" uses `saveGate`, and its reason `saveWaitReason` (as on the summary). A failed save shows the toast and the result stays.
- **Failure.** A failure of a call dispatches nothing: the state and the stored state stay as they were. An alert says "Ladu could not finish. Nothing changed." with "Try again", which runs again from the same stage: on stage 1 in the Input card, on stages 2 to 5 under the step list. The stage and the choices stay as they were.
- **Traps.**
  1. A guess is a confirmation that nobody looked at: count it with `autoConfirmed`, not with `confirmed`.
  2. The dismiss ticks leave the words that are not ready in their tabs; "Dismiss all" never touches a corrected word (it is in `fresh` or `have`, not in `incomplete` or `notFound`).
  3. The run is atomic: one `autoFinished` with the final state, only after every call succeeded. Do not dispatch the steps of the run.
  4. A run from stage 2 drafts every row again (`rowOf` gives a new `version` and no draft) and drops a merge, a "Keep as is" and a Skip/Add choice of a row, as "Look up" does.
  5. The step list (`IntakeStepper`, an `@container`) must not be inside the fieldset that disables the stages during a run: there, Chromium gives it no box after every second change of the stage (`getClientRects()` is empty; any style change repairs it). The list is off during a run through its own `disabled` (`pending`).
  6. `.stat-card .s-sub` is a flex row: several lines in `sub` go in one column element, or they stand side by side.
  7. A text of 5,000 characters has about 800 words; only the marked words get a pop-up and its state. Measured 2026-12-07 on the dev build: 812 words, 406 marked places, one long task of 250 ms for the render. With the popover (2026-12-08): 480 marked places, 230 to 255 ms.

### Decisions

- **Splitting (PT-15, OP-6).** A word is a run of letters and marks with an inner hyphen or apostrophe. Punctuation and symbols are dropped, and so is a number with the letters joined to it ("10th", "10º"; "10th-century" gives "century"). Not words either (2026-12-07): web and mail addresses, the abbreviations of `lib/lexicon/abbreviations.ts` ("Mr.", "usw.", "p. ej.", "km"; an entry is never a real word of its language) and a single letter before a dot ("e.g.", "z. B.", initials). Their dots end no sentence. French: an elided l', d', j', qu', n', s', c', m', t' is cut off. English: a final "'s" is cut off ("teacher's" → "teacher"; "it's" → "it").
- **Stop words (PT-4).** One written list for each language in `backend/lib/lexicon/stopwords/<wiktionary code>.json` (Estonian is `et.json`): function words, and the words for yes and no ("yeah", "nah"). Approved by the user on 2026-12-06 (yes and no words added 2026-12-07). A native speaker has not reviewed them.
- **Numbers (2026-12-07, user decision).** Number words (cardinals, also "twenty-one", "dreiundzwanzig") are common too (`stopwords/numbers.ts`). Ordinals ("first", "tenth") are normal words. French "neuf" (also "new") and Estonian "viis" (also "way") are in the number list, so they open in "Common".
- **Common before not-found (PT-14).** Articles and pronouns are not in `lexemes`, so they would be "not found".

- **The automatic result (2026-12-07; plan `word-intake-4b-auto-finish.md`, AF-1 to AF-20).** AF-1: a fast path; later an LLM makes the guesses better. AF-2: everything in the browser (`autoFinish.ts` rules, `useAutoFinish`); no server endpoint. AF-3: the run is atomic, one `autoFinished`; a failure changes nothing. AF-4: the order extract, resolve, drafts, rules; no rule on stages 2 and 3. AF-5: a doubtful meaning is confirmed as it is. AF-6: no merge; a sure duplicate is skipped and gets the tag. AF-7: "Keep as is" with 2 good languages; the rest is left out with the two "Dismiss all" ticks, not dropped one by one. AF-8: `autoConfirmed` marks a guess; a user action removes it. AF-9: "Finish automatically" runs from the current stage. AF-10: one state for both views. AF-11: two equal columns from 921 px, counts first on a phone. AF-12: the colour of the part of speech, a dashed guess, a text tooltip. AF-13: `StatCard` counts. AF-14: `autoSummary` with four "more" lines. AF-15: `view` and `autoConfirmed` are in the stored state; no migration. AF-16: the save of the summary, reused. AF-17: the three views; stage 4 shows "Guess" (R-6). AF-18: a failure leaves the state as it was. AF-19: unit and flow tests; the e2e walks both paths. AF-20: four slices in PR 4b.

### Traps
- **The limit of 100 words (2026-12-06).** Measured on the dev database with 100 base forms of a German text: `resolve` 180 ms and 207 kB; `drafts` about 1.4 to 2.1 s and 112 kB for 50 words (an estimate of 3 to 4 s for 100); the batch save is about 5 queries for each word in one transaction. About 43% of the words need an Ekilex call (4 at a time, 5 s timeout each, no cache): when Ekilex is slow, "Build words" for 100 words can take about twice as long as for 50. The `resolve` body stays far under the 100 kB default (100 items with a 500-character context are about 60 kB); the batch body limit is 1 MB. The limit lives in `MAX_INTAKE_ITEMS` (backend), `MAX_LIST_ITEMS` and `MAX_SELECTED` (frontend): change the three together.

- An ambiguous form is its own row (`form:<key>`) even when the text also holds one of its base forms.
- A stop word that is also a content word ("can", the noun) is `common`.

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
- The clone review texts in Spanish, German, Estonian and French are not reviewed by a native speaker.
- Whether a Private tag must keep its followers is deferred idea I-25.
- The French duplicate note says "vous". The other French texts say "tu".
- The "Paste a list" texts (`wordRelated.json`, `addWordsPage.*`) in Spanish, German, Estonian and French are not reviewed by a native speaker.
- The word box of `/add-words` is not tried on a real phone keyboard.
- The texts of the automatic result (`addWordsPage.auto.*`) in Spanish, German, Estonian and French are not reviewed by a native speaker.
