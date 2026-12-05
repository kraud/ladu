# Word intake step 3: paste a word list (plan, 2026-12-03)

**Status:** built 2026-12-03 to 2026-12-05: two PRs, 11 slices and 38 UI polish iterations, each PR with its own e2e spec (`paste-word-list.spec.ts`, `paste-word-list-complete.spec.ts`).
**PRs and commits:** PR 3a is #184 (merge `f328254`). PR 3b is #185 (branch `word-intake-3b-todo-merge`). The fold is its last commit.

**Decisions kept** (full text: `features/word-intake.md`, "Paste a list"):
- PL-1, PL-15, PL-19: a best guess for every word; "To confirm" only for a real choice; the sense order weights the English rank.
- PL-5: intake items with hints are the base of steps 4 to 7. A hint is used only when the dictionary has it.
- PL-9, PL-10: no server-side batch; the state is in the browser; the batch body is up to 1 MB.
- PL-20 to PL-25: one save at the end; words are completed in Add word (list mode) and merges resolved before it.
- PL-28 (FC-30): the tag clone does its merges too; the merge queue is gone; the table `merge_queue` stays (I-26).
- PL-26, PL-27, PL-29 to PL-32: decided in the UI polish.

**Plan versus built:**
- 3b was planned with a to-do list and the merge queue after the save. It was planned again on 2026-12-04: nothing is saved before the end.
- The step was estimated as one PR. It was two.
- The polish changed most screens: tabs, tables, word cards, a word box in place of the text area.
- An invented English noun has no fallback, so the e2e specs seed their own dictionary words.
- A case value over 500 characters answers 500, in `POST /api/words` too. Not changed.

**Known traps** (more in the live spec):
- Ekilex selects the Estonian word by the English word, not by the meaning (PL-29).
- The local and the CI dictionaries differ: a paste spec must not use real words.
- A batch of 50 rows must keep the limit of 4 lookups at the same time.
- Open (in the live spec): strings not reviewed by a native speaker; the word box not tried on a real phone. The "Gurke" fault was fixed on 2026-12-05: `2026-12-word-intake-sense-labels.md`.

**Old text:** `git log -- .context/plans/word-intake-3-paste-list.md`
