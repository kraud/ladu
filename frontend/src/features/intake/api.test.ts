import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { makeIntakeHandlers } from '@/test/msw/intakeHandlers';
import { buildDrafts, inGroups, isSlowBuild, resolveIntake, type GroupMemo } from './api';
import type { DraftRequestItem } from './types';

const words = (count: number) => Array.from({ length: count }, (_, i) => ({ text: `w${i}` }));
const body = (count: number) => ({ language: 'English', targetLanguages: ['German'], items: words(count) });
const draft = (word: string, language = 'German'): DraftRequestItem => ({
    partOfSpeech: 'Noun',
    meaning: { lemma: word, sense: 'x' },
    picks: [{ language: 'English', word }, { language, word: `${word}-t` }],
});
const drafts = (count: number, language?: string) => Array.from({ length: count }, (_, i) => draft(`w${i}`, language));

function fake(options: Parameters<typeof makeIntakeHandlers>[0] = {}) {
    const intake = makeIntakeHandlers(options);
    server.use(...intake.handlers);
    return intake;
}

describe('inGroups', () => {
    it('splits in order, with the rest in the last group', () => {
        expect(inGroups([], 100)).toEqual([]);
        expect(inGroups(words(100), 100)).toHaveLength(1);
        expect(inGroups(words(101), 100).map((group) => group.length)).toEqual([100, 1]);
        expect(inGroups(words(250), 100).map((group) => group.length)).toEqual([100, 100, 50]);
    });
});

describe('resolveIntake', () => {
    it('sends 250 words in groups of 100 and answers them in their order', async () => {
        const intake = fake();

        const answers = await resolveIntake(body(250));

        expect(intake.resolveRequests.map((request) => request.items.length)).toEqual([100, 100, 50]);
        expect(intake.resolveRequests[2]).toMatchObject({ language: 'English', targetLanguages: ['German'] });
        expect(answers.map((answer) => answer.text)).toEqual(words(250).map((word) => word.text));
    });

    it('says how many words are done', async () => {
        fake();
        const progress: string[] = [];

        await resolveIntake(body(250), { onGroup: ({ done, total, groups }) => progress.push(`${done}/${total} in ${groups}`) });

        expect(progress).toEqual(['0/250 in 3', '100/250 in 3', '200/250 in 3', '250/250 in 3']);
    });

    it('fails when a group fails; the next call sends only the groups that are left', async () => {
        const intake = fake({ failCalls: { resolve: [2] } });
        const memo: GroupMemo = new Map();

        await expect(resolveIntake(body(250), { memo })).rejects.toThrow();
        const answers = await resolveIntake(body(250), { memo });

        // Group 1, group 2 (fails); then group 2 and group 3 again, not group 1.
        expect(intake.resolveRequests.map((request) => request.items[0].text)).toEqual(['w0', 'w100', 'w100', 'w200']);
        expect(answers).toHaveLength(250);
    });
});

describe('buildDrafts', () => {
    it('sends rows in groups of 100', async () => {
        const intake = fake();

        const answers = await buildDrafts(drafts(250));

        expect(intake.draftRequests.map((items) => items.length)).toEqual([100, 100, 50]);
        expect(answers.map((answer) => answer.translations[0].word)).toEqual(drafts(250).map((item) => item.picks[0].word));
    });

    it('sends rows in groups of 25 when a row has Estonian', async () => {
        const intake = fake();

        await buildDrafts([...drafts(59), draft('maja', 'Estonian')]);

        expect(intake.draftRequests.map((items) => items.length)).toEqual([25, 25, 10]);
    });

    it('sends rows in groups of 25 when the server must ask Ekilex for an Estonian word', async () => {
        const intake = fake();

        await buildDrafts([...drafts(29), { ...draft('house'), ekilexFor: 'Estonian' }]);

        expect(intake.draftRequests.map((items) => items.length)).toEqual([25, 5]);
    });
});

describe('isSlowBuild', () => {
    it('is true over 50 rows with Estonian, and only then', () => {
        expect(isSlowBuild([...drafts(50), draft('maja', 'Estonian')])).toBe(true);
        expect(isSlowBuild([...drafts(49), draft('maja', 'Estonian')])).toBe(false);
        expect(isSlowBuild(drafts(250))).toBe(false);
    });
});
