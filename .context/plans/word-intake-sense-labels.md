# Plan: no slang or vulgar sense as the first choice of the word intake

Status: **in progress** (slices 1 to 3 built 2026-12-05). It was backlog idea I-27. "Paste a list" is in production, so the fault is live.

Branch: `word-intake-sense-labels`. One PR (4 slices). This is a fix inside step 3, not a roadmap step.

## Fault

For a pasted German list, "Gurke" preselects the English "lemon" (sense "defective item": French "chiotte", German "Krücke"), not "cucumber".

The order of the senses comes from `senseSortKey` (`backend/services/dictionary/translate.ts:71`, PL-19 of `../features/word-intake.md`, `../research/word-intake-sense-order.md`).

## What the checks found (2026-12-05)

1. **"Gurke" in `lexeme_translations`** (local full lexicon):

   | English | Entry | Sense order | Label | English rank | Rule D weight |
   |---|---|---|---|---|---|
   | lemon | 0 | 2 | defective item | 3885 | 3885 × 3 = **11655** |
   | cucumber | 0 | 0 | plant | 12880 | 12880 × 1 = 12880 |
   | cucumber | 0 | 1 | edible fruit | 12880 | 12880 × 2 = 25760 |

   Rule D works as designed. The lemon sense wins by 10% because "lemon" is a more frequent English word. No label is used.

2. **Labels in the import.** The import keeps the Wiktionary tags of the **target word** (`lexeme_translations.tags`, for example `["feminine"]`). It does **not** keep the tags of the **English sense**. In Wiktionary, the lemon sense "A defective or inadequate item or individual" has the tags `slang`, `countable`. The extracted file (`kaikki-en.jsonl`, `scripts/lexicon/extract.ts`) keeps the sense tags and the first gloss.
   The problem: a translation table has a label ("defective item") but **no link** to its sense. The link must be found from the words that the label and the gloss share ("defective", "item").

3. **How often a marked sense is the first choice.** Same sample as the research file: 200 frequent words per language, rule D. A table label is linked to the sense with the most shared words (87% of all labels get a link).

   | Labels that count | German | Spanish | French | Estonian |
   |---|---|---|---|---|
   | slang, vulgar, derogatory, offensive, slur | 2 (1.0%) | 3 (1.5%) | 3 (1.5%) | 1 (0.5%) |
   | the above + informal, colloquial, figuratively, archaic, obsolete, rare, … | 21 (10.5%) | 7 (3.5%) | 18 (9.0%) | 4 (2.0%) |

   - With the narrow set, every sampled change is better: basura crap → trash, imbécil asshole → imbecile, herbe pot → grass, bite dick → penis, connard dick → jackass, verdammt goddamn → damned.
   - The wide set punishes correct informal pairs: Papa → dad and Oma → grandma are "informal" and correct. The English tag tells the register of the English word, not whether the meaning is right.
   - Link quality: 30 random links to a slang/vulgar sense (10 for each score band) were all correct. 2084 of 108 820 linked labels go to a sense with a narrow-set tag.
   - "To confirm" (PL-15): the new order changes the mark of at most 3 of 200 words per language. PL-15 does not change. "Gurke" becomes "To confirm", which is correct: lemon is a real (rare) choice.

4. **Decisions of the user (2026-12-05):** see SL-1 to SL-4 in the decisions log.

## New concepts (plain language)

- **Sense tag:** a short label that Wiktionary puts on one meaning of a word, for example `slang`, `vulgar`, `countable`, `archaic`. It tells how or where people use the word in that meaning.
- **Translation table and its label:** on an English Wiktionary page, the translations are in tables. Each table has a short label ("defective item"). The table is not linked to a numbered meaning; only the text of the label shows which meaning it is.
- **Linking by shared words:** to find the meaning of a table, Ladu compares the words of the label with the words of each gloss (the definition text) and takes the gloss that shares the most words. Small words ("a", "of", "the") do not count.
- **Translation file format version:** the translation file starts with a header line (`"format": "ladu-translations/1"`). A new field in the rows gets a new version (`/2`), so the loader knows what to expect. The loader reads both versions.

## The rule (SL-1, SL-2)

A sense is **marked** when its English sense has one of these tags: `slang`, `vulgar`, `derogatory`, `offensive`, `slur`.

The sort key becomes: **marked (0 or 1)**, own word order, rule D weight, entry, sense. So a marked sense goes after every unmarked sense. When all senses are marked ("Wichser"), the order does not change.

- It applies to both callers of `senseSortKey`: intake `resolve` and `translate()` (SL-4). "Start from a word" keeps its own order.
- The label is not shown on the review screen (SL-3). That goes to the backlog.

## Data

- New column `lexeme_translations.sense_tags` (jsonb, not null, default `[]`). It holds the **register tags** of the linked English sense: `slang`, `vulgar`, `derogatory`, `offensive`, `slur`, `informal`, `colloquial`, `figuratively`, `humorous`, `euphemistic`, `pejorative`, `dated`, `archaic`, `obsolete`, `rare` (SL-5). Other tags (`countable`, `US`, …) are not stored. The sort uses only the narrow set. The wider list makes the backlog idea (show the label) and a later measurement possible without a new rebuild.
- A label with no link gets tags from its own text, when it names them ("slang: cadaver", "vulgar slang: sex", "offensive: Chinese person").
- One list of each set, in `backend/lib/lexicon/translations.ts`: `REGISTER_TAGS` (stored) and `MARKED_SENSE_TAGS` (sorted last).
- The column is the same for every row of one sense (all target languages). It is reference data, so the old values are `[]` until the new file is loaded: the app then sorts as today.

## Slices

### Slice 1: link each translation table to its sense, and write the tags

Overview: the ingest learns to find the meaning of each translation table and to write its register tags into the translation file. Nothing reads the tags yet.

- `backend/lib/lexicon/translations.ts`: a pure function `senseTagsByLabel(entry)` → label → register tags (shared words; ties go to the earlier sense; a label with no shared word uses its own text). `translationRows` adds `senseTags` to each row. `REGISTER_TAGS` and `MARKED_SENSE_TAGS` live here.
- `backend/scripts/lexicon/ingest-translations.ts`: header format `ladu-translations/2`. Add `lemon|noun` and `cucumber|noun` to `FIXTURE_WORDS` (the fixture is regenerated in slice 2).
- Tests (`backend/tests/unit/lexiconTranslations.test.js`): a made-up "lemon" entry links "defective item" to the slang sense and "citrus fruit" to no register tag; a label with no shared word but "slang:" in its text gets `slang`; a tag outside `REGISTER_TAGS` is not kept.
- Runnable: the unit tests. `npx tsx scripts/lexicon/ingest-translations.ts --fixture` writes the new field, but do not commit that file before slice 2 (the loader refuses `/2` until then).

Commit: `Word intake sense labels, slice 1: the translation ingest links each translation table to its English sense by shared words and writes the register tags of that sense (format ladu-translations/2). Fixture word list gets lemon and cucumber.`

### Slice 2: store the tags

Overview: the database gets a column for the tags, and the loader fills it. Old files still load.

- Migration `0039_lexeme_translation_sense_tags.sql` and `schema.ts` (`senseTags`, with a comment).
- `backend/scripts/lexicon/load.js`: accepts `/1` (no field → `[]`) and `/2`; checks that `senseTags` is an array of strings; header comment.
- Regenerate `fixtures/translations-en-fixture.jsonl` (format `/2`, with lemon and cucumber).
- Tests (`backend/tests/lexiconLoad.test.js`): a `/2` file stores the tags; a `/1` file still loads with `[]`; a bad `senseTags` is refused.
- Runnable: `npm run lexicon:load:fixture -w backend` on a fresh test database; the lemon row has `["slang"]`.

Commit: `Word intake sense labels, slice 2: lexeme_translations.sense_tags stores the register tags of the English sense; the loader reads ladu-translations/2 and still reads /1.`

### Slice 3: a marked sense goes last

Overview: the sense order puts a slang, vulgar, derogatory, offensive or slur sense after the others. This is the fix of "Gurke".

- `senseSortKey` gets a first item: 1 when the sense has a tag of `MARKED_SENSE_TAGS`, else 0. Its comment and the file header.
- `services/intake/resolve.ts` (query 1, `listedSenses`) and `translate()` select `sense_tags` and pass the mark.
- Tests (`backend/tests/intakeResolve.test.js`, "the order of the senses"): the Gurke case (lemon rank 3885 sense 2 slang; cucumber rank 12880 sense 0) gives cucumber first and `chosen` = cucumber; when all senses are marked, the order is rule D. `seedSense` gets an optional `senseTags`.
- Docs: `../features/word-intake.md` gets PL-33 (the rule, its evidence and the rejected wide set); PL-19 points to it. `../research/word-intake-sense-order.md` gets a section "Sense labels" with the measurement above. The measure script goes in with slice 4, which measures with the stored column.
- Runnable: the backend tests; on the local full lexicon after slice 4, `/add-words` with "Gurke".

Commit: `Word intake sense labels, slice 3: senseSortKey puts a slang, vulgar, derogatory, offensive or slur sense after the other senses (PL-33). Gurke now gives cucumber. Research and feature docs updated.`

### Slice 4: rebuild the full translation file and measure

Overview: build the real translation file with the tags, load it locally, and measure again with the real code.

- On the Mac: `npx tsx scripts/lexicon/ingest-translations.ts`, then `node scripts/lexicon/load.js <file>`. Compare the row count with the current file (about the same; only the field is new).
- Run the meaning key count check after the reload (WI-7, `backend/scripts/meaning/`). The labels do not change, so the count must not change.
- Measure again with the real `resolve` code on the 200-word samples. Write the numbers and the measure script into the research file.
- Check by hand on `/add-words` (test account of `.dev-accounts.json`): German "Gurke", Spanish "basura", French "herbe".
- Run `npm run test:e2e` (the word intake specs must stay green). No new e2e spec: the fixture lexicon has no English ranks, so the order of "Gurke" is the same with and without the fix there. The functional test of slice 3 covers the rule.
- Deploy notes in `.context/guides/infrastructure-guide/02-environments-and-databases.md`: the new format and the load order (below).
- At the end: a record in `archive/` (30 lines or fewer), I-27 removed from `backlog/deferred-ideas.md`, a new backlog idea "show the sense label on the review screen", this plan deleted.

Commit: `Word intake sense labels, slice 4: measured the new order on the full lexicon, documented the translation file format 2 and its load order, archived the plan.`

## Deploy order (after the merge)

1. GitHub: merge the PR. The deploy runs the migration; `sense_tags` is `[]` everywhere, and the app sorts as before.
2. Mac: build the full file (slice 4 made it; same file if nothing changed).
3. Mac → VPS: `ansible-playbook lexicon.yml -e lexicon_file=../../backend/scripts/lexicon/.data/out/translations-en-<date>.jsonl.gz -e '{"lexicon_environments": ["staging"]}'`.
4. Staging: check "Gurke" on `/add-words`. Run the meaning key check.
5. Mac → VPS: the same playbook for prod.

Do not load a `/2` file before the migration is deployed: the loader of the old image does not know the field.

## Risks

| Risk | Why it matters | Answer |
|---|---|---|
| A wrong link marks a normal sense | A main sense goes last. | 30 of 30 samples correct; only the narrow set sorts; slice 4 measures with the real code. |
| A slang sense is not linked (13% of labels have no link) | The fault stays for that word. | The label text fallback; the LLM of step 5 for the hard cases. |
| The pasted word is itself vulgar | Its vulgar sense is correct, but goes last. | Only when an unmarked sense lists the same word. Samples: "Wichser → wanker (idiot)" and "connard → jackass" are still good. |
| Load order | A `/2` file on an old image fails. | The deploy order above. |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Blocker | Slice 1 regenerated the fixture as `/2`, but the loader reads `/2` only from slice 2. | The fixture moved to slice 2. |
| 2 | Minor | Only the first gloss line is kept, so a sub-sense is linked by its parent text, and one shared word can be enough ("dog / animal" gets `rare` from the meat sense). Measured on all frequent words (about 5900): the last gloss line or a stricter match changes only a few results, some better and some worse. 72 first choices change with the planned linking. | No change to the linking. |

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| SL-1 | 2026-12-05 | The narrow set moves a sense: slang, vulgar, derogatory, offensive, slur. | + informal and colloquial (breaks Papa → dad); the wide set with archaic, rare, … (changes about 10% of German and French words, many doubtful). |
| SL-2 | 2026-12-05 | A marked sense goes after every unmarked sense (first item of the sort key). | A penalty factor inside rule D (needs a tuned number). |
| SL-3 | 2026-12-05 | The review screen does not show the label now. Backlog idea. | A label on the sense group in this plan. |
| SL-4 | 2026-12-05 | Only the callers of `senseSortKey` (intake `resolve`, `translate()`). | Also the "Start from a word" order (needs its own measurement). |
| SL-5 | 2026-12-05 | Store the wider register list in `sense_tags`; sort on the narrow set only. | Store only the narrow set (a later change or the label display needs a new rebuild). |
| SL-6 | 2026-12-05 | PL-15 ("To confirm") does not change; a marked group still counts. | Ignore marked groups in PL-15 (measured: at most 3 of 200 words differ). |
