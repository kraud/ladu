import { describe, expect, it } from 'vitest';
import { extractRow } from '@/test/msw/intakeHandlers';
import { defaultTicks, lookupRequest, MAX_SELECTED, selectedKeys, tickAllIds } from './chooseWords';
import { initialState, intakeReducer } from './intakeState';
import type { ExtractRow, IntakeState } from './types';

const ACCOUNT = ['English', 'German', 'Spanish'];

const extracted = (rows: ExtractRow[]): IntakeState => intakeReducer({ ...initialState(ACCOUNT), mode: 'text' }, { type: 'extracted', rows });

describe('the ticks of "Choose words"', () => {
    it('ticks every new row and no other row', () => {
        const state = extracted([
            extractRow('write', {}, ['wrote']),
            extractRow('house', { group: 'owned' }),
            extractRow('the', { id: 'form:the', group: 'common', candidates: [] }),
        ]);

        expect(state.extract?.ticked).toEqual(['lemma:write']);
        expect(state.stage).toBe('choose');
    });

    it('keeps the tick and the choice of a row that comes again, and ticks a new row', () => {
        let state = extracted([extractRow('write'), extractRow('read')]);
        state = intakeReducer(state, { type: 'toggleTick', rowId: 'lemma:read' });

        const next = intakeReducer(state, { type: 'extracted', rows: [extractRow('write'), extractRow('read'), extractRow('walk')] });

        expect(next.extract?.ticked).toEqual(['lemma:write', 'lemma:walk']);
    });

    it('stays at the limit with a new text: the kept ticks count first, then the most relevant new rows', () => {
        // The first text: 10 words, all ticked; the user unticks one.
        const first = Array.from({ length: 10 }, (_, i) => extractRow(`old${i}`));
        let state = intakeReducer(extracted(first), { type: 'toggleTick', rowId: 'lemma:old0' });
        // The new text has the 10 old words and MAX_SELECTED new ones; the last new ones are the least relevant.
        const fresh = Array.from({ length: MAX_SELECTED }, (_, i) => extractRow(`new${String(i).padStart(3, '0')}`, { count: MAX_SELECTED + 10 - i }));

        state = intakeReducer(state, { type: 'extracted', rows: [...first, ...fresh] });

        expect(selectedKeys(state)).toHaveLength(MAX_SELECTED);
        // The 9 kept ticks stay, the unticked word stays off, and the 9 least relevant new words are not ticked.
        expect(state.extract?.ticked.filter((id) => id.startsWith('lemma:old'))).toHaveLength(9);
        expect(state.extract?.ticked).not.toContain('lemma:old0');
        expect(state.extract?.ticked).toContain(`lemma:new${String(MAX_SELECTED - 10).padStart(3, '0')}`);
        expect(state.extract?.ticked).not.toContain(`lemma:new${String(MAX_SELECTED - 9).padStart(3, '0')}`);
    });
});

describe('lookupRequest', () => {
    it('sends one item for each base form, with the first sentence and baseForm', () => {
        const state = extracted([extractRow('write', { context: 'She wrote.' }, ['wrote']), extractRow('read')]);

        expect(lookupRequest(state)).toEqual({
            items: [
                { text: 'write', context: 'She wrote.', baseForm: true },
                { text: 'read', context: 'A sentence with read.', baseForm: true },
            ],
            forms: { write: ['wrote'], read: ['read'] },
        });
    });

    it('sends a base form one time when two rows give it', () => {
        const ambiguous = extractRow('saw', {
            id: 'form:saw',
            candidates: [
                { lemma: 'see', partsOfSpeech: ['Verb'], rank: 60, owned: false },
                { lemma: 'saw', partsOfSpeech: ['Noun'], rank: 700, owned: false },
            ],
        });
        let state = extracted([extractRow('see', {}, ['see']), ambiguous]);

        expect(selectedKeys(state)).toEqual(['see']);
        expect(lookupRequest(state).items).toHaveLength(1);

        // The user chooses the other base form: two items.
        state = intakeReducer(state, { type: 'chooseCandidate', rowId: 'form:saw', lemma: 'saw' });
        expect(lookupRequest(state).items.map((item) => item.text)).toEqual(['see', 'saw']);
    });

    it('sends the part of speech when all forms of the text allow only one', () => {
        const base = (formPartsOfSpeech: string[]) => [{ lemma: 'swell', partsOfSpeech: ['Noun', 'Verb'], formPartsOfSpeech, rank: 60, owned: false }];
        const verb = extractRow('swell', { id: 'form:swollen', candidates: base(['Verb']) }, ['swollen']);
        const either = extractRow('swell', { candidates: base(['Noun', 'Verb']) });

        // Two rows of one base form: what both allow.
        expect(lookupRequest(extracted([either, verb])).items).toMatchObject([{ text: 'swell', partOfSpeech: 'Verb' }]);
        expect(lookupRequest(extracted([either])).items[0]).not.toHaveProperty('partOfSpeech');
    });

    it('sends a not-found word as its first form, with no baseForm', () => {
        const state = extracted([extractRow('Zzqname', { id: 'form:zzqname', candidates: [], group: 'not-found' }, ['Zzqname'])]);

        // A not-found row is not ticked by default; the user ticks it.
        expect(lookupRequest(state).items).toEqual([]);
        const ticked = intakeReducer(state, { type: 'toggleTick', rowId: 'form:zzqname' });
        expect(lookupRequest(ticked).items).toEqual([{ text: 'Zzqname', context: 'A sentence with Zzqname.' }]);
    });
});

describe('the default ticks over the limit of base forms', () => {
    const many = (count: number, make: (index: number) => Partial<ExtractRow>) =>
        Array.from({ length: count }, (_, index) => extractRow(`w${String(index).padStart(3, '0')}`, make(index)));

    it('takes the higher count first, then the rarer word, then a word with no rank, then the text order', () => {
        // MAX_SELECTED - 2 words with a count of 5, then four words with a count of 1 that differ by rank.
        const rows = [
            ...many(MAX_SELECTED - 2, () => ({ count: 5 })),
            extractRow('common', { count: 1, candidates: [{ lemma: 'common', partsOfSpeech: ['Noun'], rank: 10, owned: false }] }),
            extractRow('rare', { count: 1, candidates: [{ lemma: 'rare', partsOfSpeech: ['Noun'], rank: 9000, owned: false }] }),
            extractRow('unranked', { count: 1, candidates: [{ lemma: 'unranked', partsOfSpeech: ['Noun'], rank: null, owned: false }] }),
            extractRow('later', { count: 1, candidates: [{ lemma: 'later', partsOfSpeech: ['Noun'], rank: 10, owned: false }] }),
        ];

        const ticks = defaultTicks(rows);

        expect(ticks).toHaveLength(MAX_SELECTED);
        // The two places left go to "rare" (the larger rank) and "common" (a rank, before no rank, and first in the text).
        expect(ticks.slice(-2)).toEqual(['lemma:common', 'lemma:rare']);
        expect(ticks.indexOf('lemma:w000')).toBe(0);
    });

    it('counts two rows with one base form as one', () => {
        const same = (id: string) => extractRow('see', { id, count: 1 });
        const rows = [...many(MAX_SELECTED - 1, () => ({ count: 3 })), same('form:a'), same('form:b')];

        // MAX_SELECTED - 1 + "see" = MAX_SELECTED different base forms: both "see" rows are ticked.
        expect(defaultTicks(rows)).toHaveLength(MAX_SELECTED + 1);
    });

    it('ticks every new row up to the limit, and no other group', () => {
        const rows = [...many(3, () => ({})), extractRow('owned', { group: 'owned' })];

        expect(defaultTicks(rows)).toHaveLength(3);
    });
});

describe('tickAllIds', () => {
    it('stops at the limit of different base forms', () => {
        const rows = Array.from({ length: MAX_SELECTED + 5 }, (_, i) => extractRow(`x${i}`));
        const state = intakeReducer(extracted(rows), { type: 'setTicks', rowIds: rows.map((row) => row.id), on: false });

        expect(tickAllIds(state, rows)).toHaveLength(MAX_SELECTED);
    });
});
