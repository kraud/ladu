/**
 * The number of columns of the word grids of the part-of-speech stage: on a large screen 3, or 2 when a word
 * would wrap in 3; on a phone 2, or 1 when a word would wrap in 2. All groups have the same number. A row is
 * an `li` that marks its word box with `data-word-box` and its text with `data-word`; the ref is on the
 * element around the grids.
 *
 * `words` says when to measure again: a value that changes when the words change (not when a word is ticked).
 * A resize measures too. The measure writes all styles first and then reads all widths, so the browser lays
 * out the page once, not once for each row (with 250 words one tick blocked a slow phone for about 0.8 s;
 * .context/features/word-intake.md, "Speed and storage with 250 words").
 */
import { useLayoutEffect, useState, type RefObject } from 'react';
import { useIsMobile } from '@/lib/useMediaQuery';

const GAP = 8;

export function useWordColumns(list: RefObject<HTMLElement | null>, words: unknown): number {
    const isMobile = useIsMobile();
    const [columns, setColumns] = useState(isMobile ? 1 : 3);

    useLayoutEffect(() => {
        const element = list.current;
        if (!element) return;
        const measure = () => {
            // jsdom has no layout: the number stays.
            if (!element.clientWidth) return;
            const rows = [...element.querySelectorAll<HTMLElement>('li')].flatMap((row) => {
                const box = row.querySelector<HTMLElement>('[data-word-box]');
                const word = row.querySelector<HTMLElement>('[data-word]');
                return box && word ? [{ row, box, word }] : [];
            });
            // The width that a row needs for its word on one line: the controls plus the word.
            for (const { word } of rows) word.style.whiteSpace = 'nowrap';
            let needed = 0;
            for (const { row, box, word } of rows) needed = Math.max(needed, row.offsetWidth - box.offsetWidth + word.offsetWidth);
            for (const { word } of rows) word.style.whiteSpace = '';
            const most = isMobile ? 2 : 3;
            const fits = (element.clientWidth - GAP * (most - 1)) / most >= needed;
            setColumns(fits ? most : most - 1);
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, [list, words, isMobile]);

    return columns;
}
