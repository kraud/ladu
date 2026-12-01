/**
 * An in-memory fake of the `wordController` endpoints, for the words
 * data-layer tests (Slice 2), the word pages (Slices 4–5) and the Review
 * table (Slice 6). Each call to `makeWordHandlers()` gets its own isolated
 * store.
 *
 * Faithful to the live controller after Phase 2 Slice 1 / Phase 3 Slice 5–6:
 *   - responses are `id`-only (word + translations);
 *   - `GET /:id` for a non-author → 403 "User not authorized";
 *   - `PUT` / `DELETE` for a non-author → 401 "User not authorized";
 *   - `POST` → 400 without `partOfSpeech` or with < 2 translations;
 *   - `GET /simple` and `DELETE /deleteMany` are registered AHEAD of the
 *     `:id`-parameterised routes below — MSW matches in registration order,
 *     and the `:id` route would otherwise swallow both
 *     (`:id === 'simple'` / `'deleteMany'`) before they ever run.
 *
 * The bearer token is not verified — tests set `callerId` directly and the
 * fake treats every request as coming from that user.
 */
import { http, HttpResponse } from 'msw';
import { Lang } from '@/ts/enums';
import { LANG_SUFFIX } from '@/lib/language';
import type { PartOfSpeech } from '@/ts/enums';
import type {
    CreateWordBody,
    TranslationBE,
    UpdateWordBody,
    WordBE,
    WordCaseBE,
    WordSimpleBE,
    WordTagRef,
    WordMeaning,
    MeaningProposal,
    SetWordMeaningBody,
    WordMatch,
    WordMatchesBody,
    MergePractice,
    MergePreview,
    MergeQueuePair,
    MergeWordBE,
    MergeWordsBody,
} from '@/features/words/types';

export interface SeedWord {
    id?: string;
    user: string;
    partOfSpeech: PartOfSpeech;
    clue?: string | null;
    translations: Array<{ id?: string; language: Lang; cases: WordCaseBE[] }>;
    tags?: WordTagRef[];
    meaning?: WordMeaning | null;
    /** The author of the word this one was cloned from. */
    originalCreator?: string;
}

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${++counter}`;

function assembleTranslations(
    input: Array<{ id?: string; language: Lang; cases: WordCaseBE[] }>,
): TranslationBE[] {
    return input.map((t) => ({
        id: t.id ?? nextId('trans'),
        language: t.language,
        // The controller drops blank case values; mirror that.
        cases: t.cases.filter((c) => c.word !== ''),
    }));
}

/**
 * `getRequiredFieldsData` (`wordController.ts`), reproduced verbatim per
 * part-of-speech/language pair — the exact table `simplifyWord` uses to pick
 * a translation's headline case. Deliberately NOT `lib/words.ts`'s
 * `primaryCaseWord`: that picks the first `required` text field, which for
 * `ADJECTIVE_CONFIGS[ES]` is `neutralSingular`, while the backend prefers
 * `maleSingularES` and only falls back to `neutralSingularES`.
 */
function headlineFields(
    pos: PartOfSpeech,
    language: Lang,
    cases: WordCaseBE[],
): Record<string, string> {
    const find = (name: string): string | undefined =>
        cases.find((c) => c.caseName === name)?.word;
    const only = (key: string, value: string | undefined): Record<string, string> =>
        value !== undefined ? { [key]: value } : {};

    switch (pos) {
        case 'Noun':
            switch (language) {
                case 'Estonian':
                    return only('dataEE', find('singularNimetavEE'));
                case 'English':
                    return only('dataEN', find('singularEN'));
                case 'Spanish':
                    return { ...only('genderES', find('genderES')), ...only('dataES', find('singularES')) };
                case 'German':
                    return {
                        ...only('genderDE', find('genderDE')),
                        ...only('dataDE', find('singularNominativDE')),
                    };
                case 'French':
                    return { ...only('genderFR', find('genderFR')), ...only('dataFR', find('singularFR')) };
                default:
                    return {};
            }
        case 'Adverb':
            switch (language) {
                case 'English':
                    return only('dataEN', find('adverbEN'));
                case 'Spanish':
                    return only('dataES', find('adverbES'));
                case 'German':
                    return only('dataDE', find('adverbDE'));
                case 'Estonian':
                    return only('dataEE', find('adverbEE'));
                case 'French':
                    return only('dataFR', find('adverbFR'));
                default:
                    return {};
            }
        case 'Adjective':
            switch (language) {
                case 'English':
                    return only('dataEN', find('positiveEN'));
                case 'Spanish':
                    return only('dataES', find('maleSingularES') ?? find('neutralSingularES'));
                case 'German':
                    return only('dataDE', find('positiveDE'));
                case 'Estonian':
                    return only('dataEE', find('algvorreEE'));
                case 'French':
                    return only('dataFR', find('maleSingularFR'));
                default:
                    return {};
            }
        case 'Verb':
            switch (language) {
                case 'English':
                    return only('dataEN', find('simplePresent1sEN'));
                case 'Spanish':
                    return only('dataES', find('infinitiveNonFiniteSimpleES'));
                case 'Estonian':
                    return only('dataEE', find('infinitiveMaEE'));
                case 'German':
                    return only('dataDE', find('infinitiveDE'));
                case 'French':
                    return only('dataFR', find('infinitiveFR'));
                default:
                    return {};
            }
        default:
            return {};
    }
}

const registeredField = (language: Lang): string => `registeredCases${LANG_SUFFIX[language]}`;

/** Mirrors `simplifyWord` (`wordController.ts`) over a fake `WordBE`. */
function simplifyWord(word: WordBE): WordSimpleBE {
    const storedLanguages = new Set<string>();
    let simplified: Record<string, unknown> = {
        tags: word.tags,
        partOfSpeech: word.partOfSpeech,
        createdAt: word.createdAt,
        updatedAt: word.updatedAt,
        id: word.id,
        user: word.user,
    };

    for (const translation of word.translations) {
        storedLanguages.add(translation.language);
        simplified = {
            ...simplified,
            ...headlineFields(word.partOfSpeech, translation.language, translation.cases),
            [registeredField(translation.language)]: translation.cases.length,
        };
    }

    return { ...simplified, storedLanguages: Array.from(storedLanguages) } as WordSimpleBE;
}

/** Base64 `"<ISO createdAt>|<id>"`, matching `encodeCursor`/`decodeCursor` in `wordController.ts`. */
function encodeCursor(createdAt: string, id: string): string {
    return btoa(`${createdAt}|${id}`);
}

function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
    try {
        const [createdAt, id] = atob(cursor).split('|');
        if (!id || Number.isNaN(new Date(createdAt).getTime())) return null;
        return { createdAt, id };
    } catch {
        return null;
    }
}

/** `ORDER BY created_at DESC, id DESC` — the same tie-break the real keyset uses. */
function compareNewestFirst(a: WordBE, b: WordBE): number {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.id < b.id ? 1 : -1;
}

function matchesListFilters(word: WordBE, callerId: string, followedWordIds: ReadonlySet<string>, url: URL): boolean {
    // The real access rule is "own words OR words from a followed tag"; this fake
    // knows a followed word only by id (`followedWordIds`) — the tag rules are
    // covered by the backend's own integration tests (`words-simple.test.js`).
    const isOwn = word.user === callerId;
    if (!isOwn && !followedWordIds.has(word.id)) return false;
    const owner = url.searchParams.get('owner');
    if (owner === 'me' && !isOwn) return false;
    if (owner === 'others' && isOwn) return false;

    const posValues = url.searchParams.getAll('pos');
    if (posValues.length > 0 && !posValues.includes(word.partOfSpeech)) return false;

    const genderValues = url.searchParams.getAll('gender');
    if (genderValues.length > 0) {
        const hasGender = word.translations.some((t) =>
            t.cases.some(
                (c) => c.caseName.toLowerCase().startsWith('gender') && genderValues.includes(c.word),
            ),
        );
        if (!hasGender) return false;
    }

    const q = url.searchParams.get('q');
    if (q) {
        const needle = q.toLowerCase();
        const hasMatch = word.translations.some((t) =>
            t.cases.some((c) => {
                const name = c.caseName.toLowerCase();
                if (name.startsWith('gender') || name.startsWith('gradable')) return false;
                return c.word.toLowerCase().includes(needle);
            }),
        );
        if (!hasMatch) return false;
    }

    const tagIds = url.searchParams.getAll('tag');
    if (tagIds.length > 0 && !word.tags.some((tag) => tagIds.includes(tag.id))) return false;

    return true;
}

export function makeWordHandlers(opts: {
    callerId: string;
    seed?: SeedWord[];
    /** Ids of seeded words by someone else that the caller can see, as if from a followed tag. */
    followedWordIds?: string[];
    /** `PUT /:id` answers with this proposal, as the server does when the stored meaning no longer fits. */
    meaningProposal?: MeaningProposal;
    /** What `POST /matches` answers for a draft; no duplicate when absent. The fake does not compare words. */
    matches?: (body: WordMatchesBody) => WordMatch[];
    /** The caller's practice that the merge preview shows, by translation id. */
    practice?: Record<string, MergePractice>;
    /** `POST /merge` refuses with this message. */
    mergeError?: string;
    /** The merge queue. The fake does not filter by tag; a bulk merge and a dismiss remove their pairs. */
    mergeQueue?: MergeQueuePair[];
}) {
    const { callerId, seed = [] } = opts;
    const followedWordIds = new Set(opts.followedWordIds ?? []);
    const store = new Map<string, WordBE>();
    /** Bodies received by `POST` / `PUT`, in call order — for payload-shape assertions. */
    const requests: { method: 'POST' | 'PUT'; body: unknown }[] = [];
    /** Raw query strings received by `GET /simple`, in call order — for param-encoding assertions. */
    const simpleQueries: string[] = [];
    /** Bodies received by `PUT /:id/meaning`, in call order. */
    const meaningRequests: SetWordMeaningBody[] = [];
    /** Bodies received by `POST /matches`, in call order. */
    const matchRequests: WordMatchesBody[] = [];
    /** Bodies received by `POST /merge`, in call order. */
    const mergeRequests: MergeWordsBody[] = [];
    /** Query strings received by `GET /merge-preview`, in call order. */
    const previewRequests: string[] = [];
    let queue = opts.mergeQueue ?? [];
    /** Query strings of `GET /merge-queue`, bodies of the bulk merge, and ids of the dismissed pairs. */
    const queueQueries: string[] = [];
    const bulkMergeRequests: { ids: string[]; prefer: string }[] = [];
    const dismissedPairs: string[] = [];
    /** Ids passed to `POST /:id/clone`, in call order. */
    const cloneRequests: string[] = [];
    /** The caller's copies: source word id -> id of the copy (what the real `myCloneId` reads). */
    const cloneIdBySource = new Map<string, string>();

    // Monotonically increasing, distinct per word — a wall-clock `Date.now()`
    // can tie two words created in the same test's same millisecond, which
    // would make the DESC keyset order (and therefore pagination) flaky.
    let clock = Date.now();
    const nextTimestamp = () => new Date((clock += 1)).toISOString();

    function hydrate(s: SeedWord): WordBE {
        const now = nextTimestamp();
        const word: WordBE = {
            id: s.id ?? nextId('word'),
            user: s.user,
            partOfSpeech: s.partOfSpeech,
            translations: assembleTranslations(s.translations),
            clue: s.clue ?? null,
            isCloned: !!s.originalCreator,
            originalCreator: s.originalCreator ?? null,
            meaning: s.meaning ?? null,
            tags: s.tags ?? [],
            createdAt: now,
            updatedAt: now,
        };
        store.set(word.id, word);
        return word;
    }

    for (const s of seed) hydrate(s);

    const handlers = [
        // GET /api/words — caller's own words only
        http.get('*/api/words', () =>
            HttpResponse.json([...store.values()].filter((w) => w.user === callerId)),
        ),

        // GET /api/words/simple — MUST be registered before `*/api/words/:id`
        // below, or `:id === 'simple'` would swallow it (MSW matches in
        // registration order).
        http.get('*/api/words/simple', ({ request }) => {
            const url = new URL(request.url);
            simpleQueries.push(url.search);

            const filtered = [...store.values()].filter((w) => matchesListFilters(w, callerId, followedWordIds, url));
            const total = filtered.length;
            // `?sort=EN&dir=asc|desc`: by the cell text of that language, ignoring case, empty cells last.
            // The cursor of a sorted list is just the offset (the real one is a key + id; opaque to the client).
            const sortLang = url.searchParams.get('sort');
            const descending = url.searchParams.get('dir') === 'desc';
            const cellText = (w: WordBE): string | null => {
                const value = (simplifyWord(w) as unknown as Record<string, unknown>)[`data${sortLang}`];
                return typeof value === 'string' ? value.toLowerCase() : null;
            };
            const sorted = [...filtered].sort(
                sortLang
                    ? (a, b) => {
                          const [ka, kb] = [cellText(a), cellText(b)];
                          if (ka === kb) return a.id < b.id ? -1 : 1;
                          if (ka === null) return 1;
                          if (kb === null) return -1;
                          return (ka < kb ? -1 : 1) * (descending ? -1 : 1);
                      }
                    : compareNewestFirst,
            );

            // Offset mode (`?page=N&limit=1..200|all`): same rules as the backend.
            const pageParam = url.searchParams.get('page');
            if (pageParam !== null) {
                const page = Number(pageParam);
                const limitRaw = url.searchParams.get('limit');
                const pageSize = limitRaw === 'all' ? null : limitRaw === null ? 50 : Number(limitRaw);
                const badPage = !Number.isInteger(page) || page < 1;
                const badLimit = pageSize !== null && (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 200);
                if (badPage || badLimit || url.searchParams.has('cursor')) {
                    return HttpResponse.json({ message: 'Invalid page' }, { status: 400 });
                }
                const rows = pageSize === null ? sorted : sorted.slice((page - 1) * pageSize, page * pageSize);
                return HttpResponse.json({ items: rows.map(simplifyWord), total, page, pageSize });
            }

            let afterCursor = sorted;
            const cursorParam = url.searchParams.get('cursor');
            if (cursorParam !== null && sortLang) {
                afterCursor = sorted.slice(Number(cursorParam));
            } else if (cursorParam !== null) {
                const cursor = decodeCursor(cursorParam);
                if (!cursor) {
                    return HttpResponse.json({ message: 'Invalid cursor' }, { status: 400 });
                }
                afterCursor = sorted.filter((w) =>
                    w.createdAt !== cursor.createdAt ? w.createdAt < cursor.createdAt : w.id < cursor.id,
                );
            }

            const limitParam = url.searchParams.get('limit');
            const parsedLimit = limitParam !== null ? parseInt(limitParam, 10) : 50;
            const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 50;

            const pageRows = afterCursor.slice(0, limit + 1);
            const hasMore = pageRows.length > limit;
            const rows = hasMore ? pageRows.slice(0, limit) : pageRows;
            const nextCursor = hasMore
                ? sortLang
                    ? String(sorted.length - afterCursor.length + limit)
                    : encodeCursor(rows[rows.length - 1].createdAt, rows[rows.length - 1].id)
                : null;

            return HttpResponse.json({ items: rows.map(simplifyWord), nextCursor, total });
        }),

        // DELETE /api/words/deleteMany — MUST be registered before
        // `*/api/words/:id` below, same reason as `/simple` above.
        http.delete('*/api/words/deleteMany', async ({ request }) => {
            const body = (await request.json()) as { wordsId?: string[] };
            const wordIds = body.wordsId ?? [];
            if (wordIds.length === 0) {
                return HttpResponse.json({ message: 'No word IDs provided' }, { status: 400 });
            }
            const found = wordIds.map((id) => store.get(id));
            if (found.some((w) => w === undefined)) {
                return HttpResponse.json({ message: 'Some words are missing' }, { status: 400 });
            }
            const notOwned = found.some((w) => w?.user !== callerId);
            if (notOwned) {
                return HttpResponse.json(
                    { message: 'User not authorized to delete at least one of the words' },
                    { status: 401 },
                );
            }
            for (const id of wordIds) store.delete(id);
            return HttpResponse.json({ deletedCount: wordIds.length });
        }),

        // The merge queue — ahead of `:id`.
        http.get('*/api/words/merge-queue', ({ request }) => {
            queueQueries.push(new URL(request.url).search);
            return HttpResponse.json({ pairs: queue });
        }),
        http.post('*/api/words/merge-queue/merge', async ({ request }) => {
            const body = (await request.json()) as { ids: string[]; prefer: string };
            bulkMergeRequests.push(body);
            queue = queue.filter((pair) => !body.ids.includes(pair.id));
            return HttpResponse.json({ mergedCount: body.ids.length });
        }),
        http.delete('*/api/words/merge-queue/:id', ({ params }) => {
            dismissedPairs.push(params.id as string);
            queue = queue.filter((pair) => pair.id !== params.id);
            return new HttpResponse(null, { status: 204 });
        }),

        // GET /api/words/merge-preview — ahead of `:id`. The older word is kept; every origin is of a clone.
        http.get('*/api/words/merge-preview', ({ request }) => {
            previewRequests.push(new URL(request.url).search);
            const url = new URL(request.url);
            const pair = ['a', 'b'].map((side) => store.get(url.searchParams.get(side) ?? ''));
            const [a, b] = pair;
            if (!a || !b) return HttpResponse.json({ message: 'Word not found' }, { status: 404 });
            const mergeWord = (word: WordBE): MergeWordBE => ({
                ...word,
                origin: word.isCloned
                    ? { sourceWordId: null, originalCreatorId: word.originalCreator, originalCreatorName: word.originalCreator }
                    : null,
                practice: Object.fromEntries(
                    word.translations.flatMap(({ id }) => (opts.practice?.[id] ? [[id, opts.practice[id]]] : [])),
                ),
            });
            const preview: MergePreview = {
                keptId: a.createdAt <= b.createdAt ? a.id : b.id,
                words: { a: mergeWord(a), b: mergeWord(b) },
                tags: [...new Map([...a.tags, ...b.tags].map((tag) => [tag.id, tag])).values()],
            };
            return HttpResponse.json(preview);
        }),

        // POST /api/words/merge — records the body; answers the older word and forgets the other. The
        // translations are not moved: the backend tests cover the rules.
        http.post('*/api/words/merge', async ({ request }) => {
            const body = (await request.json()) as MergeWordsBody;
            mergeRequests.push(body);
            if (opts.mergeError) return HttpResponse.json({ message: opts.mergeError }, { status: 400 });
            const a = store.get(body.a);
            const b = store.get(body.b);
            if (!a || !b) return HttpResponse.json({ message: 'Word not found' }, { status: 404 });
            const [kept, removed] = a.createdAt <= b.createdAt ? [a, b] : [b, a];
            store.delete(removed.id);
            return HttpResponse.json(kept);
        }),

        // GET /api/words/:id
        http.get('*/api/words/:id', ({ params }) => {
            const word = store.get(params.id as string);
            if (!word) {
                return HttpResponse.json({ message: 'Word not found' }, { status: 400 });
            }
            if (word.user !== callerId && !followedWordIds.has(word.id)) {
                return HttpResponse.json({ message: 'User not authorized' }, { status: 403 });
            }
            // A word of someone else also tells whether the caller has a copy of it.
            if (word.user !== callerId) {
                return HttpResponse.json({ ...word, myCloneId: cloneIdBySource.get(word.id) ?? null });
            }
            return HttpResponse.json(word);
        }),

        // POST /api/words/matches
        http.post('*/api/words/matches', async ({ request }) => {
            const body = (await request.json()) as WordMatchesBody;
            matchRequests.push(body);
            return HttpResponse.json({ matches: opts.matches?.(body) ?? [] });
        }),

        // POST /api/words/:id/clone — same rules as the backend: 400 own/unknown, 403 not readable, 409 already copied.
        http.post('*/api/words/:id/clone', ({ params }) => {
            const sourceId = params.id as string;
            cloneRequests.push(sourceId);
            const source = store.get(sourceId);
            if (!source) return HttpResponse.json({ message: 'Word not found' }, { status: 400 });
            if (source.user === callerId) {
                return HttpResponse.json({ message: 'You already own this word' }, { status: 400 });
            }
            if (!followedWordIds.has(source.id)) {
                return HttpResponse.json({ message: 'User not authorized' }, { status: 403 });
            }
            if (cloneIdBySource.has(source.id)) {
                return HttpResponse.json({ message: 'You already have a copy of this word' }, { status: 409 });
            }
            const now = nextTimestamp();
            const copy: WordBE = {
                ...source,
                id: nextId('word'),
                user: callerId,
                isCloned: true,
                originalCreator: source.user,
                tags: [],
                createdAt: now,
                updatedAt: now,
            };
            store.set(copy.id, copy);
            cloneIdBySource.set(source.id, copy.id);
            return HttpResponse.json(copy, { status: 201 });
        }),

        // POST /api/words
        http.post('*/api/words', async ({ request }) => {
            const body = (await request.json()) as CreateWordBody;
            requests.push({ method: 'POST', body });
            if (!body.partOfSpeech) {
                return HttpResponse.json({ message: 'Please add part of speech' }, { status: 400 });
            }
            if (!body.translations || body.translations.length < 2) {
                return HttpResponse.json(
                    { message: 'Please add 2 or more translations' },
                    { status: 400 },
                );
            }
            const word = hydrate({
                user: callerId,
                partOfSpeech: body.partOfSpeech,
                clue: body.clue ?? null,
                translations: body.translations,
                // The real server checks a picked sense against the words; the fake keeps it.
                meaning: body.meaning ? { ...body.meaning, status: 'chosen' } : null,
            });
            return HttpResponse.json(word);
        }),

        // PUT /api/words/:id
        http.put('*/api/words/:id', async ({ params, request }) => {
            const existing = store.get(params.id as string);
            const body = (await request.json()) as UpdateWordBody;
            requests.push({ method: 'PUT', body });
            if (!existing) {
                return HttpResponse.json({ message: 'Word not found' }, { status: 400 });
            }
            if (existing.user !== callerId) {
                return HttpResponse.json({ message: 'User not authorized' }, { status: 401 });
            }
            const updated: WordBE = {
                ...existing,
                partOfSpeech: body.partOfSpeech ?? existing.partOfSpeech,
                clue: body.clue ?? null,
                translations: [
                    ...assembleTranslations(body.translations),
                    // A language that the edit does not cover stays.
                    ...existing.translations.filter((tr) => body.languages && !body.languages.includes(tr.language)),
                ],
                updatedAt: new Date().toISOString(),
            };
            store.set(updated.id, updated);
            const { meaningProposal } = opts;
            return HttpResponse.json(meaningProposal ? { ...updated, meaningProposal } : updated);
        }),

        // PUT /api/words/:id/meaning
        http.put('*/api/words/:id/meaning', async ({ params, request }) => {
            const existing = store.get(params.id as string);
            const body = (await request.json()) as SetWordMeaningBody;
            meaningRequests.push(body);
            if (!existing) {
                return HttpResponse.json({ message: 'Word not found' }, { status: 404 });
            }
            if (existing.user !== callerId) {
                return HttpResponse.json({ message: 'User not authorized' }, { status: 403 });
            }
            const proposed = opts.meaningProposal?.proposed;
            const updated: WordBE =
                body.action === 'accept'
                    ? { ...existing, meaning: proposed ? { ...proposed, status: 'chosen' } : null }
                    : existing;
            store.set(updated.id, updated);
            return HttpResponse.json(updated);
        }),

        // DELETE /api/words/:id
        http.delete('*/api/words/:id', ({ params }) => {
            const existing = store.get(params.id as string);
            if (!existing) {
                return HttpResponse.json({ message: 'Word not found' }, { status: 400 });
            }
            if (existing.user !== callerId) {
                return HttpResponse.json({ message: 'User not authorized' }, { status: 401 });
            }
            store.delete(existing.id);
            return HttpResponse.json({ id: existing.id });
        }),
    ];

    return { handlers, matchRequests, mergeRequests, previewRequests, store, requests, meaningRequests, simpleQueries, cloneRequests, queueQueries, bulkMergeRequests, dismissedPairs };
}
