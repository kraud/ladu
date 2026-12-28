/**
 * The Review route's search-param contract (`?pos=&gender=&q=&lang=`) — D6/D10.
 * A hand-rolled `validateSearch`, matching the only existing precedent in the
 * router (`loginRoute`, `app/router.tsx`), just larger: real vocabulary
 * filtering instead of one `typeof` check, so it gets its own module and its
 * own unit tests rather than living inline.
 *
 * ## Why the parser accepts three different array shapes
 *
 * The router's *decoder* (`qss.decode`) already turns a repeated key
 * (`?pos=Noun&pos=Verb`) into an array for free. Its *encoder* cannot emit
 * that form at all — TanStack's own `qss.encode` is one-value-per-key by
 * design — so writing `{ pos: ['Noun','Verb'] }` back to the URL falls
 * through to the JSON-parseable branch and produces `pos=%5B%22Noun%22...%5D`
 * (`?pos=["Noun","Verb"]`, URL-encoded). A hand-typed URL (or the mockup's
 * own convention) is more likely to use a bare comma list, `?pos=Noun,Verb`.
 * All three therefore have to parse to the same array: repeated keys, one
 * comma-joined value, or the router's own JSON-array round-trip.
 *
 * Two coercions the router applies BEFORE this function ever sees a value
 * also have to be undone here:
 *   - `qss.toValue` turns a numeric- or boolean-looking string into a real
 *     number/boolean (`?q=2024` arrives as the number `2024`, not `"2024"`).
 *   - `defaultParseSearch`'s JSON branch additionally `JSON.parse`s any value
 *     starting with `[`, `{`, a digit, `-`, `"`, `true`/`false`/`null` — which
 *     is exactly how the router's own re-stringified array comes back in.
 *
 * `gender` is intentionally passed through as free strings with no vocabulary
 * validation — the stored vocabulary (v2 enum values vs. legacy DB spellings)
 * is unresolved until Slice 7 builds the filter chips against real data.
 */
import type { LangKey } from '@/features/words/types';
import type { WordListFilters, WordOwner } from '@/features/words/types';
import { GenderDE, GenderES, GenderFR, PartOfSpeech } from '@/ts/enums';
import { UI_LANGUAGES, languageByLabel } from '@/lib/language';
import { parsePageSize, type PageSize } from '@/lib/pagination';
import type { LanguageSort } from './useLanguageSort';

export interface ReviewSearch {
    /** Local search box (Slice 7); matched server-side against any stored case word. */
    q?: string;
    pos?: PartOfSpeech[];
    /** Raw stored gender case words, passed through verbatim (see the module note above). */
    gender?: string[];
    /** Column order (D6) — `LangKey` values, not full labels, to keep the URL short. */
    lang?: LangKey[];
    /**
     * Tag ids picked in the sidebar's `TagCombobox` (D15) — additive/OR, not
     * "match all": a word matching *any* selected tag qualifies, the same
     * union `?tag=` already means to `GET /api/words/simple` (D15's own
     * note: no backend change needed, that query was already additive). No
     * vocabulary check like `pos`/`lang` below — a tag id is an opaque UUID,
     * not a fixed enum, so only dedup applies.
     */
    tag?: string[];
    /** Whose words to list: only yours (`me`) or only the followed-tag words (`others`). Omitted: all. */
    owner?: WordOwner;
    /** Numbered page, 1-based. Omitted for page 1. */
    page?: number;
    /** Rows per page. Omitted: the size the user chose last (`readStoredPageSize`). */
    size?: PageSize;
    /** Server-side sort by one language column, with its direction (`dir` only goes with `sort`). */
    sort?: LangKey;
    dir?: 'asc' | 'desc';
}

const POS_VALUES = new Set<string>(Object.values(PartOfSpeech));
const LANG_KEYS = new Set<string>(UI_LANGUAGES.map((entry) => entry.key));

/** Any of: an array (repeated key / JSON), a comma-joined string, or a single coerced value. */
function toStringArray(value: unknown): string[] {
    const raw = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
    return raw
        .flatMap((item) => {
            if (typeof item === 'string') return item.split(',');
            if (typeof item === 'number' || typeof item === 'boolean') return [String(item)];
            return [];
        })
        .map((item) => item.trim())
        .filter((item) => item !== '');
}

/** Undoes `qss.toValue`'s numeric/boolean coercion for a scalar search param. */
export function toOptionalString(value: unknown): string | undefined {
    const text =
        typeof value === 'string'
            ? value
            : typeof value === 'number' || typeof value === 'boolean'
              ? String(value)
              : '';
    const trimmed = text.trim();
    return trimmed === '' ? undefined : trimmed;
}

/** A page number: an integer >= 2. Page 1 is the default and is left out, so the URL stays clean. */
export function toPage(value: unknown): number | undefined {
    const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
    return Number.isInteger(number) && number >= 2 ? number : undefined;
}

/** `?owner=me|others`; anything else is dropped. */
function toOwner(value: unknown): WordOwner | undefined {
    const text = toOptionalString(value);
    return text === 'me' || text === 'others' ? text : undefined;
}

/** Empty arrays collapse to `undefined` so the encoder omits the key entirely and URLs stay clean. */
function orUndefined<T>(values: T[]): T[] | undefined {
    return values.length > 0 ? values : undefined;
}

/** `?sort=EN&dir=desc`: a known language, with `dir` only when there is a sort (default asc). Shared by the tag page. */
export function toSortParams(search: Record<string, unknown>): { sort?: LangKey; dir?: 'asc' | 'desc' } {
    const sort = toOptionalString(search.sort);
    if (sort === undefined || !LANG_KEYS.has(sort)) return {};
    return { sort: sort as LangKey, dir: toOptionalString(search.dir) === 'desc' ? 'desc' : 'asc' };
}

/**
 * `validateSearch` for `/review`. Every field is optional — `AppHeader`'s
 * `<Link to="/words">` passes no `search` at all, and a required key here
 * would fail that call at `tsc -b`.
 */
export function validateReviewSearch(search: Record<string, unknown>): ReviewSearch {
    return {
        q: toOptionalString(search.q),
        pos: orUndefined(
            toStringArray(search.pos).filter((value): value is PartOfSpeech => POS_VALUES.has(value)),
        ),
        gender: orUndefined(toStringArray(search.gender)),
        lang: orUndefined(
            toStringArray(search.lang).filter((value): value is LangKey => LANG_KEYS.has(value)),
        ),
        tag: orUndefined(Array.from(new Set(toStringArray(search.tag)))),
        owner: toOwner(search.owner),
        page: toPage(search.page),
        size: parsePageSize(search.size),
        ...toSortParams(search),
    };
}

/** The sort in the URL, as the table's `LanguageSort`; `null` is the default order (newest first). */
export function reviewSearchToSort(search: ReviewSearch): LanguageSort | null {
    return search.sort ? { lang: search.sort, dir: search.dir ?? 'asc' } : null;
}

/** The gender values of each language that has one: the chips of the Gender filter. */
export const GENDER_BY_LANGUAGE: readonly { key: LangKey; values: readonly string[] }[] = [
    { key: 'DE', values: [GenderDE.M, GenderDE.F, GenderDE.N] },
    { key: 'ES', values: [GenderES.M, GenderES.F, GenderES.N] },
    { key: 'FR', values: [GenderFR.M, GenderFR.F, GenderFR.N] },
];

/**
 * The `?gender=` picks that filter: only those of a language with a column on screen (QOL-3). A pick of
 * another language (hidden, or removed from the account; an old link) has no chip to clear it, so it is ignored.
 */
export function genderForLanguages(gender: string[] | undefined, languages: readonly LangKey[]): string[] | undefined {
    const offered = new Set(GENDER_BY_LANGUAGE.filter((group) => languages.includes(group.key)).flatMap((group) => group.values));
    return orUndefined((gender ?? []).filter((value) => offered.has(value)));
}

/** Search params -> the list-query filters. `lang` is display-only and never reaches the query key. */
export function reviewSearchToFilters(search: ReviewSearch): WordListFilters {
    return { q: search.q, pos: search.pos, gender: search.gender, tag: search.tag, owner: search.owner };
}

/** Picks between the two empty states: filtered-to-nothing vs. genuinely no words yet. */
export function hasActiveFilters(search: ReviewSearch): boolean {
    return (
        search.q !== undefined ||
        search.pos !== undefined ||
        search.gender !== undefined ||
        search.tag !== undefined ||
        search.owner !== undefined
    );
}

/** The account's own language order, as `LangKey`s — ignores the URL entirely. */
export function accountLanguageOrder(userLanguages: readonly string[]): LangKey[] {
    const base: LangKey[] = [];
    for (const label of userLanguages) {
        const entry = languageByLabel(label);
        if (entry) base.push(entry.key);
    }
    return base;
}

/** The lowest number of visible language columns the language-order control ever allows (D13). */
export const MIN_VISIBLE_LANGUAGES = 2;

/**
 * `?lang=` is the **visible set, in order** (D13) — not merely a reordering of
 * every account language. Omitting a key hides that column; there is no
 * "anything omitted is appended" fallback, unlike the pre-Slice-7 D6 contract
 * this replaces. A stale/unknown key is dropped, and if fewer than
 * `MIN_VISIBLE_LANGUAGES` survive that filtering, the whole thing falls back
 * to the full account order — a hand-mangled or very stale URL must never
 * strand the table at zero or one column.
 */
export function resolveLanguageOrder(
    fromUrl: LangKey[] | undefined,
    userLanguages: readonly string[],
): LangKey[] {
    const base = accountLanguageOrder(userLanguages);
    if (!fromUrl) return base;
    const allowed = new Set(base);
    const visible = Array.from(new Set(fromUrl.filter((key) => allowed.has(key))));
    return visible.length >= MIN_VISIBLE_LANGUAGES ? visible : base;
}
