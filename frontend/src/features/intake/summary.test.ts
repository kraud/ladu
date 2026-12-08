import { describe, expect, it } from 'vitest';
import { Lang, PartOfSpeech } from '@/ts/enums';
import { extractRow, foundWord } from '@/test/msw/intakeHandlers';
import { applyAll, meaningRule, summaryRule } from './autoFinish';
import { MAX_SELECTED } from './chooseWords';
import { initialState, intakeReducer } from './intakeState';
import { autoSummary, saveGate, summarize, summaryTabOf } from './summary';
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

describe('saveGate', () => {
    const noTag = initialState(ACCOUNT).tag;

    it('waits for the words that are not ready, and for the name of a new tag', () => {
        const summary = summarize(state());

        expect(saveGate(summary, { tag: noTag, dismissIncomplete: false, dismissNotFound: false })).toMatchObject({
            saveCount: 1, openIncomplete: 1, openNotFound: 1, left: 2, tagMissing: false, blocked: true,
        });
        expect(saveGate(summary, { tag: { ...noTag, kind: 'new', label: ' ' }, dismissIncomplete: true, dismissNotFound: true }))
            .toMatchObject({ left: 0, tagMissing: true, blocked: true });
    });

    it('opens "Save" when "Dismiss all" leaves out the words that are not ready', () => {
        const gate = saveGate(summarize(state()), { tag: noTag, dismissIncomplete: true, dismissNotFound: true });

        expect(gate).toMatchObject({ saveCount: 1, openIncomplete: 1, unfinishedIncomplete: 0, unfinishedNotFound: 0, left: 0, blocked: false });
    });
});

describe('autoSummary', () => {
    const translations = ['German', 'English', 'Spanish'].map((language) => ({ language, word: 'x', status: 'found' as const, cases: [] }));
    const done: DraftedItem = { translations, problems: {}, complete: true, matches: [] };
    const keepable: DraftedItem = { translations, problems: { Spanish: ['x'] }, complete: false, matches: [] };
    const tooFew: DraftedItem = { translations, problems: { English: ['x'], Spanish: ['x'] }, complete: false, matches: [] };
    const owned: DraftedItem = {
        ...done, matches: [{ strength: 'strong', matchedLanguages: [Lang.DE], word: { id: 'own-1', partOfSpeech: PartOfSpeech.noun, forms: {}, meaning: null } }],
    };
    function doubtfulVerb(word: string): ResolvedItem {
        const item = foundWord('Verb');
        const group = { ...item.groups[0]!, id: `Verb|${word}|x`, lemma: word, source: { word } };
        return { text: word, ...item, groups: [group], chosen: group.id, confidence: 'check', confidenceByPartOfSpeech: { Verb: 'check' } };
    }

    it('counts the words to add by part of speech, the guesses, the words the user has and the words that the steps can add', () => {
        // "h" has the meaning of "a" (PL-12): it is skipped and in no count. "g" is dropped: in no count.
        const items = [noun('a'), doubtfulVerb('b'), noun('c'), noun('d'), noun('e'), missing('f'), missing('g'), { ...noun('a'), text: 'h' }];
        let next = intakeReducer(initialState(ACCOUNT), { type: 'resolved', items });
        next = applyAll(next, meaningRule(next));
        const built = next.rows.filter((row) => !['f', 'g'].includes(row.id));
        next = intakeReducer(next, {
            type: 'drafted',
            sent: built.map((row) => ({ rowId: row.id, version: row.version })),
            answers: [done, done, keepable, owned, tooFew, done],
        });
        next = intakeReducer(next, { type: 'drop', rowId: 'g' });
        next = applyAll(next, summaryRule(summarize(next)));

        expect(autoSummary(next, summarize(next))).toEqual({
            toAdd: 3,
            byPartOfSpeech: [{ partOfSpeech: 'Noun', count: 2 }, { partOfSpeech: 'Verb', count: 1 }],
            guesses: 1,
            have: 1,
            more: { notFound: 1, fewLanguages: 1, leftOut: 1, overLimit: 0 },
        });
    });

    it('has no word over the limit with fewer new base forms than the limit', () => {
        const next = intakeReducer({ ...initialState(ACCOUNT), mode: 'text' }, { type: 'extracted', rows: [extractRow('a'), extractRow('b')] });

        expect(autoSummary(next, summarize(next)).more.overLimit).toBe(0);
    });

    it('counts the not-found words of the text that are not ticked, and the new words over the limit, not a word that the user unticked', () => {
        const fresh = Array.from({ length: MAX_SELECTED + 2 }, (_, index) => extractRow(`w${index}`));
        let next = intakeReducer({ ...initialState(ACCOUNT), mode: 'text' }, {
            type: 'extracted',
            rows: [...fresh, extractRow('zzq', { id: 'form:zzq', group: 'not-found', candidates: [] })],
        });
        next = intakeReducer(next, { type: 'toggleTick', rowId: 'lemma:w0' });

        // w250 and w251 are over the limit; w0 was unticked by the user, so it is in no count.
        expect(autoSummary(next, summarize(next)).more).toEqual({ notFound: 1, fewLanguages: 0, leftOut: 0, overLimit: 2 });
    });
});
