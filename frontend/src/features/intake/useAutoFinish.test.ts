import { describe, expect, it } from 'vitest';
import { autoRunValue } from './useAutoFinish';

describe('autoRunValue', () => {
    it('gives each part its share of the bar: finding 10%, looking up 20%, building 70%', () => {
        expect(autoRunValue({ part: 'extract' })).toBe(0);
        expect(autoRunValue({ part: 'resolve' })).toBeCloseTo(0.1);
        expect(autoRunValue({ part: 'resolve', group: { done: 100, total: 200, groups: 2 } })).toBeCloseTo(0.2);
        expect(autoRunValue({ part: 'drafts', group: { done: 0, total: 60, groups: 3 } })).toBeCloseTo(0.3);
        expect(autoRunValue({ part: 'drafts', group: { done: 60, total: 60, groups: 3 } })).toBeCloseTo(1);
    });

    it('never goes back: a run from a later stage starts at the share of its first part', () => {
        expect(autoRunValue({ part: 'drafts' })).toBeCloseTo(0.3);
    });
});
