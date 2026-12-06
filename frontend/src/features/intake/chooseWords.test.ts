import { describe, expect, it } from 'vitest';
import { extractRow } from '@/test/msw/intakeHandlers';
import { lookupRequest, selectedKeys } from './chooseWords';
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

    it('sends a not-found word as its first form, with no baseForm', () => {
        const state = extracted([extractRow('Zzqname', { id: 'form:zzqname', candidates: [], group: 'not-found' }, ['Zzqname'])]);

        // A not-found row is not ticked by default; the user ticks it.
        expect(lookupRequest(state).items).toEqual([]);
        const ticked = intakeReducer(state, { type: 'toggleTick', rowId: 'form:zzqname' });
        expect(lookupRequest(ticked).items).toEqual([{ text: 'Zzqname', context: 'A sentence with Zzqname.' }]);
    });
});
