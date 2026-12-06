import { describe, expect, it } from 'vitest';
import { foundWord } from '@/test/msw/intakeHandlers';
import { completeRow, handoffOf } from './handoff';
import { initialState, intakeReducer, read, storageKey, write } from './intakeState';
import type { CompletedWord, DraftedItem, IntakeState, ResolvedItem } from './types';

const USER = 'user-1';
const ACCOUNT = ['German', 'English'];
const found = (text: string): ResolvedItem => ({ text, ...foundWord('Noun') });
const missing = (text: string): ResolvedItem => ({
    text, status: 'not-found', partsOfSpeech: [], partOfSpeech: null, groups: [], chosen: null, confidence: 'check', confidenceByPartOfSpeech: {},
});
const incomplete: DraftedItem = {
    translations: [{ language: 'German', word: 'Haus', status: 'found', cases: [] }], problems: { German: ['x'] }, complete: false, matches: [],
};
const completed: CompletedWord = { partOfSpeech: 'Noun', translations: [], matches: [] };

/** "haus" with an incomplete draft and "zorp" that the dictionary does not have. */
function stored(): IntakeState {
    let state = intakeReducer(initialState(ACCOUNT), { type: 'resolved', items: [found('haus'), missing('zorp')] });
    state = intakeReducer(state, { type: 'drafted', sent: [{ rowId: 'haus', version: state.rows[0]!.version }], answers: [incomplete] });
    write(storageKey(USER), state);
    return state;
}

describe('handoffOf', () => {
    it('starts an incomplete word from its drafted translations and its meaning', () => {
        stored();

        expect(handoffOf(USER, 'haus')?.draft).toEqual({
            partOfSpeech: 'Noun', translations: incomplete.translations, meaning: { lemma: 'thing', sense: 'Noun' },
        });
    });

    it('starts a word that was not found from the pasted word, after the user gave it a part of speech', () => {
        const state = stored();
        expect(handoffOf(USER, 'zorp')).toBeUndefined();

        write(storageKey(USER), intakeReducer(state, { type: 'setPartOfSpeech', rowId: 'zorp', partOfSpeech: 'Verb' }));

        expect(handoffOf(USER, 'zorp')?.draft).toEqual({
            partOfSpeech: 'Verb', translations: [{ language: 'German', word: 'zorp', status: 'not-found', cases: [] }],
        });
    });

    it('gives the completed word back for "Edit", and nothing for a dropped row', () => {
        const state = stored();
        completeRow(USER, 'haus', completed);

        expect(handoffOf(USER, 'haus')?.completed).toEqual(completed);

        write(storageKey(USER), intakeReducer(state, { type: 'drop', rowId: 'haus' }));
        expect(handoffOf(USER, 'haus')).toBeUndefined();
    });
});

describe('a completed word', () => {
    it('stays after a new lookup, and goes with another part of speech', () => {
        stored();
        completeRow(USER, 'haus', completed);
        const state = read(storageKey(USER))!;

        const again = intakeReducer(state, { type: 'resolved', items: [found('haus'), missing('zorp')] });
        expect(again.rows[0]!.completed).toEqual(completed);

        const changed = intakeReducer(state, { type: 'setPartOfSpeech', rowId: 'haus', partOfSpeech: 'Verb' });
        expect(changed.rows[0]!.completed).toBeUndefined();
    });
});

describe('the kind of page', () => {
    it('reads and writes the stored text, not the stored list, for a row of a text', () => {
        stored();
        // The text has no "haus" row: the list has it, but the text page must not see it.
        expect(handoffOf(USER, 'haus', 'text')).toBeUndefined();

        let state = intakeReducer(initialState(ACCOUNT, null, 'text'), { type: 'resolved', items: [found('haus')] });
        state = intakeReducer(state, { type: 'drafted', sent: [{ rowId: 'haus', version: state.rows[0]!.version }], answers: [incomplete] });
        write(storageKey(USER, 'text'), state);
        expect(handoffOf(USER, 'haus', 'text')?.mode).toBe('text');

        completeRow(USER, 'haus', completed, 'text');
        expect(read(storageKey(USER, 'text'))!.rows[0]!.completed).toEqual(completed);
        expect(read(storageKey(USER))!.rows[0]!.completed).toBeUndefined();
    });

    it('keeps the list key as it was and gives the text its own', () => {
        expect(storageKey('u')).toBe('ladu.intake.u');
        expect(storageKey('u', 'text')).toBe('ladu.intake.text.u');
    });
});
