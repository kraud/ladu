import { describe, expect, it } from 'vitest';
import { Lang, PartOfSpeech } from '@/ts/enums';
import { foundWord } from '@/test/msw/intakeHandlers';
import { applyAll, callsFrom, finished, finishWithoutCalls, meaningRule, summaryRule } from './autoFinish';
import { initialState, intakeReducer } from './intakeState';
import { summarize } from './summary';
import type { DraftedItem, IntakeState, ResolvedItem } from './types';

const ACCOUNT = ['German', 'English', 'Spanish'];
const sure = (text: string): ResolvedItem => ({ text, ...foundWord('Noun') });
/** A word with two meanings of the noun, and "To confirm" asks about it. */
function doubtful(text: string): ResolvedItem {
    const item = foundWord('Noun');
    const other = { ...item.groups[0]!, id: 'Noun|other|Noun', lemma: 'other' };
    return { text, ...item, groups: [item.groups[0]!, other], confidence: 'check', confidenceByPartOfSpeech: { Noun: 'check' } };
}
const resolved = (items: ResolvedItem[]): IntakeState => intakeReducer(initialState(ACCOUNT), { type: 'resolved', items });

/** A text state after its first lookup, with the given rows: the stages up to Part of speech are reached. */
const looked = (items: ResolvedItem[]): IntakeState => {
    const extracted = intakeReducer(initialState(ACCOUNT), { type: 'extracted', rows: [], tokens: [], text: 'x' });
    return intakeReducer(extracted, { type: 'resolved', items });
};

describe('callsFrom', () => {
    it('makes every call from Input, no extract from "Choose words", and only drafts from the later stages', () => {
        const state = looked([sure('a')]);
        expect(callsFrom(state, 'paste')).toEqual({ extract: true, resolve: true });
        for (const stage of ['partOfSpeech', 'meaning', 'summary'] as const) expect(callsFrom(state, stage)).toEqual({ extract: false, resolve: false });
    });

    it('looks up again from "Choose words" only after a change there', () => {
        const state = intakeReducer(looked([sure('a')]), { type: 'goTo', stage: 'choose' });
        expect(callsFrom(state, 'choose')).toEqual({ extract: false, resolve: false });

        const changed = intakeReducer(state, { type: 'toggleTick', rowId: 'r1' });
        expect(callsFrom(changed, 'choose')).toEqual({ extract: false, resolve: true });
    });

    it('makes every call when the state has no extract', () => {
        expect(callsFrom(resolved([sure('a')]), 'meaning')).toEqual({ extract: true, resolve: true });
    });
});

describe('finishWithoutCalls', () => {
    const drafted: DraftedItem = {
        translations: ACCOUNT.map((language) => ({ language, word: 'x', status: 'found' as const, cases: [] })), problems: {}, complete: true, matches: [],
    };
    const built = (state: IntakeState) => intakeReducer(intakeReducer(state, { type: 'goTo', stage: 'meaning' }), {
        type: 'drafted', sent: state.rows.map((row) => ({ rowId: row.id, version: row.version })), answers: state.rows.map(() => drafted),
    });

    it('gives the result at once when every word is built and the lookup is still valid', () => {
        const state = intakeReducer(built(looked([doubtful('a')])), { type: 'goTo', stage: 'choose' });
        const result = finishWithoutCalls(state, 'choose');

        expect(result).toMatchObject({ stage: 'summary', view: 'auto', dismissIncomplete: true, dismissNotFound: true });
        // The meaning rule ran: the doubtful word is a guess.
        expect(result!.rows[0]).toMatchObject({ confirmed: true, autoConfirmed: true });
    });

    it('needs a call when a word is not built, or when the run starts on Input', () => {
        expect(finishWithoutCalls(looked([sure('a')]), 'meaning')).toBeUndefined();
        expect(finishWithoutCalls(built(looked([sure('a')])), 'paste')).toBeUndefined();
    });
});

describe('meaningRule', () => {
    it('confirms only the doubtful words that are not confirmed and not dropped, and marks them as a guess', () => {
        let state = resolved([doubtful('a'), doubtful('b'), doubtful('c'), sure('d')]);
        state = intakeReducer(state, { type: 'confirm', rowIds: ['b'], confirmed: true });
        state = intakeReducer(state, { type: 'drop', rowId: 'c' });

        expect(meaningRule(state)).toEqual([{ type: 'autoConfirm', rowIds: ['a'] }]);
        const next = applyAll(state, meaningRule(state));
        expect(next.rows.map((row) => [row.id, Boolean(row.confirmed), Boolean(row.autoConfirmed)])).toEqual([
            ['a', true, true], ['b', true, false], ['c', false, false], ['d', false, false],
        ]);
        // The chosen meaning stays.
        expect(next.rows[0].chosen).toBe(state.rows[0].chosen);
    });

    it('keeps the meaning that the user chose, with no guess mark', () => {
        let state = resolved([doubtful('a')]);
        state = intakeReducer(state, { type: 'choose', rowId: 'a', groupId: 'Noun|other|Noun' });

        expect(meaningRule(state)).toEqual([]);
        expect(state.rows[0]).toMatchObject({ chosen: 'Noun|other|Noun', confirmed: true });
        expect(state.rows[0].autoConfirmed).toBeUndefined();
    });

    it('gives nothing when no word is doubtful', () => {
        expect(meaningRule(resolved([sure('a')]))).toEqual([]);
    });
});

describe('summaryRule', () => {
    const translations = ACCOUNT.map((language) => ({ language, word: 'x', status: 'found' as const, cases: [] }));
    /** Spanish has a problem: 2 good languages are left, so the word can be kept as is. */
    const keepable: DraftedItem = { translations, problems: { Spanish: ['x'] }, complete: false, matches: [] };
    /** Only German is good. */
    const tooFew: DraftedItem = { translations, problems: { English: ['x'], Spanish: ['x'] }, complete: false, matches: [] };
    const owned: DraftedItem = {
        translations, problems: {}, complete: true,
        matches: [{ strength: 'strong', matchedLanguages: [Lang.DE], word: { id: 'own-1', partOfSpeech: PartOfSpeech.noun, forms: {}, meaning: null } }],
    };

    function drafted(answers: Record<string, DraftedItem>): IntakeState {
        const state = resolved(Object.keys(answers).map(sure));
        return intakeReducer({ ...state, stage: 'meaning' }, {
            type: 'drafted',
            sent: state.rows.map((row) => ({ rowId: row.id, version: row.version })),
            answers: Object.values(answers),
        });
    }

    it('keeps an incomplete word with 2 good languages as is, and sets the two "Dismiss all" ticks', () => {
        const state = drafted({ a: keepable, b: tooFew });

        expect(summaryRule(summarize(state))).toEqual([
            { type: 'keepAsIs', rowId: 'a' },
            { type: 'setSaveOptions', options: { dismissIncomplete: true, dismissNotFound: true } },
        ]);
    });

    it('does not keep a word that is dropped, and does not toggle a word that is kept already', () => {
        let state = drafted({ a: keepable, b: keepable });
        state = intakeReducer(state, { type: 'drop', rowId: 'a' });
        state = intakeReducer(state, { type: 'keepAsIs', rowId: 'b' });

        const actions = summaryRule(summarize(state));

        expect(actions.filter((action) => action.type === 'keepAsIs')).toEqual([]);
        expect(applyAll(state, actions).rows.find((row) => row.id === 'b')?.asIs).toBe(true);
    });

    it('does not merge or decide a word that the user has', () => {
        const state = drafted({ a: owned });

        const actions = summaryRule(summarize(state));

        expect(actions.some((action) => action.type === 'decide' || action.type === 'setMerge')).toBe(false);
        expect(summarize(applyAll(state, actions)).have[0].decision).toBe('skip');
    });
});

describe('finished', () => {
    it('opens the automatic result on the summary, reached, on its first tab', () => {
        const state = { ...resolved([sure('a')]), summaryTab: 'have' as const };

        expect(finished(state)).toMatchObject({ stage: 'summary', reached: 'summary', view: 'auto', summaryTab: undefined });
    });
});
