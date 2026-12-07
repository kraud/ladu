# Word forms that a pasted text needs (plan, 2026-12-07)

**Status:** built 2026-12-07 (branch `word-intake-4b-paste-text`). Not yet loaded on staging or production: `../guides/infrastructure-guide/02-environments-and-databases.md`, "The files with the text forms".

**Fault:** a pasted "starving" did not find the verb "starve". The lexicon had no such form, and similar forms were missing in Spanish, French and German.

**Built:** 77 index-only cases, and the last-choice rule with migration `0041`. Rules: `../features/word-intake.md`, "The forms of the index".

**Measured** (local, full lexicon, rows of `lexeme_forms` before → after): EN 827,728 → 869,651; ES 437,830 → 595,490; FR 279,077 → 360,154; DE 256,647 → 408,166 (+59%, kept). The table grew from 221 to 277 MB; `lexemes` stayed 341 MB. Load and extract times did not change much.

**Decisions kept:**
- One source (`lexemes.forms`); no new field in the word form.
- No data migration: the new forms come with a load by hand, staging first.
- Estonian is not in scope (idea I-29); inflected past participles are not either (idea I-30).

**Plan versus built:**
- The plan expected the existing order to handle two base forms for one form. It did not ("Haus" opened as "hausen"), so the last-choice rule was added.

**Known traps:**
- A release without the index-only cases shows them in the autofill if the new files are loaded. Load the old files before such a rollback.

**Old text:** `git log -- .context/plans/lexicon-text-forms.md`
