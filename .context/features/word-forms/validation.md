# Word validation (mandatory fields)

## Summary

The server checks every translation that it writes. A word that misses a mandatory field, or that has an unknown part of speech, language, case name or radio value, is refused. The rules are the rules of the word form.

## Rules

| # | Rule |
|---|---|
| V-1 | `backend/lib/wordRules.ts` is the only check. `backend/lib/wordRulesData.json` holds its data: per part of speech and language, the real case names (the enums) and the mandatory fields (the form configs), with their conditions. |
| V-2 | Do not edit the data file by hand. `serverWordRules.test.ts` (frontend) fails when it differs from the form. After a change of a form config or a case enum, run `npm run test -w frontend -- serverWordRules -u`. |
| V-3 | A word needs two or more translations, each language once and each case name once. A mandatory field cannot be blank. Every English noun needs `singularEN`. |
| V-4 | `POST /api/words` and `PUT /api/words/:id` check every translation of the request and answer 400. An edit with no `translations` (a clue, a meaning) is not checked. |
| V-5 | Clone (a word or a tag) refuses the whole operation when one source word is invalid. |
| V-6 | Onboarding, the demo template seed and the demo copy use the same check. A stored demo template that is older than the rules stops the demo start until it is rebuilt with `--reset`. |
| V-7 | An edit deletes every stored case that it does not send. So the form sends back, unchanged, the stored cases that it has no field for (`casesWithoutField` in `TranslationCard.tsx`: the Spanish conditional and imperative). Clear drops them, and a change of the base form drops them (they are forms of the old word). |
| V-8 | `PUT /api/words/:id` takes an optional `languages`: the languages that the edit covers. A stored translation of another language is kept. The word page sends the account's languages, because it hides the others. Without the field, the edit covers every language (the table cell dialog sends all translations). |

Rejected: a smaller server list (`KEY_CASES`, removed) and a check of changed translations only.

## Fields that are optional on purpose

A field that the dictionary often cannot fill is not mandatory (decided 2026-12-01).

| ID | Rule | Rejected |
|---|---|---|
| RW-2 | A Spanish verb requires only the infinitive. The gerund and the participle are optional: the local dictionary had no gerund for 1,936 of 2,024 multi-word verbs ("querer decir"). A verb without one of them gives no exercise for that form. | Derive the gerund of a multi-word verb; the user types it. |
| RW-3 | An Estonian adjective requires only the positive. Ekilex has no comparative for some adjectives ("välismaine"). | Build it by rule (genitive + "m"); the user types it. |

Gate: `e2e/tests/relaxed-word-rules.spec.ts`.

## Not checked

The server does not check the text rules of the form: no digits, the infinitive endings, and the options of optional radios and selects (`../../backlog/deferred-ideas.md`, I-23).

## Open items

- Stored words that are older than the rules are not repaired. Their owner must fill the missing fields at the next edit, and others cannot clone them. List them in staging and production with `scripts/words/check.js` (infrastructure guide 02), then decide on a repair. Checked on 2026-12-01, before the release of RW-2 and RW-3: 0 of 14 words fail on staging and 0 of 217 on production.
