/**
 * An in-memory fake of word intake: `POST /api/dictionary/intake/resolve`. Each word answers the item
 * that the test gives for it; a word with none answers "not found". The fake logs the request bodies.
 */
import { delay, http, HttpResponse } from 'msw';
import type { ResolveBody, ResolvedItem } from '@/features/intake/types';

export interface IntakeFakeOptions {
    /** The answer for each word, by the word in lower case. */
    resolved?: Record<string, Omit<ResolvedItem, 'text'>>;
    /** This many calls fail with 500 first. */
    resolveFailures?: number;
    /** Milliseconds before the answer. */
    wait?: number;
}

export function makeIntakeHandlers(options: IntakeFakeOptions = {}) {
    const resolveRequests: ResolveBody[] = [];
    let failures = options.resolveFailures ?? 0;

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
    ];

    return { handlers, resolveRequests };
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
