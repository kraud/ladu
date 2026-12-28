# Plan: Quality-of-life improvements, batch 1

Status: **Started on 2026-12-18. QOL-1 done (steps 1a, 1b, 1c; 2026-12-18 to 2026-12-23), with one open point (OP-2).** Branch `QOL-changes-1` (made by the user). One PR for the whole batch. More items join this plan when the user asks for them; each new item gets a row in the item table and its own section.

Goal: small changes that make the daily use of Ladu faster. Each item is small, is built in its own steps, and has its tests and docs in the same step.

## How to work through this plan

- Read `CLAUDE.md`, `.context/guides/testing-policy.md` and `.context/design/05-components.md` (section 0) before you build.
- One item at a time, and one step at a time. Say the overview of the step in plain language before you change a file.
- Ask before assuming. Report problems by severity and ask how to act on them (`CLAUDE.md`, "Present issues by severity").
- The user makes all commits and branches. After each step, give a suggested commit message with the attribution line of the session.
- A new item: add a row to the item table, a section below, and its open points. Ask the user to approve the section before you build it.

## Items

| # | Item | Status | Steps |
|---|---|---|---|
| QOL-1 | Shift+click selects a range of rows (`/words`, `/tag/:id`, the "Choose words" step of `/add-words`) | Done 2026-12-23 | 1a, 1b, 1c |
| QOL-2 | Docs: load the full lexicon into the local dev database (a pasted text found 1 word locally, 57 on the deployed site: the dev database had only the fixtures) | Done 2026-12-18 | One step |
| QOL-3 | The gender filter shows only the languages of the user (`/words`, `/tag/:id`) | Done 2026-12-27 | One step |
| QOL-4 | Add word: show that the user already has a word, before it is added (own words and followed-tag words) | Step 4a done 2026-12-27 | 4a, 4b, 4c, 4d |
| QOL-5 | Add word by hand: optional suggestions for the other languages, from the first translation | To explore, not approved | Not set |

## Close-out (when the PR is ready)

1. Fold the lasting rules of each item into its live spec in `features/` (the item section says which).
2. Write the record `.context/archive/YYYY-MM-qol-improvements-1.md` (30 lines or fewer, the fields of `archive/README.md`).
3. Delete this plan, and move its row in `.context/README.md` ("Plans in flight") away.
4. Do not archive while an open point has no decision of the user.

---

## QOL-1: Shift+click selects a range of rows

**Why.** Today the user selects many rows one by one, or with the "select all" checkbox of the header (the whole page). A range is faster when the user wants part of a page.

**Where the site has row selection** (checked on 2026-12-18):

| Place | How the user selects today | In QOL-1 |
|---|---|---|
| `/words` (`features/words/review/ReviewTable.tsx`) | A checkbox column on desktop (`buildSelectColumn` in `review/columns.tsx`); a long press on a phone (`useRowPress`). The state is in `useWordSelection`. | Yes |
| `/tag/:id` (`features/tags/components/TagWordsTable.tsx`) | The same column, hook and state as `/words`. | Yes |
| `/add-words`, text mode, "Choose words" (`features/intake/stages/ChooseWordsStage.tsx`) | A grid of word cards, each with a checkbox. The ticks are in the intake reducer (`toggleTick`, `setTicks`). At most 250 base forms (`MAX_SELECTED`, `tickAllIds`). | Yes |
| Word picker (`features/tags/components/WordPicker.tsx`) | No real selection: a click moves the word to the "Selected" list. The checkbox is decoration. | No |

The other checkboxes of the site are single options, not lists.

**Behaviour (decisions QD-1 to QD-3).**
- Desktop only. A phone has no Shift key; the long press does not change.
- A click on a checkbox without Shift sets the **anchor** (the start of a range) and changes that row only, as today.
- A Shift+click on a checkbox, or on the row itself, changes every row from the anchor to the clicked row, both included.
- The range gets the new state of the clicked row: if the click selects it, the range is selected; if the click clears it, the range is cleared (QD-2).
- A Shift+click on a row does not open the word. A plain click on a row still opens it.
- The range is in the order on screen, on the page on screen. When the anchor is not on the page (another page, another tab, another filter), a Shift+click acts as a plain click and sets a new anchor.
- A Shift+click does not select the text of the page.
- "Choose words": the range is in the order of the open tab and skips the blocked cards. A range that selects keeps the limit of 250 base forms in the same way as "Select all" (`tickAllIds`).

**Built once.** New `frontend/src/lib/shiftRange.ts`: a pure function that gives the ids between the anchor and the target, and a small hook that keeps the anchor. All three places use it.
- The word tables: the checkbox part goes into the shared `buildSelectColumn`, so `/words` and `/tag/:id` get it from one place. Shift+click on a row needs one call in the row click of each table, because each table still draws its own rows (see QOL-1 OP-1).
- "Choose words": the card checkbox and the card call the same helper, then dispatch `setTicks`.

### Step 1a: the helper, `/words` and `/tag/:id` (done 2026-12-18)

Built: `lib/shiftRange.ts` (`idsBetween`, `useShiftRange`, `isShiftEvent`, `preventShiftTextSelection`) and `selectRows` in `features/words/review/wordTable.ts` (applies a range to the TanStack selection). `buildSelectColumn(t, range)` reads Shift from the change event of the checkbox: React fires the change of a checkbox from the click, and Base UI copies the modifier keys onto that click. Each table owns its anchor (`useShiftRange`) and passes it to the column and to its row click. Not yet checked in a real browser: the e2e of step 1c does it.


- `lib/shiftRange.ts` and its unit tests (range down, range up, anchor missing, anchor equals target).
- `buildSelectColumn`: read `shiftKey` from the event of `onCheckedChange`; with an anchor on the page, set the range.
- `ReviewTable` and `TagWordsTable`: on desktop, a Shift+click on the row sets the range and does not open the word; no text selection on Shift+click.
- Tests: `ReviewTable.test.tsx` and `TagWordsTable.test.tsx`, one functional test each (Shift+click on a checkbox selects the range; Shift+click on a row selects and does not open the word; a range that clears).

### Step 1b: "Choose words" (done 2026-12-19)

- `ChooseWordsStage.tsx`: Shift+click on the checkbox or the card sets the range in the open tab, with `tickAllIds` for a range that selects.
- Tests: the stage tests (a range selects; a range clears; the limit of 250 holds).

Built: `tick` in `ChooseWordsStage.tsx`. A click without a range still dispatches `toggleTick`; a range dispatches `setTicks` (a tick through `tickAllIds`). A Shift+click on the card goes through `isPlainRowClick`, so the word button and the base-form select keep their own action. A Shift+click on a card that the limit blocks does nothing, as its disabled checkbox. Tests: the block "Shift+click selects a range (QOL-1)" in `pages/AddWordsPage.test.tsx` (the stage has no test file of its own).

### Step 1c: e2e, docs, gate (done 2026-12-23)

- New `e2e/tests/words-shift-select.spec.ts`: on `/words`, click the first row's checkbox, Shift+click the fourth, expect four selected rows in the action bar.
- Docs: `features/words-list.md` (selection), `features/tags.md` (the word list of a tag), `features/word-intake.md` ("Choose words"), `design/05-components.md` section 0 (a note on the select column and the new helper).
- `npm run test:e2e` is green.

Built: the spec (it also clears a part of the range with a Shift+click on a row, and checks that no page text is selected) and the docs. The gate was green with `--workers=2` (all 164 tests), not with the default worker count (see OP-2). Two old specs got a fix: see the review log.

### QOL-1 open points

| # | Severity | Closes in | Gap | Options (recommended first) |
|---|---|---|---|---|
| OP-1 | Minor | Later (not in this plan) | `ReviewTable` and `TagWordsTable` each draw their own `<table>`, header, rows, row classes, loading rows and empty states. A change to the rows is made twice. | (a) **Recommended:** a separate item: one shared `WordDataTable` that both tables use. (b) Keep two tables. |
| OP-2 | Moderate | Before the PR | `npm run test:e2e` with the default 4 workers was red on the Linux development machine (8 threads): 9 failed, 39 did not run. The same spec files passed with 1 worker. 2026-12-27: with 2 workers, 2 failed and 36 did not run; with 1 worker all 164 passed (22.6 min). | (a) **Recommended:** set `workers: 2` for local runs in `e2e/playwright.config.ts`. (b) Keep the default and pass `--workers=2` by hand. |

## QOL-2: The full lexicon in the local dev database (done 2026-12-18)

**Why.** The same song lyrics gave 1 word locally and 57 on the deployed site. Cause: the local dev database had only the test fixtures of the lexicon (for example 47 English entries); the deployed site has the full files. No guide step loaded the full files locally.

**Done.** New section "Load the full lexicon into the local dev database" in `.context/guides/infrastructure-guide/02-environments-and-databases.md`. The six files of `backend/scripts/lexicon/.data/out/` were loaded into `keelapp_v2_dev` (English 611,993 entries, Spanish 109,349, German 88,621, French 84,873, Estonian 10,551, 413,356 translations). The meaning check found 0 problems. The dev database is now 840 MB. Nothing to fold into `features/`: the guide is the lasting place.

## QOL-3: The gender filter follows the languages of the user (done 2026-12-27)

**Why.** The user removed French, but the "Gender" filter still shows the French chips. Cause: `GENDER_BY_LANGUAGE` in `features/words/review/FilterBar.tsx` is a fixed list (DE, ES, FR). The section does not read the languages of the user. The part of speech, tags and owner filters have no language part.

**Behaviour.**
- The "Gender" section shows a group only for an active language (see QOL-3 OP-1).
- With no active language that has a gender (for example EN and EE only), the section is not shown.
- A `?gender=` value of a language that is not active (an old link or bookmark) does not filter and is not counted.
- The change is in the shared `useFilterSections`, so `/words` and `/tag/:id` get it from one place. The backend does not change.

**Step.** Code, one functional test for each page, and the rule in `features/words-list.md` and `features/tags.md`.

Built: `genderForLanguages` and `GENDER_BY_LANGUAGE` in `features/words/review/search.ts`; `useFilterSections` takes `languages` (the visible columns, QD-5). The rule is in `features/words-list.md` and `features/tags.md`.

## QOL-4: Show that a word exists, before it is added (approved 2026-12-27)

**Why (the user).** When the user adds one word at a time, they must see that they already have it, before they add it. Two colours: own words and words of followed tags.

**The two cases of the user.**
1. "Start from a word": an icon on a line of the type-ahead list when the account already has that meaning.
2. Manual entry: an icon next to "Save word" in the footer.

**What exists today (code read on 2026-12-27).**
- Manual entry and a "Start from a word" draft already show `DuplicateNote`, a banner directly above the footer bar (create mode). It checks the **own** words only (`word-intake.md`, DM-10). Words of followed tags are not checked.
- The type-ahead list (`SenseTypeAhead`) shows no sign.
- The matcher (`services/words/matcher.ts`) is the only duplicate rule. This item uses it and does not add a second one. The warning never blocks (WI-9).

**Other places of the one-word process.**
- The preview after a pick (`SensePreview`), before the draft is made: no sign.
- Edit of a word: a new translation can duplicate another word. Edit mode sends no check.
- The clone dialog of a followed word has the banner (FC-21). The pasted list and text have their own "Existing" handling: not in this item.

### QOL-4 steps

- **4a, server:** the matcher also searches the words of followed tags, and each match says its source (own or followed). The clone and follow rules that call the matcher do not change. Tests in the backend. **Done 2026-12-27:** the client asks with `includeFollowed: true` (the merge check of the word page does not, a merge is for own words only). Step 4b sends it and must not offer "Save and merge" on a followed match.
- **4b, banner and Save:** `DuplicateNote` shows the two colours; a small icon next to "Save word". Read `design/05-components.md`, section 0, first.
- **4c, "Start from a word":** the sign on a line of the type-ahead list and in `SensePreview`. A line matches by meaning, else by the matcher rule on the text; a weak match looks different.
- **4d, e2e, docs, gate:** `features/word-intake.md` (the warning; DM-10 changes) and `features/autocomplete.md`.

## QOL-5: Suggestions for the other languages in manual entry (to explore, added 2026-12-27)

**The idea (the user).** The user types the first translation with no help (at least the required fields). Then, for each other language, Ladu offers type-ahead-like suggestions of matching words. The query is the base form of the first translation. The feature stays optional.

**To explore before a design.** Where and how the suggestions show, so that they stay optional. No code before the user approves a flow.

**What exists that it can use (route list read on 2026-12-27).** `GET /api/dictionary/translate/:fromLanguage/:partOfSpeech/:query` gives the senses of a word with the words of all languages and the noun gender; the app does not call it today (`autocomplete.md`, section 1). Not yet checked: the quality of its answers for this use, and how a pick fills the forms.

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| QD-1 | 2026-12-18 | Shift+click works on the checkbox and on the row. A Shift+click on a row does not open the word. | The checkbox only. |
| QD-2 | 2026-12-18 | The range gets the new state of the clicked row (it can select or clear). | The range always selects. |
| QD-3 | 2026-12-18 | "Choose words" of `/add-words` gets the range in the same item as the word tables. | A later item. |
| QD-4 | 2026-12-18 | The local lexicon stays in the Docker volume on the SSD (about 1.1 GB of 53 GB free). | The database on the D drive (an NTFS hard disk: no Linux permissions, slow, must be mounted at boot); only the 35 MB of files on D (saves almost nothing). |
| QD-5 | 2026-12-27 | QOL-3: the gender filter follows the language columns on screen (OP-1 of QOL-3). | All the languages of the account. |
| QD-6 | 2026-12-27 | QOL-4: the warning covers followed-tag words too; the matcher gives the source (changes DM-10). | Own words only. |
| QD-7 | 2026-12-27 | QOL-4: keep the banner, give it the two colours, add a small icon next to Save. | Icon only; banner only. |
| QD-8 | 2026-12-27 | QOL-4: a type-ahead line matches by meaning, else by the text rule (weak looks different). | Meaning only. |
| QD-9 | 2026-12-27 | QOL-4: add the sign to `SensePreview`; edit mode does not change. | Edit mode too; neither. |

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Moderate | `e2e/tests/paste-text.spec.ts`: its two tests ran in two workers. Each worker runs the hooks, so one test could delete the dictionary words that the other test needs. | Fixed 2026-12-23: the file runs in one worker (`mode: 'default'`). |
| 2 | Minor | `e2e/tests/phase-4-tags.spec.ts`, the two-user journey: about 25 s of a 30 s limit, so it timed out on a busy machine. | Fixed 2026-12-23: the limit of this test is 60 s. |
