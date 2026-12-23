# 05 — Components and patterns

Each pattern lists: what it is, how it looks, **the file to reuse**, and a screenshot. Before you write a new component, look here and in `frontend/src/components/`.

Naming in code: shadcn and Base UI primitives live in `components/ui/`. Ladu's own branded classes live in `styles/globals.css` (a `@layer components` block). Use Tailwind utilities for plain layout (flex, gap, padding). Use the branded class when one exists.

---

## 0. Choose a part by the job (read this first)

**Rule (user decision, 2026-12-03): one job, one part.** Find your job in this table and use that part. If it nearly fits, extend it with a prop. If you want a different control for a listed job, or no part does your job, ask the user first: say what exists, why it does not fit and what you propose. Record an approved exception here. Add a row when you add a shared part.

Paths are under `frontend/src/`.

| Job | Use | Not |
|---|---|---|
| Select **several languages** in a form or a settings page | `components/common/LanguagePicker.tsx`: chips with a flag. `options` limits the languages. | Checkboxes, a multi-select list |
| Select several languages on a full-screen step (registration, demo, onboarding) | `components/common/LanguageTiles.tsx` | — |
| Type or paste a **list of words**, each shown as a box that can be corrected | `features/intake/components/WordListInput.tsx` (the "Input" step of `/add-words`; user request, 2026-12-05). Move it to `components/common/` when another feature uses it | A plain text area; a combobox with chips |
| Paste a **text** (a page of prose, to find words in it) | `components/ui/textarea.tsx`, on the Input stage of `/add-words` in text mode, with a character counter under it (approved exception, 2026-12-05; the toggle "Word list / Text" is `components/ui/segmented-toggle.tsx` with `allowDeselect={false}`) | `WordListInput` (it makes a box for each word) |
| Select **one language** next to other selects | `components/ui/select.tsx`, with `FlagIcon` and the name (`features/words/start-from-word/StartFromWord.tsx`) | — |
| Mark one of the selected languages (the native language) | `features/account/components/NativeLanguagePicker.tsx`: chips | — |
| Show flags only | `components/common/FlagIcon.tsx`; a small grid: `features/practice/components/FlagGrid.tsx` | Emoji flags |
| One of a few short choices | `features/practice/components/ChipGroup.tsx` (move it to `components/common/` when another feature uses it) | A new button row |
| One choice that needs a longer text each | `components/ui/radio-group.tsx`, `components/common/RadioButton.tsx` (`description`: the text is in the button, under its title); in practice settings `OptionRow` | — |
| Choose a dictionary meaning of a word | An expandable row with radio buttons: `features/words/start-from-word/SensePreview.tsx`; with the words of several languages, the table of `features/intake/components/MeaningCard.tsx` (approved exception, 2026-12-04; its header row holds the mark at the left and the menu at the right, the mark compact on a narrow card). The text of a sense: `start-from-word/senseText.ts` | A dialog, a dropdown |
| One choice from a long list | `components/ui/select.tsx` | — |
| Change the part of speech of a word in a list that is grouped by part of speech | `components/ui/select.tsx` with no value in its trigger, only the caret (`features/intake/stages/PartOfSpeechStage.tsx`; user request, 2026-12-05) | The value next to its own group title |
| Pick one part of speech as the first step of a new word | `components/common/PartOfSpeechSelector.tsx` | — |
| The pasted text with its words marked (the text page of word intake) | `features/intake/components/TextPanel.tsx`: the text, each word a button with a state (marker, grey italic; `aria-pressed`) or a colour mark (`ColoredMark`: a state of a later stage, with its colour, line style (solid, dashed, dotted, double) and name as title and accessible name; `--pos-*` tokens, see `02-colour.md`, or the status tokens), inside a `SidebarLayout` section (`id="intakeText"`; content `StageTextPanel` and `TextPanelBody`, legend `MarkLegend`; the look of a mark: `markLook.ts`) (approved 2026-12-06). The word of a row on a stage, as a button that leads to the same word in this panel (the way back; blink on all its places, `showWordInText`): `TextWordButton` (text page only; plain text on the list page). `SidebarLayout` `width="fluid"` (24rem, grows to 40rem on a big window, so no gap lies between the panel and the column) is used by this panel. The bar at the bottom of a sidebar page is `StickyFooter`, which starts after the docked panel (`useDockedPanel`). On the automatic result, "Show existing words" after the hint is a `Checkbox` with the grey square of its mark (user request, 2026-12-08). `detailsOf`: a word with a `Popover` (hover, tap, Enter; the first place of each such word is in the tab order), on the automatic result of the text page (`AutoTextPanel`, in the page column; a popover since 2026-12-08; not a card beside the text) | A second text view |
| Run the rest of the text wizard automatically, from the current stage | An outline button with `LightningIcon` ("Finish automatically") in the header of `IntakePage`, text page, steps view, not on stage 1; on a phone its own full-width row under the title, "Show text" and "Start over" share the next row; the title has a minimum width of 20rem, so in a narrow column the buttons go under it (approved 2026-12-07, OP-8) | Icon-only header buttons on a phone |
| The automatic result of the text page | `features/intake/stages/AutoResultView.tsx`: two columns from 921 px (the text 60% on the left, the counts 40% on the right, no side panel; the first count card has one bar for each part of speech); one column on a phone, the counts first. The counts are `StatCard`s with `split`; the text card has the legend and the hint in its header, and an edit `.icon-btn` over the top right of the text goes back to the Input view (user request, 2026-12-08). The bottom bar is `StickyFooter` with `FooterTagPicker`, "Go through the steps" (outline) and "Save N words" (on a phone the tag has its own row, the two buttons share the next) (approved 2026-12-07) | A side panel for the text; tabs |
| Lead the user to a card or row after a tap elsewhere (the text panel) | `features/intake/showCard.ts`: scroll to it, move the focus to it, and blink it (`data-flash`, `globals.css`: an outline and a background pulse; steady with `prefers-reduced-motion`). The stage marks its cards, or the `tbody` or `li` of a row, with `data-intake-row="<row id>"` and `tabIndex={-1}` (approved 2026-12-06) | A second highlight |
| A card on the start row of Add word (icon, title, hint) | The heading: `features/words/start-from-word/StartCardHeading.tsx`. A card that only leads to another page: `StartFromTextCard.tsx` ("Start from a text", an outline button that is a link; approved 2026-12-06). Both sit in the row of `StartFromWord` (`aside`): two halves on a desktop, one under the other on a phone | A second copy of the heading |
| Tick one option in a form | `components/ui/checkbox.tsx` | — |
| A setting that applies at once | `components/ui/switch.tsx` | — |
| Switch between two views of one thing | `components/ui/segmented-toggle.tsx`, `components/ui/tabs.tsx` | — |
| Tabs that split one list into groups, each with an icon and a count | `features/intake/components/CountTabsList.tsx` (stages of `/add-words`; the icon is optional; `mark` gives the bottom line of the open tab the colour and style of its words in the text panel, with no background, approved 2026-12-07; move it to `components/common/` when another feature uses it) | Filter chips for the same job |
| Choose between 2 or 3 actions for one item (Skip / Add) | `components/common/RadioButton.tsx` in a `RadioGroup` (clone review, list summary) | Two plain buttons |
| A word of the user next to a word that comes in, with Skip / Add / Merge | `features/tags/components/CloneMatchCard.tsx` (clone review, list summary: `texts`, `secondUnsaved`, `resolution`). On a phone the buttons go under the words, the merge buttons too (one row of three below the table; the icon above the label; a long label takes two lines or more). Rows: `WordRow`, `ResultRow`, `ChoiceToggle` of `features/words/components/CompareRows.tsx` | A second comparison card |
| The incomplete words of a list, with their actions | `features/intake/components/IncompleteTable.tsx`: one table of `NewWordsTable` (`flags` marks a language) with large buttons in a last column (`aside`), as on `CloneMatchCard` (user request, 2026-12-05) | A card with its own header for each word; a line of small buttons |
| The not-found words of a list | `features/intake/components/NotFoundTable.tsx`: the table of `NewWordsTable` with a select of the part of speech in the first column (user request, 2026-12-05) | A list of rows |
| The actions of a word of "Incomplete" and "Not found" ("Complete" or "Edit", "Keep as is" or "Keep original", "Drop") | `features/intake/components/WordActions.tsx`: large buttons with the icon above the label. They keep their places in each state; the active one is selected (dark fill and a check mark) (user request, 2026-12-05) | Small buttons; a button area that changes with the state |
| The meaning of a word in a table | `features/intake/components/MeaningMark.tsx`: an icon with a tooltip, in a column after the words (`NewWordsTable`) or next to the part of speech in the header (`CloneMatchCard`) (user request, 2026-12-05) | A column with the text |
| The heading of the language columns of a word table | `features/words/components/LanguageHeadings.tsx` (flag and code) | A new heading row |
| Visibility of a new tag | `features/tags/components/TagVisibilityRadios.tsx` (`RadioButton` with `description`: each button says what it means) | A hint line under the buttons |
| The tag of a copy, or of a saved list | `features/tags/components/TagSectionCard.tsx`: a card with a large tag icon and the choice, the visibility in a second part (used by `KeepTagSection`). The tag of a saved list of word intake is not a card: `features/intake/components/FooterTagPicker.tsx`, in the bottom bar (user request, 2026-12-07) | A second tag card |
| A full screen while something runs for a short time | `components/common/LoadingStory.tsx` (logo, bar, one line that changes; `inline` covers only its `relative` parent; `value` 0 to 1 makes the bar show measured work instead of time, with `aria-valuenow`; `note` is a line that stays under the changing line): the demo start (`DemoTransition`, time only) and the automatic run of a pasted text (`features/intake/components/AutoRunScreen.tsx`, `inline`, `endless`, at least 2 s, `value` = the share of the run that is done, `note` = the Estonian warning) (user request, 2026-12-08; `value` and `note`: `features/word-intake.md`, "Paste a text", L2) | A second loading screen |
| Big counts | `components/common/StatCard.tsx` (the dashboard, and the automatic result of the text page; several sub lines go in one column inside `sub`, because `.s-sub` is a row; `split`: a bigger number and its label on the left, the sub lines on the right in the body font; `mainClassName` for the left block; `icon` in the accent colour at the top right of the number) | — |
| Pick or filter tags | `features/tags/components/TagCombobox.tsx` | A new combobox |
| Confirm one item of a list ("Unconfirmed" / "Confirmed") | `features/intake/components/ConfirmMark.tsx`: a `.t-badge` that is a button (user request, 2026-12-05). `guess`: a meaning that the automatic run of the text page confirmed shows "Guess" (`.b-unavail`, a question icon); a press makes it the user's confirmation (user decision OP-10, 2026-12-07) | A checkbox in the card |
| Show a tag, or the user's relation to a tag | `components/common/TagChip.tsx`, `features/tags/components/TagBadge.tsx` | — |
| A small pop-up with something to press inside (the details of a word in the text, with "(more)") | `components/ui/popover.tsx`, the look of the tooltip (approved 2026-12-08) | A control inside a `Tooltip` |
| An icon that explains something (the reason of a warning, an information mark) | `components/common/IconTooltip.tsx`: a button with a tooltip on hover, focus and tap | A tooltip that a tap does not open; a native `title` |
| The actions of one row of a table | `components/common/RowMenu.tsx`: a three-dots button with a menu (user request, 2026-12-05) | A text button below the row |
| Confirm an action | `components/common/ConfirmDialog.tsx` | A new dialog |
| Page title with an icon | `components/common/PageTitle.tsx` | — |
| One action with variants of it ("Merge", with "My version" or "Tag's version") | `components/common/SplitButton.tsx` (a button with a joined caret that opens a menu; with no `onClick` the button shows the choice; `mainDisabled`, a `middle` part, an item with a tick; `variant="default"` with `size` for the main action of a page, as "Get words automatically" and its manual path on `/add-words-from-text`; `busy`; `side`, `align`, and `className`, `buttonClassName` and `caretClassName` to fill a column) | Two separate buttons for each variant |
| Action bar at the bottom of a page | `components/common/StickyFooter.tsx` (inside a `SidebarLayout` with a docked panel it starts after the panel, `useDockedPanel`); a sidebar page can also use the `footer` of `SidebarLayout` | A new fixed bar |
| Empty, page error, loading | `components/common/EmptyState.tsx`, `ErrorState.tsx`, `LoadingScreen.tsx`, `components/ui/skeleton.tsx` | — |
| Pages of a table | `components/common/TablePagination.tsx` | — |
| Select rows of a word table (`/words`, `/tag/:id`) | The checkbox column `buildSelectColumn` (`features/words/review/columns.tsx`): it has "Select all" for the page and Shift+click for a range; the row click calls `selectRows` (`features/words/review/wordTable.ts`) | A second checkbox column |
| Shift+click for a range, in any list with several ticks | `lib/shiftRange.ts`: `useShiftRange` (keeps the anchor), `isShiftEvent` (Shift from a checkbox event), `preventShiftTextSelection` (`onMouseDown` of the row or card). The word tables and "Choose words" of `/add-words` use it (QOL-1, 2026-12-18) | A second anchor or range rule |
| Progress of a word or item | `components/common/CompletionRing.tsx` | — |
| Steps of a wizard | Inside a page: `features/intake/components/IntakeStepper.tsx` (a reached step is a button, back or forward; on a desktop, the full width with a line between two steps). Full screen: the onboarding rail. | — |

## 1. Buttons

File: `components/ui/button.tsx` (`Button`, `buttonVariants`, built on Base UI + `cva`).

| Variant | Look | Use |
|---|---|---|
| `default` | Solid `--accent`, white label | **One per view.** The main action: New word, Save word, Create tag, Next (after an answer). |
| `outline` | `--border` outline, `--background` fill | Secondary: Return, Previous, Next (before an answer), Cancel. |
| `secondary` | `--surface` fill | Neutral action in a toolbar. |
| `ghost` | No fill; `--muted` wash on hover | Tertiary and icon buttons: Leave session, Skip. |
| `destructive` | `--danger` 10% fill, red text | Delete, Remove words. Never solid red. |
| `link` | `--accent-strong` text, underline on hover | Inline action in text. |

Sizes: `default` 36px, `sm` 28px, `xs` 24px, `icon` 32px, `icon-sm` 28px, `icon-lg` 36px. Radius 8px. Label 14px / 500. Icon 16px, gap 7px.

Rules:
- Icon before the label for creation (`+ New word`) and for save (`Save word`).
- Disabled: 45% opacity, no pointer events.
- Press: moves down 1px. Focus: 3px ring in accent at 50%.
- Use `cn(buttonVariants(...))` when you style a non-button as a button. Without `cn`, `border-transparent` wins and the border disappears.
- Screenshots: `app-words.png` (primary), `app-word-detail.png` (outline, destructive, primary together).

## 2. Chips, pills and toggles

| Pattern | Class / file | Look | Use |
|---|---|---|---|
| **Chip** | `.chip` | 28px, 999px radius, 1px border, `--muted` text. Active: `--accent-soft` fill, `--accent-soft2` border, `--accent-strong` text, weight 600. | Scope filters (All / Yours / Followed / Discover), practice tabs, language pick. `app-tags.png`, `app-practice-configs.png` |
| **Large chip** | `.chip-lg` | 40px, 1.5px border. A topic icon swaps to a check when pressed; border turns `--accent`. | Onboarding topics. `onboarding-4-interests.png` |
| **Language tile** | `.lang-tile`, `components/common/LanguageTiles.tsx` | Card with flag, name, small mono list of types, and a round check in the corner. Selected: accent border, `--accent-soft` fill. | Pick languages. `onboarding-2-languages.png`, `demo-languages.png` |
| **Flag chip** | `.flag-chip` | 30px, mono, flag + language name. Static. | Show supported languages. `login-google.png` |
| **Tag chip** | `.tagchip`, `components/common/TagChip.tsx` | 22px, 12px text, `--fg-soft` fill, 1px border, optional lock and `×`. | A tag on a word. `app-words.png` |
| **Segmented toggle** | `components/ui/segmented-toggle.tsx`, `.segmented-toggle` | 36px pill track (`--fg-soft2`) with a sliding white thumb. Active label is accent. | Switch a view: Type / Language, Month / Language. `app-dashboard.png` |
| **Switch** | `components/ui/switch.tsx`, `.switch` | iOS-style on/off. | Settings that apply at once. |
| **Gender chip** | `.gender-chip` | 11px pill: `m` blue (`--lang-gb`), `f` red, `n` green. Placed after a noun. | Noun gender and German article. `app-words.png` |
| **Mode switch** | `.mode-switch` | Small outlined pill, pressed state is `--fg` fill. | Rare, small two-state control. |

Rule: a chip is a **filter or a choice**. A tag chip is a **label**. Do not mix them.

## 3. Badges (tags and status)

CSS: `.t-badge` plus `.b-owned`, `.b-followed`, `.b-mine`, `.b-unavail`. File: `features/tags/components/TagBadge.tsx`.

- Mono, uppercase, 9.5–11px, weight 600–700, 17–20px high, 999px radius.
- Each badge is a **soft fill + same-hue text**:
  - `YOURS` (`b-owned`): accent. `FOLLOWING` (`b-followed`): success. `PUBLIC`: success with a globe icon (landing preview). `PRIVATE` (`b-unavail`): warning with a lock icon.
- A verified seal is a `SealCheckIcon` (fill, 14px) in accent. It has a `title` and `aria-label`.
- Screenshots: `app-tags.png`, `landing-hero-tags.png`.

## 4. Cards

Base: `.card` — `--surface` fill, 1px `--border`, 12px radius. Padding: `.card-pad` (20px) or custom (stat card 16×18).

| Card | Class / file | Notes |
|---|---|---|
| **Stat card** | `.stat-card`, `components/common/StatCard.tsx` | Serif 34px number, 13px muted label, mono 11.5px sub line, optional 4px `.meter`. `.warn` turns the number and meter to `--warning`. `app-dashboard.png` |
| **Quick action tile** | `QuickActions.tsx` | Centred accent icon + 14px label. Whole tile is a button. Hover: border `--accent`. |
| **Tag card** | `.tagcard`, `features/tags/components/TagCard.tsx` | Serif title, one-line description, badge row, flags (max 3, then `+N`), dashed rule, footer stats. Hover: accent border + `--accent-soft`. Focus ring 2px. `app-tags.png` |
| **Language card** | `features/words/form-engine/TranslationCard.tsx` | **2px top border in the language colour**, flag + name header, collapse caret. `app-word-detail.png` |
| **Sense card** | `features/words/start-from-word/SensePreview.tsx` | Same top-border idea; a dropdown of meanings. `app-add-word-preview.png` |
| **Config card** | `features/practice/components/SavedConfigurations.tsx` | Title, subtitle, edit and delete icons top right, then four columns separated by 1px dividers: big serif count + label; flags + count; type pills + count; two pills. `app-practice-configs.png` |
| **Exercise card** | `features/practice/components/ExerciseCard.tsx` | See section 8. |
| **Option card** | onboarding welcome | Icon in a 32px rounded `--fg-soft` square, bold title, muted line. `onboarding-1-welcome.png` |
| **Landing word card** | `landing/index.html` (`.bubble`), `landing/style.css` | Flat card (12px radius, 1px border, soft shadow). A part-of-speech badge on top, then one **language row** per language: 2px top border in the language colour, 7% tint, bold code, serif word, gender badge on nouns. Five rows (EN, ES, DE, EE, FR). Sizes in `cqw`. Landing page only. `landing-hero-words.png` |
| **Landing exercise and tag cards** | `landing/style.css` (`.exercise`, `.tagcard`) | Same flat card. Exercise: language chip + prompt, then a typed input or answer tiles, then four attempt dots. Tag card: tag icon, serif title, badges, word rows in language colours, footer stats. `landing-hero-practice-*.png`, `landing-hero-tags.png` |

Rules:
- A clickable card is a real link or button. Keep a visible focus ring.
- Do not nest a card inside a card. Use a divider (`.rule`, 1px `--border`; or dashed for a softer split).
- Cards in a grid have equal width and a 12–16px gap.

## 5. Tables

CSS: `.tablewrap`, `.dtable` (`styles/globals.css`). Files: `features/words/review/` (words table), `features/tags/components/TagWordsTable.tsx`, `components/common/TablePagination.tsx`.

- Wrapper has a 1px border and 12px radius. Cell text 13.5px. Row padding 8×12px.
- Header: sticky, 12px/600, `--muted`. Language headers are `--fg` and show **flag + code** (`EN`, `ES`…).
- Row hover `--hover`. Selected row `--accent-soft`. Clickable row has `cursor: pointer`.
- One line per cell. Long text truncates.
- Fixed small columns use `.shrink-col`: checkbox, owner dot (`.owner-dot`: 20px circle), part of speech (`.pos-abbr`: mono `n.`).
- Cell that edits in place: `.cell-btn` (hover wash). Add-tag cell: dashed circle (`.cell-add`).
- Completion: `.ring` conic gradient (`components/common/CompletionRing.tsx`) with a tooltip.
- Footer: mono "Showing 1–14 of 14" left, "Rows per page" select right.
- Bulk selection: `.bulkbar` appears with the count and actions.
- Screenshots: `app-words.png`, `app-tag-detail.png`.

## 6. Forms

Files: `components/ui/form.tsx`, `input.tsx`, `textarea.tsx`, `select.tsx`, `combobox.tsx`, `checkbox.tsx`, `radio-group.tsx`, `password-input.tsx`, `label.tsx`. Validation: `react-hook-form` + `yup`.

- Field = `.field` (label, control, hint or error; 5px gap).
- Label: 12.5px/600 `--fg`. Required mark: red `*` after the label (`.req`).
- Input: 36px high, 8px radius, 1px `--border`, `--surface` fill. Focus: 1px `--accent` border + 3px soft ring.
- Error: 12px `--danger` text below the field and a danger ring. Hint: 12px `--muted`.
- Radio groups for 2–3 short choices (Regularity, Reflexivity). Chips for filters.
- Grammar forms: group by mood and tense. Group label = 12px uppercase muted. Use a 4-column grid on desktop, 1 column on phone. Underlined 14px/600 mood title (`Modo indicativo`).
- Footer bar for save (`SidebarLayout` `footer`). Add a small note: "Fields marked with * are required."
- Required fields show first. Optional fields stay out of the way.
- Screenshots: `app-add-word-draft.png`, `signup-account.png`, `login-google.png`.

### Note above the save bar (duplicate warning)
- A message about the whole form that never blocks the action: `notice` of `WordEditorLayout`, in the fixed footer directly above the bar, in the bar's column.
- `--warning` border, `--warning-soft` fill, 8px radius, 13px text, a warning-coloured icon. `outline` `sm` buttons for its actions. Capped at 35% of the window height, then it scrolls.
- `app-add-word-duplicate.png` (the local seed account). File: `features/words/components/DuplicateNote.tsx`.

### Side-by-side choice (merge screen)
- Two things compared row by row: one `h2` per row (flag + language), and two compact cards under two `.eyebrow` column headings. A card has the 2px language top border and, at the end of its title row, a `.chip` "Keep" (`aria-pressed`, with a check icon when pressed). One "Keep" per row at most; a second press leaves none, and the row title then says "(this language will be dropped)". A card that the choice discards has a gray fill (`--fg-soft2`), a top border in the gray of the language colour (`oklch(from … l 0 h)`), its word struck through and the label "(will be discarded)". A `.card` under the rows lists every deletion.
- Rows whose two sides are plain text (clue, origin) have a radio group under their cards.
- Phone: the cards stack, each with its column name.
- `app-merge.png` (the local seed account). Files: `features/words/merge/MergeRow.tsx`, `MergeTranslationCard.tsx`.

### Type-ahead (start from a word)
- A card with a sparkle icon (accent), serif title, one muted sentence, then language select, type select and the text input in one row.
- The result list is a popover: group heading in accent mono-style caps (`NOUN`), each row has the word in 14px/500 and a muted gloss line under it.
- `app-add-word-typeahead.png`. File: `features/words/start-from-word/`, `features/autocomplete/`.

### Step indicator (a wizard inside a page)
- A row of steps above the stage: a 26px round number, then the name. Done: a green check on `--success-soft`. Current: an `--accent` circle and bold text, `aria-current="step"`. Next: an outline circle and `--muted` text. A reached step is a button, back or forward. From 921 px the row has the full width, with a line between two steps (coloured for the part that is passed, grey for the rest). It wraps on a phone.
- `app-add-words.png` (the local test account). File: `features/intake/components/IntakeStepper.tsx`. The onboarding rail is the vertical form of it.

## 7. Dialogs, sheets, menus, tooltips

Files: `components/ui/dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx`, `dropdown-menu.tsx`, `select.tsx`, `combobox.tsx`, `tooltip.tsx`, `popover.tsx`.

| Part | Look |
|---|---|
| Overlay | `bg-black/10` with a small background blur. Fade 150ms. |
| Dialog | max 448px wide (`max-w-md`), 12px radius, 24px padding, `shadow-lg` + 1px ring at 10% `--fg`. Scale-and-fade in 150ms. `×` close top right. `app-tag-create.png` |
| Actions | Right-aligned: ghost or outline `Cancel`, then the primary action. |
| Alert dialog | Same shape. Use for destructive confirmation. Component: `components/common/ConfirmDialog.tsx` (`description` is one text; put a list in `children`). |
| Sheet | Slides from an edge. Left on phone for the sidebar. |
| Menu / select / combobox popup | 12px radius, `shadow-md`, 1px ring, 4px inner padding. Slides 8px and fades 100ms. |
| Tooltip, popover | `--fg` fill, `--bg` text, 12px, 6px radius. A popover only when something inside can be pressed. |

These are the **only** places that use a shadow. Cards and the header stay flat.

## 8. Practice

| Part | File | Look |
|---|---|---|
| Progress bar | `ProgressHeader.tsx` | Sticky under the header. Serif 17px "Exercise 1 of 10", mono count, 4px track `--fg-soft2` with an accent fill, ghost "Leave session". |
| Exercise card | `ExerciseCard.tsx` | `.card .card-pad`. Top: flag + language + type + tense line (14px muted). Then the prompt at 24px/600 (pronoun in muted). Then the question line with the target language and a hint toggle. Then answers. Then a dashed divider and the mastery row. |
| Choice answer | `ChoiceAnswer.tsx` | Full-width row, 44px min height, 8px radius, a small number key (`1`, `2`, `3`) in a bordered `kbd`. Correct: success border + success-soft fill + check icon. Wrong: danger border + danger-soft fill. Not chosen: 60% opacity. |
| Typed answer | `TextInputAnswer.tsx` | Standard input. Same correct and wrong colours. |
| Mastery row | `PerformanceIndicator.tsx`, `AttemptDots.tsx` | Mono eyebrow "KNOWLEDGE — THIS EXACT FORM". Four 24px round dots (`size-6`): dashed empty, green check, red cross. Then the percent (bold) and "Last practised: date". |
| Result row | `ResultRow.tsx`, `ResultsView.tsx` | Per-answer line with a typed or chosen icon. |
| Navigation | — | `Previous` (outline, disabled at start) left; `Next` right. `Next` becomes the primary button after an answer. |

Screenshots: `app-practice-exercise.png`, `app-practice-feedback.png`, `landing-hero-practice-choice.png`, `landing-hero-practice-typed.png`.

## 9. Charts

Files: `features/metrics/components/charts/`. Hand-made SVG, no chart library.

- Donut: centre has a serif total and a mono uppercase unit ("WORDS"). The legend is a grid of dot, name, percent, `[count]` (mono, tabular). Legend rows are buttons that filter.
- Bars: grouped, 2.5px radius, light grid lines (`--border`), mono 10px axis text, centred legend with 9px square dots.
- Colours: see `02-colour.md`, "Chart colours".
- Hover: a soft `--fg-soft` wash, never a colour change.

## 10. Banners, empty, loading, error

See `06-icons-motion-states.md`. Banner: `.banner.warning` / `.banner.info` (`WelcomeBanner.tsx`, `ResumeSessionBanner.tsx`). The onboarding "100 words added" banner (`onboarding-6-result.png`) uses a soft blue gradient panel, a title, one sentence, topic chips with counts, and a primary action.

## 11. Brand moments

- **Logo (app):** `components/common/BrandLogo.tsx`. App header: small word + outline bubble. Auth and demo: large word inside an outlined bubble (blue, 150px).
- **Logo (landing):** the logo sits **above the headline**, not in the header. Wordmark + small bubble below 1600px wide (336px). The larger logo inside the bubble at 1600px and up (256px wide, but it reads bigger). See `04-layout.md`, "Landing". Use the large mark where the logo is the first thing a visitor sees. Use the small one in a header.
- **Bubble shape:** the logo is a speech bubble. The landing words preview used to be drawn as a thick blue bubble with a tail. It is now a **flat card**. Do not draw new bubble frames. The logo carries the bubble idea alone.
- **Language list:** show `English · Español · Deutsch · Eesti · Français` as plain muted text under hero buttons. (Older screenshots show four languages.)
- **Highlight sync:** on the landing page, the sentence that matches the current preview has a blue track with a fill that sweeps across it (`landing-hero-words.png` shows it part way). The sweep sets the timing of the preview.

## Do not

- Do not add a new button style. Pick a variant.
- Do not write a new table, dialog, menu or side panel. Use the existing ones.
- Do not use a gradient, a heavy shadow, or an emoji as an icon.
- Do not colour a whole card with a language colour. Use the 2px top border only.
- Do not show only colour for state. Add an icon or text.
