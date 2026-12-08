/**
 * The width of an element, kept up to date (it changes with the window and with a docked panel). It is measured before
 * the first paint, so a layout that depends on it does not flash. 0 before the measure, and where `ResizeObserver` is
 * missing (jsdom), after it: a caller treats 0 as "unknown".
 */
import { useLayoutEffect, useRef, useState } from 'react';

export function useElementWidth<T extends HTMLElement = HTMLDivElement>() {
    const ref = useRef<T>(null);
    const [width, setWidth] = useState(0);

    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) return;
        const measure = () => setWidth(element.offsetWidth);
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    return { ref, width };
}
