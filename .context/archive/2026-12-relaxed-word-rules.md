# Relaxed word rules and the "Non-gradable" default (plan, 2026-12-01)

**Status:** done 2026-12-01. Not released when this was written. Full e2e run: 156 of 156 passed.
**PR and commits:** plan `bed32da`, `d14b811`. Slice 1 `50cba7f`, slice 2 `e7592e8`, hint `4eb6289`. Slice 3 (e2e and this fold) is the commit after these.

**Decisions kept:**
- RW-1, RW-4: autocomplete selects "Non-gradable" for an adverb with no degree data, in all five languages (`features/adverb-gradability.md`, Q3).
- RW-5: the default never replaces a choice or a typed degree (same file, section 2).
- RW-6: the default is added at lookup time, not in the selectors (same file, section 2).
- RW-2, RW-3: the Spanish gerund and participle and the Estonian adjective comparative are optional (`features/word-forms/validation.md`).
- RW-7: with no comparative, the Estonian adjective superlative shows the hint "+ comparative" (`features/word-forms/forms-adjectives-adverbs.md`).

**Plan versus built:**
- RW-7 first used the French hint. It was cut off, so the field got a shorter text.
- The stored words were counted before the release: staging 0 of 14 fail, production 0 of 217.

**Known traps:**
- The default is often wrong where a source has few degree forms (Spanish, German and French: 99% or more of the adverbs have no degree data).
- A save drops hidden fields. A lookup that overwrote the radio would delete typed degrees.
- `scripts/onboarding/pool-overrides.json` still has values for the optional fields. They are good data.

**Old text:** `git log -- .context/plans/relaxed-word-rules.md`
