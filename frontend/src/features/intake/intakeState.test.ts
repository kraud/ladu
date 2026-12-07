import { describe, expect, it } from 'vitest';
import { foundWord } from '@/test/msw/intakeHandlers';
import { AUTO, draftRequest, initialState, intakeReducer, meaningTab, read, storageKey, write, type IntakeAction } from './intakeState';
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

describe('the draft answers', () => {
    const draft = { translations: [], problems: {}, complete: true, matches: [] };
    const state = { ...resolved(initialState(ACCOUNT), [item('Haus', 'Noun'), item('Bank', 'Noun', 'Verb')]), stage: 'meaning' as const };
    const sent = state.rows.map(({ id, version }) => ({ rowId: id, version }));

    it('go to the rows and open the summary', () => {
        const next = intakeReducer(state, { type: 'drafted', sent, answers: [draft, draft] });

        expect(next.stage).toBe('summary');
        expect(next.rows.map((row) => row.draftedVersion)).toEqual(sent.map((row) => row.version));
        expect(draftRequest(next).items).toEqual([]);
    });

    it('do not go to a row that changed after the request, and the stage stays', () => {
        const changed = intakeReducer(state, { type: 'setPartOfSpeech', rowId: 'bank', partOfSpeech: 'Verb' });

        const next = intakeReducer(changed, { type: 'drafted', sent, answers: [draft, draft] });

        expect(next.stage).toBe('meaning');
        expect(next.rows.map((row) => !!row.drafted)).toEqual([true, false]);
        expect(draftRequest(next).sent.map((row) => row.rowId)).toEqual(['bank']);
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

describe('meaningTab', () => {
    const answer = (confidence: 'sure' | 'check'): ResolvedItem => ({ text: 'haus', ...foundWord('Noun'), confidence, confidenceByPartOfSpeech: { Noun: confidence } });
    const missing = (text: string): ResolvedItem => ({
        text, status: 'not-found', partsOfSpeech: [], partOfSpeech: null, groups: [], chosen: null, confidence: 'check', confidenceByPartOfSpeech: {},
    });
    const rowOf = (resolvedItem: ResolvedItem) => resolved(initialState(ACCOUNT), [resolvedItem]).rows[0]!;

    it('puts a sure word in ready, a doubtful one in check, and a word that the dictionary lacks in notFound', () => {
        expect(meaningTab(rowOf(answer('sure')), AUTO)).toBe('ready');
        expect(meaningTab(rowOf(answer('check')), AUTO)).toBe('check');
        expect(meaningTab(rowOf(missing('zorp')), AUTO)).toBe('notFound');
    });

    it('puts a word that the user completed in Add word in ready, not in notFound', () => {
        const row = { ...rowOf(missing('zorp')), completed: { partOfSpeech: 'Noun', translations: [], matches: [] } };

        expect(meaningTab(row, AUTO)).toBe('ready');
    });
});

describe('the guess mark (autoConfirmed)', () => {
    /** "Haus" has two meanings of the noun and a verb; the automatic run confirmed its meaning. */
    function guessed(): IntakeState {
        const answer = item('Haus', 'Noun', 'Verb');
        const other = { ...answer.groups[0], id: 'Noun|other|Noun', lemma: 'other' };
        const state = resolved(initialState(ACCOUNT), [{ ...answer, groups: [answer.groups[0], other, answer.groups[1]] }]);
        return intakeReducer(state, { type: 'autoConfirm', rowIds: ['haus'] });
    }

    it('is set by autoConfirm, with the confirmation', () => {
        expect(guessed().rows[0]).toMatchObject({ confirmed: true, autoConfirmed: true });
    });

    it('goes away when the user confirms, chooses another meaning or sets the part of speech', () => {
        const actions: IntakeAction[] = [
            { type: 'confirm', rowIds: ['haus'], confirmed: true },
            { type: 'choose', rowId: 'haus', groupId: 'Noun|other|Noun' },
            { type: 'setPartOfSpeech', rowId: 'haus', partOfSpeech: 'Verb' },
        ];
        for (const action of actions) expect(intakeReducer(guessed(), action).rows[0].autoConfirmed).toBeUndefined();
    });

    it('stays when the user chooses the meaning that is chosen already', () => {
        const state = guessed();

        expect(intakeReducer(state, { type: 'choose', rowId: 'haus', groupId: state.rows[0].chosen! }).rows[0].autoConfirmed).toBe(true);
    });

    it('stays after a new lookup that keeps the choice', () => {
        const state = guessed();

        const next = resolved(state, [{ ...state.rows[0].resolved! }]);

        expect(next.rows[0]).toMatchObject({ confirmed: true, autoConfirmed: true });
    });
});

describe('autoFinished', () => {
    it('replaces the state with its state, also its reached stage', () => {
        const final: IntakeState = { ...initialState(ACCOUNT), mode: 'text', stage: 'summary', reached: 'summary', view: 'auto' };

        expect(intakeReducer(initialState(ACCOUNT), { type: 'autoFinished', state: final })).toBe(final);
    });
});
