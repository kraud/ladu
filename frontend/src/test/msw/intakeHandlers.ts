/**
 * An in-memory fake of word intake: `POST /api/dictionary/intake/resolve` and `/drafts`. Each word of
 * `resolve` answers the item that the test gives for it (none: "not found"); each row of `drafts`
 * answers a complete draft of its picks, or what the test gives for its first word. `POST /api/words/batch`
 * answers the saved rows. `extract` answers the rows of the test. The fake logs the request bodies.
 * The failure options count from the first call; `failNext` makes the next call(s) of one kind fail, for a test
 * whose earlier calls must succeed (the automatic run of the text page makes up to three calls).
 */
import { delay, http, HttpResponse } from 'msw';
import type { BatchBody, DraftedItem, DraftRequestItem, ExtractBody, ExtractRow, ExtractToken, ResolveBody, ResolvedItem } from '@/features/intake/types';

export interface IntakeFakeOptions {
    /** The answer for each word, by the word in lower case. */
    resolved?: Record<string, Omit<ResolvedItem, 'text'>>;
    /** The rows that `extract` answers (the same for any text). */
    extractRows?: ExtractRow[];
    /** The places that `extract` answers; by default each form of a row is looked for in the text. */
    extractTokens?: ExtractToken[];
    /** This many calls of `extract` fail with 500 first. */
    extractFailures?: number;
    /** This many calls fail with 500 first. */
    resolveFailures?: number;
    /** Milliseconds before the answer. */
    wait?: number;
    draftFailures?: number;
    draftWait?: number;
    /** What `drafts` answers for the first pick of a row (the list word), over the complete default. */
    drafted?: Record<string, Partial<DraftedItem>>;
    /** The batch save fails with this status and message, this one time. */
    saveFailure?: { status: number; message: string };
    /** These calls of one kind fail with 500, counted from 1 (`{ resolve: [2] }`: the second `resolve` call). For a run in groups. */
    failCalls?: Partial<Record<'resolve' | 'drafts', number[]>>;
}

export function makeIntakeHandlers(options: IntakeFakeOptions = {}) {
    const resolveRequests: ResolveBody[] = [];
    const extractRequests: ExtractBody[] = [];
    let extractFailures = options.extractFailures ?? 0;
    let failures = options.resolveFailures ?? 0;
    const draftRequests: DraftRequestItem[][] = [];
    let draftFailures = options.draftFailures ?? 0;
    const batchRequests: BatchBody[] = [];
    /** The kinds of the calls, in the order they came. */
    const calls: string[] = [];
    let saveFailure = options.saveFailure;

    const handlers = [
        http.post('*/dictionary/intake/extract', async ({ request }) => {
            extractRequests.push((await request.json()) as ExtractBody);
            calls.push('extract');
            if (extractFailures > 0) {
                extractFailures -= 1;
                return HttpResponse.json({ message: 'Internal server error' }, { status: 500 });
            }
            const sent = extractRequests[extractRequests.length - 1]!;
            const rows = options.extractRows ?? [];
            return HttpResponse.json({ rows, tokens: options.extractTokens ?? tokensFor(sent.text, rows) });
        }),
        http.post('*/dictionary/intake/resolve', async ({ request }) => {
            const body = (await request.json()) as ResolveBody;
            resolveRequests.push(body);
            calls.push('resolve');
            if (options.wait) await delay(options.wait);
            if (failures > 0 || options.failCalls?.resolve?.includes(resolveRequests.length)) {
                failures = Math.max(0, failures - 1);
                return HttpResponse.json({ message: 'Internal server error' }, { status: 500 });
            }
            const items: ResolvedItem[] = body.items.map(({ text, partOfSpeech }) => ({
                text,
                ...(options.resolved?.[text.toLowerCase()] ?? {
                    status: 'not-found',
                    partsOfSpeech: [],
                    partOfSpeech: partOfSpeech ?? null,
                    groups: [],
                    chosen: null,
                    confidence: 'check',
                    confidenceByPartOfSpeech: {},
                }),
            }));
            return HttpResponse.json({ items });
        }),
        http.post('*/dictionary/intake/drafts', async ({ request }) => {
            const { items } = (await request.json()) as { items: DraftRequestItem[] };
            draftRequests.push(items);
            calls.push('drafts');
            if (options.draftWait) await delay(options.draftWait);
            if (draftFailures > 0 || options.failCalls?.drafts?.includes(draftRequests.length)) {
                draftFailures = Math.max(0, draftFailures - 1);
                return HttpResponse.json({ message: 'Internal server error' }, { status: 500 });
            }
            return HttpResponse.json({
                items: items.map(({ picks }) => ({
                    translations: picks.map((pick) => ({ ...pick, status: 'found', cases: [] })),
                    problems: {},
                    complete: true,
                    matches: [],
                    ...options.drafted?.[picks[0]?.word ?? ''],
                })),
            });
        }),
        http.post('*/words/batch', async ({ request }) => {
            const body = (await request.json()) as BatchBody;
            batchRequests.push(body);
            calls.push('batch');
            if (saveFailure) {
                const { status, message } = saveFailure;
                saveFailure = undefined;
                return HttpResponse.json({ message }, { status });
            }
            const saved = body.items.flatMap((item, index) => (item.decision === 'add' ? [{ index, wordId: `word-${index}` }] : []));
            const tag = body.tag ? { id: 'tag-new', label: 'label' in body.tag ? body.tag.label : 'Mine' } : null;
            const mergedCount = body.items.filter((item) => item.decision === 'merge').length;
            return HttpResponse.json({ saved, skipped: body.items.length - saved.length - mergedCount, mergedCount, linkedCount: 0, tag });
        }),
    ];

    /** The next `times` calls of `kind` fail with 500. */
    function failNext(kind: 'extract' | 'resolve' | 'drafts', times = 1) {
        if (kind === 'extract') extractFailures += times;
        else if (kind === 'resolve') failures += times;
        else draftFailures += times;
    }

    return { handlers, resolveRequests, extractRequests, draftRequests, batchRequests, calls, failNext };
}

/** A found word: one group for each given part of speech, best first. */
export function foundWord(...partsOfSpeech: string[]): Omit<ResolvedItem, 'text'> {
    const groups = partsOfSpeech.map((partOfSpeech) => ({
        id: `${partOfSpeech}|thing|${partOfSpeech}`,
        partOfSpeech,
        lemma: 'thing',
        sense: partOfSpeech,
        senseCount: 1,
        source: { word: 'thing' },
        words: {},
    }));
    return {
        status: 'found',
        partsOfSpeech,
        partOfSpeech: partsOfSpeech[0],
        groups,
        chosen: groups[0].id,
        confidence: 'sure',
        confidenceByPartOfSpeech: Object.fromEntries(partsOfSpeech.map((p) => [p, 'sure' as const])),
    };
}

/** The places of the forms of the rows in the text: every whole-word match of a form, in text order. */
export function tokensFor(text: string, rows: ExtractRow[]): ExtractToken[] {
    const tokens: ExtractToken[] = [];
    for (const row of rows) {
        for (const form of row.forms) {
            const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'giu'))) {
                tokens.push({ start: match.index, end: match.index + form.length, rowId: row.id });
            }
        }
    }
    return tokens.sort((a, b) => a.start - b.start);
}

/** One row of the answer of `extract`: a base form (or a form) with the given group. */
export function extractRow(lemma: string, extra: Partial<ExtractRow> = {}, forms: string[] = [lemma]): ExtractRow {
    return {
        id: `lemma:${lemma.toLowerCase()}`,
        forms,
        count: 1,
        firstIndex: 0,
        context: `A sentence with ${forms[0]}.`,
        candidates: [{ lemma, partsOfSpeech: ['Noun'], rank: 100, owned: false }],
        group: 'new',
        ...extra,
    };
}
