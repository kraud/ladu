/**
 * A button with a caret button joined at its right: the button does its action; the caret opens a small
 * menu of variants of that action.
 */
import type { ReactNode } from 'react';
import { CaretDownIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function SplitButton({
    children,
    onClick,
    menuLabel,
    items,
}: {
    /** The icon and text of the main button. */
    children: ReactNode;
    onClick: () => void;
    /** The name of the caret button. */
    menuLabel: string;
    items: { label: string; icon?: ReactNode; onSelect: () => void }[];
}) {
    return (
        <div className="inline-flex">
            <Button type="button" size="sm" variant="outline" className="rounded-r-none" onClick={onClick}>
                {children}
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger
                    render={
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="-ml-px rounded-l-none px-1.5"
                            aria-label={menuLabel}
                        >
                            <CaretDownIcon size={14} weight="bold" aria-hidden="true" />
                        </Button>
                    }
                />
                <DropdownMenuContent align="end" side="top" className="w-max min-w-36 whitespace-nowrap">
                    {items.map((item) => (
                        <DropdownMenuItem key={item.label} onClick={item.onSelect}>
                            {item.icon}
                            {item.label}
                        </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
