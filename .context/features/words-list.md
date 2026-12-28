# Word tables: `/words` and `/tag/$tagId`

## Summary

The word tables `/words` and `/tag/$tagId` list a learner's words in numbered pages, with filters, sorting and selection. From a selection, the learner can start practice, add tags or delete. Words that come from a followed tag are read-only; the learner can clone one word into an own copy.

Live spec. It replaces three finished plans (archive records: `.context/archive/2026-10-words-pagination.md`, `2026-10-words-followed-selection.md`, `2026-10-words-clone-followed.md`). Built 2026-10-12 to 2026-10-14. All slices are done. All three plans were merged together in PR #87 (`words-pagination`).

Code map: backend `backend/controllers/wordController.ts` (`getWordsSimplified`, `cloneWord`, `canReadOthersWord`), `backend/services/wordService.ts` (`notHiddenByOwnCopy`, `ownCopyIdsBySource`, `cloneWordsForUser`, paging helpers); frontend `frontend/src/features/words/` (`review/`, `hooks.ts`, `api.ts`), `frontend/src/features/tags/` (`TagViewPage`, `TagWordsTable`), `frontend/src/lib/pagination.ts`, `frontend/src/components/common/TablePagination.tsx`.

## 1. Decisions

| ID | Decision | Rejected alternative |
|---|---|---|
| W-1 | Numbered pages with a size menu (50, 100, 200, All) replace "Load more" on `/words` and `/tag/$tagId`. | Load more. |
| W-2 | Page, size, sort and filters are in the URL. The last size is kept in `localStorage` as the default for a new visit (one preference for both tables). | Local state. |
| W-3 | `GET /api/words/simple` has an offset mode next to the cursor mode. The cursor mode stays for `WordPicker`, `fetchTagWords` in practice and the `total` check in `PracticePage`. | Dropping the cursor mode. |
| W-4 | "Select all N matching" reuses `/simple?<filters>&limit=all&page=1`. It gives the ids and the row data that Practice needs. | A separate ids-only route. |
| W-5 | Any row can be selected, followed words too. The action bar shows only what the whole selection allows. | Own words only. |
| W-6 | An Owner filter (Mine / Not mine) is the way back to "my words" before Select all. | None. |
| W-7 | A row click opens the word only after a confirm dialog ("Open this word?"). The View button is gone. | Direct navigation. |
| W-8 | A word of someone else is view only on `/word/$wordId`: no Edit, no Delete. "Clone" replaces Edit. | Edit allowed. |
| W-9 | A clone is one word, private, no tags, `source_word_id` set, `is_cloned = true`, `original_creator_id` kept. The practice history is copied (D7 of `.context/features/practice.md`). A confirm dialog says what happens, and names an own word that matches (`word-intake.md`, "Follow and clone"). After the clone, the app opens the new word. | A clone with tags. |
| W-10 | No duplicates: a followed word is hidden when the user has a clone of it, or (since word intake step 2a) an own word that matches it (`word-intake.md`, "Follow hiding"). It is a query rule; nothing is stored, so deleting the clone brings the original back. | Storing a hidden flag. |
| W-11 | The Practice word pool follows W-10 with no exception (user's choice; `word-intake.md`, "Follow and clone"). | Show both. |
| W-12 | A saved practice list swaps a followed original for the user's copy, or else the matching own word, in the same place (once if both are listed). Nothing is stored: the saved ids stay (`word-intake.md`, "Follow and clone"). | Rewriting saved ids. |
| W-13 | A word on a Public tag can be read and cloned by anyone, also without a follow. A Private or Friends-Only tag stays closed. If the tag turns Private, access ends. | Follow required. |
| W-14 | The tag table has the same row-click rule, and a "Practice only" selection (owned or followed tags, not in remove mode). | Full bulk bar on the tag page. |

## 2. API contract

`GET /api/words/simple`:
- **Cursor mode** (no `page`): `cursor`, `limit` 1 to 100. Answer `{items, nextCursor, total}`.
- **Offset mode** (`page` present): `page` integer 1 or more; `limit` 1 to 200 or `all` (default 50). `page` with `cursor` gives 400. Any bad value gives 400. Answer `{items, total, page, pageSize}`; `pageSize` is `null` for `all`. A page after the last gives `items: []` with the true `total`. The order is the filter order, then `createdAt desc, id desc`, so pages are stable.
- Filters: `q`, `pos`, `gender`, `tag`, `sort`, `owner=me` (own words) and `owner=others` (words of followed tags). A bad `owner` value is handled like a bad `pos`.
- **Gender chips and visible columns (QOL-3):** the site offers the genders only of the languages with a column on screen (German, Spanish, French); with none, there is no Gender section. A `gender` value in the page URL of another language is not sent to the API and is not counted. The same rule holds on `/tag/:id` (`genderForLanguages`, `features/words/review/search.ts`). `la` is Spanish and French, so it still matches both (`french.md`, F2).
- `all` hydrates ids in groups of 5,000, because Postgres allows 65,535 bind parameters in one query.
- **No-duplicate rule (W-10):** without a `tag` filter and without `owner=others`, a followed word is left out when the caller has an own copy (`source_word_id`) or an own word with a meaning or strong match (`word-intake.md`, "Follow hiding"). `total` and the pages count the same rows. Own words are never hidden. The tag page always shows all words of its tag.

`GET /api/words/:id`: a non-owner may read a word on a followed tag or on any Public tag (W-13). It returns `myCloneId` (the caller's copy, or null) for a word of someone else.

Every word response (`GET /api/words/:id`, create, edit, clone) has `meaning: { lemma, sense, status } | null`: the dictionary sense of the word, the owner's one for a followed word. The rules are in `autocomplete.md`, section 6, "Meaning key". `GET /api/words/simple` does not send it. After an edit (`PUT /api/words/:id`) whose new words no longer fit the stored meaning, the answer also has `meaningProposal: { current, proposed | null }`; `PUT /api/words/:id/meaning` (`{ action: 'keep' | 'accept', lock }`, owner only) takes the answer.

`POST /api/words/:id/clone`: the caller must be able to read the word. Own word: 400. Not readable: 403. Already copied: 409. Tag clone and word clone share `cloneWordsForUser`.

`GET /api/practice/configs/:id/words`: W-12. `missingCount` treats a swapped original as present. With more than one copy the oldest is used (`ownCopyIdsBySource`).

## 3. Screen behaviour

- **Selection:** `rowSelection` uses stable ids and survives a page change. A filter change resets it. A map of selected rows (filled from visible rows) feeds Practice, so selected words on other pages are not dropped. A word edited after selection keeps its old data in the map until seen again.
- **"Select all" checkbox** (desktop): it shows only the page on screen. Full: every row of the page is selected. Half: some rows of the page are selected. Empty: no row of the page is selected, also when words of other pages are selected. A click selects or unselects the rows of the page and keeps the other selected words (user decision, 2026-11-27).
- **Range selection (Shift+click)** (desktop, both tables; user decisions, 2026-12-18): a click on a checkbox sets the anchor. A Shift+click on a checkbox, or on the row itself, changes every row from the anchor to the clicked row, both included, in the order on screen. The range gets the new state of the clicked row, so it can select or clear. Each click sets a new anchor. If the anchor is not on the page on screen (another page or filter), a Shift+click changes only the clicked row. A Shift+click on a row does not open the word and does not select page text. Code: `lib/shiftRange.ts` (the anchor and the range, shared with "Choose words" of `/add-words`), `selectRows` in `review/wordTable.ts`, `buildSelectColumn` in `review/columns.tsx`. Gate: `e2e/tests/words-shift-select.spec.ts`.
- **Table library:** both tables use TanStack Table with one feature, row selection (`review/wordTable.ts`). The server does the sorting, the filtering and the pages. A table method of another feature exists only after that feature is added there.
- **Action bar:** Practice always. Add tags and Delete only when every selected word is the user's own. Otherwise a hint says "Add tags and Delete are available only when all selected words are your own." Delete is an icon-only red trash button. "Merge" shows for exactly two own words of the same type (`word-intake.md`, "Merge"); the tag page does not have it. On a phone: counter, "n selected", Unselect, Select all, then actions. "(+ all pages)" sits next to the label and selects every matching word. Colours: a soft accent tint.
- **Row click:** desktop `onClick` on the row, ignored when the target is inside `button, a, input, [role=checkbox], label` or the checkbox cell (`review/rowClick.ts`). With Shift down it selects a range and does not open the word. Phone: a tap opens the word when no selection is active; with a selection a tap toggles it; a long press selects. The confirm dialog is shared by both pages (`review/OpenWordDialog.tsx`).
- **Cell dialog:** a filled translation cell of a followed word opens read-only (no Edit, no Delete translation, no Save). An empty cell of a followed word has no button.
- **Tag table:** in "Remove words" mode (owned tag) row click and selection are off; the trash column is the only action. "Add words" and "Remove words" act on the tag, not on a selection. The picker excludes ids already in the tag: `useTagWordIds` makes one `tag=<id>&page=1&limit=all` request, only while the dialog is open.
- **Page clamp:** if `page` is past the last page and `total > 0`, the app goes to the last page with `replace` (covers deleting the last rows). A change of filter, sort or size goes back to page 1, but only when a value really changes (the search box writes `q` twice under React StrictMode).
- The search count says "N results" for all pages.

## 4. Known traps

- The e2e run has its own ports and database, so `npm run dev` can stay on (`e2e/README.md`, "Own ports, own database"). Only a leftover e2e backend on `:5101` from a crashed run can make a run use old code.
- Menu tests use `findByRole`: the options appear a moment after the click.
- `.bulkbar` CSS is shared with `SelectAllMatchingBanner`-style pieces. A colour change applies to both.
- `visibleWordCondition` is not changed by W-11, so saving an answer for a hidden original still works.
- Test data: the seed account with a 200-word Public tag (`backend/scripts/seed-pagination-words.ts`; steps in `guides/infrastructure-guide/02-environments-and-databases.md`).

## 5. Open items

1. Look at the pagination footer in a real browser, desktop and phone (not done by hand).
2. `GET /api/words` (full list) has no frontend caller and is not paginated. Remove it or keep it, by decision.
