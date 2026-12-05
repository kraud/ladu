/**
 * The three-dots button of a row of a table: it opens a small menu with the actions of the row.
 */
import type { ReactNode } from 'react';
import { DotsThreeVerticalIcon } from '@phosphor-icons/react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export function RowMenu({ label, items }: {
    /** The name of the button. */
    label: string;
    items: { label: string; icon?: ReactNode; onSelect: () => void }[];
}) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    // The negative margin keeps the height of the row.
                    <button type="button" className="icon-btn -my-1.5 align-middle" aria-label={label}>
                        <DotsThreeVerticalIcon size={18} weight="bold" aria-hidden />
                    </button>
                }
            />
            <DropdownMenuContent align="end" className="w-max min-w-32 whitespace-nowrap">
                {items.map((item) => (
                    <DropdownMenuItem key={item.label} onClick={item.onSelect}>
                        {item.icon}
                        {item.label}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
