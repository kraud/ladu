/**
 * The content of the "Your text" section: a hint, an optional legend and the text. It lives inside `SidebarLayout`,
 * so it knows whether the panel is a phone's sheet. `children` gets `go(cardId)`: it takes the user to a card of the
 * stage (`showCard`). On a phone the sheet covers the page and locks its scroll, so it closes first and the card is
 * shown when the sheet is gone.
 */
import type { ReactNode } from 'react';
import { useSidebar } from '@/components/layout/sidebar/SidebarLayout';
import { showCard } from '../showCard';

/** The time that the sheet needs to leave the screen. */
const SHEET_CLOSE_MS = 300;

export function TextPanelBody({
    hint,
    legend,
    show = showCard,
    children,
}: {
    hint: string;
    legend?: ReactNode;
    /** What leads to a card; the default is `showCard`. A stage with tabs gives its own. */
    show?: (cardId: string) => void;
    children: (go: (cardId: string | undefined) => void) => ReactNode;
}) {
    const { isMobile, open, setOpen } = useSidebar();
    const go = (cardId: string | undefined) => {
        if (cardId === undefined) return;
        if (isMobile && open) {
            setOpen(false);
            window.setTimeout(() => show(cardId), SHEET_CLOSE_MS);
        } else {
            show(cardId);
        }
    };
    return (
        <>
            <p className="text-sm text-(--muted)">{hint}</p>
            {legend}
            {children(go)}
        </>
    );
}
