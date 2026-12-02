# Word intake step 2: duplicates in tags (plan, 2026-12-01)

**Status:** built 2026-12-01 to 2026-12-02: two PRs, 12 slices, each PR with its own e2e spec (`follow-hiding.spec.ts`, `tag-clone-review.spec.ts`). PR 2a is in production. PR 2b is #182.
**PR and commits:** plan `5defef7`. PR 2a is #180 (`d3fb435`, `9a9ca34`, `4bf7bed`, `9177d38`, `c1e670e`, `19df460`; merge `ecbd5c0`). PR 2b is #182 (`2917423`, `49e0880`, `e2d3238`, `662c4e3`, `f3cfccf`, `b8c7d86`), then the redesign of the merge queue (`87bcc87`, `6cf45c6`) and of the clone review (`d107e4f` to `7d4e238`). The fold is the commit after these.

**Decisions kept** (full text: `features/word-intake.md`):
- FC-1, FC-2: the hiding is computed on each request. SQL finds the candidate pairs; `classifyMatch` decides. Nothing is stored except reveals and the queue.
- FC-3, FC-4: only a `meaning` or `strong` match hides; own words win. The ids go to SQL as one array parameter (the 65,535 bind limit).
- FC-9, FC-24, FC-25: "Show anyway" is stored per user. The end of a follow removes it; a merge moves it to the kept word.
- FC-13, FC-15: the server finds the clone matches again inside the transaction. No `choices` means the old clone.
- FC-17, FC-26: the queue is stored. `source_tag_id` is the new tag, or null without "Keep the tag".
- FC-19, FC-20, FC-28, FC-29: the bulk rules, the 200 limit (the page sends batches), and a merge points waiting pairs to the kept word.

**Plan versus built:**
- The speed check first gave 39 to 56 ms at p95, because the two servers were started in different ways. It gave 14 to 22 ms when measured again (gate passed).
- O-5: the user chose to delete reveals on unfollow (FC-24), not the recommended option.
- The jump to the queue moved from slice 2b-2 to 2b-4, where the queue exists.
- After the e2e gate the user redesigned both pages. The queue is cards with a decision for each pair and "Finish merge" (nothing merges before it). The clone review is cards with a column of choice buttons.
- Each own word in two pairs needed a history count that follows the merge order (Review log 18).

**Known traps:**
- The pair join is per language, not per case name (Spanish adjectives have two base cases). Drop empty forms.
- `foreign_form` must be `AS MATERIALIZED`, or Postgres skips the search-key index.
- `visibleWordCondition` must stay without the hiding rule, so an answer for a hidden word still saves.
- `cloneReview.ts` and `copies.ts` must not load a controller.
- Open (in the live spec): the new strings are not reviewed by a native speaker.

**Old text:** `git log -- .context/plans/word-intake-2-follow-clone.md`
