/**
 * A button with a caret button joined at its right: the button does its action; the caret opens a small
 * menu of variants of that action.
 */
import type { ReactNode } from 'react';
import { CaretDownIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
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
    side = 'top',
    disabled,
    className,
    buttonClassName,
    caretClassName,
}: {
    /** The icon and text of the main button. */
    children: ReactNode;
    onClick: () => void;
    /** The name of the caret button. */
    menuLabel: string;
    items: { label: string; icon?: ReactNode; onSelect: () => void }[];
    /** Where the menu opens: above for a button of a bottom bar. */
    side?: 'top' | 'bottom';
    disabled?: boolean;
    /** Of the pair, the main button and the caret: for a button that fills a column. */
    className?: string;
    buttonClassName?: string;
    caretClassName?: string;
}) {
    return (
        <div className={cn('inline-flex', className)}>
            <Button type="button" size="sm" variant="outline" className={cn('rounded-r-none', buttonClassName)} disabled={disabled} onClick={onClick}>
                {children}
            </Button>
            <DropdownMenu>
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
                <DropdownMenuContent align="end" side={side} className="w-max min-w-36 whitespace-nowrap">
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
