# Feature: Word intake (duplicate warning)

## Summary

Word intake is the group of features that help a user add many words fast. Today it holds the duplicate warning: while a user types on Add word, Ladu tells them that their dictionary already has the word, and lets them open it. The warning never blocks the save. One matcher on the server decides what a duplicate is, and the later intake steps use it.

Plan: `../plans/word-intake-1-duplicates-merge.md` (step 1 of `../plans/word-intake-roadmap.md`). Built 2026-11-30 (matcher and warning, PR 1a); in production since the same day (PR #178). e2e: `e2e/tests/duplicate-warning.spec.ts`.

Code map:
- Backend: `services/words/matcher.ts` (`classifyMatch`, `findCandidates`, `findMatches`), `controllers/wordMatchController.ts` (`POST /api/words/matches`), `services/dictionary/meaning.ts` (`draftMeaning`), `lib/baseForms.ts`, `lib/lexicon/searchKey.ts` (`searchKey`, `searchKeySql`), migration `0036_word_match_indexes.sql`.
- Frontend (`frontend/src/features/words/`): `hooks.ts` (`useWordMatches`), `matchDraft.ts`, `components/DuplicateNote.tsx`, `form-engine/WordForm.tsx`, `layout/WordEditorLayout.tsx` (`notice`).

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

Planned in PR 1b.

## Known defects and traps

- A stored form with a rare Unicode space (not one of O-1) is not found as a candidate. This can miss a duplicate; it never makes a wrong match.
- A Postgres major upgrade can change the Unicode rules of `normalize()` and `lower()`: rebuild `translation_cases_search_key_idx` (`../plans/postgres-major-upgrade.md`).
- A tie is common (about 23% of a local backfill), for example "dog / Hund". Such words match by text only (DM-2).
- The base-form limits of the meaning inference apply (`autocomplete.md` §6, traps): for example, an English verb is compared by its "I" form.

## Open items

- The note texts and the merge screen texts in Spanish, German, Estonian and French are not reviewed by a native speaker.
