/**
 * The word of a row, as a button that leads to the same word in the text panel of the text page (the way back of a
 * tap on a word of the panel, `showCard`): the panel scrolls to the word and blinks it. On the list page, and on a
 * stored text without places (no panel), it is the plain text.
 *
 * Name the row by its extract row id (`rowId`, the stage "Choose words") or by the id of its card (`cardId`, the later
 * stages). If the panel is a rail (desktop) or closed (phone), it opens first; the word is shown when it has opened.
 */
import type { ReactNode } from 'react';
import { useSidebar } from '@/components/layout/sidebar/SidebarLayout';
import { useUiStore } from '@/stores/uiStore';
import { cn } from '@/lib/utils';
import { useIntakeKind } from '../intakeKind';
import { showWordInText } from '../showCard';

/** The time that the rail needs to open, and that the sheet needs to open. */
const RAIL_OPEN_MS = 200;
const SHEET_OPEN_MS = 350;

type Target = { rowId: string } | { cardId: string };

export function TextWordButton({ children, className, ...target }: Target & { children: ReactNode; className?: string }) {
    const kind = useIntakeKind();
    return kind === 'text' ? (
        <Linked target={target} className={className}>
            {children}
        </Linked>
    ) : (
        <>{children}</>
    );
}

function Linked({ target, className, children }: { target: Target; className?: string; children: ReactNode }) {
    const { isMobile, open, setOpen } = useSidebar();
    const railOpen = useUiStore((state) => !state.sidebarCollapsed.intakeText);
    const setCollapsed = useUiStore((state) => state.setSidebarCollapsed);
    const onClick = () => {
        if (isMobile) {
            if (open) return showWordInText(target);
            setOpen(true);
            window.setTimeout(() => showWordInText(target), SHEET_OPEN_MS);
        } else if (!railOpen) {
            setCollapsed('intakeText', false);
            window.setTimeout(() => showWordInText(target), RAIL_OPEN_MS);
        } else {
            showWordInText(target);
        }
    };
    return (
        <button
            type="button"
            className={cn('cursor-pointer rounded-sm text-left font-[inherit] underline-offset-4 hover:underline focus-visible:underline', className)}
            onClick={onClick}
        >
            {children}
        </button>
    );
}
