/**
 * The number of columns of the word grids of the part-of-speech stage: on a large screen 3, or 2 when a word
 * would wrap in 3; on a phone 2, or 1 when a word would wrap in 2. All groups have the same number. A row is
 * an `li` that marks its word box with `data-word-box` and its text with `data-word`; the ref is on the
 * element around the grids.
 */
import { useLayoutEffect, useState, type RefObject } from 'react';
import { useIsMobile } from '@/lib/useMediaQuery';

const GAP = 8;

export function useWordColumns(list: RefObject<HTMLElement | null>): number {
    const isMobile = useIsMobile();
    const [columns, setColumns] = useState(isMobile ? 1 : 3);

    useLayoutEffect(() => {
        const element = list.current;
        if (!element) return;
        const measure = () => {
            // jsdom has no layout: the number stays.
            if (!element.clientWidth) return;
            // The width that a row needs for its word on one line: the controls plus the word.
            let needed = 0;
            for (const row of element.querySelectorAll('li')) {
                const box = row.querySelector<HTMLElement>('[data-word-box]');
                const word = row.querySelector<HTMLElement>('[data-word]');
                if (!box || !word) continue;
                word.style.whiteSpace = 'nowrap';
                needed = Math.max(needed, (row as HTMLElement).offsetWidth - box.offsetWidth + word.offsetWidth);
                word.style.whiteSpace = '';
            }
            const most = isMobile ? 2 : 3;
            const fits = (element.clientWidth - GAP * (most - 1)) / most >= needed;
            setColumns(fits ? most : most - 1);
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    });

    return columns;
}
