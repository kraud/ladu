/**
 * An icon that explains something: a button with a tooltip, which opens on hover and focus, and on a tap
 * (a phone has no hover).
 */
import { useState, type ReactElement, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function IconTooltip({
    label,
    text,
    className,
    children,
}: {
    /** The accessible name of the button. */
    label: string;
    /** The text of the tooltip. */
    text: ReactNode;
    className?: string;
    /** The icon. */
    children: ReactElement;
}) {
    const [open, setOpen] = useState(false);
    return (
        <Tooltip open={open} onOpenChange={setOpen}>
            <TooltipTrigger
                closeOnClick={false}
                render={
                    <button
                        type="button"
                        className={cn('inline-grid cursor-help place-items-center', className)}
                        aria-label={label}
                        onClick={(event) => {
                            // In a row that can be chosen, a tap on the icon must not choose it.
                            event.stopPropagation();
                            setOpen(true);
                        }}
                    >
                        {children}
                    </button>
                }
            />
            <TooltipContent className="max-w-64">{text}</TooltipContent>
        </Tooltip>
    );
}
