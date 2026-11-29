# Roadmap: Word intake (add many words fast)

Status: not started. Written on 2026-11-28. No file has been changed yet. This is a roadmap for a feature category, not an implementation plan. Each step gets its own brainstorm and its own plan file in `.context/plans/`.

Goal: a learner reads a poster, a book page or song lyrics, or hears a conversation, and gets all the useful words into Ladu at once. Ladu picks the right words and meanings and shows a short overview. The learner saves the words with a tag. Pasting text is as important as a photo or speech.

Success: the user pastes a word list or a paragraph. The user saves the right words, with the correct meanings, into a tag. Ladu finds the words that the user already has in their dictionary and handles them. Later, the same works from a photo or from speech.

## How to use this roadmap

- Each step must have value on its own. A learner can use it before the next step exists.
- Build as much as possible **without an LLM**. Use an LLM only for work that Ladu cannot do itself, and use few tokens.
- This is the first use of an LLM in Ladu. More uses will come later (for example, generated exercises). So the LLM layer is a reusable base, not a one-off.
- A text-only LLM is enough for now. Do not use image input or agents. For photos, use text recognition first.
- When a step's plan is written, link it in the status table. When the step is built, set its status to Built.
- List this file in `.context/README.md`, "Plans in flight".
- When all steps are done: put the lasting rules into `features/word-intake.md` (proposed name), write a record in `archive/` (30 lines or fewer), and delete this file (`.context/README.md`, "Folders of `.context/`").

## Rules for every step plan

Every step plan follows CLAUDE.md, "How we work together":

1. Start the plan with a plain-language explanation of each new concept. Examples: what a meaning key is, what an LLM provider adapter is, what OCR is.
2. Cut the work into small vertical slices. Each slice ends with something runnable.
3. Start each slice with a plain-language overview, before any file changes.
4. Write tests and docs together with the code. Follow `.context/guides/testing-policy.md`: functional tests by default.
5. End the step with one green Playwright e2e spec for its headline journey (`npm run test:e2e`).
6. Give a suggested commit message after each slice. The user makes all commits.
7. Add a "Review log" table (#, severity, finding, resolution) to the plan.
8. State the branch and PR split at the start of the plan (see "Branches and PRs").

## Branches and PRs

- One branch and one PR per step.
- Split a step into two PRs when its plan has more than about 6 to 8 slices, or when one half is useful alone.
- The slices are the commits inside the PR.
- Each PR ends with its own green e2e spec, merges to `main` and goes to staging before the next PR builds on it.
- Do not put two steps in one PR. Each step changes rules that the next step depends on.

Estimated split (each step plan confirms it):

| Step | Size | PRs |
|---|---|---|
| 0 | Medium: migration, the 4 places that create words, backfill script, rebuild check. No UI. | 1 |
| 1 | Large: matcher, warning, merge screen, merge transaction. | 2: 1a matcher and warning, 1b merge |
| 2 | Large: hiding SQL, index, speed check, Hidden tab, clone review. | 2: 2a follow and Hidden tab, 2b clone review |
| 3 | Large: batch draft endpoint, the shared review screen. | 1 |
| 4 | Medium: form index, word split, stop words. | 1 |
| 5 | Research document, then the service and the admin grant, then the first use. | 2 to 3 |
| 6, 7 | Research and build, each. | 1 each |

## Status

| Step | Name | Needs | Status |
|---|---|---|---|
| 0 | Store the meaning | — | In progress ([`word-intake-0-meaning-key.md`](./word-intake-0-meaning-key.md)) |
| 1 | Duplicate warning and merge | 0 | Not started |
| 2 | Duplicates in tags (follow and clone) | 1 | Not started |
| 3 | Paste a word list (no LLM) | 1 | Not started |
| 4 | Paste text (no LLM) | 3 | Not started |
| 5 | LLM foundation and meaning choice | 4 | Not started |
| 6 | Photo to text | 4 | Not started |
| 7 | Speech to text | 4 | Not started |

Order: 0 → 1 → 2 → 3 → 4 → 5. Steps 6 and 7 come after 4. They can move before 5, because they do not need the LLM.

```
0 ──► 1 ──► 2
      │
      └──► 3 ──► 4 ──► 5
                 ├──► 6
                 └──► 7
```

## Facts from the code (checked on 2026-11-28)

- **A Word stores no dictionary meaning.** A word has a part of speech (`words`, `backend/src/db/schema.ts:365`) and translations per language (`translations`, `:394`). The forms are text rows in `translation_cases.word` (`:406`). So "the user already has this word" is only a text match today. Homographs are a problem ("bank": river or money).
- **The hiding rule knows only clones.** `notHiddenByOwnCopy` (`backend/services/wordService.ts:460`) hides a followed word only when the user owns a clone of it (`words.source_word_id`). A word with the same content, typed by hand, is not hidden. The word list turns the rule off with a Tags filter and with `owner=others` (comment at `wordService.ts:456`; `features/words-list.md` W-10, W-11). Saved practice lists swap an original for the copy with `ownCopyIdsBySource` (`wordService.ts:476`, W-12).
- **The tag clone and the word clone share `cloneWordsForUser`** (`wordService.ts:333`). It copies words, translations, cases and the recipient's own practice history.
- **"Start from a word"** (`features/autocomplete.md`) builds a draft for one word with one chosen sense. `lexeme_translations` (`schema.ts:916`) uses English as the hub: one row per English entry (`english_lemma`, `part_of_speech`, `entry_order`), sense (`sense` label, `sense_order`) and target word. The code identifies a sense by `SenseKey` = `englishLemma` + `entryOrder` + `senseOrder` (`backend/services/dictionary/translate.ts:158`).
- **A type-ahead pick selects a lexeme row (`entryId`), not a sense** (`services/dictionary/lexicon.ts:50`). So a word made by type-ahead has no sense today, and step 0 must infer it.
- **`POST /api/dictionary/draft` takes 1 to 5 picks**, one per language (`MAX_PICKS = TRANSLATE_LANGUAGES.length`, `controllers/dictionaryController.ts:163`). (`features/autocomplete.md` §1 said "1 to 4", from before French. Fixed on 2026-11-29.)
- **`lexemes.forms` (jsonb) holds every inflected form** (`schema.ts:879`). An inflected form can lead back to its base form ("tanzte" → "tanzen") without an LLM. The only index is `lexemes_lookup_idx` on (language, part of speech, `search_key`). No index covers the forms.
- **The lexicon is rebuilt about once a quarter** from versioned files (`scripts/lexicon/load.js`, `deploy/ansible/lexicon.yml`; D14). Row ids are new after each rebuild.
- **Estonian has local data for verbs and nouns only** (Eesthetic in `lexemes`). Adjectives, adverbs, conjunctions and prepositions use the Ekilex API only (`services/dictionary/registry.ts:113`). Estonian is thin in the Wiktionary translations (D22).
- **Practice history is per translation.** `exercise_performances` (`schema.ts:625`) has one row per (user, translation) (`ep_user_translation_unique`). `exercise_performance_cases` (`:656`) hangs under it. `practice_configs.word_ids` (`:680`) stores word ids with no foreign key.
- **Words are created in four places:** `controllers/wordController.ts:743` (manual entry and Start from a word), `services/onboardingService.ts:109`, `services/wordService.ts:341` (clone), and `lib/demoTemplate.ts` (the demo copy).
- **Per-user grants have a pattern:** `user_badges` (`schema.ts:257`; `features/admin.md` B-1 to B-3). The owner grants a badge, a revoke sets `revoked_at`, and the server reads the badge from the database on each request.
- **GDPR applies.** The operator and the VPS are in Germany (`features/landing-and-legal.md` Q1).

## Cross-cutting rules

These rules apply to every step.

### Match strengths (defined once, used by steps 1 to 4)

| Strength | Rule | Effect |
|---|---|---|
| Meaning match | Both words have the same meaning key (step 0). | Duplicate. |
| Strong text match | 2 or more languages match by text (same language, same part of speech, same base form), and no conflict. | Duplicate. |
| Weak text match | 1 language matches by text, and no conflict. | "Possible duplicate" only: a merge suggestion. |
| Match with a conflict | 1 or more languages match, but a **conflict** exists. | Not a duplicate. No note. |

- **Conflict:** both words have the same language, but with a different base form. Example: the user has walk / caminar and adds stroll / caminar. Spanish matches, but English is "walk" against "stroll". These are two concepts that share a translation, not one word.
- When both words have a meaning key, only the keys are compared. The text match is a fallback for a word with no key.
- With only 2 languages, a strong match means that the two words are the same in every language.
- One shared backend matcher computes these strengths. Steps 1, 2, 3 and 4 call it. No step writes its own matcher.
- A weak match never hides a word and never blocks a save.
- The real limit (one word in one language, many in another) is a data-model question: related words, idea I-22 in `backlog/deferred-ideas.md`.

| Case | Matches | Conflicts | Result |
|---|---|---|---|
| walk / caminar → stroll / caminar | ES | EN | Not a duplicate |
| Hund / dog → Hund / perro | DE | none | Weak: "add perro to your word?" |
| Hund / dog / perro → Hund / dog | DE, EN | none | Strong |
| dog / Hund → dog / Hund | DE, EN | none | Strong (all languages match) |

### Other rules

- **The LLM only improves.** Every feature works fully without the LLM. When the LLM is off or fails, the user chooses by hand.
- **The meaning key is stable across lexicon rebuilds.** It is a natural key, never a lexeme row id.
- **Privacy.** No user text goes to an outside service before three things are true: a data processing agreement (DPA) with the provider is signed, the Privacy Policy (`landing/privacy.html`) is updated, and staff gave the user the per-user grant.
- **All 5 languages are equal** (CLAUDE.md commandment 4). No step makes one language the default. English is the hub only inside the data.
- **Word entry stays fast** (CLAUDE.md commandment 1). A duplicate warning never blocks a save. A review screen asks only about the words that Ladu is not sure of.

## Step 0: Store the meaning

**Value on its own:** Ladu knows which meaning each word has. This is the base for every duplicate check.

Scope:
- A Word saved from the lexicon stores a **stable meaning key** at word level. This covers Start from a word, a type-ahead pick, onboarding, and the tag clone (the clone copies the key).
- One concept is one meaning, so the key is on the word, not on each translation.
- The key is a natural key: English entry lemma + part of speech + sense label. The step plan decides the exact shape. It is never a lexeme row id.
- **Backfill:** run an inference on all existing words. Compare the word's translations with `lexeme_translations` to find its meaning. A word with no match, or with more than one match, gets no key. Almost all words were made by type-ahead, and the only users are the user's own accounts.
- **Rebuild check:** after each lexicon rebuild, count the stored keys that have no match in the new data. A rebuild can rename a Wiktionary sense label.

Decided:
- The key is at word level. Rejected: a key per translation. The entry choice per translation ("der See" or "die See") is about forms, not about meaning, and matching does not need it.
- A word with no match or an unclear match keeps no key. This is an accepted edge case (hand-typed words not in the lexicon).

Open (for the step plan):
- The exact shape of the key. Note: `SenseKey` uses `entryOrder` and `senseOrder`, and a rebuild can change these numbers. The label is more stable, but labels can be empty or repeat in one entry.
- Does a word typed by hand get a key inferred at save time?
- The type-ahead pick selects a row, not a sense. Does the save infer the key from the translations, as the backfill does?

## Step 1: Duplicate warning and merge

**Value on its own:** the user sees when a new word is already in their dictionary, and can join two words into one.

Scope:
- The shared matcher (see "Match strengths").
- A warning on manual entry and on Start from a word. The warning never blocks.
- A merge screen, like the screen that resolves a merge conflict:
  - For each language that both words have, the user picks the translation to keep.
  - The user can drop any translation, also one that only one word has.

Merge rules (decided):
- **Tags:** the surviving word gets the union of the tags of both words.
- **Practice history follows the kept translation.** The kept translation moves to the surviving word with its history. The history of a dropped translation is deleted. Histories are never combined: knowledge decays with time, and mixed answer records are not clean.
- **Saved practice:** each `practice_configs.word_ids` entry that points to the removed word must point to the surviving word.
- **Origin** (`source_word_id`, `original_creator_id`, `is_cloned`): keep one origin. When both words have an origin, the user picks one on the merge screen.

Rejected:
- A list of origins. It needs a schema change, and the hiding SQL and the clone code must then handle many origins. Moderate cost for a rare case.
- Blocking a duplicate.
- A warning with no merge.

Open (for the step plan):
- Where the user opens the merge screen: from the warning, the word page, or the word list.
- Which word survives (which id stays).
- Permissions: only the user's own words can merge.

## Step 2: Duplicates in tags (follow and clone)

**Value on its own:** a followed or cloned tag does not fill the dictionary with words the user already has.

Scope:
- **Follow:** hide a followed word when the user owns a matching word. Use the safe rule:
  - Same meaning key: hide.
  - If either word has no key: hide only on a strong text match (2 or more languages, no conflict).
  - A weak match or a match with a conflict never hides.
  - Own words always have priority.
- **"Hidden" tab** on `/tag/:id` of a followed tag. It lists the words hidden by this rule. Each word has a "show anyway" choice, stored per user (new table).
- **Clone:** before the clone runs, a review screen lists the matches. For each word: skip (default), clone anyway, or merge (the step 1 screen).
- If the user keeps the tag, a skipped word's matching own word gets the new tag link. The step plan considers this and confirms it with the user.

Notes for the step plan:
- The match runs inside the SQL of the word list and of the Practice pool. It needs an index on the text forms and a speed check. The user asked for a detailed explanation of this issue in the step plan.
- Explain how the new rule works together with `notHiddenByOwnCopy`, with the Tags-filter and `owner=others` exceptions (`features/words-list.md` W-10, W-11), with saved practice lists (W-12), with the dashboard scope (`features/dashboard.md`), and with tags D9 (a tag that turns Private).

## Step 3: Paste a word list (no LLM)

**Value on its own:** the user adds many single words in one action.

Scope:
- The user pastes words, separated by commas or new lines, in **one** language. The user chooses the language.
- Ladu looks up each word in the lexicon:
  - One meaning: Ladu chooses it.
  - More than one meaning: the user picks on a review screen.
  - Not found: the user fills it in or drops it.
- The step 1 matcher flags duplicates. Merge is available.
- The user saves all words with one tag (new or existing).
- This step builds the **review-and-save screen**. Steps 4, 5, 6 and 7 use it again.

Notes:
- The user says that most words have one meaning, so unclear words are not common. The step plan must design a good way to ask about the unsure words.

Open (for the step plan):
- The batch size limit.
- The shape of a batch draft endpoint: reuse or extend `POST /api/dictionary/draft` (one word, 1 to 5 picks today).
- Which target languages Ladu fills (proposed: the user's languages).

## Step 4: Paste text (no LLM)

**Value on its own:** the user pastes a paragraph and gets its useful words.

Scope:
- Split the text into words.
- Map each inflected form to its base form with the lexicon.
- Remove very common words with a stop-word list per language.
- Flag the words that the user already has (step 1 matcher), as step 3 does. The step plan decides how the review screen shows them (for example, collapsed by default).
- Send the rest to the step 3 review screen.

Decided:
- Add a dedicated reverse-lookup index or table for form → lexeme. Do not scan the `lexemes.forms` jsonb. This runs often, and the database load must stay low. It is rebuilt with the lexicon.

Known limits without an LLM:
- Multi-word verbs (German separable verbs, "stehe … auf").
- Idioms.
- Words with more than one meaning: the user chooses.
- Estonian adjectives and adverbs have no local forms (Ekilex only), so the form → base map does not cover them.

Open (for the step plan):
- A personal "ignore these words" list.
- The text length limit.
- Language detection or a user choice. Recommended: the user picks the language.

## Step 5: LLM foundation and meaning choice

**Value on its own:** Ladu chooses the right meaning from the sentence, so the user answers fewer questions.

First, a research task (result in `.context/research/`). Compare providers and models for cheap text-only calls:
- price per token;
- structured (JSON) output;
- quality in all 5 languages, especially Estonian;
- GDPR: a DPA, processing in the EU, no training on our data, retention;
- rate limits.

Then build **one backend LLM service** that any feature can use:
- one interface, with provider adapters that can be swapped;
- versioned prompts;
- a result cache, so Ladu does not pay twice for the same input;
- a usage record per user;
- an off switch (environment or config);
- access control.

Access (decided):
- For now, staff turn the LLM features on per user in the admin panel. Use a per-user grant that follows the `user_badges` pattern.
- Later, all users get it with a quota. Record this as future work. Do not build it now.

First use:
- For a step 4 word with more than one candidate meaning, send the sentence and the numbered candidates. The LLM answers with one number. This uses few tokens.
- A possible use: find multi-word verbs.

Before any real user text is sent:
- Update the Privacy Policy.
- Sign the provider DPA.
- Make a test set of sentences that measures correctness.

Open (for the step plan):
- The provider choice (from the research).
- The quota numbers.

## Step 6: Photo to text

**Value on its own:** the user takes a photo of a page or a poster and gets its words.

Scope:
- Text recognition (OCR: software that reads the letters in an image) turns the photo into text. The text goes into step 4.
- Research: recognition on the device or in the browser (for example Tesseract.js, or the text recognition of the operating system) or a paid service. Compare privacy and quality on book pages and posters.
- Needs step 4 only, not step 5.

## Step 7: Speech to text

**Value on its own:** the user records speech and gets its words.

Scope:
- Transcription turns speech into text. The text goes into step 4.
- Research: the browser Web Speech API or a service (for example a Whisper-type model). Compare privacy and quality, as in step 6.
- Needs step 4 only.

## Risks

| Risk | Where | Why it matters | First answer |
|---|---|---|---|
| Homographs | Steps 0 to 4 | A text match on "bank" can join two meanings. | The meaning key; a weak match never hides; the user decides on the review screen. |
| A lexicon rebuild renames a sense label | Steps 0, 2 | A stored key can lose its match, and hiding or matching changes without a warning. | The count check after each rebuild (step 0). |
| LLM cost | Step 5 | Each paste can cost tokens. | Numbered-choice prompts, the result cache, the per-user grant, the off switch, later a quota. |
| Estonian quality in the LLM | Step 5 | Estonian has less training data, so wrong choices are more likely. | Test sentences per language in the research and the test set. |
| SQL speed of the hiding match | Step 2 | The match runs in each word list and Practice query. | An index on the text forms and a measured speed check in the step plan. |
| Batch size | Steps 3, 4 | A long list or text makes many lookups (and Ekilex calls for Estonian). | A size limit per batch, decided in step 3. |
| GDPR | Steps 5 to 7 | User text, photos or speech go to an outside service. | DPA, Privacy Policy update and the per-user grant before any send. Prefer recognition on the device. |
| Merge loses data | Step 1 | A dropped translation deletes its practice history. | The merge screen shows what is deleted before the user confirms. |

## Documents at the end

- New: `features/word-intake.md`, the live spec of the whole category.
- `features/autocomplete.md` gets sections from steps 0, 3 and 4 (the meaning key, the batch draft, the form → lexeme index).
- `features/tags.md` and `features/words-list.md` get sections from steps 1 and 2 (merge, the hiding rule, the "Hidden" tab, the clone review).
- `features/admin.md` gets the LLM grant (step 5).
- `features/landing-and-legal.md` gets the Privacy Policy change (step 5).
- Research files: the LLM provider study (step 5), the OCR study (step 6), the transcription study (step 7).

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| | | | |

## Decisions log

| # | Date | Step | Decision | Rejected |
|---|---|---|---|---|
| WI-1 | 2026-11-28 | All | Build without an LLM first. Use an LLM only for what Ladu cannot do, with few tokens. | An LLM-first design. |
| WI-2 | 2026-11-28 | All | Text-only LLM. Photos use text recognition. | Image input; agents. |
| WI-3 | 2026-11-28 | All | The LLM layer is one reusable service, not a one-off. | A feature-specific LLM call. |
| WI-4 | 2026-11-28 | 0 | The meaning key is on the word (one concept = one meaning). | A key per translation (the entry choice is about forms, not meaning). |
| WI-5 | 2026-11-28 | 0 | The key is a natural key (English lemma + part of speech + sense label; exact shape in the step plan). | A lexeme row id (not stable across rebuilds). |
| WI-6 | 2026-11-28 | 0 | Backfill by inference. No match or an unclear match keeps no key. | Asking the user for each old word. |
| WI-7 | 2026-11-28 | 0 | A count check of unmatched keys after each lexicon rebuild. | No check. |
| WI-8 | 2026-11-28 | 1 | Three match strengths: meaning, strong text (2+ languages), weak text (1 language). One shared matcher. | A matcher per feature. |
| WI-9 | 2026-11-28 | 1 | The warning never blocks. A merge screen resolves duplicates. | Blocking duplicates; a warning with no merge. |
| WI-10 | 2026-11-28 | 1 | Merge: per language, pick one translation; any translation can be dropped. | Automatic merge. |
| WI-11 | 2026-11-28 | 1 | Tags: union of both words. | Keep only the surviving word's tags. |
| WI-12 | 2026-11-28 | 1 | Practice history follows the kept translation. A dropped translation's history is deleted. Histories are not combined. | Combining histories (time decay, mixed answer records). |
| WI-13 | 2026-11-28 | 1 | `practice_configs.word_ids` entries of the removed word point to the surviving word. | Leaving stale ids. |
| WI-14 | 2026-11-28 | 1 | Keep one origin. When both words have one, the user picks. | A list of origins (schema change; hiding SQL and the clone code must handle many; Moderate cost for a rare case). |
| WI-15 | 2026-11-28 | 2 | Safe hiding rule: same key hides; with no key, only a strong text match hides; a weak match never hides; own words have priority. | Hiding on a weak match. |
| WI-16 | 2026-11-28 | 2 | A "Hidden" tab on a followed tag, with "show anyway" stored per user. | Hiding with no way back. |
| WI-17 | 2026-11-28 | 2 | Clone review: per word skip (default), clone anyway, or merge. | Clone all with no review. |
| WI-18 | 2026-11-28 | 3 | A pasted list has one language, chosen by the user. | Mixed languages in one list. |
| WI-19 | 2026-11-28 | 3 | One meaning is chosen automatically; more than one goes to the review screen; not found is filled in or dropped. | Asking about every word. |
| WI-20 | 2026-11-28 | 3 | Step 3 builds the review-and-save screen that steps 4 to 7 reuse. | A screen per input type. |
| WI-21 | 2026-11-28 | 4 | A dedicated form → lexeme index or table, rebuilt with the lexicon. | A scan of the `lexemes.forms` jsonb. |
| WI-22 | 2026-11-28 | 5 | Research the provider first (price, JSON output, 5-language quality, GDPR, rate limits). | Choosing a provider from memory. |
| WI-23 | 2026-11-28 | 5 | Staff turn LLM features on per user in the admin panel (the `user_badges` pattern). Later: all users with a quota (not built now). | Open to all users now. |
| WI-24 | 2026-11-28 | 5 | Every feature works fully without the LLM. | A feature that needs the LLM. |
| WI-25 | 2026-11-28 | 5 | First use: the sentence plus numbered candidates, the answer is one number. | Free-text answers (more tokens, harder to check). |
| WI-26 | 2026-11-28 | 6, 7 | Photo and speech feed step 4 and do not need step 5. They can come before step 5. | Making them wait for the LLM. |
| WI-27 | 2026-11-29 | 1 to 4 | The conflict rule: a language that both words have with a different base form cancels a text match. Strong and weak need no conflict. Related words go to idea I-22. | No conflict rule, with every text match only a review suggestion (more false merge suggestions, for example "caminar"). |
| WI-28 | 2026-11-29 | All | One branch and PR per step; split a step when its plan has more than about 6 to 8 slices or a half is useful alone. | Always one PR per step (large reviews for steps 1 and 2); grouping small steps (harder reviews). |
