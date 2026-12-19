import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { idsBetween, useShiftRange } from './shiftRange';

const ids = ['a', 'b', 'c', 'd', 'e'];

describe('idsBetween', () => {
    it('gives the ids from the anchor to the target, both included, down or up', () => {
        expect(idsBetween(ids, 'b', 'd')).toEqual(['b', 'c', 'd']);
        expect(idsBetween(ids, 'd', 'b')).toEqual(['b', 'c', 'd']);
        expect(idsBetween(ids, 'c', 'c')).toEqual(['c']);
    });

    it('gives undefined when the anchor or the target is not in the list', () => {
        expect(idsBetween(ids, 'x', 'b')).toBeUndefined();
        expect(idsBetween(ids, 'b', 'x')).toBeUndefined();
    });
});

describe('useShiftRange', () => {
    it('a click without Shift changes only its row and sets the anchor; a Shift+click then gives the range', () => {
        const { result } = renderHook(() => useShiftRange<string>());
        expect(result.current.pick(ids, 'b', false)).toEqual(['b']);
        expect(result.current.pick(ids, 'e', true)).toEqual(['b', 'c', 'd', 'e']);
    });

    it('the clicked row of a Shift+click is the next anchor', () => {
        const { result } = renderHook(() => useShiftRange<string>());
        result.current.pick(ids, 'b', false);
        result.current.pick(ids, 'd', true);
        expect(result.current.pick(ids, 'a', true)).toEqual(['a', 'b', 'c', 'd']);
    });

    it('a Shift+click with no anchor, or with an anchor that is not on screen, changes only its row', () => {
        const { result } = renderHook(() => useShiftRange<string>());
        expect(result.current.pick(ids, 'c', true)).toEqual(['c']);
        // Another page: the anchor 'c' is not in the new rows.
        expect(result.current.pick(['p', 'q', 'r'], 'r', true)).toEqual(['r']);
        expect(result.current.pick(['p', 'q', 'r'], 'p', true)).toEqual(['p', 'q', 'r']);
    });
});
