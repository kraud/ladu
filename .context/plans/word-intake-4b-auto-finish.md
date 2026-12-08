# Plan: Word intake 4b, automatic finish (text to words in one step)

Status: **In progress. Planned on 2026-12-07. Slices A1 to A4 built on 2026-12-07; next: slices 4b-5 and 4b-6 of the step-4 plan.** This plan adds to PR 4b of `.context/plans/word-intake-4-paste-text.md` (branch `word-intake-4b-paste-text`, not merged). Slices 4b-5 (e2e, docs) and 4b-6 (close) of that plan run after this plan.

Goal: a fast path from a pasted text to saved words. A user who trusts Ladu accepts the automatic result in one step. A careful user goes through the five steps. Later an LLM will make the part-of-speech and meaning guesses better, so most users will accept. This plan builds the automatic pipeline now, with the current rules (no LLM).

Success:
- (a) The user pastes a text and clicks "Find words". Ladu shows the counts and the marked text. The user chooses a tag and clicks "Save N words". The user does not go through the steps.
- (b) "Go through the steps" opens the 5-stage view. The automatic choices are already applied, and the user can change all of them.
- (c) "Finish automatically" in the steps view keeps every choice of the user and fills the rest.
- (d) The server does not change.

## Branches and PRs

| PR | Branch | Slices | Useful alone because |
|---|---|---|---|
| 4b: paste a text (not merged) | `word-intake-4b-paste-text` | A1 to A4 of this plan, then 4b-5 and 4b-6 of the step-4 plan | The user saves the words of a text in one step, or goes through the steps. |

- Each slice is one commit. The user makes all commits. Never commit yourself.
- After each slice, give a suggested commit message. End it with the attribution line that the session gives.
- The PR ends with the gate of slice 4b-5 (`npm run test:e2e` from the repository root).

## How to work through this plan

- First read `CLAUDE.md` ("How we work together"). All writing is in ASD-STE100 Simplified Technical English: short sentences, active voice, simple words, one instruction in each sentence. Then read `.context/README.md`, `.context/guides/testing-policy.md`, `.context/features/word-intake.md` (sections "Paste a list" and "Paste a text"), and the step-4 plan (slices 4b-P, 4b-T1 to 4b-T5, 4b-5, 4b-6).
- Do one slice at a time. Start each slice with its "Overview for the user". Say it to the user **before** you change a file. Explain each new concept. Stop at the end of each slice. Give the suggested commit message and wait for the user.
- Write tests and docs in the same slice as the code. Write functional tests by default (testing policy §2). Frontend tests use Vitest and MSW. The intake fake (`frontend/src/test/msw/intakeHandlers.ts`) is opt-in for each test.
- Never pipe a test command through `tail` or `head` when you check pass or fail.
- "Open points" lists the gaps that the user has not decided. Each point names the slice where it closes. At the start of that slice, present the open points of the slice together, sorted by severity, with the recommended option first (CLAUDE.md, "Present issues by severity"). Record each answer in the Review log.
- Before you build any UI, read `.context/design/README.md`, `05-components.md` section 0 and `07-agent-checklist.md`. Use only the parts that this plan names. **Ask the user before you add any other UI part.**
- Show the proposed English strings to the user at the start of each UI slice. Write the approved strings in all five files: `frontend/public/locales/{en,es,de,ee,fr}/wordRelated.json` (Estonian is `ee`). Groups: `addWordsPage` (new subgroup `auto`) and `textPanel`.
- For a browser check, sign in with the test account in `.dev-accounts.json` (git-ignored). Do not make throw-away accounts. Do not save words in the browser check unless the user says so.
- After each slice, add an "As built" note under the slice: what was different from the plan, what you found, and the test counts.
- Do not add scope that is not in this plan. Do not drop a decision of the Decisions log.
- The list page `/add-words` (the same `IntakePage` with `mode="list"`) must not change. All list-mode tests must stay green with no change.

## Concepts (plain language)

- **Pure function.** A function that only reads its inputs and returns a result. It does not call the server, it does not read storage, and it does not change its inputs. The same inputs always give the same result. This makes it easy to test: a unit test gives inputs and checks the result. `summarize()` and `draftRequest()` are pure functions today. The new rules (`autoFinish.ts`) and the new counts (`autoSummary`) are pure too.
- **Reducer and action.** The wizard state changes only through `intakeReducer(state, action)` (`intakeState.ts`). An action is a small object that names one change, for example `{ type: 'confirm', rowIds, confirmed: true }`. The reducer is a pure function: it returns a new state and does not change the old one.
- **A local copy of the state.** Because the reducer is pure, code can call it outside React: `let copy = intakeReducer(copy, action)`. The page does not see these steps. The automatic run works on such a copy: it calls the server, applies the answers and the rules to the copy, and only at the end gives the final copy to the page.
- **Atomic update.** An update that happens completely or not at all. The automatic run makes up to three server calls. If the second call fails, the page must not show a half-done state. So the run dispatches one action (`autoFinished`) with the final state, only after every call succeeded. A failure dispatches nothing: the state stays as it was.
- **Pipeline.** A fixed order of parts, where each part uses the result of the part before it: extract (find words) → resolve (look up meanings) → drafts (build words) → rules (fill the user's decisions).
- **A rule.** One function for each stage. It reads the state and returns the existing reducer actions that a user would do on that stage ("confirm this word", "keep this word as is", "Dismiss all"). A rule only touches what the user did not decide.
- **A guess.** A word with a meaning that "To confirm" would ask about. The rule confirms it with the meaning that Ladu chose first, and marks the row `autoConfirmed`. A user action on the row (confirm, choose, set part of speech) removes the mark. "N meanings are a guess" counts the rows with the mark.
- **View and stage.** The stage is the step of the wizard (Input, Choose words, Part of speech, Meaning, Summary). The view is what the text page shows: the Input view (stage 1 with no step list), the automatic result (view 2), or the steps (today's page with the step list). The new field `view` holds it.
- **The "Dismiss all" ticks.** Two booleans of the state (`dismissIncomplete`, `dismissNotFound`). They leave out all unfinished words of the Incomplete tab or the Not found tab at the save. They do not touch a corrected word. The automatic run sets both, so the save does not wait for these words, and in the steps view the words stay in their tabs and the user can still complete them.
- **Tooltip.** A small box with text that opens on hover, on focus and on a tap (a phone has no hover). The app has `components/ui/tooltip.tsx` and `components/common/IconTooltip.tsx`.
- **StatCard.** The tile of the dashboard: a big number, a label and a sub line (`features/metrics/components/StatCard.tsx`).

## Facts from the code (checked on 2026-12-07)

Paths are under `frontend/src/features/intake/` unless they start otherwise.

### The page

- `pages/AddWordsPage.tsx`: `IntakePage` (`:47`) serves both pages. Mutations `resolve`, `extract`, `build`, `save` (`:53` to `:56`). `pending` (`:67`). `summary` is computed only on the summary stage (`:76`); `historyLost` from it (`:78` to `:80`).
- `findWords` (`:82` to `:97`): in text mode it only calls `extract` and dispatches `extracted` (`:83` to `:87`).
- `lookUp` (`:100` to `:106`): `lookupRequest(state)` → `resolve` → `resolved` with `forms`.
- `buildWords` (`:108` to `:116`): `draftRequest(state)`; no call when it has no items (`:111` to `:114`); then `drafted`.
- `saveWords` (`:118` to `:154`): items from `summary.fresh` and `summary.have` (a skipped row goes only when it has a match, `:122` to `:125`); the tag body (`:127` to `:129`); a refused merge loses its choice (`:141` to `:149`); after success it opens the tag page or `/words` (`:137` to `:138`).
- `startOver` (`:156` to `:163`): resets the four mutations and dispatches `reset` with `initialState`.
- Text panel sections only when the stage is not `paste` (`:166` to `:184`). Header with "Show text" and "Start over" (`:189` to `:226`). `IntakeStepper` (`:230` to `:238`). `PasteStage` with `failed` (`:240` to `:249`). `SummaryStage` (`:255` to `:278`; `onTagChange` `:262` to `:265`; `onSave` with the merge confirm `:274`). Merge `ConfirmDialog` (`:280` to `:290`). Text mode is inside `SidebarLayout` (`:305` to `:315`).
- `frontend/src/app/router.tsx:225` to `:231`: `/add-words-from-text` with `staticData: { sidebar: true }`.

### State and reducer

- `intakeState.ts`: `initialState` (`:18` to `:36`); `IntakeAction` (`:38` to `:62`).
- `rowOf` (`:71` to `:92`): a new resolve answer keeps the old `chosen` when its group still exists (`:73` to `:75`), `confirmed` only together with it (`:88`), and `dropped` (`:89`). It gives a new `version` (`:83`). It does **not** copy `drafted`, `draftedVersion`, `asIs`, `decision`, `merge` or `movedSeen`.
- `isNotFound` (`:95`), `needsConfirm` (`:103` to `:104`), `meaningTab` (`:113`).
- `draftRequest` (`:141` to `:164`): skips a dropped or not-found row, and a row whose `draftedVersion === version` (`:147`).
- `STAGES` (`:171`); `sourceOf` (`:175` to `:179`) has no `view`; `intakeReducer` (`:181` to `:188`): `reset` returns its state as is (`:183`); `resolved` and `extracted` set `reached` to the new stage (`:185`).
- `extracted` (`:196` to `:209`): a row with the same id keeps its tick and choice; sets stage `choose`.
- `resolved` (`:243` to `:254`): resets `dismissIncomplete`, `dismissNotFound`, `summaryTab` (`:248` to `:250`); stage `partOfSpeech` with Auto-select (`:251`).
- `setPartOfSpeech` (`:255` to `:266`): keeps `confirmed` only for the same part of speech.
- `keepAsIs` (`:269` to `:271`) is a **toggle** (`asIs: !row.asIs`).
- `choose` (`:277` to `:282`): the same group returns the row unchanged (`:279` to `:280`); another group sets `confirmed: true`.
- `confirm` (`:285` to `:286`): sets `confirmed` to the given value.
- `drafted` (`:287` to `:306`): resets the two dismiss ticks (`:295` to `:296`); goes to `summary` only from `meaning` (`:299`); resets `asIs`, `decision`, `merge` of a re-drafted row (`:303`).
- `setSaveOptions` (`:311`). `restore` (`:367` to `:375`): `{ ...initialState, ...stored }`, so a new field gets its default and a stored field comes back. `useIntakeState` (`:377` to `:382`) writes the state on each change.
- `types.ts`: `Stage` (`:181`); `IntakeRow` (`:193` to `:216`); `IntakeState` (`:220` to `:247`; dismiss ticks `:240` to `:243`; `summaryTab` `:245`); `ExtractState` (`:62` to `:71`); `ExtractToken.rowId` is the id of an **extract row** (`:49` to `:53`), not of an intake row.

### Choose words and summary

- `chooseWords.ts`: `MAX_SELECTED = 100` (`:12`); `defaultTicks` ticks only group `new`, the 100 most relevant by base key (`:27` to `:52`); `baseKeyOf` (`:84`); `selectedKeys` (`:91`); `lookupRequest` (`:102` to `:121`).
- `summary.ts`: `SummaryRow` (`:15` to `:44`; `leftOut` `:30`, `decision` `:39`); `goodLanguages`/`canKeep` (`:70` to `:73`, 2 languages); `summaryTabOf` (`:84`); `summarize` (`:93` to `:169`). Defaults FC-13 (`:103` to `:104`): a sure duplicate or a row with `sameAs` is `skip`, a weak match is `add`. A completed row goes to `fresh` or `have` (`:118` to `:133`). `notFound` also holds a found row with no part of speech (`:134` to `:136`). A row goes to `incomplete` unless it is drafted, kept as is, can keep and is not dropped (`:146` to `:149`).
- `stages/SummaryStage.tsx`: unfinished counts honour the dismiss ticks and skip dropped rows (`:121` to `:127`); `saveCount` counts Add and Merge (`:129` to `:131`); `unresolved` merges (`:132`); `skippedOwn` (`:156`); `tagMissing` (`:157`); `waits` (`:159` to `:163`); "Dismiss all" only sets the booleans (`:300` to `:308`); footer with `FooterTagPicker` (`:401` to `:434`); the Save rule (`:428`). **Verified:** "Dismiss all" never touches a corrected word: a corrected word (completed, or kept as is with `canKeep`) is in `summary.fresh` or `summary.have`, not in `incomplete` or `notFound`, and only those two lists are counted and left out.
- `stages/MeaningStage.tsx`: `unconfirmed` (`:68`); "Build words" is off while a word is unconfirmed (`:244`).
- `stages/PasteStage.tsx`: `canFind` (`:49`); `fieldset disabled={pending}` (`:67`); the failure alert with Retry (`:184` to `:191`; text mode string `paste.textFailed`); the footer button (`:195` to `:200`).
- `components/IntakeStepper.tsx`: the stage list (`:37` to `:43`).

### Text panel and shared parts

- `components/StageTextPanel.tsx`: `cardOf` maps an extract row id to an intake row with `baseKeyOf`, only for a ticked row (`:56` to `:59`).
- `components/TextPanel.tsx`: props (`:45` to `:67`); a word with no card is a `span` (`:96` to `:101`); a word button has `tabIndex={-1}` (`:104`) and calls `onWord` (`:110`).
- `components/MarkLegend.tsx`, `markLook.ts` (a coloured mark can have `border: 'dashed'`), `partOfSpeechColor.ts` (`--pos-*` for six parts of speech).
- `components/MeaningMark.tsx`: the meaning text is `senseLine({ english: lemma, sense }, language) || lemma` (`:37`).
- `frontend/src/components/common/IconTooltip.tsx` (`:23` to `:44`): controlled `open`, `closeOnClick={false}`, a tap sets `open`. `frontend/src/components/ui/tooltip.tsx` (`:17` to `:40`).
- `frontend/src/features/metrics/components/StatCard.tsx`: `value: string`, `label`, `sub?: ReactNode` (`:5` to `:16`). Used by `UserInfoPanel.tsx:6` and `StatCard.test.tsx:3`.
- `frontend/src/components/common/StickyFooter.tsx` (`:10` to `:43`).
- `.context/design/05-components.md` section 0: TextPanel row (`:30`), "Big counts" row ("move it to `components/common/` at its next change", `:46`), IconTooltip (`:50`), StickyFooter (`:55`); pattern row "Stat card" (`:115`).
- One breakpoint, 920 px (`frontend/src/lib/useMediaQuery.ts`, `MOBILE_QUERY`); the app uses `min-[921px]:grid-cols-2` (`features/words/merge/MergeRow.tsx:32`).

### API, fake, tests

- `api.ts`: `resolveIntake` (`:6`), `extractText` (`:12`), `buildDrafts` (`:19`), `saveBatch` (`:25`). `hooks.ts`: `useResolveIntake`, `useExtractText`, `useBuildDrafts` (`:13` to `:15`); `useSaveBatch` clears the stored state on success (`:18` to `:29`).
- `backend/services/intake/types.ts:99`: `resolve` and `drafts` take 1 to 100 items. **An empty list is a 400.**
- `frontend/src/test/msw/intakeHandlers.ts`: options (`:10` to `:29`); the failure counters count from the **first** call (`:34` to `:39`); `foundWord` (`:111`), `tokensFor` (`:133`), `extractRow` (`:147`).
- `pages/AddWordsPage.test.tsx`: `open` (`:23`); describe "text mode" (`:1182`); "sends the text to extract…" (`:1226`); "shows 'Choose words' in the step list only in text mode…" (`:1250`); describe "'Choose words', complete" (`:1290`); helper `toChoose` (`:1308`, 16 uses); panel tests (`:1438`); summary panel tests (`:1571`); "shows an alert with 'Try again' when the lookup fails" (`:1636`).
- `e2e/tests/paste-text.spec.ts` does not exist yet (slice 4b-5 adds it).
- Locale: `addWordsPage.paste.finding` ("Finding words…"), `paste.textFailed`, `choose.retry` ("Try again"), `meaning.building`, `summary.save_one/_other`, `textPanel.*` exist. There are no plural names of the parts of speech (`common:partOfSpeech.*` is singular; `frontend/src/lib/words.ts:78`).

### Corrections to the design (obvious fixes; the plan applies them)

1. **`rowOf` loses the guess mark.** It keeps `confirmed` with a kept choice (`intakeState.ts:88`) but would not keep `autoConfirmed`. A new resolve answer would turn a guess into a user confirmation. Fix (A1): `rowOf` keeps `autoConfirmed` together with `confirmed`.
2. **From stage 2, the run drafts every row again.** `rowOf` gives a new `version` and no `drafted` (`:80` to `:91`), so `draftRequest` sends all rows. It also drops a merge, a "Keep as is" and a Skip/Add choice of the row. "Drafts only gets changed rows" is true only for a run from stages 3 to 5. This is the same as "Look up" today. No change; the docs say so.
3. **`keepAsIs` is a toggle** (`:269` to `:271`). The rule sends it only for a row with no `asIs`.
4. **`resolve` and `drafts` refuse an empty list** (`backend/services/intake/types.ts:99`). The run skips a call with no items: no ticked word gives `resolved` with `items: []` on the local copy, with no call.
5. **The Save rule is inline in `SummaryStage`** (`:121` to `:163`). View 2 needs the same rule. A2/A3 move it to a pure `saveGate` in `summary.ts` and use it in both places (no change of behaviour).
6. **`choose` with the same group changes nothing** (`:279` to `:280`), so the guess mark stays. That is correct: the user did not choose.
7. **Token ids are extract row ids.** The map to an intake row is `cardOf` in `StageTextPanel.tsx:56` to `:59`. A1 moves it to a pure helper in `chooseWords.ts`, used by both panels.
8. **`saveWords`, `historyLost` and the merge dialog need `stage === 'summary'`** (`AddWordsPage.tsx:76` to `:80`). View 2 keeps stage `summary`, so it reuses them as they are.
9. **A stored text state with no `view` and a stage other than `paste`** can exist only in a developer's browser (PR 4b is not merged). The page treats it as the steps view (`viewOf`, A2).
10. **A text-mode test that reaches "Choose words" with "Find words"** breaks, because "Find words" now runs the whole pipeline. A2 updates these tests (see A2, "Tests").

## The order of the automatic run

The run starts at the current stage (`from`). It works on a local copy and dispatches one action at the end.

| Stage | Call | Rule |
|---|---|---|
| 1 Input | `extract`, only when `from` is `paste` or the state has no `extract` | None. `extracted` keeps the ticks and choices of the same row ids (`intakeState.ts:196` to `:209`). |
| 2 Choose words | `resolve` with `lookupRequest` (as "Look up"), when `from` is `paste` or `choose`. No ticked word: no call, `resolved` with `[]`. | None. The default ticks are "New" only (the 100 most relevant); the user's ticks stay. Existing, Common and Not in the dictionary are not ticked. |
| 3 Part of speech | — | None. A found word keeps the part of speech of `resolve`. A word with no part of speech ends in "Not found" of stage 5. |
| 4 Meaning | `drafts` with `draftRequest` (only changed rows; no call when it is empty) | Before the call: each row with `needsConfirm`, not confirmed and not dropped, gets `autoConfirm` (`confirmed: true`, `autoConfirmed: true`; the chosen meaning stays). The order does not change the call: `autoConfirm` does not change `version`. |
| 5 Summary | — | Existing: today's defaults (FC-13; a sure duplicate is skipped and tagged with `linkMatches`, PL-17; a weak match is added). **No merge.** Each row of `summary.incomplete` with `canKeep`, no `asIs` and not dropped gets `keepAsIs`. Then `dismissIncomplete: true` and `dismissNotFound: true`. Final: `stage: 'summary'`, `reached: 'summary'`, `view: 'auto'`, `summaryTab: undefined`. |

## Slices

### Slice A1: The rules, the guess mark and the counts (no UI)

**Overview for the user (say this first).** This slice writes the rules of the automatic run as pure functions, and the counts of the result. There is no UI yet, and the page does not change. Explain "pure function", "reducer and action", and "a guess". Say what each rule does (the table "The order of the automatic run"). Say the fix of correction 1 (`rowOf` keeps the guess mark). At the start, present OP-3, OP-4, OP-5 and OP-11 (they decide the counts).

**Files.**
1. `.context/plans/word-intake-4-paste-text.md`:
   - In the header status line, add: "Slices 4b-5 and 4b-6 wait for `.context/plans/word-intake-4b-auto-finish.md` (the automatic path)."
   - In slice 4b-5, "Files" 1, add: "The spec walks both paths: (1) the automatic path: the text, 'Find words', the cards, Save with a new tag, the tag page lists 'zzintakepet'; (2) the step path: 'Go through the steps', the step list to 'Choose words', then as written."
   - In slice 4b-6, add: "Also fold `word-intake-4b-auto-finish.md` into `features/word-intake.md`, name it in the archive record, and delete it."
   - Check that `.context/README.md`, "Plans in flight", has a row for this plan. If it does not, tell the user (the parent session adds it).
2. `types.ts`: `IntakeRow.autoConfirmed?: true` (doc comment: the automatic run confirmed the meaning; a user action on the row removes it). `IntakeState.view?: 'auto' | 'steps'` (doc comment: text mode only; none = the Input view; A2 uses it).
3. `intakeState.ts`:
   - Actions: `{ type: 'autoConfirm'; rowIds: string[] }` (sets `confirmed: true, autoConfirmed: true`); `{ type: 'autoFinished'; state: IntakeState }` (returns its state as is, as `reset` does, before the `reached` logic at `:183`); `{ type: 'setView'; view: 'auto' | 'steps' }`.
   - `confirm`, `choose` (when the group changes) and `setPartOfSpeech` remove `autoConfirmed`.
   - `rowOf`: keep `autoConfirmed` when it keeps `confirmed` (correction 1).
4. `chooseWords.ts`: `intakeRowOfToken(state): (extractRowId: string) => IntakeRow | undefined` (the `cardOf` rule of `StageTextPanel.tsx:56` to `:59`: a ticked extract row → the intake row of its base key). `StageTextPanel` uses it (no change of behaviour).
5. New `autoFinish.ts` (pure; header comment: the rules of the automatic run, one for each stage; a rule only touches what the user did not decide; see this plan's table):
   ```ts
   /** Where the calls start: Input → extract; Choose words → resolve; later stages → drafts only. */
   export function callsFrom(stage: Stage): { extract: boolean; resolve: boolean };
   /** Stage 4: autoConfirm for each needsConfirm row that is not confirmed and not dropped ([] when none). */
   export function meaningRule(state: IntakeState): IntakeAction[];
   /** Stage 5: keepAsIs for each incomplete row with canKeep, no asIs, not dropped; then the two dismiss ticks. */
   export function summaryRule(state: IntakeState, summary: Summary): IntakeAction[];
   /** Applies actions to a copy with intakeReducer. */
   export function applyAll(state: IntakeState, actions: IntakeAction[]): IntakeState;
   /** The state that `autoFinished` gets. */
   export function finished(state: IntakeState): IntakeState;   // stage/reached 'summary', view 'auto', summaryTab undefined
   ```
   `summaryRule` must not return `decide` or `setMerge` (no merge, AF-6).
6. `summary.ts`: `autoSummary(state, summary)` (the counts of view 2) and `saveGate(summary, state)` (correction 5; the rule of `SummaryStage.tsx:121` to `:163` without the strings):
   ```ts
   export interface AutoSummary {
       toAdd: number;                                            // fresh + have with decision 'add' or 'merge'
       byPartOfSpeech: { partOfSpeech: string; count: number }[]; // of toAdd, in partOfSpeechRank order
       guesses: number;                                          // toAdd rows with row.autoConfirmed
       have: number;                                             // have rows with decision 'skip'
       more: { notFound: number; fewLanguages: number; leftOut: number; overLimit: number };
   }
   export function autoSummary(state: IntakeState, summary: Summary): AutoSummary;
   export function saveGate(summary: Summary, state: Pick<IntakeState, 'tag' | 'dismissIncomplete' | 'dismissNotFound'>):
       { saveCount: number; left: number; unresolved: number; tagMissing: boolean; skippedOwn: number };
   ```
   The "more" lines (the user chose all four):
   - `notFound`: extract rows of group `not-found` that are not ticked, plus the rows of `summary.notFound` (not dropped; OP-4).
   - `fewLanguages`: rows of `summary.incomplete` that are not dropped (after the rule, only rows that cannot keep stay there).
   - `leftOut`: the sum of `leftOut.length` of the `fresh` and `have` rows.
   - `overLimit`: OP-3 (recommended: `new` extract rows that `defaultTicks` left out and that are not ticked).
   - A `fresh` row with `skip` (`sameAs`, PL-12, or a Skip of the user) is in no count (OP-5).
7. `SummaryStage.tsx`: use `saveGate` (no change of behaviour).

**Tests.**
- Unit, new `autoFinish.test.ts` (build states with `intakeReducer`, as `summary.test.ts` does):
  - `meaningRule` confirms only the unconfirmed doubtful rows; a confirmed row, a dropped row and a "ready" row get nothing.
  - `summaryRule`: `keepAsIs` only for a row with 2 or more good languages; not for a row that has `asIs` already or is dropped; the two dismiss ticks; no `decide` and no `setMerge` for a strong match.
  - A user choice stays: a row that the user confirmed with another meaning keeps it and gets no `autoConfirmed`.
  - `callsFrom` for each stage.
- Unit, `summary.test.ts`: `autoSummary` gives each count (to add by part of speech, guesses, have, the four "more" lines); `saveGate` equals the old rule for one blocked case and one open case.
- Unit, `intakeState.test.ts`: `autoConfirmed` goes away after `confirm`, after `choose` of another group, and after `setPartOfSpeech`; it stays after a new `resolved` that keeps the choice (correction 1); `autoFinished` returns its state with its `reached`.

**Done check.** In `frontend/`: `npx vitest run src/features/intake`, `npm run typecheck`, `npm run lint`, then `npm test`. No browser check (no UI change).

**Docs.** The step-4 plan lines (Files 1). No feature doc yet (the rules are not used until A2).

**Suggested commit message.**
```
Word intake, text: the rules of the automatic run as pure functions (autoFinish.ts): confirm the doubtful meanings with the first choice and mark them as a guess, keep an incomplete word as is when 2 languages are good, and leave out the words that are not ready with the "Dismiss all" ticks; no merge. autoSummary gives the counts of the result, and saveGate is the one rule of "Save". A user action on a row removes the guess mark; a new lookup keeps it. Word intake 4b, slice A1.
```

**As built (A1, 2026-12-07).** OP-3, OP-4, OP-5 and OP-11 closed with the recommended options (Review log R-1 to R-4). Differences from the plan:
- `summaryRule(summary)` has no `state` parameter: the rule reads only the summary (`tsc` refused the unused parameter). A2 calls `summaryRule(summarize(copy))`.
- `saveGate` returns more than the plan's five fields: also `openIncomplete`, `openNotFound`, `unfinishedIncomplete`, `unfinishedNotFound` (the tabs and "Dismiss all" of `SummaryStage` use them) and `blocked` (the whole Save rule without `saving`). Its second argument is `{ tag, dismissIncomplete, dismissNotFound }`. `SummaryStage` computes none of these itself now.
- `autoSummary.more.leftOut` counts only the rows that the save adds or merges (a skipped row saves nothing, the same reason as OP-5).
- `more.overLimit` counts different base forms (not extract rows), and not a base form that a ticked row already selects.
- `withoutGuess` (private, `intakeState.ts`) removes the mark; `choose` of the chosen group keeps it (correction 6, tested).
- The `.context/README.md` row of this plan exists.
Tests: new `autoFinish.test.ts` (8); `summary.test.ts` +4 (`saveGate` 2, `autoSummary` 2); `intakeState.test.ts` +6 (the guess mark 5, `autoFinished` 1). Intake: 164 tests in 12 files. `npm test`: 2415 tests in 165 files, green. `npm run typecheck` green; `npm run lint` 0 errors (4 old warnings in `TagViewPage.tsx` and `ReviewPage.tsx`).

### Slice A2: The run from the Input view

**Overview for the user (say this first).** "Find words" on the text page now runs the whole pipeline: find words, look up meanings, build words, then the rules. Explain "local copy of the state", "atomic update" and "pipeline". The Input view has no step list. While the run works, the button is busy, a line says which part runs, and the text cannot change. A failure changes nothing and shows "Try again". The result (view 2) is a plain list of counts in this slice, with "Go through the steps", which opens the summary with the step list (OP-1). Existing text-mode tests change, because "Find words" no longer stops at "Choose words". At the start, present OP-1 and OP-10. Show the strings first.

**Proposed English strings (show them to the user first).** Group `addWordsPage.auto`:
- `step.extract`: "Finding words in your text…"
- `step.resolve`: "Looking up meanings…"
- `step.drafts`: "Building words…"
- `failed`: "Ladu could not finish. Nothing changed."
- `retry`: "Try again"
- `title` (screen-reader heading of view 2): "Result"
- `toAdd_one` / `toAdd_other`: "{{count}} word to add" / "{{count}} words to add"
- `guesses_one` / `guesses_other`: "{{count}} meaning is a guess" / "{{count}} meanings are a guess"
- `have_one` / `have_other`: "{{count}} word you already have" / "{{count}} words you already have"
- `more`: "More words are possible"
- `moreNotFound_one/_other`: "{{count}} not found, or with no part of speech"
- `moreFewLanguages_one/_other`: "{{count}} with fewer than 2 languages"
- `moreLeftOut_one/_other`: "{{count}} translation left out" / "{{count}} translations left out"
- `moreOverLimit_one/_other`: "{{count}} new word over the limit of {{max}}" / "{{count}} new words over the limit of {{max}}"
- `moreHint`: "Go through the steps to add them."
- `none`: "Ladu found no words to add automatically."
- `toSteps`: "Go through the steps"
Remove `addWordsPage.paste.textFailed` from the five files when nothing uses it.

**Files.**
1. New `useAutoFinish.ts`:
   ```ts
   export type AutoPart = 'extract' | 'resolve' | 'drafts';
   /** Runs the pipeline from `from` on a copy of `state`; one `autoFinished` at the end; nothing on a failure. */
   export function useAutoFinish(state: IntakeState, dispatch: (action: IntakeAction) => void): {
       run: (from: Stage) => void;
       retry: () => void;          // the same `from` as the failed run
       running: boolean;
       part?: AutoPart;            // for the progress line
       failed: boolean;
       from?: Stage;               // where the failed run started (the alert shows there)
       reset: () => void;
   };
   ```
   Use one `useMutation` whose `mutationFn` runs the order of the table with `extractText`, `resolveIntake` and `buildDrafts` of `api.ts`, `lookupRequest`, `draftRequest`, `summarize`, and the rules of `autoFinish.ts`. `onSuccess` dispatches `autoFinished` with `finished(copy)`. Skip a call with no items (correction 4). A page that unmounts during the run loses nothing: the stored state is the old one.
2. `intakeState.ts`: `viewOf(state): 'input' | 'auto' | 'steps'`: `'auto'` when `view === 'auto'` and the stage is `summary`; `'steps'` when `view === 'steps'` or the stage is not `paste` (correction 9); else `'input'`.
3. `pages/AddWordsPage.tsx`:
   - Text mode: `findWords` calls `auto.run('paste')` (also on stage 1 of the steps view; the result opens view 2). List mode does not change.
   - `useExtractText` is no longer used by the page. Remove it from `hooks.ts` if nothing else uses it.
   - `pending` includes `auto.running` (the stepper and "Start over" are off).
   - `view === 'input'`: the header and `PasteStage`, no `IntakeStepper`, no panel.
   - `view === 'auto'`: the header and `stages/AutoResultView.tsx`, no stepper, no panel sections.
   - `view === 'steps'`: as today. Wrap the stage content in a `fieldset disabled={auto.running}` with no border, margin or padding, so no control works during a run. `StageTextPanel` gets `pending={resolve.isPending || auto.running}`.
   - `startOver` also calls `auto.reset()` (the reset state has no `view`).
4. `stages/PasteStage.tsx`: `pending` is `auto.running` in text mode; new prop `progress?: string`: a line with `role="status"` next to the footer button. In text mode the alert says `auto.failed`, and its button ("Try again") calls `onRetry` (new prop; `auto.retry`). List mode keeps its strings and Retry.
5. New `stages/AutoResultView.tsx` (first version): a screen-reader heading `auto.title`; a plain list of the counts of `autoSummary` (each "more" line only when it is more than 0, the "guesses" and "have" lines only when more than 0); `auto.none` when `toAdd` is 0; an outline button `auto.toSteps` that dispatches `setView('steps')` (OP-1). No Save yet (the user saves on stage 5).
6. `frontend/src/test/msw/intakeHandlers.ts`: `failNext(kind: 'extract' | 'resolve' | 'drafts', times = 1)`, so a test can make a later call fail. Update the header comment.

**Tests (frontend flow, `pages/AddWordsPage.test.tsx`).**
- New:
  - The Input view of the text page has no step list.
  - "Find words" calls extract, resolve and drafts, in this order, with the right bodies; then the result shows the counts (to add, a guess for a word with confidence `check`, a not-found ticked word on its "more" line).
  - While `resolve` waits (`wait`), the line says "Looking up meanings…" and the text box is off.
  - A failure (`failNext('drafts')`): the alert says "Ladu could not finish. Nothing changed."; the text stays; the stored state has no `view` and no rows; "Try again" runs from extract again and opens the result.
  - "Go through the steps" opens the summary with the step list.
  - A reload with a stored `view: 'auto'` shows the result with no call (`extractRequests`, `resolveRequests` and `draftRequests` are empty).
- Changed (correction 10):
  - Change `toChoose` (`:1308`): "Find words" → wait for "Go through the steps" → click it → in the step list click "Choose words". The 16 uses then start on stage 2 with the default ticks.
  - Assertions on `fake.resolveRequests` (`:1243`, `:1340` to `:1342`, `:1357` to `:1358`, `:1645`): the run made one call first. Check the last request (`.at(-1)`) and one more in the length.
  - `:1226` ("sends the text to extract…"): go through the steps to "Choose words" before the checks of the rows.
  - `:1250` ("shows 'Choose words' in the step list only in text mode…"): the Input view of the text page has no step list; after "Find words" and "Go through the steps" it has the five steps.
  - `:1636` ("shows an alert with 'Try again' when the lookup fails"): use `failNext('resolve')` after `toChoose`, not `resolveFailures` (that counter fails the first call, which is now the run).
  - `:1629` ("says so when the text has no words"): the result shows `auto.none`; go through the steps to "Choose words" for "No words found in this text."
  - Run the whole file. Fix other text-mode tests in the same way. List the changed tests in the "As built" note. No list-mode test may change.

**Done check.** In `frontend/`: `npx vitest run src/features/intake`, `npm run typecheck`, `npm run lint`, then `npm test`. In the browser with the test account: a German text of about one page; "Find words" with the progress line; the plain result; "Go through the steps"; the step list back to stage 2; stage 1 and "Find words" again opens the result. Light and dark; 1440 px, 921 px and 375 px; no sideways scroll; no console error.

**Docs.** `.context/features/word-intake.md`, "Paste a text": a new part "Automatic result" with the three views, the order of the run and the rules per stage (the table of this plan), the atomic run, and traps: (1) a guess is a confirmation that nobody looked at (`autoConfirmed`); (2) the dismiss ticks leave the words in their tabs, and "Dismiss all" never touches a corrected word; (3) the run is atomic: a failure changes nothing; (4) a run from stage 2 drafts every row again and drops a merge or a "Keep as is" of a row (correction 2). Update the line "'Find words' calls `extract`" of "Input".

**As built (A2, 2026-12-07).** OP-1 and OP-10 closed (Review log R-5, R-6); the strings as proposed, plus `auto.guessShort` ("Guess") for OP-10. Differences from the plan:
- OP-10 option (b) (R-6): `ConfirmMark` prop `guess`; `MeaningStage` opens on "To confirm" with a guess, and "Confirm all" confirms the guesses first. Row of `ConfirmMark` in `05-components.md` section 0 updated.
- `useAutoFinish.ts` exports the pure-async `runPipeline(start, from, onPart)`; the hook wraps it in one `useMutation`. `summaryRule(summarize(copy))` (A1 signature).
- The footer button keeps its label "Finding words…" while it runs; the progress line (`role="status"`) is before it in the bar. In list mode the line is empty.
- `useExtractText` is gone from `hooks.ts` (nothing else used it). `addWordsPage.paste.textFailed` is gone from the five files.
- The fake has `failNext` and also `calls` (the order of the calls, for the test of the order).
- The fieldset of the steps is a flex column, not `display: contents` (R-7).
Tests: `AddWordsPage.test.tsx` +7 new (the automatic run: order and counts, the progress line, failure and "Try again", nothing to add, "Go through the steps", reload; the guess on the Meaning stage). Changed (text mode only): "sends the text to extract…", "shows 'Choose words' in the step list only in text mode…" (also checks that the Input view has no step list), `toChoose` (through "Go through the steps" and the step list), "sends a ticked word of another tab…" and "changes the base form of an ambiguous row…" (last request, one more in the length), "shows an alert with 'Try again' when the lookup fails" (`failNext('resolve')`), and the four meaning-stage panel tests (new helper `toMeaningUnconfirmed`: the run made "see" a guess). "says so when the text has no words" needed no change (toChoose goes through the steps). No list-mode test changed. Intake: 171 tests in 12 files. `npm test`: 2422 tests in 165 files, green; `npm run typecheck` green; `npm run lint` 0 errors (4 old warnings). Browser (test account, German text of about 120 words): progress lines in order with the text box off; result 57 words to add, 23 guesses; "Go through the steps" → summary with step list; Meaning stage with "Guess" marks; stage 1 → "Find words" → result; "Start over" → Input view; 1440 px, 921 px and 375 px with no sideways scroll; dark and light; no console error. Nothing saved.

**Suggested commit message.**
```
Word intake, text: "Find words" runs the whole automatic pipeline (find words, look up, build, then the rules) on a copy of the state and shows the result in one step; a failure changes nothing and offers "Try again". The Input view has no step list, and a line says which part runs. The result is a plain list of counts for now, with "Go through the steps" to the summary. Text-mode tests reach "Choose words" through the step list. Word intake 4b, slice A2.
```

**As built.** (Add after the slice.)

### Slice A3: View 2, the automatic result

**Overview for the user (say this first).** This slice builds the result view. On a desktop: two columns, half each: the text on the left, the counts on the right, with no side panel. On a phone: the counts first, then the text. A word that Ladu will save has the colour of its part of speech; a dashed line says its meaning is a guess. A hover, a focus or a tap on such a word shows its base form, part of speech and meaning. The counts use the dashboard cards (`StatCard`), which move to `components/common/`. The bottom bar has the tag, "Save N words" and "Go through the steps". The save is the same as on the summary. Explain the tooltip and why the colour is never alone. At the start, present OP-2, OP-6, OP-7, OP-11 and OP-12. Show the strings first.

**Proposed English strings (show them to the user first).**
- `addWordsPage.auto.haveTag`: "Ladu skips them and adds the tag to them." / `auto.haveNoTag`: "Ladu skips them." (OP-6)
- `auto.guessesHint`: "Ladu chose the most likely meaning. A dashed line marks these words."
- `auto.partOfSpeechCount`: "{{partOfSpeech}}: {{count}}" (OP-11)
- `auto.textHint`: "Tap a marked word to see its meaning."
- `auto.guess`: "Guess: check the meaning"
- `auto.guessShort` (in the accessible name and the legend): "Guess"
- Reused: `textPanel.title`, `textPanel.legend`, `summary.save_one/_other`, the tag strings of `FooterTagPicker`, `common:partOfSpeech.*`.

**Files.**
1. Move `frontend/src/features/metrics/components/StatCard.tsx` and its test to `frontend/src/components/common/` (git move; no change of code). Update the imports in `UserInfoPanel.tsx` and the test.
2. `components/TextPanel.tsx`: new prop `tooltipOf?: (rowId: string) => ReactNode | undefined`. A word with content is its button inside `Tooltip` / `TooltipTrigger` / `TooltipContent` of `components/ui/tooltip.tsx`, with the behaviour of `IconTooltip` (controlled `open`, `closeOnClick={false}`, a tap opens it). Only a word with content gets a tooltip (a page can have about 800 words). With `tooltipOf`, the first place of each such word has `tabIndex={0}` (OP-2); all other words keep `-1`. Update the header comment. The steps view does not pass the prop.
3. New `components/AutoTextPanel.tsx`: the text with `TextPanel` (`intakeRowOfToken` of A1); the hint `auto.textHint`; `MarkLegend` of the parts of speech of the words to save, plus a "Guess" item (no colour, dashed) when `guesses > 0`. Marks: a row of `fresh` or `have` with `add` or `merge`: `{ color: partOfSpeechColor(partOfSpeech), border: guess ? 'dashed' : 'solid', label: "<part of speech>[, Guess]" }`; any other word plain text (`interactiveOf` false). Tooltip content (text only, no button): the base form in bold (`entry.word`); the part of speech; the words of the target languages with the language code; the meaning (`senseLine` as `MeaningMark.tsx:37`); `auto.guess` when a guess.
4. `stages/AutoResultView.tsx` (complete):
   - Layout: one grid; on a phone one column, the cards first (DOM order), then the text; from 921 px two equal columns, the text first (`min-[921px]:grid-cols-2`, `min-[921px]:order-first` on the text; see `MergeRow.tsx:32`).
   - `StatCard`s: (1) `toAdd` with `byPartOfSpeech` lines in `sub`; (2) `guesses` with `auto.guessesHint` (only when > 0); (3) `have` with `auto.haveTag` or `auto.haveNoTag` (only when > 0); (4) `auto.more`, value = the sum of the four lines, lines only when > 0, and `auto.moreHint` (only when the sum is > 0).
   - `toAdd` = 0: `auto.none`.
   - `StickyFooter`: `FooterTagPicker` (`choice`, `onChange`, `labelError`, `link` when `skippedOwn > 0`, `disabled`, `phone`) as `SummaryStage.tsx:403` to `:412`; "Go through the steps" (outline); "Save N words" (default, the one main button) with `saveGate`. The reason of a disabled Save as `SummaryStage.tsx:159` to `:163` (move the key choice to a small pure helper next to `saveGate` if you need it in two places; do not copy the text logic).
5. `pages/AddWordsPage.tsx`: pass to `AutoResultView` the same `onTagChange`, `labelError`, `saving`, and `onSave={() => (historyLost > 0 ? setConfirmingMerge(true) : saveWords())}` as the summary (one const for each, used by both). No copy of `saveWords`.
6. `.context/design/05-components.md` section 0: the TextPanel row gets "`tooltipOf`: a word with a tooltip (hover, focus, tap; text only), on the automatic result of the text page (approved 2026-12-07; not a popover, not a card beside the text)"; the "Big counts" row: `components/common/StatCard.tsx`, also on the automatic result; a new row "The automatic result of the text page: two equal columns from 921 px (text left, counts right, no side panel); one column on a phone, counts first". Update the "Stat card" pattern row (`:115`) path.
7. Strings in the five locale files.

**Tests.**
- Flow (`AddWordsPage.test.tsx`):
  - The result shows the cards and the marked text: a word to save has the name of its part of speech as its accessible name; a guess has ", Guess".
  - A tap on a marked word shows the base form, the part of speech, the meaning and "Guess: check the meaning".
  - Save with a new tag sends the right items (the added words, and the skipped word with a match for the tag) and the tag; then the tag page opens.
  - A merge that the user chose before (state stored with `decision: 'merge'` and a `merge` with `historyLost > 0`) asks the practice-history confirm before the save.
  - Save fails: the toast, and the result stays.
  - 0 words to add: "Save" is off and the line shows.
  - Phone (stub `matchMedia`): the cards come before the text (testing policy §2, responsive structure).
- Component: none (the flow test reaches the tooltip). The moved `StatCard.test.tsx` stays green.

**Done check.** In `frontend/`: `npx vitest run src/features/intake src/components/common src/features/metrics`, `npm run typecheck`, `npm run lint`, then `npm test`. In the browser with the test account: a German text and a French text; the cards; hover, keyboard focus and a tap on a word; the legend; the tag menu; do not save unless the user says so. Light and dark; 1440 px, 921 px and 375 px; no sideways scroll; no console error. Check the render time of the text with about 800 words (no visible delay). Add a screenshot of the result at 1440×900 to `.context/design/assets/screens/` if the user agrees (`07-agent-checklist.md`, "Finish").

**Docs.** `.context/features/word-intake.md`, "Paste a text", "Automatic result": the layout, the marks, the tooltip, the four cards and how each count is made (the rules of `autoSummary`), the bottom bar and the shared save. `05-components.md` (Files 6).

**Suggested commit message.**
```
Word intake, text: the automatic result. On a desktop the text and the counts are two equal columns; on a phone the counts come first. A word to save has the colour of its part of speech, a guess has a dashed line, and a hover, focus or tap shows its base form, part of speech and meaning (TextPanel tooltipOf). The counts are StatCards (moved to components/common). The bottom bar has the tag, "Save N words" (the same save and merge confirm as the summary) and "Go through the steps". Word intake 4b, slice A3.
```

**As built (A3, 2026-12-07).** OP-2, OP-6, OP-7, OP-12 closed (Review log R-8 to R-11); strings as proposed, and the three card labels without the number (R-12). Differences from the plan:
- `saveWaitReason(gate, tag)` in `summary.ts` (the key and count of the reason of a disabled "Save"); `SummaryStage` and `AutoResultView` use it.
- `AutoTextPanel` does not use `TextPanelBody`: that part reads the sidebar and closes the sheet before it shows a card, and view 2 has no sheet and no cards. It has the same three parts (hint, legend, text) in a card, with the heading `textPanel.title`.
- `TextPanel`: an inner `WordTooltip` (`Tooltip` with controlled `open`, `closeOnClick={false}`, a tap sets `open`), and the app focus ring on the word buttons (R-13).
- The first card shows `auto.none` in its sub line when nothing is added.
- The tests read the big number of a card through `.stat-card .s-num` (a locator, no style check).
Tests: `AddWordsPage.test.tsx` +6 new (the marks and the legend, the tooltip of a tapped word, Save with a new tag and the tag page, the practice-history confirm with a stored merge, a failed save, the counts before the text on a phone); 4 A2 tests read the cards now; "says so when Ladu found no word to add" also checks that "Save 0 words" is off. `StatCard.test.tsx` moved and green. Focused run (`src/features/intake src/components/common src/features/metrics`): 293 tests in 29 files. `npm test`: 2428 tests in 165 files, green; `npm run typecheck` green; `npm run lint` 0 errors (4 old warnings). Browser (test account, the German text of A2): 1440 px two columns; hover, keyboard focus (Tab from "Start over" to "Morgen", then "ging"; 57 stops for 57 words) and a tap on the phone open the tooltip, which stays on the screen; the legend; the tag menu (New tag shows the name field and the reason "Name the new tag to save."); 921 px two columns; 375 px counts first, tag row, two buttons; dark and light; no sideways scroll; no console error. A text of 4,696 characters (812 words, 406 marked places): one long task of 250 ms (dev build), no visible delay. Nothing saved. No screenshot added to `design/assets/screens/` (ask the user).

### Slice A4: The way between the views

**Overview for the user (say this first).** This slice adds "Finish automatically" to the header of the steps view. It runs the same pipeline from the current stage and keeps every choice of the user. Explain why the run starts at the current stage (the earlier stages are already done) and why a run from stage 2 builds every word again (correction 2). A failure shows the alert in the steps view. This slice also checks "Start over" in all three views, and "Find words" on stage 1 of the steps view. Then the docs. At the start, present OP-8 and OP-9. Show the strings first.

**Proposed English strings (show them to the user first).**
- `addWordsPage.auto.finish`: "Finish automatically"
- Reused: `auto.step.*`, `auto.failed`, `auto.retry`.

**Files.**
1. `pages/AddWordsPage.tsx`:
   - In the header of the steps view (text mode only): an outline button with an icon (Phosphor, `bold`; for example `LightningIcon`) and `auto.finish`; it calls `auto.run(state.stage)`. Not on stage 1 (OP-9). Off while `pending`. Busy while it runs, with the progress line (`role="status"`) under the header.
   - A failed run that started on stages 2 to 5: an alert (`role="alert"`) under the step list with `auto.failed` and "Try again" (`auto.retry`).
   - The phone layout of the header (OP-8).
2. `.context/features/word-intake.md`: see "Docs".

**Tests (frontend flow).**
- "Go through the steps", then a change on stage 2 (untick a word), then "Finish automatically": the result opens; the unticked word is not looked up (the last resolve request has no such item) and is not counted.
- A word that the user confirmed with another meaning on stage 4, then "Finish automatically": the save body has that meaning, and the guess count does not count it.
- "Finish automatically" from the summary makes no call (nothing changed) and opens the result.
- A failure (`failNext('resolve')`) in the steps view: the alert in the steps view; the stage and the ticks are unchanged; "Try again" opens the result.
- "Start over" in the result: the Input view with no step list.

**Done check.** In `frontend/`: `npx vitest run src/features/intake`, `npm run typecheck`, `npm run lint`, then `npm test`. In the browser with the test account: the result → the steps → stage 2 → a change → "Finish automatically"; stage 4 → "Finish automatically"; stage 1 → "Find words"; "Start over" in each view. Light and dark; 1440 px, 921 px and 375 px; no sideways scroll; no console error.

**Docs.**
- `.context/features/word-intake.md`, "Paste a text": the way between the views ("Go through the steps", "Finish automatically" from the current stage, "Find words" on stage 1 of the steps view, "Start over"); the summary line of "Paste a text" (the fast path); the decisions AF-1 to AF-20 as short lines in "Decisions" of "Paste a text"; "Open items": the new texts in Spanish, German, Estonian and French are not reviewed by a native speaker.
- `.context/design/05-components.md`: the header button, if OP-8 changes the header layout.

**Suggested commit message.**
```
Word intake, text: "Finish automatically" in the header of the steps view runs the pipeline from the current stage, keeps every choice of the user and opens the result; a failure shows "Try again" in the steps view and changes nothing. "Find words" on the first stage of the steps view opens the result too. Docs: the automatic result, its rules, its counts and its traps in features/word-intake.md. Word intake 4b, slice A4.
```

**As built (A4, 2026-12-07).** OP-8 and OP-9 closed (Review log R-14, R-15); the string as proposed. Differences from the plan:
- The step list and the failure alert of a run from stages 2 to 5 are outside the fieldset that disables the stages (R-16, a Chromium defect); the alert is under the step list, as planned.
- The progress line under the header is always in the page while the button shows (screen-reader only while nothing runs), so a screen reader hears each part.
- The page title has a minimum width (R-17).
Tests: `AddWordsPage.test.tsx` +5 new in "'Finish automatically'": not on stage 1, and an unticked word stays out of the run (the last resolve request, the count); a meaning that the user chose stays (the save body) and is not a guess; no call from the summary when nothing changed; a failure keeps the stage and the ticks, and "Try again" opens the result; "Start over" in the result opens the Input view. `countOf` and `result` moved to the top of the file. Intake: 182 tests in 12 files. `npm test`: 2433 tests in 165 files, green; `npm run typecheck` green; `npm run lint` 0 errors (4 old warnings). Browser (test account): result → steps → stage 2 → untick "Morgen" → "Finish automatically" (progress "Looking up meanings…", "Building words…"; no extract call; 56 words, "Morgen" gone); stage 4 → "Finish automatically" (no call; the result); stage 1 has "Find words" and no header button; "Start over" in the result (A3) and in the steps view; the phone header (R-14); 921 px light (R-17); 1440 px one header row; no sideways scroll; no console error. Nothing saved. No screenshot added to `design/assets/screens/`.

### Slice A5: The manual path on the Input view (added 2026-12-08, user request)

"Find words" of the text page is now a `SplitButton`: "Get words automatically" (sparkle icon) and, in its caret menu, "Go through the steps" (`extract` only, then "Choose words"). "Finish automatically" has the sparkle icon too. `/add-words` does not change. This changes AF-1: the automatic run is optional. Slice 4b-5 uses the new labels.

### After A4

Run slices L1 to L4 of `.context/plans/word-intake-4b-limits.md` (added 2026-12-08), then slices 4b-5 and 4b-6 of `.context/plans/word-intake-4-paste-text.md`. Slice 4b-5 adds both paths to `e2e/tests/paste-text.spec.ts` (A1 wrote this into that plan). Slice 4b-6 also folds and deletes this plan.

## Open points

| # | Severity | Closes in | Gap | Options (recommended first) |
|---|---|---|---|---|

## Review log

| # | Severity | Finding | Resolution |
|---|---|---|---|
| R-1 | Minor | OP-3: "over the limit of 100" would count a word that the user unticked. | 2026-12-07, A1: count only the `new` base forms that `defaultTicks` left out and that are not selected. A word that the user unticked is in no line. |
| R-2 | Minor | OP-4: a dropped word is in `summary.notFound` and could count as "more words are possible". | 2026-12-07, A1: a dropped row is in no "more" line. |
| R-3 | Minor | OP-5: a `fresh` row with Skip (`sameAs` or the user's Skip) is saved nowhere. | 2026-12-07, A1: in no count. |
| R-4 | Minor | OP-11: the app has no plural names of the parts of speech. | 2026-12-07, A1: one line for each part of speech, "Noun: 12" (string `auto.partOfSpeechCount` in A3). |
| R-5 | Moderate | OP-1: without "Go through the steps" in A2, nobody can reach stages 2 to 5 between A2 and A4. | 2026-12-07, A2: a plain outline "Go through the steps" in the A2 result; A3 moves it to the bottom bar. |
| R-6 | Minor | OP-10: in the steps view a guess looked as "Confirmed". | 2026-12-07, A2, user chose option (b): `ConfirmMark` shows "Guess" for an `autoConfirmed` row (string `auto.guessShort`, added in A2 instead of A3); a press makes it the user's confirmation. Also (follows from it): the Meaning stage opens on "To confirm" when a guess is there, and "Confirm all" is not "all confirmed" while a guess is left. The text panel does not change. This changes AF-17 for stage 4. |
| R-8 | Moderate | OP-2: the word buttons have `tabIndex={-1}`, so a keyboard user could not open the tooltips of view 2. | 2026-12-07, A3: with `tooltipOf`, the first place of each marked word (by intake row) is in the tab order; the other places stay at -1. |
| R-9 | Minor | OP-6: "they get the tag" is true only with a tag and the tick on. | 2026-12-07, A3: two sub lines, `auto.haveTag` and `auto.haveNoTag`. |
| R-10 | Minor | OP-7: the phone bottom bar with three controls. | 2026-12-07, A3: row 1 the tag control (always its own row in view 2); row 2 "Go through the steps" and "Save" half each. |
| R-11 | Minor | OP-12: owned words that are not ticked get no tag and are in no count. | 2026-12-07, A3: kept (the counts say what the save does). |
| R-12 | Minor | Found in A3: on a `StatCard` the number is big above the label, but the A2 labels `toAdd`, `guesses`, `have` held `{{count}}` ("57" then "57 words to add"). | 2026-12-07, A3, user decision: the three labels have no number ("words to add"), still plural by count, in the five files. |
| R-13 | Minor | Found in the A3 browser check: `.stat-card .s-sub` is a flex row, so the lines of a card stood side by side; the word buttons had the browser's focus outline, not the app ring. | 2026-12-07, A3: the lines go in one column element inside `sub`; the word buttons have `focus-visible:ring-3 focus-visible:ring-ring/50` (also in the side panel). |
| R-14 | Minor | OP-8: three header buttons do not fit in one row at 375 px. | 2026-12-07, A4: "Finish automatically" has its own full-width row under the title; "Show text" and "Start over" share the next row. |
| R-15 | Minor | OP-9: on stage 1, "Finish automatically" would do the same as "Find words". | 2026-12-07, A4: not on stage 1. |
| R-16 | Moderate | Found in the A4 browser check: the step list still lost its box, after every second change of the stage (also at 375 px), with the fieldset of R-7 as a flex column. The real cause is the step list inside the fieldset; the A2 check passed only because a hot reload made a new layout. | 2026-12-07, A4: `IntakeStepper` and the failure alert are outside the fieldset; the fieldset holds only the stage content. The step list is off during a run through `pending`. Checked: 9 stage changes at 375 px and 4 at 1440 px, each with a box. Trap 5 in the feature doc. |
| R-17 | Minor | Found in the A4 browser check: at 921 px with the text panel docked, the new header button made the title four lines high. | 2026-12-07, A4: the page title has `min-w-[min(100%,20rem)]`, so the header buttons wrap under it in a narrow column; at 1440 px all stay in one row. |
| R-7 | Moderate | Found in the A2 browser check: with the steps wrapped in a `display: contents` fieldset, Chromium gave the step list (`@container`) no box on the Meaning stage (`getBoundingClientRect` 0 × 0). | 2026-12-07, A2: the fieldset is a flex column with no border, margin or padding (`m-0 flex min-w-0 flex-col gap-4 border-0 p-0`). Not the real fix: see R-16. |

## Decisions log

| # | Date | Decision | Rejected |
|---|---|---|---|
| AF-1 | 2026-12-07 | A fast path: on the text page, "Find words" runs the automatic pipeline and shows the result (view 2). A careful user goes through the five steps. Later an LLM makes the guesses better; this feature uses the current rules. | — |
| AF-2 | 2026-12-07 | Approach A: everything in the browser, two units: `autoFinish.ts` (pure rules, one for each stage, that return existing reducer actions and only touch what the user did not decide) and the `useAutoFinish` hook (the calls and the rules in order). | B: a new server endpoint `POST /intake/auto` (the rules of `draftRequest` and `summarize` would be on the server too). |
| AF-3 | 2026-12-07 | The run works on a local copy of the state and dispatches one action, `autoFinished`, with the final state (atomic). A failure changes nothing; an alert with "Try again" shows in the view where the run started; "Try again" starts at the same place. The page blocks changes during the run. | — |
| AF-4 | 2026-12-07 | Order: extract (only from stage 1, or with no extract), resolve (as "Look up"), drafts (only changed rows), then the rules. Stage 2 has no rule (the default ticks are "New" only, the 100 most relevant; the user's ticks stay). Stage 3 has no rule. | — |
| AF-5 | 2026-12-07 | Stage 4: each doubtful row that is not confirmed gets `autoConfirm` (`confirmed` and `autoConfirmed`), with the meaning that is chosen now (the first, or the user's). | — |
| AF-6 | 2026-12-07 | Stage 5, Existing: today's defaults (FC-13; a sure duplicate is skipped and gets the tag through `linkMatches`, PL-17; a weak match is added). No merge. | Merge "Use new" only when safe; merge "Use new" with a confirm at the save. Reason: the user's own words must not change without a look. |
| AF-7 | 2026-12-07 | Stage 5: an incomplete word with 2 or more good languages (`canKeep`) that is not corrected gets "Keep as is". Words with no part of speech, no meaning or fewer than 2 good languages are not dropped one by one: the two "Dismiss all" ticks leave them out. In the steps view they show as "not ready" in their tabs (not struck through per row) and can still be completed. "Dismiss all" never touches a corrected word. | Drop each such row. |
| AF-8 | 2026-12-07 | `IntakeRow.autoConfirmed?: true` marks a guess. `confirm`, `choose` and `setPartOfSpeech` remove it, so "N meanings are a guess" counts only the words that nobody looked at. | — |
| AF-9 | 2026-12-07 | "Finish automatically" in the steps view runs the same pipeline from the current stage ("finish from here"). `rowOf` keeps the user's meaning, confirmation and drop on new resolve answers; drafts gets only changed rows. | Show the last automatic result; the button only on the summary. |
| AF-10 | 2026-12-07 | One state for both views: the steps view shows the automatic result, and the user can change all of it. | A fresh start at stage 2; a fresh start with a reset option. |
| AF-11 | 2026-12-07 | View 2 on a desktop (from 921 px): two equal columns, the text on the left (`TextPanel` in the page column, not in the side panel), the counts on the right, no side panel. On a phone and below 921 px: one column, the counts first, then the text. | The text in a sheet on a phone; two tabs. |
| AF-12 | 2026-12-07 | The marks of view 2: a word to save has the colour of its part of speech (`--pos-*`); a guess has the same colour with a dashed line; other words are plain; a legend (`MarkLegend`). A hover, focus or tap opens a tooltip (`components/ui/tooltip.tsx`, the behaviour of `IconTooltip`): the base form (bold), the part of speech, the meaning (target-language words and the definition), and "Guess: check the meaning". Text only. A new prop of `TextPanel`; row in `05-components.md` section 0. | A new popover part; a details card beside the text. |
| AF-13 | 2026-12-07 | The counts are `StatCard`s. `StatCard` moves to `components/common/` in the slice that uses it (section 0 asks for this at its next change). Cards: words to add (with one line for each part of speech); meanings that are a guess (only > 0); words you already have (only > 0); more words are possible (each line only > 0, and the hint "Go through the steps to add them."). | — |
| AF-14 | 2026-12-07 | One pure function `autoSummary(state, summary)` makes the counts from `summarize()` and the extract rows. "More words are possible" has all four lines: not found or no part of speech; fewer than 2 languages; translations left out; over the limit of 100. | Fewer lines. |
| AF-15 | 2026-12-07 | State: `IntakeState.view?: 'auto' \| 'steps'` (text mode only; none = the Input view; a run sets `auto`; "Go through the steps" sets `steps`; "Start over" clears it) and `IntakeRow.autoConfirmed`. Both are in the stored state `ladu.intake.text.<user id>`. A reload with `view: 'auto'` shows view 2 from the stored state with no call. PR 4b is not merged: no migration; the Privacy Policy does not change. | — |
| AF-16 | 2026-12-07 | Save in view 2 is the save of stage 5: the same tag rules (`tag` and `linkMatches` are shared), the same merge rules and the same practice-history confirm (`saveWords` and `historyLost` are reused, not copied). With 0 words to add, Save is off and a line says "Ladu found no words to add automatically." A failed save shows today's toast, and the user stays in view 2. | — |
| AF-17 | 2026-12-07 | Views: the Input view (stage 1 with no step list); view 2; the steps (today's page). "Go through the steps" opens stage 5 with the step list; the user can go back to any stage, also stage 1. "Find words" on stage 1 of the steps view runs the pipeline again and opens view 2. Not changed: `/add-words`, stages 2 to 5, and the text panel of the steps view (no guess mark). Changed by R-6 (OP-10, 2026-12-07): stage 4 shows "Guess" on the mark of a guess. | — |
| AF-18 | 2026-12-07 | Errors: a failure of extract, resolve or drafts leaves the state unchanged, with "Try again". Drafts with some failed rows: those rows are incomplete as today, and the rules keep them as is or leave them out. Nothing found: view 2 shows 0 to add, the "more" lines and a disabled Save. | — |
| AF-19 | 2026-12-07 | Tests: unit tests for each rule and each count, and for the guess mark; flow tests with MSW for the journeys of view 2 and the steps; the text-mode tests that reached "Choose words" with "Find words" go through the steps. The e2e of slice 4b-5 covers the automatic path and the step path. | — |
| AF-20 | 2026-12-07 | Four slices in PR 4b (A1 rules, A2 run from Input, A3 view 2, A4 the way between the views), one commit each, then 4b-5 and 4b-6. Each slice updates the feature doc for what it changes. | All docs at the end. |
