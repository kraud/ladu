# Plan: Relaxed word rules and the "Non-gradable" fill of autocomplete

Status: **decided on 2026-12-01. Slices written and open points closed on 2026-12-01. Slices 1 and 2 built on 2026-12-01.**
Branch: `relaxed-word-rules`.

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
| RW-4 | RW-1 applies to all five languages (was O-1). | Only English and Estonian. |
| RW-5 | The "Non-gradable" default fills only an empty radio, and only when no degree field has text and the periphrastic box is off. A choice of the user stays. All other autocomplete fields keep the overwrite behaviour. | Overwrite, as the other fields do. |
| RW-6 | The default is added at lookup time (`services/dictionary/registry.ts`), in one place for all languages. The selectors and the loaded dictionary data do not change. | Change the selectors (needs a new load of each language in each environment). |
| RW-7 | An Estonian adjective with the "kõige" box on and no comparative shows an empty superlative field with the short hint "+ comparative" (`wordForm.adjective.plusComparative`) (was O-2). The longer French hint was cut off in the narrow field. The Estonian adverb does not change. | Disable the box (needs a new rule type in the form engine); keep "kõige …". |

### Data for RW-4

Adverbs in the local dictionary with no degree data on 2026-12-01: English 51.7%, Spanish 99.9%,
German 99.4%, French 100%. Estonian is not measured (online dictionary). So "Non-gradable" is often
wrong for a gradable adverb ("rápidamente", "schnell", "vite"). The user accepted this and corrects it.

## Slices

### Slice 1: optional fields (RW-2, RW-3, RW-7). Built 2026-12-01

- `frontend/.../form-engine/configs/verbs.ts`: the Spanish gerund and participle are optional text fields.
- `configs/adjectives.ts`: `keskvorreEE` is optional; the `ulivorre` derivation gets `emptyPlaceholderKey`.
- Rebuild the server rules: `npm run test -w frontend -- serverWordRules -u`.
- Remove error strings that no code uses after the change.
- Tests: the form saves a Spanish verb with the infinitive only, and an Estonian adjective with no
  comparative; the server accepts both; a Spanish verb with no gerund gives no gerund exercise.
- Check the tables with the empty fields in the app.
- Documents: `validation.md`, `forms-verbs.md`, `forms-adjectives-adverbs.md`.

### Slice 2: the "Non-gradable" fill (RW-1, RW-4, RW-5, RW-6). Built 2026-12-01

- `services/dictionary/registry.ts`: a found adverb with no `gradable<XX>` case gets "Non-gradable".
- `AutocompleteRow.tsx` (`applyLookup` and the "values applied" check): the rule of RW-5. When the
  rule blocks the value, the card does not offer it again.
- Tests: the lookup per source (lexicon and Ekilex), a miss stays empty, and the fill rule.
- Documents: `adverb-gradability.md` (Q2, section 2, finding 2), `forms-adjectives-adverbs.md`, and
  `autocomplete.md` (the fill rule says "only empty fields", but the button overwrites).

### Slice 3: close

- One Playwright journey, then the full `npm run test:e2e`.
- Archive record; move the lasting rules into `features/`; update `.context/README.md`.

## Facts from the code (checked on 2026-12-01)

- Required today: Spanish verb `infinitiveNonFiniteSimpleES`, `gerundNonFiniteSimpleES`,
  `participleNonFiniteSimpleES`; Estonian adjective `algvorreEE`, `keskvorreEE`.
- The form is the source: `configs/verbs.ts` (`requiredTextField`), `configs/adjectives.ts`
  (`degreeField(..., true, ...)`). `backend/lib/wordRulesData.json` is built from it
  (`../features/word-forms/validation.md`, V-2).
- "Gradable only" rules: the EN, ES, DE and FR selectors in `backend/lib/lexicon/selectors/` and
  `backend/services/dictionary/eki.ts`. The selectors run at ingest (`scripts/lexicon/ingest.ts`).
- `applyLookup` overwrites each field that the lookup has a value for. A save drops hidden fields.
- Exercises skip a missing form (`services/exercises/generate.ts`). Adjectives have no exercises.
- The Estonian superlative box "kõige" derives from the comparative.
- `scripts/onboarding/pool-overrides.json` has values for these fields. They stay (good data).

## Effect on stored words

In the local dev database on 2026-12-01, 10 of the 29 remaining problems of `npm run words:check` are
these three fields. Count staging and production before the release.

## Review log (2026-12-01)

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Major | The autocomplete button overwrites fields. With RW-1 it can change "Gradable" to "Non-gradable", and the save then deletes the typed degrees. | RW-5. |
| 2 | Moderate | A change of the selectors has no effect before the dictionary is loaded again. | RW-6. |
| 3 | Minor | `autocomplete.md` says that autocomplete fills only empty fields. | Correct it in slice 2. |
| O-1 | Open point | Languages of RW-1. | RW-4. |
| O-2 | Open point | The "kõige" box with no comparative. | RW-7. |
| O-3 | Open point | Practice and tables with empty fields. | Exercises need no code change; test and table check in slice 1. |
