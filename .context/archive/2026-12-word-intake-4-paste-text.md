# Word intake step 4: paste a text, no LLM (plans, 2026-12-05 to 2026-12-08)

**Status:** built 2026-12-05 to 2026-12-08: two PRs, each with its own e2e spec (`paste-word-list-forms.spec.ts`, `paste-text.spec.ts`). Three plans: `word-intake-4-paste-text.md` (the step), `word-intake-4b-auto-finish.md` (the automatic result, slices A1 to A5), `word-intake-4b-limits.md` (3,000 characters, 250 words, groups; slices L1 to L4).
**PRs and commits:** PR 4a is #187 (merge `7c9834b`): the form index `lexeme_forms` and base forms in a pasted list ("wrote → write"). PR 4b is branch `word-intake-4b-paste-text`: the text page `/add-words-from-text`, `extract`, "Choose words", the text panel, the automatic result, the limits, 30 polish rounds. The fold is its last commit.

**Decisions kept** (full text: `features/word-intake.md`, "Paste a list" and "Paste a text"):
- PT-1 to PT-3: a server endpoint `extract` splits and groups; the browser sends the chosen base forms to `resolve`; a "Choose words" stage. Steps 6 and 7 reuse `extract`.
- PT-11 to PT-13: `lexeme_forms` holds only word-form cases; the word itself comes first in `resolve`.
- PT-4, PT-14: written stop lists; common before not-found.
- PT-18 to PT-22: the text has its own page and a text panel on stages 2 to 5.
- AF-1 to AF-20: "Get words automatically" runs all stages on a copy of the state and shows one result (atomic); a guess is marked; no merge; "Finish automatically" runs from the current stage, and with no change it makes no call and shows no loading screen.
- LM-3 to LM-5: 250 words for a text and a list; `resolve` and `drafts` in groups of 100 (25 with Estonian); one batch save of 250; 3,000 characters.

**Measured:**
- `lexeme_forms` on the dev database: 1,898,709 rows; table 142 MB, index 69 MB; migration `0040` about 17 s; a lookup of three forms under 0.1 ms.
- `extract` with 3,000 characters: German 44 ms (first call), 10 ms (next); English 18 ms, 9 ms.
- 250 words: `resolve` 65 to 104 ms and `drafts` 59 to 183 ms for each group of 100 (English); one tick on a slow phone 0.1 s after the L4 fix (was 0.7 to 0.9 s).

**Plan versus built:**
- The plan had one page with a "Word list / Text" toggle. The user asked for a page of its own and a text panel (slices 4b-T1 to 4b-T5).
- The automatic result was not in the step plan; it became its own plan (2026-12-07). The manual path stays in the caret of the input button (A5).
- The limit went 50 → 100 → 250 words, and 5,000 → 3,000 characters.
- The e2e seed prefix is `zztext`, not `zzintake`: the cleanup of another spec would delete its rows.

**Known traps** (more in the live spec): the stop lists and the new texts are not reviewed by a native speaker; Estonian with many words can be slow (Ekilex); multi-word forms are not found (I-32).

**Old text:** `git log -- .context/plans/word-intake-4-paste-text.md .context/plans/word-intake-4b-auto-finish.md .context/plans/word-intake-4b-limits.md`
