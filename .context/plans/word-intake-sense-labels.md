# Plan: no slang or vulgar sense as the first choice of the word intake

Status: **approved, not designed** (2026-12-05). It was backlog idea I-27. "Paste a list" is in production, so the fault is live.

## Fault

For a pasted German list, "Gurke" preselects the meaning "lemon" (apparently slang for a bad car: Estonian "sidrun", French "chiotte", which is vulgar), not "cucumber".

The order of the senses comes from `senseSortKey` (`backend/services/dictionary/translate.ts`, PL-19 of `../features/word-intake.md`, `../research/word-intake-sense-order.md`).

## Before the design

1. Check the senses of "Gurke" in `lexeme_translations`.
2. Check whether the import keeps the Wiktionary labels of a sense (slang, vulgar, figurative).
3. Measure how often such a sense is the first choice, in each list language.
4. Decide the rule with the user, for example: such senses go last. A change of the rule needs a new measurement and an update of the research file.
