# Word intake step 1: duplicate warning and merge (plan, 2026-11-30)

**Status:** built 2026-11-30: two PRs, 9 slices, each PR with its own e2e spec. PR 1a is in production. PR 1b was open when this was written.
**PR and commits:** plan `1182807`. PR 1a is #178 (`756cd48`, `f47e020`, `f3cc6b3`, `293afff`; merge `00dcef8`). PR 1b is #179 (`ad74484`, `9987e6f`, `fe96553`, `48e3366`, `ff17114`, `e998d7f`, `c4a97ca`). The fold is the commit after these.

**Decisions kept** (full text: `features/word-intake.md`):
- WI-8, WI-27, DM-9: one matcher and its rule order; steps 2 to 4 call it.
- DM-2: an `inferred_tie` key counts as no key, also when the client sends a meaning.
- DM-3: the older word stays. The server decides.
- DM-4, WI-12: practice history follows the kept translation; a deleted translation loses it for every user.
- DM-11, DM-12: one transaction with a row lock.
- DM-13: a locked meaning stays, also when it does not fit.
- DM-16 to DM-20: what the merge screen shows, how the user chooses, and where Back goes.

**Plan versus built:**
- The practice data of the preview got the Mastered / Revise mark.
- DM-13 changed: the first rule kept only a meaning that fits.
- A "Keep" button on each card replaced the radios; a card that goes is gray and labelled (user, after the screen was built).
- The page of a removed word is skipped on Back (found while building).
- A moved tag link keeps its date.
- The audit of the PR 1b tests ran 10 code mutations; 5 survived. Four tests were added and one assertion.

**Known traps:**
- Change `searchKeySql` only with a migration that rebuilds the index.
- In the merge, move the practice rows before the removed word is deleted, else the cascade deletes the history of every user.
- The refresh after a merge must skip the preview. No test can see a break of this rule in jsdom.
- The merge lock does not stop a merge and an edit that run together (accepted, as two edits).
- Open (in the live spec): the new strings are not reviewed by a native speaker; the French duplicate note says "vous".

**Old text:** `git log -- .context/plans/word-intake-1-duplicates-merge.md`
