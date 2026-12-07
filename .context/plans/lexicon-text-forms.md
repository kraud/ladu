# Plan: word forms that a text needs (lexicon gaps)

Status: written 2026-12-07. Slice TF-1 is built (2026-12-07). TF-2 to TF-4 are not built. Step 4b of the word intake (paste a text) found the first gap.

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

**Overview for the user.** The dump is read for the missing forms. Each language gets new cases, and they are index-only.

- English (`selectors/en.ts`): `presentParticipleEN`, `pastParticipleEN` (tags `participle present`, `participle past`; TF-3).
- Spanish (`selectors/es.ts`): subjunctive present and imperfect, 6 persons each (`subjunctivePresent1sES` … ).
- French (`selectors/fr.ts`): conditional, subjunctive present, imperative, passé simple.
- German (`selectors/de.ts`): adjective declension (one case for each combination of case, gender, number and strength is **too many**: take the distinct forms, for example `declined1DE` … `declined6DE`; decide the naming in this slice and show it to the user), subjunctive I and II, imperative, present participle.
- `tests/lexiconLoad.test.js`, "migration 0040 gives the same rows as the load": it fails when a fixture has a new case, because the migration has a frozen list. Do not edit the migration; compare the two without the index-only cases (review 5).
- `FORM_CASES` and `INDEX_ONLY_CASES` get the new names; the five fixtures are made again; tests for each selector with a real entry of the dump (the same style as the existing selector tests).

### Slice TF-3: measure, then load

**Overview for the user.** The full lexicon is made again on the Mac and loaded into the local database. Numbers first, then the user decides.

- Run `ingest.ts` for en, es, fr, de, and `load.js` (local database).
- Report: the rows of `lexeme_forms` for each language before and after, the size of both tables, the time of the load, and the time of `extract` for a text of 5,000 characters.
- Report the sample of OP-3 (200 forms for each language, with the base forms found).
- Check in the browser: the text "starving" gives the verb "starve" in the list of base forms.

### Slice TF-4: release and docs

- No migration (OP-1). Load by hand, in this order: deploy to staging; load staging only (`lexicon_environments`); check it; load prod only after prod runs the same release. `lexicon.yml` loads both by default. A rollback to an older release after the load shows the new cases in the autofill, so load the old files again; keep a copy of them (a new file can have the same name). The release note says this. The runbook line goes into `.context/guides/infrastructure-guide/` where the lexicon load is written.
- Docs: `features/word-intake.md` ("the form index": which forms it holds), a short record in `archive/`; delete this plan (folder rules in `.context/README.md`).

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Major | G-1 to G-5 above. | In scope (user, 2026-12-07). |
| 2 | Major | G-6 (Estonian): 3 of 14 noun cases stored. | Not in this plan; idea I-29 with the cost questions. |
| 3 | Moderate | New cases reach the autofill and the stub filter. | TF-1 and TF-2: `INDEX_ONLY_CASES` (user decision TF-1). |
| 4 | Moderate | `ingest.ts` keeps an entry that has any case beyond the lemma copies. An index-only case would keep an almost empty entry: the autofill answers "found" and the library fallback does not run. | Fixed in TF-1 (`isFieldCase`). No unit test of `ingest.ts`; TF-3 compares the row counts of `lexemes`. |
| 5 | Moderate | The test of migration 0040 compares its frozen case list with the load. It will fail in TF-2. | Open, for TF-2 (see the slice). |
| 6 | Moderate | A file with the new cases, loaded into a release without TF-1 and TF-2: the autofill returns the new cases, the stub filter counts them and they are not indexed. `lexicon.yml` loads staging **and** prod by default. | Decided (user, 2026-12-07): load by hand, staging first, prod only after its deploy (TF-4). |
| 7 | Minor | The duplicate check of `ingest.ts` includes the index-only cases, so two homographs that differ only there stay two rows. The type-ahead shows them once. | Look at the row counts in TF-3. |

## Decisions log

| Date | Decision |
|---|---|
| 2026-12-07 | Scope: English, Spanish, French and German. Estonian is a backlog idea (I-29). |
| 2026-12-07 | One source (`lexemes.forms`), no change of the form fields. |
| 2026-12-07 | OP-1: no migration; load the lexicon by hand, staging first, prod only after prod has the release. |
