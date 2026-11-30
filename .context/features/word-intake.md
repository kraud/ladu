# Feature: Word intake (duplicates and merge)

## Summary

Word intake is the group of features that help a user add many words fast. Today it holds the duplicate warning and the merge. While a user types on Add word, Ladu tells them that their dictionary already has the word; the warning never blocks the save. The user can join two of their own words into one, from that warning, the word list or the word page. One matcher on the server decides what a duplicate is, and the later intake steps use it.

Step 1 of `../plans/word-intake-roadmap.md`; it replaces the step plan (record: `../archive/2026-11-word-intake-1-duplicates-merge.md`). Built 2026-11-30: the matcher and the warning (PR 1a, PR #178, in production since that day) and the merge (PR 1b). e2e: `e2e/tests/duplicate-warning.spec.ts`, `e2e/tests/word-merge.spec.ts`.

Code map:
- Backend: `services/words/matcher.ts` (`classifyMatch`, `findCandidates`, `findMatches`), `controllers/wordMatchController.ts` (`POST /api/words/matches`), `services/dictionary/meaning.ts` (`draftMeaning`), `lib/baseForms.ts`, `lib/lexicon/searchKey.ts` (`searchKey`, `searchKeySql`), migration `0036_word_match_indexes.sql`.
- Frontend (`frontend/src/features/words/`): `hooks.ts` (`useWordMatches`), `matchDraft.ts`, `components/DuplicateNote.tsx`, `form-engine/WordForm.tsx`, `layout/WordEditorLayout.tsx` (`notice`).
- Merge, backend: `services/words/merge.ts` (`pickSurvivor`, `loadMergePair`, `mergeWords`), `controllers/wordMergeController.ts`, `tests/wordMerge.test.js`.
- Merge, frontend (`frontend/src/features/words/`): `pages/MergePage.tsx`, `merge/` (`mergeChoices.ts` holds the logic of the screen, `MergeRow.tsx`, `MergeTranslationCard.tsx`, `translationSummary.ts`), `components/MergeWithDialog.tsx`, `review/BulkActionBar.tsx` (`onMerge`), `hooks.ts` (`useMergePreview`, `useMergeWords`, `useMergedInto`, `useWordDuplicates`), `formsLabel.ts`.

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
5. Delete the merged word; write the clue, the origin and the meaning of the kept word.

### Screen and ways in

- `/merge?a=&b=`. Rows in the account's language order. Default: the kept word wins each row that it has. The summary lists everything that goes (translations, a clue, an origin). A confirm dialog comes first when practice history of this user would be deleted. A preview that fails shows its message and a way to the word list.
- After a merge: the kept word's page. The refresh skips the preview query (one of its words is gone).
- "Save and merge" is disabled while "Save word" is. "Merge with…" asks the matcher at once and sends the meaning only when it is `chosen` (DM-2).

## Known defects and traps

- A stored form with a rare Unicode space (not one of O-1) is not found as a candidate. This can miss a duplicate; it never makes a wrong match.
- A Postgres major upgrade can change the Unicode rules of `normalize()` and `lower()`: rebuild `translation_cases_search_key_idx` (`../plans/postgres-major-upgrade.md`).
- **Order in the merge:** the practice rows move before the merged word is deleted. Else the cascade deletes the history of every user.
- Reads inside the merge transaction use `tx`. `fetchTranslationsMap` and `fetchWordsWithRelations` read with `db`.
- The lock serializes merge against merge only. A merge and an edit can race, as two edits can. A first practice answer for a translation of the merged word, sent during the merge, can get a server error; a retry works when the translation stays.
- The preview shows only this user's practice. A deleted translation can also have the history of followers (DM-4).
- A tie is common (about 23% of a local backfill), for example "dog / Hund". Such words match by text only (DM-2).
- The base-form limits of the meaning inference apply (`autocomplete.md` §6, traps): for example, an English verb is compared by its "I" form.

## Open items

- The note texts and the merge screen texts in Spanish, German, Estonian and French are not reviewed by a native speaker.
- The French duplicate note says "vous". The other French texts say "tu".
