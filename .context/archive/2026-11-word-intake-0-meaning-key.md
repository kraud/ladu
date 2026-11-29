# Word intake step 0: the meaning key (plan, 2026-11-29)

**Status:** done 2026-11-29 on branch `multi-word-intake-process`: 6 slices, local database backfilled, checked on localhost by the user. Open: the staging and production backfill after the deploy, and the review of the new strings (both in `features/autocomplete.md` §5).

**PR and commits:** one PR with the word-intake roadmap (not opened when this was written). Plan `af89762`; slices `d3b9022`, `5eea29e`, `2e4e3fb`, `e247edc`, `aeb94a6`, `f8c0139`, `7f2f91d`, `bbcb54f`; Drizzle fix `aaa54e3`. The docs fold is the commit after these.

**Decisions kept** (full text: `features/autocomplete.md` §6):
- M-2: the key is part of speech + lemma + sense label. Never a row id or the position numbers.
- M-4: one inference; every write path uses it.
- M-8: an edit never changes a stored key by itself.
- M-9: no key comes from the client without a check.
- M-15: a locked word is never changed by a script.
- M-16 (tests per slice, one e2e spec) and M-17 (one PR with the roadmap) applied to this plan only.

**Plan versus built:**
- `baseFormOf` became `baseFormsOf` (a list): the dictionary spells pairs in more than one way (M-18).
- An edit that changes no base form asks nothing: 5 of 581 pool senses do not fit their own words.
- The meaning line also shows in a "Start from a word" draft (user, localhost check).
- The e2e journey changes the German infinitive twice more instead of the clue.
- Three fixes outside the feature: the word edit ran two inserts outside its transaction (adding a language answered 500; on `main` until this merges); the edit accepted `user` and `partOfSpeech`; `db:generate` and `db:migrate` could not load `drizzle-orm`.

**Known traps:**
- A later dependency update can put `drizzle-orm` into `backend/node_modules` again. Move its `package-lock.json` entry to the root; `npm dedupe` does not.
- A test that runs before the fix showed a worse bug than the plan recorded. Run the regression test first.
- Local backfill: 1,252 words, 897 `inferred`, 291 `inferred_tie`, 64 without a match (old test data). The e2e run used the fixture dictionary only.

**Old text:** `git log -- .context/plans/word-intake-0-meaning-key.md`
