/**
 * An in-memory fake of word intake: `POST /api/dictionary/intake/resolve` and `/drafts`. Each word of
 * `resolve` answers the item that the test gives for it (none: "not found"); each row of `drafts`
 * answers a complete draft of its picks, or what the test gives for its first word. `POST /api/words/batch`
 * answers the saved rows. The fake logs the request bodies.
 */
import { delay, http, HttpResponse } from 'msw';
import type { BatchBody, DraftedItem, DraftRequestItem, ResolveBody, ResolvedItem } from '@/features/intake/types';

export interface IntakeFakeOptions {
    /** The answer for each word, by the word in lower case. */
    resolved?: Record<string, Omit<ResolvedItem, 'text'>>;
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
}

export function makeIntakeHandlers(options: IntakeFakeOptions = {}) {
    const resolveRequests: ResolveBody[] = [];
    let failures = options.resolveFailures ?? 0;
    const draftRequests: DraftRequestItem[][] = [];
    let draftFailures = options.draftFailures ?? 0;
    const batchRequests: BatchBody[] = [];
    let saveFailure = options.saveFailure;

    const handlers = [
        http.post('*/dictionary/intake/resolve', async ({ request }) => {
            const body = (await request.json()) as ResolveBody;
            resolveRequests.push(body);
            if (options.wait) await delay(options.wait);
            if (failures > 0) {
                failures -= 1;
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
            if (options.draftWait) await delay(options.draftWait);
            if (draftFailures > 0) {
                draftFailures -= 1;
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

    return { handlers, resolveRequests, draftRequests, batchRequests };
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
