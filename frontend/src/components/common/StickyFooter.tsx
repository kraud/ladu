/**
 * A bar fixed to the bottom of the window (on a phone, just above the bottom nav), like the save bar of
 * the word editor (`SidebarLayout`'s `footer`). It stays visible when the page is long. A spacer of the
 * same height ends the page, so the last content is never hidden behind the bar. Inside a `SidebarLayout` with a
 * docked panel on a desktop, the bar starts after the panel and its content lines up with the content column.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useDockedPanel } from '@/components/layout/sidebar/SidebarLayout';

export function StickyFooter({ children }: { children: ReactNode }) {
    const bar = useRef<HTMLDivElement>(null);
    const [height, setHeight] = useState(0);
    const docked = useDockedPanel();

    useLayoutEffect(() => {
        const element = bar.current;
        if (!element) return;
        setHeight(element.offsetHeight);
        // Missing in jsdom: the height then stays 0, which is harmless there.
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    return (
        <>
            <div aria-hidden="true" style={{ height }} />
            <div
                ref={bar}
                data-testid="sticky-footer"
                className="fixed inset-x-0 bottom-(--bottom-nav-h) z-30 border-t border-border bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-md"
                style={docked ? { left: docked.left } : undefined}
            >
                <div
                    className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-6 py-2.5"
                    style={docked?.columnStyle}
                >
                    {children}
                </div>
            </div>
        </>
    );
}
