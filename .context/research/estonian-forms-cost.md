# The cost and the gain of indexing every Eesthetic form

Measured on 2026-12-08 for slice B1 of `.context/plans/word-intake-estonian-data.md` (idea I-29).

## Summary

- Indexing every form lowers the words "not found" in three texts from 54–65% to 36–44%.
- The cost is small: 304,000 more rows, about 43 MB more in the database, a load of 3 s (was 1 s). Text reading stays at 5 to 9 ms.
- Index **all** parallel forms of a cell ("majja" and "majasse"), not only the first.
- Some new words get a wrong first base form. The main causes are the frequency ranks and pronoun forms that are not stop words.

## 1. Method

- A scratch copy of the local lexicon (Postgres database `keelapp_b1`, deleted after the run). No app code changed.
- Eesthetic v1.0.5 has 79 cells and 452,885 forms. Today we index 7 noun cells and 15 verb cells, first form only.
- Trial files add every other form as an extra case key. `extractWords` ran on each load.
- Three texts of 3,000 characters (not in the repository):

| Text | Source |
|---|---|
| News | Three articles of err.ee, 2026-12-08 (ids 1610218255, 1610218258, 1610218511) |
| Story | A. H. Tammsaare, "Tõde ja õigus" I, chapter I (et.wikisource.org) |
| Discussion | "Vikipeedia:Üldine arutelu" (et.wikipedia.org), without the contents list and the dates |

## 2. Cost

| Measure | Today | First form of each cell | Every form |
|---|---|---|---|
| Estonian rows in `lexeme_forms` | 97,427 | 363,978 | 401,539 |
| `lexeme_forms` table with indexes (all languages) | 264 MB | 295 MB | 300 MB |
| `lexemes` table (all languages) | 325 MB | 329 MB | 330 MB |
| Lexicon file (gzip) | 528 KB | 1.5 MB | 1.7 MB |
| Load time | 1.0 s | 2.8 s | 3.0 s |
| Text reading time (`extract`) | 5–8 ms | 6–9 ms | 6–8 ms |

Sizes are after `VACUUM FULL`. Storing only the different values under numbered keys saves nothing in the database.

## 3. Gain

Different words of each text, without stop words and numbers.

| Text | Words | Not found today | Not found, every form |
|---|---|---|---|
| News | 230 | 129 (56%) | 83 (36%) |
| Story | 283 | 152 (54%) | 109 (39%) |
| Discussion | 213 | 138 (65%) | 94 (44%) |

"First form of each cell" gives almost the same numbers (one word less in one text), but it misses common forms such as "majasse".

## 4. Wrong base forms

In the whole index:

- 1,272 of 96,107 form keys had one base form and now have several (1.3%).
- 317 base forms of one word are now also a form of another word. In 96 of them the other word has the better rank.

In the texts, six words that were found before get another first base form: four worse ("alus", "alust" → "ala"; "lisas" → "lisa"; "väita" → "väitama"), two better ("otsas" → "ots"; "peetud" → "pidama"). If every new case is a "last choice" (`LAST_CHOICE_CASES`), none of them changes.

Among the about 130 newly found words, about 11 have a wrong first base form (not checked by a native speaker): "võiks" → "või" (butter), "peaks" → "pea" (head), "tuleks" → "tuli" (fire), "selles", "sellist" → "sell" (a chap), "kõrval" → "kõrv" (ear), "nimelt" → "nimi", "tasuks", "tingimata", "vaja", "viru".

Causes:

1. **Ranks.** `frequency_rank` comes from a list of spellings. "võima" has no rank, and the noun "või" gets the rank of "või" (or).
2. **Pronoun forms.** Pronouns are not in Eesthetic, and the stop list has no "selles", "sellist", "pole". 27 of the words still not found are forms of a pronoun or of "olema".
3. **No adjectives and adverbs** in Eesthetic, so another word takes the form.

A trial rank (the corpus count, in `frequency-et.txt`, of the forms that belong to one base form only) puts the right word first for "võiks", "peaks", "tuleks", "lisas", "väita", "otsas" and "peetud". It does not help "alus" (no form of its own).

## 5. Words still not found with every form

274 different words over the three texts.

| Kind | Words |
|---|---|
| Ekilex knows no base form (names, foreign words, rare spellings) | 63 |
| Ekilex knows a base form (`api/form/search`) | 211 |
| … of these: the base form is an Estonian word in our translations, not in Eesthetic | 88 |
| … of these: the base form is in neither | 121 |
| … of these: a negative form of "olema" | 2 |
| Written exactly as an Estonian word of our translations (could be indexed with no API call) | 46 |

The Ekilex answers came from one call for each of the 274 words, one call each second.

## 6. What B2 built (2026-12-08)

Every cell with every form, the new rank (`backend/lib/lexicon/estonian.ts`), the pronoun stop words. Scratch database, same three texts:

- 401,329 Estonian rows in `lexeme_forms`; load 3 s.
- Rows "not found" (without common words): news 75 of 200, story 98 of 235, discussion 82 of 171.
- "võiks", "peaks", "tuleks" give the verb first; "majas", "majja", "majasse" give "maja"; "läheks" gives "minema".
- Against the old index, the first base form of some words that were found before changed. By reading the sentences (not by a native speaker): now right "puudus", "lõid", "otsas", "ulatus", "tuli", "peetud", "muutus"; now wrong "tee", "soo", "raba", "alus"; "pea" right in one text and wrong in the other.
- Still wrong: "kõrval", "nimelt", "vaja" (adverbs and postpositions, which Eesthetic does not have).
