/**
 * A button with a caret button joined at its right: the button does its action; the caret opens a small
 * menu of variants of that action. With no `onClick`, the button shows the chosen variant and opens the menu
 * too. `middle` is a third part between the two. An item with `checked` is a tick, after a line.
 */
import { useState, type ReactNode } from 'react';
import { CaretDownIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuSeparator,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function SplitButton({
    children,
    onClick,
    menuLabel,
    items,
    side = 'top',
    align = 'end',
    disabled,
    mainDisabled,
    middle,
    className,
    buttonClassName,
    caretClassName,
}: {
    /** The icon and text of the main button. */
    children: ReactNode;
    onClick?: () => void;
    /** The name of the caret button. */
    menuLabel: string;
    items: { label: string; icon?: ReactNode; checked?: boolean; onSelect: () => void }[];
    /** The side of the menu that lines up with the caret. */
    align?: 'start' | 'end';
    /** Only the main button is off; the caret still works. */
    mainDisabled?: boolean;
    /** A button between the two, with `rounded-none` and `-ml-px`. */
    middle?: ReactNode;
    /** Where the menu opens: above for a button of a bottom bar. */
    side?: 'top' | 'bottom';
    disabled?: boolean;
    /** Of the pair, the main button and the caret: for a button that fills a column. */
    className?: string;
    buttonClassName?: string;
    caretClassName?: string;
}) {
    const [open, setOpen] = useState(false);
    return (
        <div className={cn('inline-flex', className)}>
            <Button
                type="button"
                size="sm"
                variant="outline"
                className={cn('rounded-r-none', buttonClassName)}
                disabled={disabled || mainDisabled}
                onClick={onClick ?? (() => setOpen(true))}
            >
                {children}
            </Button>
            {middle}
            <DropdownMenu open={open} onOpenChange={setOpen}>
                <DropdownMenuTrigger
                    render={
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            // As high as the main button, also when its label takes two lines.
                            className={cn('-ml-px h-auto self-stretch rounded-l-none px-1.5', caretClassName)}
                            aria-label={menuLabel}
                            disabled={disabled}
                        >
                            <CaretDownIcon size={14} weight="bold" aria-hidden="true" />
                        </Button>
                    }
                />
                <DropdownMenuContent align={align} side={side} className="w-max min-w-36 whitespace-nowrap">
                    {items.map((item) =>
                        item.checked === undefined ? (
                            <DropdownMenuItem key={item.label} onClick={item.onSelect}>
                                {item.icon}
                                {item.label}
                            </DropdownMenuItem>
                        ) : (
                            <div key={item.label}>
                                <DropdownMenuSeparator />
                                <DropdownMenuCheckboxItem checked={item.checked} onCheckedChange={() => item.onSelect()} className="max-w-64 whitespace-normal">
                                    {item.label}
                                </DropdownMenuCheckboxItem>
                            </div>
                        ),
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
