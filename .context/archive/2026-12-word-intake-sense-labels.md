# Word intake: no slang or vulgar meaning as the first choice (plan, 2026-12-05)

**Status:** built 2026-12-05, one PR in 4 slices (branch `word-intake-sense-labels`). Not yet loaded on staging or production: `../guides/infrastructure-guide/02-environments-and-databases.md`, "First load of format 2".

**Fault:** a pasted German "Gurke" gave "lemon" (slang: a bad car), not "cucumber". The sort rule used no label.

**Decisions kept** (full text: `features/word-intake.md`, PL-33; evidence: `research/word-intake-sense-order.md`, "Sense labels"):
- Only slang, vulgar, derogatory, offensive and slur move a meaning, after every other meaning.
- Informal and colloquial do not: "Papa" would give "pope".
- The ingest stores the wider list of labels, so a later change needs no new rebuild.
- Only the word intake and the translate route. "Start from a word" keeps its order.
- The "To confirm" rule (PL-15) did not change.

**Plan versus built:**
- The new test dictionary moved from slice 1 to slice 2: the old loader refused the new format.
- No new e2e spec: the test dictionary has no English ranks. A backend test covers the rule. All 159 e2e tests passed.

**Known traps:**
- Wiktionary does not link a translation table to a meaning. The link is by shared words, with the first line of a definition only, so some links are wrong.
- A local e2e database keeps its old translation rows (`--if-empty`). Empty the table after a fixture change.

**Old text:** `git log -- .context/plans/word-intake-sense-labels.md`
