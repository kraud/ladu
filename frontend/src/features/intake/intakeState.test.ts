import { describe, expect, it } from 'vitest';
import { foundWord } from '@/test/msw/intakeHandlers';
import { initialState, intakeReducer, read, storageKey, write } from './intakeState';
import type { IntakeState, ResolvedItem } from './types';

const ACCOUNT = ['English', 'German', 'Spanish'];
const item = (text: string, ...partsOfSpeech: string[]): ResolvedItem => ({ text, ...foundWord(...partsOfSpeech) });
const resolved = (state: IntakeState, items: ResolvedItem[]) => intakeReducer(state, { type: 'resolved', items });

describe('intakeReducer', () => {
    it('grows the version of a row when its part of speech changes', () => {
        const state = resolved(initialState(ACCOUNT), [item('Haus', 'Noun', 'Verb')]);

        const next = intakeReducer(state, { type: 'setPartOfSpeech', rowId: 'haus', partOfSpeech: 'Verb' });

        expect(next.rows[0]).toMatchObject({ partOfSpeech: 'Verb', chosen: 'Verb|thing|Verb', version: state.rows[0].version + 1 });
    });

    it('keeps the choice of a row whose chosen group still exists, and takes the best guess for the others (PL-11)', () => {
        let state = resolved(initialState(ACCOUNT), [item('Haus', 'Noun', 'Verb'), item('Bank', 'Noun', 'Verb')]);
        for (const rowId of ['haus', 'bank']) state = intakeReducer(state, { type: 'setPartOfSpeech', rowId, partOfSpeech: 'Verb' });

        // The second answer of "Bank" has no verb group any more.
        const next = resolved(state, [item('haus', 'Noun', 'Verb'), item('Bank', 'Noun')]);

        expect(next.rows.map((row) => row.partOfSpeech)).toEqual(['Verb', 'Noun']);
        expect(next.rows[1].chosen).toBe('Noun|thing|Noun');
    });

    it('keeps an unticked target language unticked when the list language changes', () => {
        const state = intakeReducer(initialState(ACCOUNT), { type: 'setTargets', languages: ['English'], accountLanguages: ACCOUNT });

        const next = intakeReducer(state, { type: 'setLanguage', language: 'German', accountLanguages: ACCOUNT });

        expect(next.targetLanguages).toEqual(['English']);
    });
});

describe('the stored state', () => {
    const key = storageKey('user-1');
    const state = { ...initialState(ACCOUNT), text: 'Haus' };

    it('is kept for each user', () => {
        write(key, state);

        expect(key).toBe('ladu.intake.user-1');
        expect(read(key)?.text).toBe('Haus');
        expect(read(storageKey('user-2'))).toBeNull();
    });

    it.each([
        ['older than 7 days', JSON.stringify({ ...state, savedAt: Date.now() - 8 * 24 * 60 * 60 * 1000 })],
        ['of another version', JSON.stringify({ ...state, v: 2, savedAt: Date.now() })],
        ['broken', '{not json'],
    ])('is ignored when it is %s', (_name, stored) => {
        localStorage.setItem(key, stored);

        expect(read(key)).toBeNull();
    });
});
