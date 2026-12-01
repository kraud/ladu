# Plan: Relaxed word rules and the "Non-gradable" fill of autocomplete

Status: **decided on 2026-12-01. Not built.** It gets its own branch, after PR 2a of word intake
step 2. Before a file changes, write the slices and close the open points.

Goal: autocomplete does not leave a mandatory field empty because the dictionary has no data.

## Why

Checked on 2026-12-01 in the running app, with `GET /api/dictionary/...` and `POST /api/dictionary/draft`:

- An adverb with no degree data comes back with no "gradable" value ("not", "now", "ahora", "nüüd").
- A Spanish multi-word verb comes back with no gerund ("querer decir", "dar la talla"). In the local
  dictionary, 1,936 of 2,024 Spanish multi-word verbs have no gerund (2,015 of all 10,908 verbs).
- An Estonian adjective with no comparison relation comes back with no comparative ("välismaine",
  "kahekordne"). How often this happens is not measured.

## Decisions

| # | Decision | Rejected |
|---|---|---|
| RW-1 | Autocomplete fills "Non-gradable" for an adverb with no comparative and no superlative. The user can change it. This replaces decision Q2 and finding 2 of `../features/adverb-gradability.md` ("No language fills Non-gradable"). | Keep the empty radio (the recommended option). |
| RW-2 | A Spanish verb requires only the infinitive: the gerund and the participle become optional. | Derive the gerund of a multi-word verb; type it by hand. |
| RW-3 | The Estonian adjective comparative (`keskvorreEE`) becomes optional. | Build it by rule (genitive + "m"); type it by hand. |

## Facts from the code (checked on 2026-12-01)

- Required today: Spanish verb `infinitiveNonFiniteSimpleES`, `gerundNonFiniteSimpleES`,
  `participleNonFiniteSimpleES`; Estonian adjective `algvorreEE`, `keskvorreEE`.
- The form is the source: `frontend/src/features/words/form-engine/configs/verbs.ts` (`requiredTextField`
  for the gerund and the participle), `configs/adjectives.ts:134` (`degreeField(..., true, ...)`).
  Then `npm run test -w frontend -- serverWordRules -u` rebuilds `backend/lib/wordRulesData.json`
  (`../features/word-forms/validation.md`, V-2).
- "Gradable only" rules: `backend/lib/lexicon/selectors/en.ts:102` (and the ES, DE and FR selectors),
  `backend/services/dictionary/eki.ts:179`.
- The Estonian superlative box "kõige" derives from the comparative (`configs/adjectives.ts:137`).
- Docs to change: `adverb-gradability.md` (Q2, section 2, finding 2), `validation.md`,
  `word-forms/forms-adjectives-adverbs.md`, the verb form specs, and `autocomplete.md`.

## Open points

| # | Gap | Recommended |
|---|---|---|
| O-1 | Does RW-1 apply to all five languages? | Yes: the question that the user answered was about autocomplete in general. |
| O-2 | An Estonian adjective with no comparative: what does the "kõige" box show? | The box is not available until the comparative has a value. |
| O-3 | Must the Practice exercises and the tables handle the new empty fields? | Check `services/exercises/catalogue.ts` first; an empty case must give no exercise. |

## Effect on stored words

In the local dev database on 2026-12-01, 10 of the 29 remaining problems of `npm run words:check` are
these three fields. Count staging and production before the release.
