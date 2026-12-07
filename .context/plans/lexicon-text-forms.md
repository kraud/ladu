# Plan: word forms that a text needs (lexicon gaps)

Status: written 2026-12-07, not built. No code has been changed yet. Step 4b of the word intake (paste a text) found the first gap.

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
| OP-1 | Moderate | Does the change need a migration? `load.js` fills `lexeme_forms` again in the same transaction as `lexemes`, so a load of the new lexicon is enough. The comment in `formKeys.ts` says a change of `FORM_CASES` needs a migration; that is only true for the rows that exist **before** a load. | (a) **Recommended:** no migration; the release note says "load the lexicon after the deploy". Check the Ansible playbook for the lexicon load. (b) A migration that fills the new cases: not possible, the cases are not in the database yet. |
| OP-2 | Moderate | The size. `lexemes.forms` grows (Spanish verbs: about 40 cases now; the subjunctive adds about 12 more; German adjectives get about 40 cases each). | Measure in slice TF-3 (rows of `lexeme_forms`, size of `lexemes` and `lexeme_forms`, time of the load, time of `extract`). Stop and ask if a number grows more than 50%. |
| OP-3 | Moderate | A new form can be equal to a common word of another part of speech, so a wrong base form is offered (for example an English "-ing" form that is also a noun). | The order and the "ambiguous" select of `extract` already handle many base forms for one form. Check a sample of 200 forms for each language in TF-3; add nothing to the stop lists without the user. |
| OP-4 | Minor | The e2e database in CI uses the fixtures, so the fixtures must have the new cases. | Slice TF-2 updates the five fixtures (`ingest.ts <lang> --fixture`). |

## Slices

Each slice ends with something that runs, and one commit that the user makes.

### Slice TF-1: the cases that are index-only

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
- `FORM_CASES` and `INDEX_ONLY_CASES` get the new names; the five fixtures are made again; tests for each selector with a real entry of the dump (the same style as the existing selector tests).

### Slice TF-3: measure, then load

**Overview for the user.** The full lexicon is made again on the Mac and loaded into the local database. Numbers first, then the user decides.

- Run `ingest.ts` for en, es, fr, de, and `load.js` (local database).
- Report: the rows of `lexeme_forms` for each language before and after, the size of both tables, the time of the load, and the time of `extract` for a text of 5,000 characters.
- Report the sample of OP-3 (200 forms for each language, with the base forms found).
- Check in the browser: the text "starving" gives the verb "starve" in the list of base forms.

### Slice TF-4: release and docs

- Production: the lexicon load after the deploy (OP-1). The runbook line goes into `.context/guides/infrastructure-guide/` where the lexicon load is written.
- Docs: `features/word-intake.md` ("the form index": which forms it holds), a short record in `archive/`; delete this plan (folder rules in `.context/README.md`).

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Major | G-1 to G-5 above. | In scope (user, 2026-12-07). |
| 2 | Major | G-6 (Estonian): 3 of 14 noun cases stored. | Not in this plan; idea I-29 with the cost questions. |
| 3 | Moderate | New cases reach the autofill and the stub filter. | TF-1 and TF-2: `INDEX_ONLY_CASES` (user decision TF-1). |

## Decisions log

| Date | Decision |
|---|---|
| 2026-12-07 | Scope: English, Spanish, French and German. Estonian is a backlog idea (I-29). |
| 2026-12-07 | One source (`lexemes.forms`), no change of the form fields. |
