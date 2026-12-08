# Ekilex: terms, API and our attribution

Checked on 2026-12-08 for slice B0 of `.context/plans/word-intake-estonian-data.md`.

## Summary

- The licence (CC BY 4.0) lets us store the data and use it as source material of an app. Commercial use is allowed.
- We must keep a reference to the dictionary author, EKI and Ekilex with the app, and describe our changes.
- Neither the terms nor the API reference states a call limit or a rule about bulk fetching.
- The API lists all words of a dataset (`public_word`) and finds the base form of an inflected form (`form/search`).

## 1. The terms

Source: <https://ekilex.ee/termsofuse>, "Viimati muudetud 09.05.2022".

> Ekilexis olevate sõnakogude (sõnastike ja terminibaaside) tüüplitsents on Creative Commons BY 4.0, mis tähendab, et materjali on lubatud mistahes vajalikul moel esitada ja eri viisidel töödelda, näiteks liitsõnaraamatuks, õppematerjaliks, rakenduse või spelleri lähtematerjaliks. Kommertskasutust ei piirata, kuid ressursi kasutaja peab oma rakenduse juures säilitama viite sõnakogu autorile, Eesti Keele Instituudile ja selle sõnastiku- ja terminibaasisüsteemile Ekilex ning kirjeldama tehtud muudatusi.

In English: the standard licence of the dictionaries and term bases is CC BY 4.0. The material can be presented and processed in any necessary way, for example as source material for an app. Commercial use is not limited. The user of the resource must keep, with their app, a reference to the author of the dictionary, to EKI and to Ekilex, and must describe the changes made.

- "Standard licence": a dataset can have another licence. We use the dataset `eki` (EKI Combined Dictionary) for forms.
- The terms also give a target availability of 99%.

## 2. The API reference

Source: <https://ekilex.ee/api-reference.html> (it opens a Swagger page; the text is also at `https://ekilex.ee/v3/api-docs/1-public-endpoints`). Use cases: <https://github.com/keeleinstituut/ekilex_documentation/blob/main/docs/api/api-kasutusjuhtumid.md>.

| Question | Answer found |
|---|---|
| Key | One key for each account, sent in the header `ekilex-api-key`. A new key replaces the old one. |
| Call limit or quota | **Not stated.** No rate-limit header in a real answer. |
| Bulk fetching | **Not stated.** Use case 9 shows `GET api/public_word/{dataset}`: the list of all words of a dataset. |
| Storage and caching | **Not stated in the API reference.** The licence (section 1) allows storage and processing. Answers carry `cache-control: no-cache, no-store`; this looks like a server default, not a rule about data. |
| Support | <kasutajatugi@ekilex.ee> (the address in the API reference). |

Useful for later slices:

- `GET api/form/search/{form}` returns the base forms of an inflected form. Tested: "majas" → "maja"; "tunde" → "tund", "tunne". About 60 to 200 ms for each call.
- `GET api/meaning/search/{word}/{datasets}` limits a meaning search to datasets. Our `estonianEquivalents` (`backend/services/dictionary/eki.ts`) uses the search **without** this limit, so a word can come from a term base with another author.

## 3. Our attribution

`landing/credits.html` (linked in the footer of the landing site and in the Terms) names Sõnaveeb, Ekilex, EKI, Eesthetic and CC BY 4.0, and the Estonian frequency list.

Corrected on 2026-12-08 in slice B0: the item now describes our changes, names the Estonian translations (also from other datasets) and names the EKI Combined Dictionary.

Still open, by decision of the user (2026-12-08): the app (`app.ladu.com.ar`) has no direct link to the credits page. It links the Terms (`TermsNote`), and the Terms link the credits.

When a slice changes what we do with the data, check the "Changes by Ladu" sentence.

## 4. Baseline

Script: `backend/scripts/lexicon/measure-estonian-coverage.ts`. Local development database, 2026-12-08.

| Measure | Nouns | Verbs | Adjectives | Adverbs |
|---|---|---|---|---|
| English words of rank ≤ 5000 with a translation table: has an Estonian word | 68% (1615 / 2377) | 35% (391 / 1102) | 38% (304 / 791) | 37% (82 / 221) |
| Estonian words in the translations: has local forms | 23% (2603 / 11539) | 74% (834 / 1121) | 0% (0 / 1355) | 0% (0 / 275) |

Estonian lexemes: 10,551. Estonian rows in `lexeme_forms`: 97,427.

These are the numbers of the plan. One difference: the plan has 36% for verbs, the script gives 35% (35.5%).

## 5. Open questions and the email

The user sent an email on 2026-12-08, based on this draft. **No answer yet.**

To: kasutajatugi@ekilex.ee
Subject: Ekilex API: storing data and the call limit / Andmete salvestamine ja päringute piirang

> Tere
>
> Arendan Ladu (https://ladu.com.ar), mitmekeelset sõnavaraõppe rakendust. Kasutame Ekilexi API kaudu eesti sõnavorme ja tõlkevasteid (CC BY 4.0, viitega EKI-le ja Ekilexile).
>
> Nii oleme API-t seni kasutanud (alates 2026. aasta oktoobrist):
> - üksikpäringud siis, kui kasutaja lisab sõna: sõnavormid ja tõlkevasted (tavaliselt 1–3 päringut sõna kohta, vahemälu ei ole);
> - sõna, mille kasutaja salvestab, jääb koos vormidega meie andmebaasi;
> - mõnel korral pärisime skriptiga umbes 80 algajasõna vormid ja salvestasime need rakenduse stardisõnavarasse (fail on meie avalikus lähtekoodis).
>
> Suurem osa nimi- ja tegusõnade vorme tuleb meil Eestheticu andmestikust, mitte API-st.
>
> Tahaksin enne järgmist sammu üle küsida:
> 1. Kas tohime API vastuseid oma andmebaasi salvestada ja vahemällu panna?
> 2. Kas tohime ühekordselt pärida suurema hulga sõnu (suurusjärgus 15 000 sõna, sõnastikust `eki`)?
> 3. Kas API-l on päringute piirang? Millist kiirust te soovitate (päringuid sekundis)?
> 4. Kas selliseks korraks on parem viis, näiteks andmete väljavõte?
>
> Aitäh!

> Hello,
>
> I develop Ladu (https://ladu.com.ar), a vocabulary app for several languages. We use the Ekilex API for Estonian word forms and translations (CC BY 4.0, with credit to EKI and Ekilex).
>
> This is how we have used the API so far (since October 2026):
> - single calls when a user adds a word: word forms and translations (usually 1 to 3 calls for each word, no cache);
> - a word that a user saves stays in our database with its forms;
> - a few times, a script fetched the forms of about 80 beginner words, and we stored them in the starter vocabulary of the app (the file is in our public source code).
>
> Most of our noun and verb forms come from the Eesthetic dataset, not from the API.
>
> Before our next step, I would like to ask:
> 1. May we store and cache API answers in our own database?
> 2. May we fetch a larger set of words once (about 15,000 words from the dataset `eki`)?
> 3. Does the API have a call limit? Which rate do you recommend (calls for each second)?
> 4. Is there a better way for such a run, for example a data export?
>
> Thank you!
