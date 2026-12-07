# Plan: word forms that a text needs (lexicon gaps)

Status: written 2026-12-07. Slices TF-1 and TF-2 are built (2026-12-07). TF-3 is measured (2026-12-07), decided in review 12 and 13. Slice TF-3b (order of the base forms) is built (2026-12-07). TF-4 is not built. Step 4b of the word intake (paste a text) found the first gap.

Goal: a word in a pasted text finds its base form. Today "starving" does not find the verb "starve", because the lexicon has no "-ing" form of English verbs. The same type of gap is in Spanish, French and German.

## Facts (checked 2026-12-07)

- The form index `lexeme_forms` (form → base form) is built from `lexemes.forms`, case by case (`backend/lib/lexicon/formKeys.ts`, `FORM_CASES`). A form that no case holds is never found.
- The cases of `lexemes.forms` come from the selectors in `backend/lib/lexicon/selectors/{en,es,de,fr}.ts`. English, Spanish, German and French read the Wiktionary dump (`.data/kaikki-<lang>.jsonl`, local); Estonian reads Eesthetic (`ingest-et.ts`).
- The dump **has** the missing forms. Example, English "starve": `starving` (tags `participle present`), `starved` (`participle past`). The selectors do not read them.
- `lexemes.forms` is also read by the autofill of the word form (`services/dictionary/lexicon.ts:63`, `toCases`) and by the stub filter (`fullEntries`, `filled`, `lexicon.ts:21` to `:32`). A new case reaches both.
- Today English "starving" is in the index only as its own base form (adjective, noun), so the extract step never offers the verb.

### The gaps (by language, with what the dump has)

| # | Severity | Language | Missing | In text | Dump has it |
|---|---|---|---|---|---|
| G-1 | Major | English verbs | present participle ("-ing"), past participle ("eaten", "broken") | Very common | Yes (`participle present`, `participle past`) |
| G-2 | Major | Spanish verbs | the whole subjunctive (present, imperfect) | Very common (tenga, sea, hable) | Yes |
| G-3 | Major | French verbs | conditional, subjunctive, imperative, passé simple | Common (serait, que je sois, parlons) | Yes (`conditional`, `subjunctive`, `imperative`, `historic indicative past`) |
| G-4 | Major | German adjectives | the declined forms (schöne, schönen, schönem, schöner, schönes) | Very common | Yes (about 177 forms for each adjective) |
| G-5 | Moderate | German verbs | subjunctive I and II (wäre, könnte), imperative (geh), present participle (gehend) | Common | Yes |
| G-6 | Moderate | Estonian nouns and verbs | 11 of 14 noun cases (illative, inessive, elative and more); conditional, imperative, quotative, participles of verbs | Very common | Yes, in Eesthetic (28 noun cells) |
| — | Fine | French verbs | present and past participle | — | Stored (`presentParticipleFR`, `pastParticipleFR`) |
| — | Fine | Spanish verbs | gerund, participle, imperative, conditional | — | Stored |
| — | Fine | Nouns of EN, ES, FR, DE | plural, cases | — | Stored |

G-6 is **not in this plan** (user decision, 2026-12-07): see the backlog idea I-29. The cost must be measured first.

## Decisions

- **TF-1 (user, 2026-12-07).** One source: the new forms go into `lexemes.forms`, as new cases. The fields of the word form do **not** change: no new field, and the autofill and the stub filter ignore the new cases.
- **TF-2.** A list `INDEX_ONLY_CASES` in `formKeys.ts`. `toCases` (autofill) and `filled` (stub filter) skip a case of this list. `FORM_CASES` holds them too, so the index uses them. A test checks that every case of `INDEX_ONLY_CASES` is in `FORM_CASES`, and that no field of the form engine has one of these names.
- **TF-3.** A form that is archaic, obsolete, dialectal, nonstandard, alternative or misspelled (Wiktionary tags) is not taken ("eateth", "starven"). A `multiword-construction` and a `combined-form` (Spanish clitics: "hablarlo") are not taken. A value with white space is not indexed anyway (PT-12).
- **TF-4.** Only one form for each case is kept (the first, as for the other cases, decision D19).

## Open points

| # | Severity | Gap | Options (recommended first) |
|---|---|---|---|
| OP-1 | Closed | Does the change need a migration? No: `load.js` fills `lexeme_forms` again in the same transaction as `lexemes`. | **Decided (user, 2026-12-07):** no migration; load by hand, in order (slice TF-4). |
| OP-2 | Moderate | The size. `lexemes.forms` grows (Spanish verbs: about 40 cases now; the subjunctive adds about 12 more; German adjectives get about 40 cases each). | Measure in slice TF-3 (rows of `lexeme_forms`, size of `lexemes` and `lexeme_forms`, time of the load, time of `extract`). Stop and ask if a number grows more than 50%. |
| OP-3 | Moderate | A new form can be equal to a common word of another part of speech, so a wrong base form is offered (for example an English "-ing" form that is also a noun). | The order and the "ambiguous" select of `extract` already handle many base forms for one form. Check a sample of 200 forms for each language in TF-3; add nothing to the stop lists without the user. |
| OP-4 | Minor | The e2e database in CI uses the fixtures, so the fixtures must have the new cases. | Slice TF-2 updates the five fixtures (`ingest.ts <lang> --fixture`). |

## Slices

Each slice ends with something that runs, and one commit that the user makes.

### Slice TF-1: the cases that are index-only

**Done 2026-12-07.** The rule is `isFieldCase` in `formKeys.ts`. The autofill, the stub filter and the "nothing beyond the lemma" skip of `ingest.ts` use it. The list is empty.

**Overview for the user.** This slice adds the rule "this case is for the text index only". Nothing changes for a user yet.

- `backend/lib/lexicon/formKeys.ts`: add `INDEX_ONLY_CASES` (empty at first) and the rule that it is a part of `FORM_CASES`.
- `backend/services/dictionary/lexicon.ts`: `toCases` call and `filled` skip these cases.
- Tests: `tests/unit/lexiconFormKeys.test.js` (every index-only case is a form case); a lexicon test (a row with an index-only case: the autofill does not show it, the stub filter does not count it).

### Slice TF-2: the selectors

**Done 2026-12-07.** 77 index-only cases (`INDEX_ONLY_CASES` in `formKeys.ts`; `FORM_CASES` includes them). Fixtures of EN, ES, FR and DE made again; the Estonian one does not change.

- English: `presentParticipleEN`, `pastParticipleEN`.
- Spanish: present subjunctive and both imperfect subjunctives (`-ra`, `-se`), 5 persons each (the ustedes slot equals 3pl); `…VosotrosES` for each tense and the imperative.
- French: conditional, present subjunctive, imperative, passé simple.
- German verbs: subjunctive I and II, imperative, present participle.
- German adjectives: `<degree>Ending<E|Er|Es|Em|En>DE`, one strong form for each ending.
- Not taken: forms that Wiktionary tags `rare` (many subjunctive II forms, "anriefe", "wüsche"), as for all other cases. A separable imperative ("ruf an") has a space and is not indexed.

### Slice TF-3: measure, then load

**Overview for the user.** The full lexicon is made again on the Mac and loaded into the local database. Numbers first, then the user decides.

- Run `ingest.ts` for en, es, fr, de, and `load.js` (local database).
- Report: the rows of `lexeme_forms` for each language before and after, the size of both tables, the time of the load, and the time of `extract` for a text of 5,000 characters.
- Report the sample of OP-3 (200 forms for each language, with the base forms found).
- Check in the browser: the text "starving" gives the verb "starve" in the list of base forms.

**Results (2026-12-07, local database, `VACUUM FULL` before each measure).** The files from before the change are in `backend/scripts/lexicon/.data/out-before-text-forms/`. The sample (200 new forms per language) is `.data/tf3-sample-new-forms.txt`.

| | EN | ES | FR | DE |
|---|---|---|---|---|
| Rows of `lexeme_forms` before | 827,728 | 437,830 | 279,077 | 256,647 |
| After | 869,651 | 595,490 | 360,154 | 408,166 |
| Growth | +5% | +36% | +29% | **+59%** |
| `lexemes` rows | +4 | 0 | 0 | +7 |
| Load time, seconds | 25.6 → 25.7 | 6.5 → 7.6 | 4.7 → 5.5 | 6.1 → 6.3 |
| `extract`, 5,000 characters, ms | 132 → 135 | 31 → 31 | 25 → 24 | 31 → 31 |
| Top 5,000 words with no base form | 294 → 284 | 791 → 724 | 799 → 716 | 956 → 727 |
| Top 5,000: the first base form changed | 291 | 34 | 20 | 141 |

- `lexeme_forms`: 221 MB → 273 MB (+24%). `lexemes`: 341 MB → 341 MB (Postgres compresses the longer rows).
- No row of the old index is lost.
- Of the 117,648 new German adjective rows, 51,293 come from the comparative and superlative endings only.
- Browser: "starving" gives "starve" (default, with a select).

### Slice TF-3b: the order of the base forms

**Done 2026-12-07.** Comes before TF-4 (review 13).

- **Rule:** a base form that a word reaches only through an imperative, a subjunctive or the French passé simple (`LAST_CHOICE_CASES`) goes after the other base forms. It stays in the list. English has no such case.
- Migration `0041` adds `lexeme_forms.last_choice` (default false); the lexicon load fills it. So the rule works only after a load (TF-4).
- `extract` and `resolve` sort by it. In `resolve`, such a form also does not move a German noun after the verb (lower case "haus").
- A participle that Wiktionary marks `suppletive` is not taken ("able" for "can"; the only one in the dump).
- Local load: `lexeme_forms` 277 MB; extract times as in TF-3. "Haus", "tardes", "but", "able" give the expected first choice.

### Slice TF-4: release and docs

- No data migration (OP-1); migration `0041` (TF-3b) runs with the deploy. Load by hand, in this order: deploy to staging; load staging only (`lexicon_environments`); check it; load prod only after prod runs the same release. `lexicon.yml` loads both by default. A rollback to an older release after the load shows the new cases in the autofill, so load the old files again; keep a copy of them (a new file can have the same name). The release note says this. The runbook line goes into `.context/guides/infrastructure-guide/` where the lexicon load is written.
- Docs: `features/word-intake.md` ("the form index": which forms it holds), a short record in `archive/`; delete this plan (folder rules in `.context/README.md`).

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Major | G-1 to G-5 above. | In scope (user, 2026-12-07). |
| 2 | Major | G-6 (Estonian): 3 of 14 noun cases stored. | Not in this plan; idea I-29 with the cost questions. |
| 3 | Moderate | New cases reach the autofill and the stub filter. | TF-1 and TF-2: `INDEX_ONLY_CASES` (user decision TF-1). |
| 4 | Moderate | `ingest.ts` keeps an entry that has any case beyond the lemma copies. An index-only case would keep an almost empty entry: the autofill answers "found" and the library fallback does not run. | Fixed in TF-1 (`isFieldCase`). No unit test of `ingest.ts`; TF-3 compares the row counts of `lexemes`. |
| 5 | Moderate | The test of migration 0040 compares its frozen case list with the load. It will fail in TF-2. | Fixed in TF-2: the test removes the index-only cases before it compares. The migration is not changed. |
| 6 | Moderate | A file with the new cases, loaded into a release without TF-1 and TF-2: the autofill returns the new cases, the stub filter counts them and they are not indexed. `lexicon.yml` loads staging **and** prod by default. | Decided (user, 2026-12-07): load by hand, staging first, prod only after its deploy (TF-4). |
| 7 | Minor | The duplicate check of `ingest.ts` includes the index-only cases, so two homographs that differ only there stay two rows. The type-ahead shows them once. | Look at the row counts in TF-3. |
| 8 | Moderate | Spanish vosotros forms were in no case (the field cases use ustedes). | In scope (user, 2026-12-07): index-only `…VosotrosES` cases. |
| 9 | Minor | Spanish has two imperfect subjunctives. | Both (user, 2026-12-07). |
| 10 | Minor | The plan expected about 40 German adjective cases with numbered names. 15 are enough. | Names by ending (user, 2026-12-07). |
| 11 | Minor | The inflected past participle of a verb ("allée", "venus", "habladas") is in no case. | Not in this plan; look at it in the TF-3 sample. |
| 12 | Moderate | German rows grow 59%, over the 50% limit of OP-2. | Decided (user, 2026-12-07): keep all adjective endings. |
| 13 | Moderate | OP-3: the first base form of a common word can now be wrong. The order is by the rank of the base form, and the UI takes the first one. Examples: "Haus" → "hausen", "Spiel" → "spielen", "nombres" → "nombrar", "tardes" → "tardar", "but" → "boire". Others improve ("going" → "go", "würde" → "werden"). | Decided (user, 2026-12-07): fix before the release, slice TF-3b. The user sees the rule first. |
| 14 | Minor | "able" → "can" is the first choice: Wiktionary lists "able" as a participle of the modal "can". | Fixed in TF-3b (user, 2026-12-07): a `suppletive` participle is not taken. |

## Decisions log

| Date | Decision |
|---|---|
| 2026-12-07 | Scope: English, Spanish, French and German. Estonian is a backlog idea (I-29). |
| 2026-12-07 | One source (`lexemes.forms`), no change of the form fields. |
| 2026-12-07 | OP-1: no migration; load the lexicon by hand, staging first, prod only after prod has the release. |
| 2026-12-07 | German adjective cases named by ending; Spanish vosotros and `-se` forms are indexed. |
| 2026-12-07 | Keep all German adjective endings (+59% German rows). Fix the order of the base forms before the release. |
| 2026-12-07 | TF-3b: the last-choice rule and the "able" fix. |
