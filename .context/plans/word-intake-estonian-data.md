# Plan: Better Estonian data for the word intake

Status: **Slice B0 done on 2026-12-08 (`.context/research/ekilex-api-terms.md`). Slice B1 done on 2026-12-08 (`.context/research/estonian-forms-cost.md`). Slice B2 done on 2026-12-08 (not loaded on staging or production). Slice B3a (the cache) done on 2026-12-08. Next: B3b, after the answer of Ekilex.** Starts after PR 4b (`word-intake-4b-paste-text`) is merged. Its own branch (name chosen by the user) and its own PRs. Idea I-29 of `.context/backlog/deferred-ideas.md` became this plan (slice B2).

Goal: a pasted Estonian text, and a run with Estonian as a target language, give good results. Today many Estonian words in a text are "not found", and many words get no Estonian translation or no Estonian forms.

Success:
- (a) We know what the Ekilex terms allow: bulk fetching, storing and caching, and the call limit. The app names its sources as the licence asks.
- (b) An inflected Estonian word in a text ("majas", "majja", "läheks") finds its base form.
- (c) The frequent words have Estonian translations and Estonian forms in our own database. Other Ekilex answers come from a cache after the first call.
- (d) The numbers of the baseline (below) are measured again at the end, and they are better.

## Baseline (local dictionary, measured by the user on 2026-12-08)

| Measure | Nouns | Verbs | Adjectives | Adverbs |
|---|---|---|---|---|
| Of the 5,000 most frequent English words: has an Estonian word | 68% | 36% | 38% | 37% |
| Of the Estonian words in the translations: has local forms | 23% | 74% | 0% | 0% |

Slice B0 writes the script that makes these numbers, so that B4 can measure again with the same method.

## Branches and PRs

| PR | Slices | What the user gets |
|---|---|---|
| B-research (docs only, can go with B0 and B1) | B0, B1 | The terms, the attribution gap, the cost of I-29, the baseline script. No change to the app, except the attribution if it is missing (OP-1). |
| B-forms | B2 | An Estonian text finds the base form of every noun case and verb mood that Eesthetic has. |
| B-ekilex | B3 | Stored Ekilex data for the frequent words, and a cache for the other words. Only if B0 allows it. |

The user makes all commits and branches. After each slice, give a suggested commit message with the attribution line of the session.

## How to work through this plan

- Read `CLAUDE.md`, `.context/guides/testing-policy.md`, `.context/features/word-intake.md` ("The forms of the index"), `.context/archive/2026-12-lexicon-text-forms.md` (the same work for EN, ES, FR, DE) and `backend/scripts/lexicon/README.md`.
- One slice at a time. Say the overview before you change a file. B0 and B1 only measure and write reports: they decide whether B2 and B3 run. After B1, report the results by severity and ask the user before B2.
- A load of the lexicon on staging or production is a step that the user does by hand (`.context/guides/infrastructure-guide/02-environments-and-databases.md`, "The files with the text forms").

## Concepts (plain language)

- **Ekilex.** The dictionary system of the Estonian Language Institute (EKI). Ladu asks its API for the forms of Estonian words and for Estonian translations, with our API key.
- **Eesthetic.** A file of about 10,500 frequent Estonian nouns and verbs with all their forms, built from Ekilex data (CC BY 4.0). `backend/scripts/lexicon/ingest-et.ts` reads it into our lexicon.
- **Index-only case.** A form that goes into the table `lexeme_forms`, so that a text finds its base form, but that the word form does not show (the rule of the text-forms work).
- **Harvest.** A script that asks the API once for a list of words and stores the answers, so that the app does not ask again for each user.
- **Cache.** A stored copy of an API answer with a date. The app uses the copy until it is too old.
- **Attribution.** CC BY 4.0 asks the user of the data to name the source, here the dictionary author, EKI and Ekilex.

## Facts (checked on 2026-12-08)

### Ekilex terms (ekilex.ee, "Kasutustingimused", last changed 2022-05-09)
- Item 10: the standard licence of the dictionaries and term bases is Creative Commons BY 4.0. Commercial use is not limited ("Kommertskasutust ei piirata"). The user must keep a reference to the author of the dictionary, to EKI and to Ekilex, and must describe the changes made.
- Not answered by the terms: bulk fetching, storing or caching, a rate limit or a quota for each key. The API reference (`https://ekilex.ee/api-reference.html`) is built with JavaScript, so a plain fetch could not read it. The GitHub wiki page `keeleinstituut/ekilex/wiki/Ekilex-API` answers 404.
- Item 7: the service has a target availability of 99%.
- Contact on ekilex.ee: eki@eki.ee.

### Our data
- `ingest-et.ts` reads Eesthetic v1.0.5. It maps 6 noun cells (nom, gen and part, singular and plural) and the short form (`SgAdt`) to cases, and only the indicative active of verbs (I-29). Eesthetic has 79 cells (28 noun, about 50 verb).
- The lexicon has 10,551 Estonian lexemes and 97,427 Estonian rows in `lexeme_forms` (I-29, 2026-12-07). It has no Estonian adjectives or adverbs.
- `services/dictionary/registry.ts:128-137`: Estonian nouns and verbs use the lexicon first, then Ekilex; adjectives, adverbs, conjunctions and prepositions use only Ekilex.
- `services/dictionary/eki.ts`: no cache; a 5 s timeout for each call; up to 3 homonyms (`MAX_HOMONYMS`) for each word.
- `ingest-et.ts` writes an `ATTRIBUTION` string into the lexicon file. B0 checks whether the app shows it to users.

## Slices

### Slice B0: The Ekilex terms, the attribution, and the baseline script

**Overview for the user (say this first).** Before we store any Ekilex data, we must know what the terms allow. This slice reads the API reference in a real browser, writes the answers down, and checks that the app names its sources. It also turns the baseline measure into a script. Explain CC BY 4.0 and attribution.

**Steps.**
1. Open `https://ekilex.ee/api-reference.html` with the Playwright MCP browser. Read the parts about keys, limits, bulk use and storage.
2. If the page does not answer bulk fetching, storing or the call limit: draft a short email to eki@eki.ee in English and Estonian. **The user sends it**, not Claude. B3 waits for the answer.
3. Check where the app names its data sources (an about page, the landing site, the footer). Report the result as an open point (OP-1).
4. A script `backend/scripts/lexicon/measure-estonian-coverage.ts`: the baseline table above, from the local database. Write its output into the research file.

**Output.** New `.context/research/ekilex-api-terms.md` (the terms, the quotes with links, the answers, the open questions, the email draft). The baseline numbers.

**Suggested commit message.**
```
Research: the Ekilex API terms (CC BY 4.0, commercial use allowed, attribution needed; bulk use, storage and the call limit) and a script that measures the Estonian coverage of the frequent words. Estonian data, slice B0.
```

### Slice B1: Measure the cost of I-29

**Overview for the user (say this first).** We index only 7 of the 28 noun cells and only the indicative of verbs. This slice measures what it costs to index every cell of Eesthetic, and what it gives, before we decide. Nothing goes to staging.

**Steps.**
1. A local trial: map every Eesthetic cell to an index-only case (as `lexicon-text-forms` did for the other languages), build the file, and load it into the local database.
2. Measure: rows of `lexeme_forms` for Estonian (now 97,427), size of the table, size of `lexemes.forms` for Estonian, the time of the load, the time of `extract` for a 3,000-character Estonian text.
3. Measure what it gives: three Estonian texts of about 3,000 characters (a news text, a story, a forum post). For each text: the part of the words in "Not in the dictionary" before and after.
4. Check the Eesthetic cells that give a wrong base form (a form of one word that is the base form of another word), as the "Haus → hausen" case in the text-forms work.

**Output.** New `.context/research/estonian-forms-cost.md`. Then report the results and ask the user whether B2 runs (OP-2).

**Suggested commit message.**
```
Research: the cost and the gain of indexing every Eesthetic cell (rows, size, load time, extract time, "not found" on three Estonian texts). Estonian data, slice B1.
```

### Slice B2: Index every Estonian noun case and verb mood (I-29; only if B1 is approved)

**Overview for the user (say this first).** An Estonian text now finds the base form of the inflected words. The new forms are index-only: the word form does not show them. They come with a load by hand, staging first.

**Files.**
1. `backend/scripts/lexicon/ingest-et.ts`: the new cells as index-only cases.
2. `backend/lib/lexicon/formKeys.ts`: the new Estonian keys in `FORM_CASES`; the test against the fixtures.
3. `scripts/lexicon/fixtures/lexicon-et-fixture.jsonl`: a few words with the new cells.
4. A test: an inflected form ("majas") gives the base form ("maja") in `resolve` and `extract`.

**Docs.** `features/word-intake.md`, "The forms of the index"; the infrastructure guide, "The files with the text forms" (the new Estonian file); remove I-29 from the deferred ideas (done when this plan was made).

**Suggested commit message.** Write it after the slice.

### Slice B3: Stored Ekilex data and a cache (only if B0 allows it)

**Overview for the user (say this first).** Ladu asks Ekilex once for the frequent words and stores the answers: the Estonian translations and the Estonian forms. Other words are cached after the first call. Explain harvest and cache. At the start, present OP-3, OP-4 and OP-5. This slice is large: split it into B3a (the cache) and B3b (the harvest) if the user agrees.

**B3a, the cache.**
- A table for Ekilex answers: the request path as the key, the JSON answer, the date. Reference data, skipped by the backup (as `lexeme_forms`).
- `get()` in `services/dictionary/eki.ts` reads the cache first. A failed call is not cached. The age limit comes from OP-4.
- Tests: a second call for the same word makes no HTTP call; an old entry makes a new call; a failure is not stored.

**B3b, the harvest.**
- A script that takes the frequent English words with no Estonian translation (the baseline gaps) and the Estonian words with no local forms, asks Ekilex once, at a slow rate, and writes a lexicon file. The load then puts the forms into `lexemes` and `lexeme_forms`, so adjectives and adverbs get local forms too.
- `registry.ts`: Estonian adjectives and adverbs use the lexicon first, then Ekilex (as nouns and verbs).
- Where the harvested translations go: OP-5.

**Docs.** `features/` (the Estonian data sources), the infrastructure guide (the cache table, the harvest file and its load), the attribution.

### Slice B4: Measure again, e2e, close

**Overview for the user (say this first).** We run the baseline script again and compare. The e2e walks a short Estonian text. Then the docs and the archive record.

**Steps.** The baseline script; the e2e spec is done (2026-12-08, before the B3b answer): `e2e/tests/paste-text-estonian.spec.ts`, two case forms of a seeded noun give one saved word (its forms are local, so it needs no Ekilex stub); the record `.context/archive/2027-xx-word-intake-estonian-data.md`; delete this plan.

## Open points

| # | Severity | Closes in | Gap | Options (recommended first) |
|---|---|---|---|---|
| OP-1 | Closed | B0 | The credits page already named EKI, Ekilex and Eesthetic. It did not describe our changes. | Page text corrected in B0. No link inside the app (RL-1). |
| OP-2 | Closed | B1 | Whether B2 runs. | Yes, with a new rank (2026-12-08). |
| OP-3 | Major | B0 / B3 | The terms do not say whether bulk fetching and storage are allowed, and there is no known call limit. | (a) **Recommended:** B3 waits for a written answer from EKI (or a clear sentence in the API reference). (b) Build only the cache (B3a), with a slow rate, and wait for the harvest. |
| OP-4 | Closed (90 days, only the read fields; 2026-12-08) | B3 | The age limit of a cached answer. | (a) **Recommended:** 90 days; the frequent words come from the harvest file and do not expire. (b) 30 days. (c) No limit. |
| OP-5 | Moderate | B3 | Where harvested Estonian translations go. Our lexicon senses come from Wiktionary; an Ekilex translation is another source. | (a) **Recommended:** a separate source in the lexicon file, marked as Ekilex, so the translate route can say where a word comes from (as `ekilex` in the answer today). (b) Mix them into the senses. |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| RL-1 | Moderate | The credits page did not describe our changes, the Ekilex translations or the dictionary name; the app has no direct link to it. | The user chose: correct the page text only (2026-12-08). |
| RL-2 | Major | No stated call limit or bulk rule (OP-3). The licence does allow storage. | The user sent the email on 2026-12-08. B3b waits for the answer. |
| RL-3 | Minor | `estonianEquivalents` searches all Ekilex datasets (`services/dictionary/eki.ts`). | B3: limit to `eki`, after a measure of what we lose. |
| RL-4 | Note | `api/form/search/{form}` gives the base form of an inflected word. | Look at it after the B1 numbers. |
| RL-5 | Moderate | B1: many cells have parallel forms ("majja", "majasse"); the plan maps one form for each cell. | B2 indexes every form. |
| RL-6 | Moderate | B1: some words get a wrong first base form ("võiks" → "või"), from the spelling ranks. | The user chose a new rank (`lib/lexicon/estonian.ts`), 2026-12-08. |
| RL-7 | Moderate | B1: pronoun forms and "pole" are not Estonian stop words ("selles" → "sell"). | The user approved every pronoun form, 2026-12-08. |
| RL-9 | Major | B2 found: 100 Estonian lexemes had "#DEF#" as plural forms, so Add word filled the fields with it; two starter words had it. | Fixed in the ingest and in `pool-forms.json`. Saved words: migration `0043` deletes those forms and their practice stats in each environment at the deploy. |
| RL-8 | Minor | B1: Estonian words of the translations are not in the form index. | B3, with the data of the adjectives and adverbs. |

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| ED-1 | 2026-12-08 | Part B is its own plan, after PR 4b. Research first (B0, B1); B2 and B3 run only after the user approves the results. | One plan with the limits. |
