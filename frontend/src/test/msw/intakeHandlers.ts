/**
 * An in-memory fake of word intake: `POST /api/dictionary/intake/resolve` and `/drafts`. Each word of
 * `resolve` answers the item that the test gives for it (none: "not found"); each row of `drafts`
 * answers a complete draft of its picks. The fake logs the request bodies.
 */
import { delay, http, HttpResponse } from 'msw';
import type { DraftRequestItem, ResolveBody, ResolvedItem } from '@/features/intake/types';

export interface IntakeFakeOptions {
    /** The answer for each word, by the word in lower case. */
    resolved?: Record<string, Omit<ResolvedItem, 'text'>>;
    /** This many calls fail with 500 first. */
    resolveFailures?: number;
    /** Milliseconds before the answer. */
    wait?: number;
    draftFailures?: number;
    draftWait?: number;
}

export function makeIntakeHandlers(options: IntakeFakeOptions = {}) {
    const resolveRequests: ResolveBody[] = [];
    let failures = options.resolveFailures ?? 0;
    const draftRequests: DraftRequestItem[][] = [];
    let draftFailures = options.draftFailures ?? 0;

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
                })),
            });
        }),
    ];

    return { handlers, resolveRequests, draftRequests };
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
