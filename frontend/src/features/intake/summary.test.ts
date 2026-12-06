import { describe, expect, it } from 'vitest';
import { foundWord } from '@/test/msw/intakeHandlers';
import { initialState, intakeReducer } from './intakeState';
import { summarize, summaryTabOf } from './summary';
import type { DraftedItem, IntakeState, ResolvedItem } from './types';

const ACCOUNT = ['German', 'English'];
const noun = (word: string): ResolvedItem => {
    const item = foundWord('Noun');
    const group = { ...item.groups[0]!, id: `Noun|${word}|x`, lemma: word, source: { word } };
    return { text: word, ...item, groups: [group], chosen: group.id };
};
const missing = (text: string): ResolvedItem => ({
    text, status: 'not-found', partsOfSpeech: [], partOfSpeech: null, groups: [], chosen: null, confidence: 'check', confidenceByPartOfSpeech: {},
});
const complete: DraftedItem = { translations: [{ language: 'German', word: 'x', status: 'found', cases: [] }], problems: {}, complete: true, matches: [] };
const incomplete: DraftedItem = { ...complete, problems: { German: ['x'] }, complete: false };

/** "a" is new, "b" is incomplete, "c" is not found. */
function state(): IntakeState {
    let next = intakeReducer(initialState(ACCOUNT), { type: 'resolved', items: [noun('a'), noun('b'), missing('c')] });
    next = intakeReducer(next, {
        type: 'drafted',
        sent: next.rows.slice(0, 2).map((row) => ({ rowId: row.id, version: row.version })),
        answers: [complete, incomplete],
    });
    return next;
}

describe('summaryTabOf', () => {
    it('puts each row in the tab of its group', () => {
        const tabs = summaryTabOf(summarize(state()));

        expect([...tabs]).toEqual(expect.arrayContaining([['a', 'new'], ['b', 'incomplete'], ['c', 'notFound']]));
        expect(tabs.size).toBe(3);
    });

    it('keeps a corrected word in the tab where it was not ready', () => {
        const base = state();
        const corrected = intakeReducer(base, { type: 'keepAsIs', rowId: 'b' });
        const tabs = summaryTabOf(summarize(corrected));

        // "Keep as is" needs 2 languages with no problem; here the word stays incomplete, so the tab does not change.
        expect(tabs.get('b')).toBe('incomplete');
    });

    it('puts every row of the list in exactly one tab', () => {
        const summary = summarize(state());

        expect(summaryTabOf(summary).size).toBe(summary.rowIds.length);
    });
});
