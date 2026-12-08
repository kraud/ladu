# Autocomplete and "Start from a word"

## Summary

When a learner fills a translation card, Ladu can look the word up and fill the grammar fields (cases, conjugations, gender, degrees) from a local dictionary built from Wiktionary, and from the official Estonian dictionary (Ekilex) for Estonian. A type-ahead list suggests words while the learner types. "Start from a word" goes further: the learner types one word in any language, picks one meaning, and Ladu builds a draft with the translations in all of their languages, each with its forms. The learner checks the draft and saves it as a normal word. Each saved word also keeps its **meaning key** (which dictionary sense it is), which the word page shows.

Live spec. The research, the evidence and every numbered decision (D1 to D34) are kept whole in `.context/research/autocomplete-data-source-strategy.md` (code cites its IDs). This file is the short contract. Built 2026-09-25 to 2026-10-24 (slices 0, A to H, G). Gates: `e2e/tests/autocomplete-*.spec.ts` (g, i, j, start-from-word) and `e2e/tests/meaning-key.spec.ts`. The meaning key (section 6) is word intake step 0, built 2026-11-29 (record: `archive/2026-11-word-intake-0-meaning-key.md`). Operations: `.context/guides/infrastructure-guide/02-environments-and-databases.md`, "The autocomplete lexicon". Coverage evidence: `research/autocomplete-coverage-report.md` and `research/french-lexicon-coverage.md`.

Code map: backend `backend/routes/dictionaryRoutes.js`, `controllers/dictionaryController.ts`, `services/dictionary/` (`registry.ts` with `findAdapter` and `withPronominalFallback`, `lexicon.ts`, `translate.ts`, `draft.ts`, `eki.ts`), `lib/lexicon/` (`extract`, `ingest`, `formKeys`, `lexemeForms`, selectors per language `selectors/{de,es,en,fr}.ts`), `scripts/lexicon/` (download, extract, ingest, ingest-translations, load), `deploy/ansible/lexicon.yml` (role `lexicon`); frontend `frontend/src/features/autocomplete/`, `features/words/form-engine/AutocompleteRow.tsx` (`applyLookup`), `TypeAheadInput.tsx`, `features/words/start-from-word/`; word intake (many words at once): `controllers/intakeController.ts`, `services/intake/` (`types.ts` has the item contract, `resolve.ts` the sense groups, `extract.ts` the words of a text with `lib/lexicon/splitText.ts` and `lib/lexicon/stopwords/`, `drafts.ts` the forms, problems and matches), `lib/mapLimit.ts`; migrations `0021` to `0026` (the `lexemes` and `lexeme_translations` tables and their indexes) and `0040` (`lexeme_forms`). Meaning key: `services/dictionary/meaning.ts` and `meaningBackfill.ts`, `lib/baseForms.ts`, `scripts/meaning/backfill.js`, `draftMeaning` in `services/dictionary/meaning.ts` (the key of a new word or a draft), `controllers/wordController.ts` (`withMeaningAfterEdit`, `setWordMeaning`), migration `0035` (`words.meaning_*`); frontend `features/words/meaning.ts`, `components/MeaningChangeDialog.tsx`, `layout/SidebarFields.tsx`.

## 1. Routes

All under `/api/dictionary`, all need a signed-in learner. **The order of registration matters**: a shorter pattern would match a longer path.

| Route | Purpose |
|---|---|
| `POST /draft` | Build a draft of 1 to 5 picks, one per language (`Start from a word`; the limit is the number of languages, `MAX_PICKS` in `services/dictionary/draft.ts`). Reads and changes nothing. |
| `POST /intake/resolve` | Word intake: for 1 to 50 words in one language, the parts of speech, sense groups, best guess and confidence. Reads and changes nothing (`word-intake.md`, "Paste a list"). |
| `POST /intake/extract` | Word intake: for a text of 1 to 5,000 characters, one row for each base form with its forms, count, first sentence, candidates and group (common, not-found, owned, new), plus the place of every word (`tokens`). Reads and changes nothing (`word-intake.md`, "Paste a text"). |
| `POST /intake/drafts` | Word intake: for 1 to 50 rows (one chosen meaning each), the forms per language, what stops a save, and the user's matching words. At most 4 rows are looked up at the same time. Reads and changes nothing. |
| `GET /translate/:fromLanguage?prefix=&partOfSpeech=&limit=` | Sense suggestions for the "Start from a word" list. |
| `GET /translate/sense/:partOfSpeech?english=&entry=&sense=&languages=` | One sense with its words in the asked languages. |
| `GET /translate/:fromLanguage/:partOfSpeech/:query` | The senses of a word, with the words of all languages and the noun gender. The app does not call it; its sense order is the one of word intake (`research/word-intake-sense-order.md`). |
| `GET /:language/:partOfSpeech?prefix=` | Type-ahead list of words, with `entryId`. |
| `GET /:language/:partOfSpeech/:query?entry=` | Lookup: the fields for one word; `entry` picks one exact entry (der See and die See). |

The contract of the three "Start from a word" routes, the preview and the draft: `research/autocomplete-data-source-strategy.md`, section "Slice G".

## 2. Data and behaviour that constrain the code

- **Tables:** `lexemes` (one row per entry, a `forms` jsonb with every case the form uses, and the index-only cases of the form index, `search_key`, `entry_order`, `source`, `licence`, `source_version`) and `lexeme_translations` (one row per English entry, sense and target word; English is the internal hub). Postgres, per environment, **excluded from the nightly backup**, refilled from a versioned file by `deploy/ansible/lexicon.yml` (one run per language file; a load replaces only its own language). Re-ingest is manual, about once a quarter (D14).
- **Form index `lexeme_forms`** (word intake step 4): one row for each different (language, form key, base form, part of speech), with `lemma_key` and the best frequency rank; index on (language, form key). It answers "which base forms have the form 'wrote'?". Only the cases of `FORM_CASES` are indexed (`lib/lexicon/formKeys.ts`; a new case key goes into that list or into `METADATA_CASES`, a new case needs a new lexicon file and its load). Some cases are for the index only, and some give a base form as a last choice (`word-intake.md`, "The forms of the index"). A value with white space is not indexed, a base form with white space has no row of itself, and a paired conjunction has no rows. The load fills it in the same transaction as the `lexemes` of a language; migration `0040` filled it from the existing rows. Reference data: excluded from the backup, no primary key, nothing refers to it.
- **Licence:** CC BY-SA data in separate tables with `source` and `licence` columns, credited on `landing/credits.html`, with no download for users (D1).
- **Lookup answers** `found`, `partial` or `not-found`. A miss in the lexicon falls back to the rule-based generators for German, Spanish and English, always `partial`, shown with the "not fully sure" notice (D2, D17). `is-word` is gone. A homograph returns the one entry that fills the most fields (D15); a `gender` option narrows it for German and Spanish nouns.
- **Estonian** uses the official Ekilex API only (`EKILEX_API_KEY`, 2 to 3 calls, D18). The Estonian adjective and adverb lookups read the comparison relations (`komp`, `superl`) from `api/word/details/{id}` (D20, D27).
- **The Ekilex cache** (2026-12-08; `services/dictionary/ekiCache.ts`, table `ekilex_cache`). Every Ekilex answer (word ids, paradigm, word details, meaning search) is stored by its request path and used for 90 days. A failed call is not stored; when a call fails and an older answer is there, the older one is used. Only the fields that the app reads are stored (a `word/details` answer can be 900 KB): **a new field needs a new `SHAPE_VERSION`**. The table has no user data and is safe to empty. Rejected: the whole answer, 30 days, no age limit.
- **Variant forms in one cell:** fill the first listed (D19).
- **Fill rules:** filling writes every field that the lookup has a value for, also a field that holds another value. The button shows only when a value differs. One exception: the adverb default "Non-gradable" never replaces input (`adverb-gradability.md`, section 2). A pick from the type-ahead fills the card at once; typing without a pick changes nothing (D21). The list does not close by itself when a whole word is typed (D34). It closes when its field loses the focus, so a late answer opens no list under a field that the user left (2026-11-27). A focus move into the list does not close it.
- **Fixed conventions:** Spanish second person is tú and ustedes (D10); the Spanish regularity rule is D16; the German superlative is stored without "am" (D25); reflexivity is stored as a radio for German and Spanish (D31, D33) and French (`features/french.md`); verbs are stored without the reflexive pronoun (D8).
- **Pairs and ellipsis:** a translation row "weder … noch" is split by rule on lookup (`features/conjunctions-prepositions.md`, Q11).
- **Type-ahead:** the index uses `text_pattern_ops`, because the `en_US` collation cannot serve `LIKE 'co%'` with a plain B-tree.

## 3. Operations

The server steps (the Ekilex key, the backup script, loading each language file, the translation file, the checks) were all done on staging and production (confirmed by the user, 2026-11-02). To add a language, follow `guides/add-language.md` section 6; the reload commands are in the infrastructure guide, file 02.

## 4. Traps

- The Estonian e2e tests need the Ekilex stub; a dev backend on `:5001` makes Playwright reuse it, and the tests call the real service.
- A new part of speech or language needs selectors, an adapter in `registry.ts`, and an entry in the frontend `AUTOCOMPLETE_REGISTRY`.

## 5. Open items

- **Meaning key, rollout:** after the merge and deploy, run the backfill on staging, then on production (infrastructure guide 02, "The meaning keys of the words"). The local database was done on 2026-11-29.
- **Meaning key, strings:** no native speaker has reviewed the new Spanish, German, Estonian and French strings (`wordForm.sidebar.meaningLabel` and `meaningInferred`, and the `meaningChange` group of `wordRelated.json`).

Closed 2026-11-02 (confirmed by the user): the VPS checklist (section 14 of the research record). The idea "Browse all words" (Slice I) is idea I-2 in `backlog/deferred-ideas.md`.

## 6. Meaning key

A Word is one concept, so it stores one **meaning key**: the dictionary sense that it is. Later word-intake steps compare meanings, not only text (`plans/word-intake-roadmap.md`). English is only the hub of the dictionary data: the key does not make English a main language.

### Decisions

| ID | Decision | Rejected |
|---|---|---|
| M-1 | Columns on `words`: `meaning_lemma`, `meaning_sense` (may be `''`), `meaning_entry_order`, `meaning_sense_order`, `meaning_status`, `meaning_locked` (NOT NULL, default false). Index on (user, part of speech, lemma, sense). Check constraints: the status values; lemma, sense and status are all null or all set. | A table `word_meanings` (an extra join in each query); a jsonb column (poor for the step 2 SQL match). |
| M-2 | **The key is part of speech + `meaning_lemma` + `meaning_sense`.** The two orders are position hints only. 26 senses share their key with another sense of the same word; they count as one meaning. | A lexeme row id (rows are new after each reload); `SenseKey` numbers (a rebuild can change them). |
| M-3 | Statuses `chosen`, `inferred`, `inferred_tie`. A tie stores the main sense (dictionary order, then lemma, then label). Only "no match" stores no key. | No key on a tie (19% to 23% of words would have none). |
| M-4 | One inference, `inferMeanings` in `services/dictionary/meaning.ts`. The sense that matches the base forms of the most languages wins. Every path that stores or checks a key uses it. | One matcher for each write path. |
| M-5 | The base-form case names are in `lib/baseForms.ts` (`BASE_FORM_CASES`), apart from `KEY_CASES` (the cases that a saved translation must have). | `KEY_CASES` as base forms (it has gender fields). |
| M-6 | A key **fits** a word when its sense is one of the winners. The main-sense rule applies only to a word with no key. | "Fits = the first winner" (a valid choice in a tie would be replaced). |
| M-7 | `POST /api/words` takes an optional `meaning: { lemma, sense }`. It is stored as `chosen` only when the dictionary has it and it fits; else the inference. A wrong shape answers 400 "Invalid meaning". | Trusting the client. |
| M-8 | After `PUT /api/words/:id`: (1) a locked word does not change; (2) a stored key stays when the edit changed **no base form** (capital letters do not count) or the key still fits; (3) a word with no key gets the inferred one, with no question; (4) else the key stays and the answer carries `meaningProposal: { current, proposed or null }`. The user knows best if the meaning changed. | Changing a key silently; checking after each edit (a clue edit would ask, for about 1% of onboarding words). |
| M-9 | `PUT /api/words/:id/meaning`, `{ action: 'keep' or 'accept', lock }`, owner only (404 unknown word, 403 not the owner, 400 "Invalid meaning action"). `accept` infers again on the server: a stored key that fits stays; else the new sense is stored as `chosen`, or the key is cleared. `lock` sets `meaning_locked`. | A key from the client. |
| M-10 | Onboarding stores the pool sense (`sense_key`) as `chosen`, with the label that the dictionary has at that place now. A `manual` concept, or a place with no sense, is inferred. No fit check (see M-8). | The label column of `pool.tsv` (can be old). |
| M-11 | A clone copies the key, the hints and the status, not the lock. The demo template seed infers; the demo copy copies. | Inferring again on a clone (can lose a `chosen` key). |
| M-12 | Each word response has `meaning: { lemma, sense, status } or null`. A followed word shows the owner's meaning. `GET /api/words/simple` does not send it. | No status (the UI could not say "inferred"). |
| M-13 | Word sidebar: a read-only line "run (to move quickly on two feet)", with "inferred" for a status that is not `chosen`. It shows in view, edit and a "Start from a word" draft, and is hidden with no meaning. The dictionary text has `lang="en"`. | A change control; no line (commandment 7). |
| M-14 | A proposal opens a dialog: before and now, "Keep the old meaning", "Use the new meaning", "Do not ask again for this word". Closing it sends nothing, and the next edit that changes a base form asks again. | No question. |
| M-15 | `scripts/meaning/backfill.js`: no flag (fills words with no key and no lock; idempotent), `--dry-run`, `--check` (keys that the dictionary no longer has), `--repair` (infers those again; a locked word is only listed). Each mode stops while `lexeme_translations` is empty. An unknown argument stops the script. | No check after a reload. |
| M-18 | A paired conjunction is saved in two parts. The inference tries each spelling of the dictionary: `a … b`, `a ... b`, `a... b`, `a...b`, `a…b`. | Only `a … b` (most pair rows would not match); changing the data at load. |

### Behaviour that the code does not show at a glance

- A draft shows the picked sense, but the save checks it (M-7). If the user changes the draft so that it no longer fits, the saved word has the inferred meaning.
- A word that is typed by hand shows no meaning before the first save.
- The backfill and the repair write only while the condition still holds, so a save by a user during a run is kept.
- Each saved word costs a few more indexed queries. Onboarding and the script do them in batches.

### Traps

- A tie can store the wrong sense (about 23% of the local backfill were ties). The word matcher counts `inferred_tie` as no key (`word-intake.md`, DM-2).
- Two dictionary rows have a mark after the second part ("tanto... como..."); a pair does not match them.
- English verbs have no infinitive case: "I" stands for the base form, so "to be" ("am") does not match in English.
- A demo template that was seeded before migration `0035` has no keys until the backfill or `demo:template --reset`.
- The e2e dictionary fixture has German and Spanish verb lexemes, but the "run" concept has no German or Spanish lexeme rows: `meaning-key.spec.ts` types the required fields of its draft.
