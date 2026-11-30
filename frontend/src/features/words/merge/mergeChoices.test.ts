import { describe, expect, it } from 'vitest';
import { planMerge, type MergeChoices } from './mergeChoices';
import type { MergePreview, MergeWordBE } from '../types';
import { Lang, PartOfSpeech } from '@/ts/enums';

const translation = (id: string, language: Lang) => ({ id, language, cases: [{ caseName: `singular`, word: id }] });

const word = (id: string, languages: Lang[], extra: Partial<MergeWordBE> = {}): MergeWordBE => ({
    id,
    user: 'u1',
    partOfSpeech: PartOfSpeech.noun,
    translations: languages.map((language) => translation(`${id}-${language}`, language)),
    clue: null,
    isCloned: false,
    originalCreator: null,
    meaning: null,
    tags: [],
    createdAt: '',
    updatedAt: '',
    origin: null,
    practice: {},
    ...extra,
});

const clone = { sourceWordId: null, originalCreatorId: 'u2', originalCreatorName: 'ann' };

/** The newer word is sent as `a`: the screen's kept word is the server's `b`. */
const preview = (newer: Partial<MergeWordBE> = {}, older: Partial<MergeWordBE> = {}): MergePreview => ({
    keptId: 'old',
    words: {
        a: word('new', [Lang.EN, Lang.DE, Lang.ES], newer),
        b: word('old', [Lang.EN, Lang.DE], older),
    },
    tags: [],
});

const plan = (value: MergePreview, choices: Partial<MergeChoices> = {}) =>
    planMerge(value, { languages: {}, ...choices }, ['German', 'English']);

describe('planMerge', () => {
    it('keeps the kept word in each row it has, and the only translation of a row', () => {
        const result = plan(preview());
        expect(result.rows.map((row) => [row.language, row.choice])).toEqual([
            [Lang.DE, 'kept'],
            [Lang.EN, 'kept'],
            [Lang.ES, 'merged'],
        ]);
        expect(result.deletions.map((d) => d.kind === 'translation' && d.translation.id)).toEqual(['new-German', 'new-English']);
        expect(result.canMerge).toBe(true);
    });

    it('names the choices as the server does, when the newer word is sent as `a`', () => {
        const result = plan(preview(), { languages: { [Lang.EN]: 'merged', [Lang.ES]: 'drop' } });
        expect(result.body).toEqual({ a: 'new', b: 'old', languages: { German: 'b', English: 'a', Spanish: 'drop' } });
    });

    it('needs 2 languages to stay', () => {
        expect(plan(preview(), { languages: { [Lang.EN]: 'drop', [Lang.ES]: 'drop' } }).canMerge).toBe(false);
    });

    it('ignores a choice for a translation that the word does not have', () => {
        expect(plan(preview(), { languages: { [Lang.ES]: 'kept' } }).rows[2]!.choice).toBe('merged');
    });

    it('marks a deleted translation with practice, and only a deleted one', () => {
        const practised = { knowledge: 40, lastPracticed: null, modifier: null };
        expect(plan(preview({}, { practice: { 'old-German': practised } })).losesHistory).toBe(false);
        expect(plan(preview({ practice: { 'new-German': practised } })).losesHistory).toBe(true);
    });

    it.each([
        ['one word has a clue', 'pet', null],
        ['the clues are the same', 'pet', ' pet '],
        ['one clue is only spaces', 'pet', '  '],
    ])('asks nothing about the clue when %s', (_name, first, second) => {
        const result = plan(preview({ clue: second }, { clue: first }), { clue: 'merged' });
        expect(result.clueChoice).toBeUndefined();
        expect(result.body).not.toHaveProperty('clue');
    });

    it('asks about two different clues and lists the ones that go', () => {
        const value = preview({ clue: 'hunter' }, { clue: 'pet' });
        expect(plan(value).body.clue).toBe('b');
        const none = plan(value, { clue: 'none' });
        expect(none.body.clue).toBe('none');
        expect(none.deletions.filter((d) => d.kind === 'clue')).toHaveLength(2);
    });

    it('asks about the origin only when both words are clones', () => {
        expect(plan(preview({ origin: clone })).originChoice).toBeUndefined();
        const result = plan(preview({ origin: clone }, { origin: clone }), { origin: 'merged' });
        expect(result.body.origin).toBe('a');
        expect(result.deletions.filter((d) => d.kind === 'origin')).toEqual([{ kind: 'origin', from: 'kept', creator: 'ann' }]);
    });
});
